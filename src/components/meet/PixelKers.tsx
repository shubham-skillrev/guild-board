'use client'

import type { Expression } from '@guildboard/guildbot'
import { Kers, type KersEyes, type KersMotion, type KersState } from '@/components/kers/Kers'
import type { KersColour } from '@/components/kers/look'
import { useKersLife, type KersLife } from '@/components/kers/useKersLife'
import type { LifeFace } from '@/lib/kers/life'
import { cn } from '@/lib/utils/cn'
import alive from '@/components/kers/life.module.css'

/**
 * Kers in pixels, for the arcade look (the Classic look keeps the smooth
 * Kers). Still Kers: a round mint blob with a darker mint rim and shade, his
 * own cut-out eyes, a blush for strong moods, no limbs. Drawn as a 16×16 grid
 * of <rect>s (crisp edges, no images).
 *
 * He's alive like a sprite (lib/kers/life.ts picks what he does): blinks at
 * uneven gaps, glances a pixel aside, drifts through faces, bobs a pixel,
 * hops, turns, wanders a few pixels and back. Moves are whole pixels in
 * steps(); squash and stretch are their own drawings, swapped in like
 * frames (components/kers/life.module.css). A mood arriving plays first: a
 * jump for passed; for failed an "oops" (round eyes, a pixel of sweat, a
 * pink blush, a sheepish wobble) that settles into happy eyes and a small
 * hop, never a cross face; a hop and wide eyes for wow. Under
 * reduced motion nothing moves; he still blinks and changes face.
 *
 * MeetKers is what meeting mode draws: both, and the look shows one.
 */

type PixelFace = 'idle' | 'happy' | 'wow' | 'oops' | 'sleepy' | 'bored' | 'curious'

/** The body: O rim, B mint, H light, S shade. 16 × 16, at 0,0. */
const BODY = [
  '.....OOOOOO.....',
  '...OOBBBBBBOO...',
  '..OBHHBBBBBBBO..',
  '.OBHHBBBBBBBBBO.',
  '.OBHBBBBBBBBBBO.',
  'OBBBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBBSO',
  'OBBBBBBBBBBBBBSO',
  '.OBBBBBBBBBBBSO.',
  '.OSBBBBBBBBBSSO.',
  '..OSSBBBBBBSSO..',
  '...OOSSSSSSOO...',
  '.....OOOOOO.....',
]
/** Squashed (landing, crouching): 18 × 14, at -1,2. */
const SQUASH = [
  '......OOOOOO......',
  '....OOBBBBBBOO....',
  '..OOBHHBBBBBBBOO..',
  '.OBHHBBBBBBBBBBBO.',
  '.OBHBBBBBBBBBBBBO.',
  'OBBBBBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBBBBSO',
  'OBBBBBBBBBBBBBBBSO',
  '.OSBBBBBBBBBBBBSO.',
  '..OSSBBBBBBBBSSO..',
  '...OOSSSSSSSSOO...',
  '.....OOOOOOOO.....',
]
/** Stretched (taking off, falling): 14 × 17, at 1,-1. */
const STRETCH = [
  '....OOOOOO....',
  '..OOBBBBBBOO..',
  '.OBHHBBBBBBBO.',
  '.OBHBBBBBBBBO.',
  'OBHBBBBBBBBBBO',
  'OBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBO',
  'OBBBBBBBBBBBBO',
  'OBBBBBBBBBBBSO',
  'OBBBBBBBBBBBSO',
  '.OBBBBBBBBBSO.',
  '.OSBBBBBBBSSO.',
  '..OSSBBBBSSO..',
  '...OOSSSSOO...',
  '.....OOOO.....',
]
const BODY_FILL: Record<string, string> = { O: '#1C7A58', B: '#3FCB98', H: '#8BEBC6', S: '#2EA57A' }
const EYE = '#0E1412'
const SHINE = '#FFFFFF'
// A miss (dramatic) blushes soft pink, never red.
const BLUSH: Record<string, string> = { proud: '#FF9F5A', dramatic: '#FF9EBB', genie: '#B58CFF', meeting: '#E0679F', oops: '#FF9EBB' }

/** [x, y, colour] pixels over the body. E eye, W shine, M mouth, S shade (brows, lids), D drop. */
type Px = [number, number, string]
const eye = (x: number, y: number, w: number, h: number, shine = true): Px[] => {
  const out: Px[] = []
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.push([x + i, y + j, shine && i === 0 && j === 0 ? 'W' : 'E'])
  return out
}
const shut = (x: number, y: number, w: number): Px[] => Array.from({ length: w }, (_, i): Px => [x + i, y, 'E'])

