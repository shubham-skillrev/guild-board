'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils/cn'
import { momentWord, type Moment } from '@/lib/meet/moments'

/**
 * The arcade look's small parts (lib/meet/theme.ts, globals.css "arcade
 * night"): the coin XP wears, coins popping off a right answer, XP counting
 * up, the moment words over the stage, the join ticker. All decorative to
 * screen readers (the numbers and words they decorate are said elsewhere),
 * all still under reduced motion.
 */

/**
 * Carry the arcade look onto <body> while a meeting surface shows it, so
 * what portals there (the shortcut sheet, the tour, a phone sheet) is dark
 * arcade too instead of the device's light page. Counted: a phone preview
 * inside the presenter screen unmounting leaves the screen's look in place.
 */
let bodyLooks = 0
export function useBodyLook(look: string | undefined) {
  useEffect(() => {
    if (look !== 'arcade') return
    const body = document.body
    bodyLooks += 1
    body.dataset.meetTheme = 'arcade'
    body.classList.add('meet-theme', 'dark')
    return () => {
      bodyLooks -= 1
      if (bodyLooks > 0) return
      delete body.dataset.meetTheme
      body.classList.remove('meet-theme', 'dark')
    }
  }, [look])
}

/** 8×8 pixel coin: outline, gold, a shine, a shade. */
const COIN = ['..XXXX..', '.XGGGGX.', 'XGHGGGSX', 'XHGGGGSX', 'XGGGGGSX', 'XGGGGSSX', '.XGSSSX.', '..XXXX..']
const COIN_FILL: Record<string, string> = { X: '#6B4300', G: '#FFC83D', H: '#FFF1A6', S: '#D98E04' }

/** A small pixel coin: what XP looks like. `spin`: turns once as it lands (still under reduced motion). */
export function PixelCoin({ size = 16, spin = true, className }: { size?: number; spin?: boolean; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 8 8" width={size} height={size} shapeRendering="crispEdges" className={cn('inline-block shrink-0', spin && 'meet-coin', className)}>
      {COIN.flatMap((row, y) => [...row].map((c, x) => (c === '.' ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={COIN_FILL[c]} />)))}
    </svg>
  )
}

/** The coin as a CSS image, with one pixel of gap after it (10 wide, 8 tall): a row of them is XP as a bar. */
const COIN_URI = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 8' shape-rendering='crispEdges'>${COIN.flatMap((row, y) => [...row].map((c, x) => (c === '.' ? '' : `<rect x='${x}' y='${y}' width='1' height='1' fill='${COIN_FILL[c]}'/>`))).join('')}</svg>`,
)}")`

/**
 * XP as a row of whole pixel coins (the leaderboard): `share` is this row's
 * XP over the leader's, so the leader's row runs full width. Arcade only
 * (the classic look draws a plain bar); decorative, the figure says it.
 */
export function CoinRow({ share, coin = 20, delay = 0, className }: { share: number; coin?: number; delay?: number; className?: string }) {
  const style = { '--f': Math.max(0, Math.min(1, share)), '--coin': `${coin}px`, '--coin-step': `${(coin * 10) / 8}px`, '--d': `${delay}ms`, backgroundImage: COIN_URI } as React.CSSProperties
  return <span aria-hidden className={cn('meet-coins meet-coins-in', className)} style={style} />
}

/**
 * Coins popping up and out of a point (a right tile, a verdict): arcade only,
 * none under reduced motion. `fan`: up, or up and to the left (for something
 * by the stage's right edge, so no coin flies off it).
 */
export function CoinBurst({ count = 8, spread = 120, size = 18, fan = 'up', delay = 0, className }: { count?: number; spread?: number; size?: number; fan?: 'up' | 'left'; /** ms before the first coin leaves. */ delay?: number; className?: string }) {
  const coins = Array.from({ length: count }, (_, i) => {
    const f = i / Math.max(1, count - 1)
    // up: 35° either side of straight up; left: from straight up round to 60° above the horizontal, leftwards.
    const angle = fan === 'left' ? -Math.PI / 2 - f * (Math.PI / 2.4) : -Math.PI / 2 + (f - 0.5) * (Math.PI / 2.6)
    const dist = spread * (0.6 + ((i * 37) % 5) / 10)
    return { x: Math.round(Math.cos(angle) * dist), y: Math.round(Math.sin(angle) * dist), d: delay + (i % 4) * 70 }
  })
  return (
    <span aria-hidden className={cn('meet-arcade-only meet-coin-pop pointer-events-none absolute', className)}>
      {coins.map((c, i) => (
        <span key={i} style={{ '--x': `${c.x}px`, '--y': `${c.y}px`, '--d': `${c.d}ms` } as React.CSSProperties}>
          <PixelCoin size={size} spin={false} />
        </span>
      ))}
    </span>
  )
}

