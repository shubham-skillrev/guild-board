import 'server-only'
import { randomInt } from 'node:crypto'
import type { createAdminClient } from '@/lib/supabase/admin'
import type { Segment } from '@/lib/meeting'
import type { ActivityRow } from '@/lib/meet/activity'
import {
  boardFrom,
  boardSlide,
  cleanScoreName,
  missing052,
  PODIUM_TOP,
  publicTop,
  readingList,
  readingSlide,
  scoringOn,
  STANDINGS_TOP,
  suggestName,
  type Board,
  type MyScore,
  type Participant,
  type RoomScores,
  type StoredResponse,
} from '@/lib/meet/scoring'

/**
 * The scoreboard on the server (lib/meet/scoring.ts, migration 052): worked
 * out when read, never stored. Only closed activities count, graded against
 * each row's own config from what was tapped. For ~30 people that's three
 * reads (activities, participants, responses), kept for a few seconds per
 * meeting so a room of phones refreshing at once costs one computation per
 * server instance.
 *
 * Before 052 (no meetings.scoring, no score_name) everything here says
 * "off" and nothing breaks.
 */

type Admin = ReturnType<typeof createAdminClient>

export { boardSlide, missing052, scoringOn }
export type { Board }

const TTL_MS = 3000
const cache = new Map<string, { at: number; board: Board }>()

/** Every response to these activities: paged, since PostgREST caps a read at 1000 rows. */
async function allResponses(admin: Admin, ids: string[]): Promise<StoredResponse[]> {
  const out: StoredResponse[] = []
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await admin.from('meeting_responses').select('id, activity_id, participant_id, slot, value, created_at').in('activity_id', ids).order('id').range(from, from + 999)
    if (error) throw error
    out.push(...((data ?? []) as StoredResponse[]))
    if (!data || data.length < 1000) break
  }
  return out
}

/** The meeting's scoreboard now (cached TTL_MS; `fresh` skips the cache), or null before migration 052. */
export async function readBoard(admin: Admin, cycleId: string, agenda: unknown, fresh = false): Promise<Board | null> {
  const hit = cache.get(cycleId)
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.board
  const [people, acts] = await Promise.all([
    admin.from('meeting_participants').select('id, score_name, off_stage').eq('cycle_id', cycleId),
    admin.from('meeting_activities').select('*').eq('cycle_id', cycleId).eq('status', 'closed'),
  ])
  if (people.error || acts.error) {
    if (!missing052(people.error ?? acts.error)) console.warn('readBoard failed', (people.error ?? acts.error)?.message)
    return null
  }
  const closed = ((acts.data ?? []) as ActivityRow[]).filter(a => !!a.opened_at)
  let responses: StoredResponse[] = []
  try {
    responses = closed.length ? await allResponses(admin, closed.map(a => a.id)) : []
  } catch (err) {
    console.warn('readBoard responses failed', err)
    return null
  }
  const participants: Participant[] = (people.data ?? []).map(p => ({ id: p.id as string, nickname: (p.score_name as string | null) ?? null, offStage: p.off_stage === true }))
  const board = boardFrom(closed, participants, responses, Array.isArray(agenda) ? (agenda as Segment[]) : [])
  cache.set(cycleId, { at: Date.now(), board })
  return board
}

/** The standings or podium slide's public rows (names and totals only). */
export function roomScores(board: Board, slide: 'standings' | 'podium'): RoomScores {
  return { top: publicTop(board.rows, slide === 'podium' ? PODIUM_TOP : STANDINGS_TOP), ranked: board.rows.length }
}

/**
 * This phone's own score: its name and off-stage switch (a name assigned on
 * the first read that finds none), the shown activity's points once it has
 * closed, on a scoreboard slide its rank, and on the last slide its reading
 * list (the scored rounds it missed that have a learn link). All of it only
 * ever sent to this phone. Null before 052.
 */
export async function myScore(
  admin: Admin,
  cycleId: string,
  participantId: string,
  agenda: unknown,
  shown: { id: string; status: string } | null,
  onBoard: boolean,
  segment: string | null = null,
): Promise<MyScore | null> {
  const { data, error } = await admin.from('meeting_participants').select('score_name, off_stage').eq('id', participantId).maybeSingle()
  if (error || !data) {
    if (error && !missing052(error)) console.warn('myScore failed', error.message)
    return null
  }
  const name = (data.score_name as string | null) ?? (await assignName(admin, cycleId, participantId))
  const out: MyScore = { name, offStage: data.off_stage === true }
  const closed = shown?.status === 'closed'
  const reading = readingSlide(agenda, segment)
  if (!closed && !onBoard && !reading) return out
  const board = await readBoard(admin, cycleId, agenda)
  if (!board) return out
  if (closed && shown) {
    const s = board.byActivity.get(shown.id)?.get(participantId)
    // Not in the board yet (closed a moment ago, the cache is older): read it fresh, once.
    const fresh = !board.byActivity.has(shown.id) ? await readBoard(admin, cycleId, agenda, true) : null
    const mine = fresh ? fresh.byActivity.get(shown.id)?.get(participantId) : s
    out.last = mine ? { activityId: shown.id, points: mine.points, correct: mine.correct, passed: mine.badges.includes('passed') } : null
  }
  if (onBoard) {
    const row = board.rows.find(r => r.id === participantId)
    out.rank = row ? { rank: row.rank, of: board.rows.length, points: row.points, passed: row.badges.includes('passed') } : null
  }
  if (reading) out.reading = readingList(board, participantId)
  return out
}

/** A free adjective-animal name, stored for this participant (a few tries past a clash). Null if none stuck. */
async function assignName(admin: Admin, cycleId: string, participantId: string): Promise<string | null> {
  for (let i = 0; i < 6; i++) {
    const name = suggestName(randomInt(i < 4 ? 900 : 9000))
    const { data, error } = await admin.from('meeting_participants').update({ score_name: name }).eq('id', participantId).eq('cycle_id', cycleId).is('score_name', null).select('score_name').maybeSingle()
    if (!error) {
      if (data?.score_name) return data.score_name as string
      // Another tab named them first.
      const { data: now } = await admin.from('meeting_participants').select('score_name').eq('id', participantId).maybeSingle()
      return (now?.score_name as string | null) ?? null
    }
    if (error.code !== '23505') {
      if (!missing052(error)) console.warn('assignName failed', error.message)
      return null
    }
  }
  return null
}

export type ScorePrefsResult = { ok: true } | { ok: false; status: number; error: string }

/** A phone sets its scoreboard name and/or "Keep me off the stage". */
export async function setScorePrefs(admin: Admin, cycleId: string, participantId: string, body: { name?: unknown; offStage?: unknown }): Promise<ScorePrefsResult> {
  const patch: Record<string, unknown> = {}
  if (body.name !== undefined) {
    const c = cleanScoreName(body.name)
    if (!c.ok) return { ok: false, status: 400, error: c.error }
    patch.score_name = c.name
  }
  if (typeof body.offStage === 'boolean') patch.off_stage = body.offStage
  if (!Object.keys(patch).length) return { ok: false, status: 400, error: 'Nothing to change.' }
  const { error } = await admin.from('meeting_participants').update(patch).eq('id', participantId).eq('cycle_id', cycleId)
  if (error?.code === '23505') return { ok: false, status: 409, error: 'That name is taken.' }
  if (error) return { ok: false, status: missing052(error) ? 503 : 500, error: missing052(error) ? 'XP isn’t set up yet.' : 'Could not save that. Try again.' }
  cache.delete(cycleId)
  return { ok: true }
}
