/**
 * Kers is never frozen. Every Kers on screen (the smooth one, the pixel one)
 * runs one small clock: he blinks at uneven gaps, glances aside, drifts
 * through faces (idle, happy, curious, sleepy, wow, or the ones that fit his
 * mood), and now and then hops, turns or wanders a step. A mood handed to
 * him from outside plays first as a short reaction (a jump for good news, a
 * wobble for bad, a hop and wide eyes for a surprise), then he goes back to
 * living.
 *
 * This file is the clock, with no React and no DOM: `LifeClock.step(now)`
 * moves it to `now` and says when it next wants waking. The component side
 * (components/kers/useKersLife.ts) owns the single timer per instance and
 * pauses it while the tab is hidden.
 *
 * Reduced motion: no acts and no glances (nothing travels, bounces or
 * scales), but blinks go on and faces still swap, slower, so he's never a
 * still picture.
 */
import type { Expression } from '@guildboard/guildbot'

/** A face from his idle cycle; 'base' is whatever the caller asked for. */
export type LifeFace = 'base' | 'happy' | 'curious' | 'sleepy' | 'wow' | 'oops' | 'bored'
/** A body move: idle ones (hop, turn, wander) and reactions (jump, wobble, wow). */
export type LifeAct = 'hop' | 'turn' | 'wander' | 'jump' | 'wobble' | 'wow'
export type Reaction = 'jump' | 'wobble' | 'wow' | 'hop'
/** Which faces suit him right now. */
export type Temper = 'bright' | 'low' | 'down' | 'asleep'

export interface LifeState {
  blink: boolean
  glance: -1 | 0 | 1
  face: LifeFace
  act: LifeAct | null
  /** Which way a turn or wander goes. */
  dir: -1 | 1
  /** 0..1: this instance's own phase, for CSS delays (0 until it runs). */
  phase: number
}

export const REST: LifeState = { blink: false, glance: 0, face: 'base', act: null, dir: 1, phase: 0 }

/** How long each act plays (the CSS keyframes match these). */
export const ACT_MS: Record<LifeAct, number> = { hop: 640, turn: 1500, wander: 2600, jump: 900, wobble: 1000, wow: 900 }

/** His idle faces, by temper. Bright is the brief's cycle; the rest keep his mood. */
export const POOLS: Record<Temper, LifeFace[]> = {
  bright: ['happy', 'curious', 'sleepy', 'wow', 'happy', 'curious'],
  low: ['sleepy', 'curious', 'bored'],
  // Never sulky or cross, never celebrating either: a missed one is an "oops", then calm.
  down: ['oops', 'curious', 'base'],
  asleep: ['bored'],
}

const REACT_FACE: Record<Reaction, LifeFace | null> = { jump: 'happy', wobble: 'oops', wow: 'wow', hop: null }
/** How long the "oops" lasts under reduced motion, before he settles. */
const OOPS_STILL_MS = 1800

/** The mood a caller hands Kers, in the shape both renderers take. */
export interface MoodProps {
  expression?: Expression
  colour?: string
  motion?: string
  special?: 'happy' | 'swirl' | 'heart' | null
  state?: string | null
}

const GLAD: Expression[] = ['proud', 'excited', 'relieved']
const DOWN: Expression[] = ['dramatic', 'lonely', 'grumpy']

/**
 * What a mood plays as when it arrives. Passed (happy eyes, a glad hop): a
 * jump. Failed (drama in red): a wobble. A shock (swirl eyes, or drama with a
 * hop, like TIME!): wow. Any other hop: a plain hop. Else nothing.
 */
export function reactionOf({ expression = 'smug', colour = 'smug', motion = 'idle', special = null, state = null }: MoodProps): Reaction | null {
  if (special === 'swirl') return 'wow'
  if (expression === 'dramatic' && motion === 'hop') return 'wow'
  if (special === 'happy' || special === 'heart' || state === 'pleased') return 'jump'
  if (motion === 'hop' && GLAD.includes(expression)) return 'jump'
  if (colour === 'dramatic' && DOWN.includes(expression)) return 'wobble'
  if (motion === 'hop') return 'hop'
  return null
}

/** A key that changes whenever the mood does (a new reaction plays then). */
export function moodKey({ expression = 'smug', colour = 'smug', motion = 'idle', special = null, state = null }: MoodProps): string {
  return [expression, colour, motion, special ?? '', state ?? ''].join('|')
}

/** Which idle faces fit the mood he was given. */
export function temperOf({ expression = 'smug', special = null }: MoodProps, asleep = false): Temper {
  if (asleep) return 'asleep'
  if (special) return 'bright'
  if (expression === 'bored' || expression === 'sleepy') return 'low'
  if (DOWN.includes(expression)) return 'down'
  return 'bright'
}

/** The idle face his given mood already looks like, so the cycle always shows a change. */
// (Failed and dramatic moods are drawn as "oops" in meeting mode.)
export function baseLikeOf({ expression = 'smug', special = null }: MoodProps): LifeFace | null {
  if (special === 'happy' || special === 'heart' || GLAD.includes(expression)) return 'happy'
  if (special === 'swirl') return 'wow'
  if (expression === 'bored' || expression === 'grumpy') return 'bored'
  if (expression === 'sleepy') return 'sleepy'
  if (expression === 'dramatic' || expression === 'lonely') return 'oops'
  if (expression === 'nosy') return 'curious'
  return null
}

type Channel = 'blink' | 'glance' | 'face' | 'act' | 'after'

