'use client'

import { useCallback, useMemo, useState } from 'react'
import { rowKind } from '@/lib/meet/bossStages'
import { durationFor } from '@/lib/meet/timer'
import { REHEARSE_ROOM } from '@/lib/meet/rehearse'
import { cleanScoreName, learnRounds, nameKey, PODIUM_TOP, publicTop, readingList, readingSlide, sampleParticipants, sampleScores, STANDINGS_TOP, standings, suggestName, type MyScore, type SampleActivity, type Scored } from '@/lib/meet/scoring'
import { slideKind, type Segment } from '@/lib/meeting'
import type { PublicActivity } from '@/lib/meet/activity'
import type { StageScores } from '@/components/meet/Scoreboard'

/**
 * Rehearsal's points (Preview alone, the mock): a fixed sample room plus the
 * phone preview, scored with the real model (lib/meet/scoring.ts). Every
 * activity slide before the one on screen counts as played (sample answers),
 * so a Standings or Podium slide always has something plausible to show;
 * the preview phone scores from what it actually tapped. Nothing is sent.
 */

const PEOPLE = sampleParticipants(REHEARSE_ROOM - 1)
const YOU = 'you'
/** The preview phone's suggested name: the first that no sample person has. */
const YOUR_NAME = (() => {
  const taken = new Set(PEOPLE.map(p => nameKey(p.nickname ?? '')))
  for (let i = 3; ; i += 7) if (!taken.has(nameKey(suggestName(i)))) return suggestName(i)
})()

type Acts = Record<string, PublicActivity>

/** The activities played by slide `idx` (every activity slide before it, and its own once closed), as the model scores them. */
function played(agenda: Segment[], acts: Acts, idx: number, mine: Record<string, Record<string, unknown>[]>, closedNow: string | null): SampleActivity[] {
  const out: SampleActivity[] = []
  agenda.forEach((s, i) => {
    const a = acts[s.id]
    if (!a || slideKind(s, true) !== 'activity') return
    if (i >= idx && a.id !== closedNow) return
    out.push({ id: a.id, kind: rowKind(a.kind), config: a.config, durationMs: durationFor(a.kind, s) * 1000, mine: mine[a.id] ?? null })
  })
  return out
}

/** The activity rows played before slide `idx` and before the podium (after it, nothing counts), in agenda order. */
function roundsBefore(agenda: Segment[], acts: Acts, idx: number) {
  const podium = agenda.map(s => s.slide).lastIndexOf('podium')
  const end = podium >= 0 ? Math.min(podium, idx) : idx
  return agenda.slice(0, end).flatMap(s => {
    const a = acts[s.id]
    return a && slideKind(s, true) === 'activity' ? [{ id: a.id, kind: rowKind(a.kind), config: a.config, prompt: a.prompt, segment_id: s.id }] : []
  })
}

/** A scoreboard slide's sample rows, for the slide editor's preview (no phone). */
export function sampleStage(agenda: Segment[], acts: Acts, idx: number): StageScores {
  const kind = agenda[idx]?.slide
  const lists = played(agenda, acts, idx, {}, null).map(a => sampleScores(a, PEOPLE, YOU))
  const rows = standings(PEOPLE, lists)
  return { on: true, scores: { top: publicTop(rows, kind === 'podium' ? PODIUM_TOP : STANDINGS_TOP), ranked: rows.length } }
}

export function useRehearsalScores(
  on: boolean,
  agenda: Segment[],
  acts: Acts | undefined,
  idx: number,
  activity: PublicActivity | null,
  mine: Record<string, Record<string, unknown>[]>,
) {
  const [me, setMe] = useState({ name: YOUR_NAME, offStage: false })
  const closedNow = activity && activity.status === 'closed' ? activity.id : null
  const kind = agenda[idx]?.slide
  const onBoard = kind === 'standings' || kind === 'podium'

  const result = useMemo(() => {
    if (!on || !acts) return null
    const games = played(agenda, acts, idx, mine, closedNow)
    const lists = new Map<string, Scored[]>(games.map(a => [a.id, sampleScores(a, PEOPLE, YOU)]))
    const rows = standings([...PEOPLE, { id: YOU, nickname: me.name, offStage: me.offStage }], [...lists.values()])
    const you = rows.find(r => r.id === YOU)
    const last = closedNow ? lists.get(closedNow)?.find(s => s.participant === YOU) ?? null : null
    const stage: StageScores = { on: true, scores: onBoard ? { top: publicTop(rows, kind === 'podium' ? PODIUM_TOP : STANDINGS_TOP), ranked: rows.length } : null }
    // On the last slide: the preview phone's reading list, from the rounds before it (the server's board counts only those).
    const reading = readingSlide(agenda, agenda[idx]?.id) ? readingList({ byActivity: new Map([...lists].map(([id, l]) => [id, new Map(l.map(x => [x.participant, x]))])), rounds: learnRounds(roundsBefore(agenda, acts, idx), agenda) }, YOU) : null
    const phone: MyScore = {
      name: me.name,
      offStage: me.offStage,
      last: last && closedNow ? { activityId: closedNow, points: last.points, correct: last.correct, passed: last.badges.includes('passed') } : null,
      rank: onBoard && you ? { rank: you.rank, of: rows.length, points: you.points, passed: you.badges.includes('passed') } : null,
      ...(reading ? { reading } : {}),
    }
    return { stage, phone }
  }, [on, acts, agenda, idx, mine, closedNow, me, onBoard, kind])

  /** The preview phone's name / off-stage, checked as the server would (no other phone can take the name here but the samples). */
  const setScore = useCallback((patch: { name?: unknown; offStage?: unknown }): string | null => {
    if (patch.name !== undefined) {
      const c = cleanScoreName(patch.name)
      if (!c.ok) return c.error
      if (PEOPLE.some(p => nameKey(p.nickname ?? '') === nameKey(c.name))) return 'That name is taken.'
      setMe(m => ({ ...m, name: c.name }))
    }
    if (typeof patch.offStage === 'boolean') setMe(m => ({ ...m, offStage: patch.offStage as boolean }))
    return null
  }, [])

  return { stage: result?.stage ?? null, phone: result?.phone ?? null, setScore }
}
