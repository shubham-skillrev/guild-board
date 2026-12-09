'use client'

import { useEffect, useRef, useState } from 'react'
import type { KersEyes, KersMotion } from '@/components/kers/Kers'
import { MeetKers } from '@/components/meet/PixelKers'
import { KersUpgrade } from '@/components/kers/KersUpgrade'
import type { KersColour } from '@/components/kers/look'
import type { Expression } from '@guildboard/guildbot'
import { cn } from '@/lib/utils/cn'
import { BOSS_LINE, type BossPhase } from '@/lib/meet/boss'
import { MILESTONE_LINES, milestoneOf, type Milestone } from '@/lib/meet/roomMeter'
import type { Moment } from '@/lib/meet/moments'

const QUIP_MS = 3200
const HOP_MS = 1400

export interface KersMood {
  expression: Expression
  colour: KersColour
  motion: KersMotion
  special: KersEyes
}

/**
 * Kers on the presenter screen: how he looks. He sits small in the footer's
 * corner and reacts: to the room crossing a milestone on an open activity
 * (first answer, half the room, everyone), a Boss Round, the arcade look's
 * moments (TIME!, SHIPPED, ALL GREEN), moving on (a hop). The shared screen
 * shows no lines of his; `line` is kept for a caller that wants one.
 * Nothing he does names anyone.
 */
export function useKersLine({
  segmentKey,
  live,
  ended,
  boss,
  answers,
  moment,
}: {
  /** Changes when the presenter moves on: a hop. */
  segmentKey: string | null
  live: boolean
  ended: boolean
  /** The current slide's Boss Round, if it's on (lib/meet/boss.ts bossPhase). */
  boss?: BossPhase | null
  /** The open activity's answers (not the Boss Round's). */
  answers?: { id: string; answered: number; total: number } | null
  /** A moment on the screen right now (the arcade look, lib/meet/moments.ts): he reacts to it. */
  moment?: Moment | null
}): { mood: KersMood; line: string | null } {
  const [quip, setQuip] = useState<{ m: Milestone; n: number } | null>(null)
  const reached = useRef<{ id: string | null; m: Milestone | null }>({ id: null, m: null })

  // A line when the room crosses a milestone, each once per activity.
  const answersId = answers?.id ?? null
  const milestone = answers ? milestoneOf(answers.answered, answers.total) : null
  useEffect(() => {
    if (!answersId || !live) return
    const prev = reached.current
    if (prev.id !== answersId) {
      // A new activity (or the screen just loaded): start from where it is, quietly.
      reached.current = { id: answersId, m: milestone }
      return
    }
    if (!milestone || milestone === prev.m) return
    const order: Milestone[] = ['first', 'half', 'all']
    if (prev.m && order.indexOf(milestone) < order.indexOf(prev.m)) return
    reached.current = { id: answersId, m: milestone }
    const n = Math.floor(Math.random() * MILESTONE_LINES[milestone].length)
    const on = setTimeout(() => setQuip({ m: milestone, n }), 0)
    return () => clearTimeout(on)
  }, [answersId, milestone, live])
  useEffect(() => {
    if (!quip) return
    const off = setTimeout(() => setQuip(null), QUIP_MS)
    return () => clearTimeout(off)
  }, [quip])
  // A quip belongs to its activity: moving on drops it.
  const shown = quip && answersId ? quip : null

  const [hop, setHop] = useState(false)
  const first = useRef(segmentKey)
  useEffect(() => {
    if (segmentKey === first.current) return
    first.current = segmentKey
    if (!live) return
    const on = setTimeout(() => setHop(true), 0)
    const off = setTimeout(() => setHop(false), HOP_MS)
    return () => {
      clearTimeout(on)
      clearTimeout(off)
    }
  }, [segmentKey, live])

  if (ended) return { mood: { expression: 'proud', colour: 'proud', motion: 'idle', special: null }, line: null }
  if (!live) return { mood: { expression: 'excited', colour: 'meeting', motion: 'idle', special: null }, line: null }
  if (moment === 'time') return { mood: { expression: 'dramatic', colour: 'dramatic', motion: 'hop', special: null }, line: null }
  if (moment === 'shipped') return { mood: { expression: 'proud', colour: 'proud', motion: 'hop', special: 'happy' }, line: null }
  if (moment === 'allGreen') return { mood: { expression: 'proud', colour: 'proud', motion: 'hop', special: 'heart' }, line: null }
  if (boss?.phase === 'intro') return { mood: { expression: 'smug', colour: 'smug', motion: 'hop', special: null }, line: BOSS_LINE }
  if (boss?.phase === 'verdict') return { mood: verdictMood(boss.pct, boss.trying), line: null }
  if (shown) return { mood: { expression: shown.m === 'all' ? 'proud' : 'excited', colour: 'proud', motion: 'hop', special: shown.m === 'all' ? 'heart' : 'happy' }, line: MILESTONE_LINES[shown.m][shown.n] }
  if (hop) return { mood: { expression: 'excited', colour: 'proud', motion: 'hop', special: 'happy' }, line: null }
  if (boss?.phase === 'running') return { mood: { expression: 'nosy', colour: 'meeting', motion: 'idle', special: null }, line: null }
  return { mood: { expression: 'smug', colour: 'smug', motion: 'idle', special: null }, line: null }
}

/**
 * Kers, small, in the footer's corner. Decorative: his lines are in the
 * answer line. On the podium (`upgrade`), the arcade look's pixel Kers turns
 * into the smooth one, once each time it comes up (kers/KersUpgrade.tsx).
 */
export function PresenterKers({ mood, size = 36, upgrade = false, className }: { mood: KersMood; size?: number; upgrade?: boolean; className?: string }) {
  return (
    <div aria-hidden className={cn('relative', className)}>
      {upgrade ? (
        <KersUpgrade size={size} expression={mood.expression} colour={mood.colour} motion={mood.motion} special={mood.special} />
      ) : (
        <MeetKers size={size} expression={mood.expression} colour={mood.colour} motion={mood.motion} special={mood.special} />
      )}
    </div>
  )
}

/** How he takes the verdict; the line is on the stage, so he stays quiet. */
function verdictMood(pct: number, trying: number): KersMood {
  if (trying === 0) return { expression: 'bored', colour: 'bored', motion: 'still', special: null }
  if (pct >= 75) return { expression: 'proud', colour: 'proud', motion: 'hop', special: 'happy' }
  if (pct >= 25) return { expression: 'smug', colour: 'smug', motion: 'idle', special: null }
  return { expression: 'dramatic', colour: 'dramatic', motion: 'idle', special: null }
}
