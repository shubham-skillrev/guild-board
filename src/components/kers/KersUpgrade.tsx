'use client'

import { useEffect, useState } from 'react'
import { Kers } from '@/components/kers/Kers'
import { useKersLife, useReducedMotion } from '@/components/kers/useKersLife'
import { pixelArt } from '@/components/meet/PixelKers'
import { cn } from '@/lib/utils/cn'
import up from '@/components/kers/upgrade.module.css'

const UPGRADE_MS = 1200
const CROSSFADE_MS = 400

/**
 * The podium's one "upgrade": in the arcade look, pixel Kers (who hosted
 * the whole meeting) hops, breaks into his pixels, and the smooth original
 * Kers comes in from the centre and hops, happy: an old game turning into a
 * modern one. Then smooth Kers stays, with his normal idle life. It replays
 * whenever it mounts (each time the podium comes up). The Classic look is
 * smooth all along, so it just shows him. Reduced motion: a 400 ms
 * crossfade, no scatter (upgrade.module.css).
 */
export function KersUpgrade(props: Omit<React.ComponentProps<typeof Kers>, 'life' | 'gentle'>) {
  const { className, size = 48, ...mood } = props
  const life = useKersLife({ expression: mood.expression, colour: mood.colour, motion: mood.motion, special: mood.special, state: mood.state })
  const reduced = useReducedMotion()
  const [done, setDone] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setDone(true), reduced ? CROSSFADE_MS : UPGRADE_MS)
    return () => clearTimeout(t)
  }, [reduced])

  return (
    <>
      <Kers {...mood} size={size} life={life} gentle className={cn('meet-classic-only', className)} />
      <span aria-hidden className={cn('meet-arcade-only', up.stage, className)} style={{ width: size, height: size }}>
        {done ? (
          <Kers {...mood} size={size} life={life} gentle />
        ) : (
          <>
            <span className={cn(up.layer, up.smooth)}>
              {/* Happy as he lands; his own life takes over once he's here. */}
              <Kers {...mood} special="happy" size={size} life={{ ...life, act: null, face: 'base' }} gentle />
            </span>
            <Pieces size={size} colour={mood.colour} />
          </>
        )}
      </span>
    </>
  )
}

/** Pixel Kers, whole (he hops) and in pieces (they scatter), in the same box as PixelKers. */
function Pieces({ size, colour }: { size: number; colour: React.ComponentProps<typeof Kers>['colour'] }) {
  const px = pixelArt(colour)
  return (
    <svg viewBox="-2 -3 20 20" width={size} height={size} shapeRendering="crispEdges" className={cn(up.layer, 'block overflow-visible')}>
      <g className={up.intact}>
        {px.map(([x, y, fill]) => <rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={fill} />)}
      </g>
      <g className={up.shards}>
        {px.map(([x, y, fill]) => {
          const [sx, sy] = flight(x, y)
          return <rect key={`${x}-${y}`} className={up.shard} x={x} y={y} width={1.02} height={1.02} fill={fill} style={{ '--sx': `${sx}px`, '--sy': `${sy}px` } as React.CSSProperties} />
        })}
      </g>
    </svg>
  )
}

/** Where a pixel flies: out from his centre, a few pixels, a little uneven (stable per pixel, so server and client agree). */
function flight(x: number, y: number): [number, number] {
  const dx = x - 7.5
  const dy = y - 7.5
  const len = Math.hypot(dx, dy) || 1
  const jitter = ((x * 7 + y * 13) % 5) / 4
  const dist = 4 + jitter * 3
  return [Math.round((dx / len) * dist), Math.round((dy / len) * dist - 1)]
}