/**
 * One Kers' clock. `rand` is injectable for tests. Times are ms on any
 * monotonic clock. Call `step(now)` when it asks (`next`), `react()` when a
 * mood arrives, `pause()`/`resume(now)` around a hidden tab.
 */
export class LifeClock {
  state: LifeState
  temper: Temper = 'bright'
  /** The idle face that already looks like his given face (skipped in the cycle). */
  baseLike: LifeFace | null = null
  /** Acts allowed (not walking, dancing or held still). */
  moving = true
  readonly reduced: boolean
  private due: Record<Channel, number>
  private rand: () => number

  constructor(now: number, { reduced = false, rand = Math.random }: { reduced?: boolean; rand?: () => number } = {}) {
    this.reduced = reduced
    this.rand = rand
    this.state = { ...REST, phase: rand() }
    // A random first beat for each channel: a row of Kers never moves in step.
    this.due = {
      blink: now + this.span(300, 3200),
      glance: reduced ? Infinity : now + this.span(900, 4200),
      face: now + this.span(1200, reduced ? 4000 : 3600),
      act: reduced ? Infinity : now + this.span(1200, 6000),
      after: Infinity,
    }
  }

  private span(a: number, b: number) {
    return a + this.rand() * (b - a)
  }

  /** When the clock next wants a step. */
  get next(): number {
    return Math.min(this.due.blink, this.due.glance, this.due.face, this.due.act, this.due.after)
  }

  /** Move to `now`. Returns true if anything he shows changed. */
  step(now: number): boolean {
    const before = this.state
    const s = { ...before }
    const due = this.due

    if (now >= due.blink) {
      if (s.blink) {
        s.blink = false
        // Sometimes a quick double blink.
        due.blink = now + (this.rand() < 0.18 ? 150 : this.span(1800, 5600))
      } else {
        s.blink = true
        due.blink = now + this.span(100, 150)
      }
    }

    if (now >= due.glance) {
      if (this.reduced) {
        s.glance = 0
        due.glance = Infinity
      } else if (s.glance) {
        s.glance = 0
        due.glance = now + this.span(2000, 5500)
      } else {
        s.glance = this.rand() < 0.5 ? -1 : 1
        due.glance = now + this.span(600, 1600)
      }
    }

    if (now >= due.face) {
      if (s.face !== 'base') {
        s.face = 'base'
        due.face = now + (this.reduced ? this.span(3000, 5000) : this.span(1800, 3600))
      } else {
        s.face = this.pick(POOLS[this.temper], this.baseLike)
        due.face = now + (this.reduced ? this.span(2200, 3200) : this.span(1200, 2400))
      }
    }

    if (now >= due.act) {
      if (s.act) {
        s.act = null
        due.act = now + this.span(1800, 5200)
      } else if (this.reduced || !this.moving || this.temper === 'asleep') {
        due.act = this.reduced ? Infinity : now + this.span(1800, 5200)
      } else {
        const r = this.rand()
        // After a miss he never hops: only a slow look around.
        const act: LifeAct = this.temper === 'down' ? 'turn' : r < 0.45 ? 'hop' : r < 0.72 ? 'wander' : 'turn'
        s.act = act
        s.dir = this.rand() < 0.5 ? -1 : 1
        due.act = now + ACT_MS[act]
        // Looking where he goes.
        if (act !== 'hop') {
          s.glance = s.dir
          due.glance = due.act
        }
      }
    }

    // After an "oops": settle, calm and curious ("next one"). No hop, no happy eyes: a miss isn't a win.
    if (now >= due.after) {
      due.after = Infinity
      s.face = 'curious'
      due.face = now + this.span(1400, 2000)
    }

    this.state = s
    return !same(before, s)
  }

  /**
   * A mood arrived: its reaction, now. Under reduced motion only the face
   * changes. Returns 'restart' when the same act was already playing (the
   * caller clears it for a frame so its animation starts over).
   */
  react(kind: Reaction, now: number): 'restart' | 'ok' {
    const s = { ...this.state }
    const face = REACT_FACE[kind]
    let restart = false
    if (!this.reduced) {
      restart = s.act === kind
      s.act = kind
      s.glance = 0
      this.due.act = now + ACT_MS[kind]
      this.due.glance = now + ACT_MS[kind] + this.span(400, 1400)
    }
    if (face) {
      s.face = face
      this.due.face = now + (this.reduced ? 2000 : ACT_MS[kind] + this.span(500, 1100))
    }
    this.due.after = Infinity
    if (kind === 'wobble') {
      this.due.after = now + (this.reduced ? OOPS_STILL_MS : ACT_MS.wobble)
      this.due.face = this.due.after + 1
    }
    s.blink = false
    this.due.blink = now + this.span(700, 1600)
    this.state = s
    return restart ? 'restart' : 'ok'
  }

  /** Back from a hidden tab: pick up from `now` with fresh, uneven beats. */
  resume(now: number) {
    const s = this.state
    this.state = { ...s, blink: false, glance: 0, act: null }
    this.due = {
      blink: now + this.span(200, 1600),
      glance: this.reduced ? Infinity : now + this.span(800, 3000),
      face: now + this.span(600, 2600),
      act: this.reduced ? Infinity : now + this.span(1000, 4000),
      after: Infinity,
    }
  }

  private pick(pool: LifeFace[], skip: LifeFace | null): LifeFace {
    const options = pool.filter(f => f !== skip)
    return options[Math.floor(this.rand() * options.length)] ?? pool[0]
  }
}

function same(a: LifeState, b: LifeState) {
  return a.blink === b.blink && a.glance === b.glance && a.face === b.face && a.act === b.act && a.dir === b.dir && a.phase === b.phase
}