const FACES: Record<PixelFace, Px[]> = {
  idle: [...eye(4, 6, 2, 3), ...eye(10, 6, 2, 3)],
  // ^ ^
  happy: [[3, 8, 'E'], [4, 7, 'E'], [5, 7, 'E'], [6, 8, 'E'], [9, 8, 'E'], [10, 7, 'E'], [11, 7, 'E'], [12, 8, 'E']],
  // Big round eyes and a small "o".
  wow: [...eye(3, 5, 3, 4), ...eye(10, 5, 3, 4), [7, 11, 'M'], [8, 11, 'M'], [7, 12, 'M'], [8, 12, 'M']],
  // Oops: round eyes, a little wide, no brows; one pixel of sweat. Never cross.
  oops: [...eye(3, 6, 3, 3), ...eye(10, 6, 3, 3), [15, 3, 'D']],
  sleepy: [...shut(3, 8, 3), ...shut(10, 8, 3)],
  bored: [[4, 7, 'S'], [5, 7, 'S'], [10, 7, 'S'], [11, 7, 'S'], ...eye(4, 8, 2, 1, false), ...eye(10, 8, 2, 1, false)],
  // One eye bigger, its brow up: "hm?"
  curious: [[3, 4, 'S'], [4, 4, 'S'], [5, 4, 'S'], ...eye(3, 5, 3, 4), ...eye(10, 7, 2, 2)],
}
/** The same faces, eyes shut (a blink); faces whose eyes are already lines blink as themselves. */
const BLINKED: Partial<Record<PixelFace, Px[]>> = {
  idle: [...shut(4, 8, 2), ...shut(10, 8, 2)],
  wow: [...shut(3, 7, 3), ...shut(10, 7, 3), [7, 11, 'M'], [8, 11, 'M'], [7, 12, 'M'], [8, 12, 'M']],
  oops: [...shut(3, 8, 3), ...shut(10, 8, 3), [15, 3, 'D']],
  bored: [[4, 8, 'S'], [5, 8, 'S'], [10, 8, 'S'], [11, 8, 'S']],
  curious: [[3, 4, 'S'], [4, 4, 'S'], [5, 4, 'S'], ...shut(3, 8, 3), ...shut(10, 8, 2)],
}
/** Faces where a glance moves the eyes a pixel (not closed lines). */
const GLANCES: PixelFace[] = ['idle', 'wow', 'curious', 'bored', 'oops']
const FACE_FILL: Record<string, string> = { E: EYE, W: SHINE, M: EYE, S: '#1C7A58', D: '#7FC8FF' }
/** "!" over his head, for wow. */
const BANG: Px[] = [[15, -4, 'Y'], [15, -3, 'Y'], [15, -2, 'Y'], [15, 0, 'Y']]

/** Kers' board expressions as pixel faces. */
const FACE_OF: Record<Expression, PixelFace> = {
  smug: 'idle',
  bored: 'bored',
  dramatic: 'oops',
  proud: 'happy',
  relieved: 'happy',
  excited: 'happy',
  nosy: 'curious',
  lonely: 'oops',
  sleepy: 'sleepy',
  grumpy: 'bored',
}
/** His idle-cycle faces, in pixels. */
const LIFE_FACE: Record<Exclude<LifeFace, 'base'>, PixelFace> = { happy: 'happy', curious: 'curious', sleepy: 'sleepy', wow: 'wow', oops: 'oops', bored: 'bored' }
const BLUSH_OF: Partial<Record<KersColour, string>> = { proud: 'proud', dramatic: 'dramatic', genie: 'genie', meeting: 'meeting' }

function Pixels({ px, fill, dx = 0, dy = 0 }: { px: Px[]; fill: Record<string, string>; dx?: number; dy?: number }) {
  return <>{px.map(([x, y, c]) => <rect key={`${x}-${y}`} x={x + dx} y={y + dy} width={1.02} height={1.02} fill={fill[c]} />)}</>
}

const grid = (rows: string[], ox: number, oy: number): Px[] => rows.flatMap((row, y) => [...row].flatMap((c, x): Px[] => (c === '.' ? [] : [[x + ox, y + oy, c]])))
const BODY_PX = grid(BODY, 0, 0)
const SQUASH_PX = grid(SQUASH, -1, 2)
const STRETCH_PX = grid(STRETCH, 1, -1)

export interface PixelKersProps {
  expression?: Expression
  colour?: KersColour
  motion?: KersMotion
  state?: KersState
  special?: KersEyes
  /** Height (and width) in px. */
  size?: number
  className?: string
  /** Shared life (MeetKers draws two Kers and lets one clock drive both). */
  life?: KersLife
}

