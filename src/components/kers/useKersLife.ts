'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { LifeClock, REST, baseLikeOf, moodKey, reactionOf, temperOf, type LifeState, type MoodProps } from '@/lib/kers/life'

/**
 * The React side of Kers' life (lib/kers/life.ts): one timer per Kers, no
 * animation frames, paused while the tab is hidden. It starts after mount
 * with a random phase, so the server and the first client render agree
 * and a row of Kers never moves in step. A new mood plays its reaction.
 */
export interface KersLife extends LifeState {
  reduced: boolean
}

export function useKersLife(mood: MoodProps & { asleep?: boolean; enabled?: boolean }): KersLife {
  const { asleep = false, enabled = true, motion = 'idle' } = mood
  const reduced = useReducedMotion()
  const [state, setState] = useState<LifeState>(REST)
  const clock = useRef<LifeClock | null>(null)
  const kick = useRef<((now: number) => void) | null>(null)
  const moodRef = useRef(mood)
  useEffect(() => {
    moodRef.current = mood
  })

  const temper = temperOf(mood, asleep)
  const baseLike = asleep ? 'sleepy' : baseLikeOf(mood)
  // Walking and dancing have their own motion; "still" keeps him in place (he still blinks and changes face).
  const moving = motion === 'idle' || motion === 'hop'
  const reaction = reactionOf(mood)
  const key = moodKey(mood)

  useEffect(() => {
    if (!enabled) return
    const now = () => performance.now()
    const c = new LifeClock(now(), { reduced })
    clock.current = c
    c.temper = temper
    c.baseLike = baseLike
    c.moving = moving
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      timer = undefined
      if (document.hidden) return
      const wait = c.next - now()
      if (!Number.isFinite(wait)) return
      timer = setTimeout(tick, Math.max(16, wait))
    }
    const tick = () => {
      if (c.step(now())) setState(c.state)
      schedule()
    }
    kick.current = (at: number) => {
      const kind = reactionOf(moodRef.current)
      if (!kind) return
      if (c.react(kind, at) === 'restart') {
        // The same act again: clear it for a frame so its animation starts over.
        setState({ ...c.state, act: null })
        setTimeout(() => setState(c.state), 30)
      } else {
        setState(c.state)
      }
      schedule()
    }
    const onVisible = () => {
      if (document.hidden) {
        clearTimeout(timer)
        timer = undefined
      } else {
        c.resume(now())
        setState(c.state)
        schedule()
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    // The first beat sets his own phase.
    const first = setTimeout(() => {
      setState(c.state)
      schedule()
    }, 0)
    return () => {
      clearTimeout(first)
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      kick.current = null
      clock.current = null
    }
    // temper and moving are kept fresh below without restarting the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, reduced])

  // Keep the clock's temper and permission to move current.
  useEffect(() => {
    if (!clock.current) return
    clock.current.temper = temper
    clock.current.baseLike = baseLike
    clock.current.moving = moving
  }, [temper, baseLike, moving, enabled, reduced])

  // A new mood (or the first one) plays its reaction, after the clock is up.
  useEffect(() => {
    if (!enabled || !reaction) return
    const t = setTimeout(() => kick.current?.(performance.now()), 0)
    return () => clearTimeout(t)
  }, [key, enabled, reduced, reaction])

  return { ...state, reduced }
}

const MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(MOTION_QUERY)
  const mo = new MutationObserver(onChange)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  mq.addEventListener('change', onChange)
  return () => {
    mo.disconnect()
    mq.removeEventListener('change', onChange)
  }
}
const snapshot = () => document.documentElement.classList.contains('reduce-motion') || window.matchMedia(MOTION_QUERY).matches

/** The OS setting or the in-app switch, live (false on the server). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false)
}