/** A number counting up to `to` (XP on a phone, a podium block), `delay` ms after it mounts. Lands at once under reduced motion. */
export function CountUp({ to, ms = 700, delay = 0 }: { to: number; ms?: number; delay?: number }) {
  const [n, setN] = useState(0)
  const start = useRef<number | null>(null)
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion')
    let raf = 0
    start.current = null
    const step = (now: number) => {
      if (start.current === null) start.current = now + delay
      const f = still ? 1 : Math.max(0, Math.min(1, (now - start.current) / ms))
      // Stepped, like a score counter: tens at a time, landing exactly.
      setN(f >= 1 ? to : Math.min(to, Math.round((to * f) / 10) * 10))
      if (f < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, ms, delay])
  return <>{n.toLocaleString('en-US')}</>
}

/**
 * A one-shot pop of square pixel confetti, saffron and mint, from a point:
 * up and out, then a short fall, in sprite steps. Arcade only; none under
 * reduced motion (globals.css .meet-confetti).
 */
export function PixelConfetti({ count = 18, spread = 200, delay = 0, className }: { count?: number; spread?: number; delay?: number; className?: string }) {
  const bits = Array.from({ length: count }, (_, i) => {
    const f = i / Math.max(1, count - 1)
    // A fan 70° either side of straight up, each bit its own distance (stable, so server and client agree).
    const angle = -Math.PI / 2 + (f - 0.5) * (Math.PI / 1.3)
    const dist = spread * (0.45 + ((i * 7) % 6) / 10)
    return { x: Math.round(Math.cos(angle) * dist), y: Math.round(Math.sin(angle) * dist), d: delay + (i % 3) * 60, mint: i % 3 === 1, size: i % 4 === 0 ? 10 : 6 }
  })
  return (
    <span aria-hidden className={cn('meet-arcade-only meet-confetti pointer-events-none absolute', className)}>
      {bits.map((b, i) => (
        <span key={i} className={b.mint ? 'bg-[#3FCB98]' : 'bg-saffron-fill'} style={{ width: b.size, height: b.size, '--x': `${b.x}px`, '--y': `${b.y}px`, '--d': `${b.d}ms` } as React.CSSProperties} />
      ))}
    </span>
  )
}

const MOMENT_TONE: Record<Moment, string> = {
  time: 'text-vermillion-text',
  shipped: 'text-saffron-text',
  allGreen: 'text-matcha-text',
}

/** How many times each moment has flashed on this screen: the next flash takes the next word. */
const flashed: Record<Moment, number> = { time: 0, shipped: 0, allGreen: 0 }

/** One moment's word over the stage, for a beat (the screen remounts it per moment and unmounts it after MOMENT_MS). Never takes a click. */
export function MomentFlash({ moment, className }: { moment: Moment; className?: string }) {
  // Picked once per mount; Strict Mode's double call only skips a word in dev.
  const [word] = useState(() => momentWord(moment, flashed[moment]++))
  return (
    <div aria-hidden className={cn('pointer-events-none fixed inset-0 grid place-items-center', className)}>
      <p className={cn('meet-moment hud text-[clamp(64px,10vw,168px)] font-bold leading-none', MOMENT_TONE[moment])}>{word}</p>
    </div>
  )
}

/** "▸ jolly-otter connected": the newest scoreboard name to join, one line, small. */
export function JoinTicker({ name, className }: { name: string; className?: string }) {
  return (
    <p aria-hidden key={name} className={cn('hud animate-fade-up flex items-center gap-2 text-[15px] text-ink-soft', className)}>
      <span className="text-matcha-text">▸</span>
      <span className="text-ink">{name}</span> connected
      <span className="meet-caret inline-block h-[1em] w-[0.5em] bg-ink-soft" />
    </p>
  )
}