export function PixelKers({ expression = 'smug', colour = 'smug', motion = 'idle', state = null, special = null, size = 120, className, life: shared }: PixelKersProps) {
  const own = useKersLife({ expression, colour, motion, special, state, enabled: !shared })
  const life = shared ?? own
  const moment = special ?? (state === 'pleased' ? 'happy' : null)
  const base: PixelFace = moment === 'happy' || moment === 'heart' ? 'happy' : moment === 'swirl' ? 'wow' : FACE_OF[expression]
  const face: PixelFace = life.face === 'base' ? base : LIFE_FACE[life.face]
  const blush = face === 'oops' ? 'oops' : BLUSH_OF[colour] ?? (moment === 'heart' ? 'proud' : null)
  const eyes = life.blink ? (BLINKED[face] ?? FACES[face]) : FACES[face]
  const gx = GLANCES.includes(face) ? life.glance : 0
  const bodyAct = life.act === 'hop' || life.act === 'jump' || life.act === 'wow' || life.act === 'wobble' ? life.act : undefined
  const walkAct = life.act === 'wander' || life.act === 'turn' ? life.act : undefined
  // The squash and stretch drawings only exist while he's jumping about.
  const frames = !!bodyAct && bodyAct !== 'wobble'

  const figure = (px: Px[], dy: number, cls: string) => (
    <g className={cls}>
      <Pixels px={px} fill={BODY_FILL} />
      {blush && <Pixels px={[[2, 10, 'P'], [3, 10, 'P'], [12, 10, 'P'], [13, 10, 'P']]} fill={{ P: BLUSH[blush] }} dy={dy} />}
      <Pixels px={eyes} fill={FACE_FILL} dx={gx} dy={dy} />
    </g>
  )

  return (
    <span
      aria-hidden
      data-kers="pixel"
      className={cn('relative inline-block shrink-0', motion === 'still' && alive.still, className)}
      style={{ width: size, height: size, '--kp': `${size / 20}px`, '--dir': life.dir, '--kl-phase': `${(-life.phase * 4.2).toFixed(2)}s` } as React.CSSProperties}
    >
      <span className={alive.pxWalk} data-act={walkAct}>
        <svg viewBox="-2 -3 20 20" width={size} height={size} shapeRendering="crispEdges" className="absolute inset-0 block overflow-visible">
          <rect x={2} y={16} width={12} height={1} fill="#000" opacity={0.25} />
        </svg>
        <span className={alive.pxBody} data-act={bodyAct}>
          <svg viewBox="-2 -3 20 20" width={size} height={size} shapeRendering="crispEdges" className="absolute inset-0 block overflow-visible">
            {figure(BODY_PX, 0, alive.fN)}
            {frames && figure(SQUASH_PX, 1, alive.fQ)}
            {frames && figure(STRETCH_PX, -1, alive.fT)}
            {life.act === 'wow' && <Pixels px={BANG} fill={{ Y: '#FFD23F' }} />}
          </svg>
        </span>
      </span>
    </span>
  )
}

/**
 * Kers in meeting mode: the same props as Kers; the arcade look shows the
 * pixel one, the Classic look the smooth one (globals.css .meet-arcade-only).
 * One life drives both, so switching looks doesn't change what he's doing.
 */
export function MeetKers(props: React.ComponentProps<typeof Kers>) {
  const { className, ...rest } = props
  const life = useKersLife({ expression: rest.expression, colour: rest.colour, motion: rest.motion, special: rest.special, state: rest.state })
  return (
    <>
      <Kers {...rest} life={life} gentle className={cn('meet-classic-only', className)} />
      <PixelKers expression={rest.expression} colour={rest.colour} motion={rest.motion} state={rest.state} special={rest.special} size={rest.size} life={life} className={cn('meet-arcade-only', className)} />
    </>
  )
}

/**
 * Pixel Kers as flat [x, y, fill] pixels (body, blush, a happy face), in the
 * same -2 -3 20 20 box: for the podium's upgrade (kers/KersUpgrade.tsx), which
 * breaks him into pieces.
 */
export function pixelArt(colour: KersColour = 'smug'): [number, number, string][] {
  const blush = BLUSH_OF[colour]
  const out = new Map<string, [number, number, string]>()
  for (const [x, y, c] of BODY_PX) out.set(`${x},${y}`, [x, y, BODY_FILL[c]])
  if (blush) for (const [x, y] of [[2, 10], [3, 10], [12, 10], [13, 10]]) out.set(`${x},${y}`, [x, y, BLUSH[blush]])
  for (const [x, y, c] of FACES.happy) out.set(`${x},${y}`, [x, y, FACE_FILL[c]])
  return [...out.values()]
}
