'use client'

import { meetThemeProps } from '@/lib/meet/theme'
import { useBodyLook } from '@/components/meet/Arcade'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { MeetKers } from '@/components/meet/PixelKers'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Wordmark } from '@/components/ui/Wordmark'
import { OVERLAY_PRIORITY, useOverlaySlot } from '@/components/ui/OverlaySlot'
import { useToast } from '@/hooks/useToast'
import { useAuth } from '@/hooks/useAuth'
import { PhoneActivity } from '@/components/meet/PhoneActivity'
import { ActivityResults } from '@/components/meet/ActivityPanel'
import { SegmentCards, SlideText } from '@/components/meet/SegmentCards'
import { SURVEY_PATH } from '@/components/meet/TopicBody'
import { activityKeyFor, isRealCard, monthTask, sectionsOf, slideKind, type MeetPost, type PresenterNotes, type PublicSegment } from '@/lib/meeting'
import { newerRoom, useMeetingChannel } from '@/components/meet/useMeetingChannel'
import { stageEyebrow, type MeetView, type Mine, type PublicActivity, type RoomState } from '@/lib/meet/activity'
import { clockSkew } from '@/lib/meet/timer'
import { RoomDock } from '@/components/meet/RoomExtras'
import type { Reaction } from '@/lib/meet/reactions'
import { isQuiz } from '@/lib/meet/bossStages'
import { PhoneRank, type StageScores } from '@/components/meet/Scoreboard'
import { ScoreName } from '@/components/meet/ScoreName'
import { readingSlide, type MyScore, type ReadingItem } from '@/lib/meet/scoring'
import { ReadingList, TaskCard } from '@/components/meet/LearnLink'
import { MemeSlide } from '@/components/meet/MemeSlide'

/** Without the live channel. With it, a slow poll still catches anything missed. */
const POLL_MS = 3000
const SLOW_POLL_MS = 30_000

/** What changed in the room that needs this person's own state pulled: the activity, and a rehearsal starting or ending. */
const roomKey = (r: RoomState | null | undefined) => (r?.activity ? `${r.activity.id}:${r.activity.status}` : '') + (r?.rehearsal ? ':r' : '') + (r?.scores ? `:board:${r.segment}` : '')

async function post(body: Record<string, unknown>) {
  const res = await fetch('/api/meet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Could not do that')
  return data
}

/**
 * The room on a phone or laptop (/meet).
 *
 *   not live     Kers asleep: the room opens when the meeting does
 *   joining      members go straight in (one automatic join under their
 *                account); guests type a name first
 *   activity     the open poll, word cloud or Boss Round (PhoneActivity)
 *   a slide      what's on the shared screen now (PhoneSlide), by its kind:
 *                "Watch the screen" and the slide's title between
 *                activities; a content slide's links to tap (news opens its
 *                source, a post its board page); a results slide's results
 *                and your verdict; your rank. An activity opening swaps it
 *                in; closing it swaps the slide back
 *   waiting      "Kers is setting up…": only with no agenda to show
 *
 * The presenter's own phone also shows "Your notes" (the opener and talking
 * points): the server sends them to that one person only (MeetView.notes).
 *
 * The room arrives on `meeting:{cycle_id}` (at most once a second); while the
 * channel is down it's polled every 3 s. Nothing here shows anyone else's
 * name, and the shared screen never shows this person's.
 */
/**
 * Rehearsal's phone preview (PhonePreview) runs the room with no network:
 * `post` answers in place of POST /api/meet, `room` stands in for the
 * broadcast, nothing is polled and no channel is joined.
 */
export interface MeetRoomOffline {
  /** Answers as POST /api/meet would: the joined view, or `{ mine }`, `{ blocked, message }`. */
  post: typeof post
  room?: RoomState | null
  /** Draw it as a phone whatever the window (the write stage's watch view). */
  phone?: boolean
  /** Rehearsal's own score for this phone (points on); undefined: the view's. */
  score?: MyScore | null
}

export function MeetRoom({ initial, offline }: { initial: MeetView; offline?: MeetRoomOffline }) {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const [view, setView] = useState(initial)
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)
  const room = view.room
  const theme = meetThemeProps(room?.look)
  useBodyLook(room?.look)
  // A live rehearsal opens the room only to a phone that holds its code (the server says so in `view.rehearsal`).
  const rehearsal = !room?.live && !!room?.rehearsal && !!view.rehearsal
  const live = !!room?.live || rehearsal
  const joined = !!view.joined
  // Hold the floating slot: no install or push prompt over a poll, the join form or the waiting room.
  useOverlaySlot('meet-room', OVERLAY_PRIORITY.presenter, true)

  // Answers sent, and still on their way. A pull that left before one (or
  // while one is out) has stale answers, so it keeps the ones on screen.
  const writes = useRef(0)
  const pending = useRef(0)
  const doPost = offline?.post ?? post
  const send = useCallback(async (body: Record<string, unknown>) => {
    writes.current++
    pending.current++
    try {
      return await doPost(body)
    } finally {
      pending.current--
    }
  }, [doPost])

  // How far the server's clock is ahead of this one (the room's `at` on each pull), so the countdown matches the screen.
  const skew = useRef(0)
  const initialAt = initial.room?.at
  useEffect(() => {
    skew.current = clockSkew(initialAt, Date.now())
  }, [initialAt])
  const now = useCallback(() => Date.now() + skew.current, [])

  const isOffline = !!offline
  const refresh = useCallback(async () => {
    if (isOffline) return
    const before = writes.current
    try {
      const sent = Date.now()
      const res = await fetch('/api/meet', { cache: 'no-store' })
      if (!res.ok) return
      const next: MeetView = await res.json()
      // The server read the room somewhere in the round trip: assume halfway.
      if (next.room?.at) skew.current = clockSkew(next.room.at, (sent + Date.now()) / 2)
      const stale = before !== writes.current || pending.current > 0
      // A broadcast may have brought a newer room than this pull.
      setView(v => ({ ...next, room: next.room && v.room ? newerRoom(v.room, next.room) : next.room, mine: stale ? v.mine : next.mine }))
    } catch {
      /* offline for a moment */
    }
  }, [isOffline])

  // A new activity (or one reopened) needs this person's answers to it: pull once.
  const shownKey = useRef(roomKey(room))
  const agendaRef = useRef(view.agenda)
  useEffect(() => { agendaRef.current = view.agenda })
  const onRoom = useCallback(
    (next: RoomState) => {
      // On the last slide: this phone’s own reading list (only ever in its own view).
      const reading = !!next.scoring && readingSlide(agendaRef.current, next.segment)
      const key = roomKey(next) + (reading ? `:read:${next.segment}` : '')
      setView(v => ({ ...v, room: newerRoom(v.room, next) }))
      if (key !== shownKey.current) {
        shownKey.current = key
        // Closed too: the results mark this person's own vote ("you picked").
        // A Standings or Podium slide: this phone's own rank.
        if (next.activity || !next.live || next.scores || reading) refresh()
      }
    },
    [refresh],
  )
  const { connected } = useMeetingChannel(isOffline ? null : view.cycleId, onRoom)

  // Offline: the room handed in plays the broadcast.
  const offlineRoom = offline?.room
  useEffect(() => {
    if (offlineRoom) onRoom(offlineRoom)
  }, [offlineRoom, onRoom])

  // Warm the API on load (the function, the session check): the first vote then isn't the one paying for a cold start.
  useEffect(() => {
    if (isOffline) return
    const id = setTimeout(refresh, 0)
    return () => clearTimeout(id)
  }, [isOffline, refresh])

  useEffect(() => {
    if (isOffline) return
    const tick = () => { if (!document.hidden) refresh() }
    const id = setInterval(tick, connected ? SLOW_POLL_MS : POLL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [connected, refresh, isOffline])

  const join = useCallback(
    async (name?: string) => {
      setJoining(true)
      setJoinError(null)
      try {
        setView(await doPost({ action: 'join', name }))
      } catch (err) {
        setJoinError(err instanceof Error ? err.message : 'Could not join')
      } finally {
        setJoining(false)
      }
    },
    [doPost],
  )

  // Members go straight in: one automatic join, under their account.
  const autoJoined = useRef(false)
  useEffect(() => {
    if (!live || joined || !view.member || autoJoined.current) return
    autoJoined.current = true
    const id = setTimeout(() => join(), 0)
    return () => clearTimeout(id)
  }, [live, joined, view.member, join])

  const setMine = useCallback((mine: Mine) => setView(v => ({ ...v, mine })), [])

  // Points (lib/meet/scoring.ts): the name step once per meeting, between activities, and "Keep me off the stage".
  const score = offline && offline.score !== undefined ? offline.score : view.score
  const scoring = !!room?.scoring && !!score
  const namedKey = `gb-meet-named:${view.cycleId ?? ''}`
  const [named, setNamed] = useState(false)
  // Kept per device (rehearsal's preview: per tab, so it can be tried again).
  const namedStore = useCallback(() => (isOffline ? sessionStorage : localStorage), [isOffline])
  useEffect(() => {
    const id = setTimeout(() => {
      try { setNamed(namedStore().getItem(namedKey) === '1') } catch {}
    }, 0)
    return () => clearTimeout(id)
  }, [namedStore, namedKey])
  const [scoreBusy, setScoreBusy] = useState(false)
  const saveScore = useCallback(
    async (patch: { name?: string; offStage?: boolean }): Promise<string | null> => {
      setScoreBusy(true)
      try {
        const r = await send({ action: 'score', ...patch })
        if (r && 'score' in r) setView(v => ({ ...v, score: r.score }))
        return null
      } catch (err) {
        return err instanceof Error ? err.message : 'Could not save that'
      } finally {
        setScoreBusy(false)
      }
    },
    [send],
  )
  const keepName = useCallback(
    async (next: string) => {
      const error = next === score?.name ? null : await saveScore({ name: next })
      if (error) return error
      setNamed(true)
      try { namedStore().setItem(namedKey, '1') } catch {}
      return null
    },
    [saveScore, score?.name, namedStore, namedKey],
  )
  const offStage = useCallback((on: boolean) => {
    setView(v => (v.score ? { ...v, score: { ...v.score, offStage: on } } : v))
    saveScore({ offStage: on }).then(e => { if (e) toast(e, 'error') })
  }, [saveScore, toast])
  const stageScores: StageScores = { on: !!room?.scoring, scores: room?.scores ?? null }
  // The reading list stays on this phone after the meeting ends (the room shuts, the links are still worth a tap).
  const reading = scoring ? score?.reading ?? null : null
  const [keptReading, setKeptReading] = useState<ReadingItem[] | null>(null)
  if (reading && reading !== keptReading) setKeptReading(reading)

  // The extras (migration 051): reactions are fire-and-forget; a question shows once the room says so.
  const react = useCallback((reaction: Reaction) => { send({ action: 'react', reaction }).catch(() => {}) }, [send])
  const ask = useCallback(
    async (text: string): Promise<string | null> => {
      try {
        const r = await send({ action: 'ask', text })
        if (r?.blocked) return String(r.message ?? 'Kers didn’t like that one')
        refresh()
        return null
      } catch (err) {
        return err instanceof Error ? err.message : 'Could not send that'
      }
    },
    [send, refresh],
  )
  const vote = useCallback(
    async (id: string, on: boolean) => {
      setView(v => ({ ...v, voted: on ? [...(v.voted ?? []).filter(x => x !== id), id] : (v.voted ?? []).filter(x => x !== id) }))
      try {
        const r = await send({ action: 'vote', question_id: id, on })
        if (Array.isArray(r?.voted)) setView(v => ({ ...v, voted: r.voted }))
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not vote', 'error')
        refresh()
      }
    },
    [send, toast, refresh],
  )
  const extras = live && joined && view.ready && room && room.extrasReady !== false && Array.isArray(room.questions)
  // The name card stays off the standings and the podium (their own switch is there) and off everything after the podium.
  const pastStage = stageReached(view.agenda, room?.segment)
  // The month's task: pinned from its own slide on (never over an open activity); on the goodbye, for everyone.
  const task = live ? (joined && room?.activity?.status !== 'open' ? monthTask(view.agenda, room?.segment) : null) : view.ended ? view.task ?? null : null

  let body: React.ReactNode
  if (!live && view.ended) {
    // The meeting ended today: a goodbye, the month's task, and this phone's reading list under it.
    body = (
      <Notice kers="idle" title={MEETING_ENDED.title} text={MEETING_ENDED.text}>
        {task && <TaskCard task={task} className="mt-8" />}
        {keptReading ? <ReadingList items={keptReading} className={task ? 'mt-8' : 'mt-10'} /> : <Link href="/board" className="mt-6 inline-block text-[16px] text-ink underline underline-offset-2">Back to the board</Link>}
      </Notice>
    )
  } else if (!live) {
    body = (
      <Notice kers="sleepy" title="No meeting right now" text={isAdmin ? 'People join here on their phones. The room opens when you start the meeting on the presenter screen.' : 'When the guild meets, the room opens here.'}>
        {isAdmin ? (
          <div className="mt-6 flex justify-center gap-2">
            <Link href="/meet/present?rehearse=1" className="press hit-area relative inline-flex h-8 items-center rounded-full bg-kinu/70 px-4 text-[16px] font-medium text-ink-soft hover:bg-kinu hover:text-ink">Preview alone</Link>
            <Link href="/meet/present" className="press hit-area relative inline-flex h-8 items-center rounded-full bg-ink px-4 text-[16px] font-medium text-parchment hover:bg-ink/85">Presenter screen</Link>
          </div>
        ) : (
          <Link href="/board" className="mt-6 inline-block text-[16px] text-ink underline underline-offset-2">Back to the board</Link>
        )}
        {keptReading && <ReadingList items={keptReading} className="mt-10" />}
      </Notice>
    )
  } else if (!view.ready) {
    body = <Notice kers="sleepy" title="The room isn’t set up yet" text="Watch the shared screen for now. (An admin needs to apply migration 046.)" />
  } else if (!joined) {
    body = view.member ? (
      <Notice kers="excited" title={joining ? `Joining as @${view.member}…` : `Join as @${view.member}`} text="Vote and answer from here. The screen never shows who answered.">
        {!joining && (
          <Button className="mt-6" onClick={() => join()}>Join the room</Button>
        )}
        {joinError && <p role="alert" className="mt-3 text-[16px] text-vermillion-text">{joinError}</p>}
      </Notice>
    ) : (
      <GuestJoin busy={joining} error={joinError} onJoin={join} />
    )
  } else {
    const segIdx = view.agenda?.findIndex(s => s.id === room?.segment) ?? -1
    const seg = segIdx >= 0 ? view.agenda![segIdx] : null
    const notes = seg ? view.notes?.[seg.id] ?? null : null
    if (room?.activity?.status === 'open') {
      body = (
        <div key={`act-${room.activity.id}`} className="gb-swap-in">
          <PhoneActivity key={room.activity.id} activity={room.activity} mine={view.mine?.activityId === room.activity.id ? view.mine : null} onMine={setMine} post={send} toast={toast} now={now} onExpire={isOffline ? undefined : refresh} phone={offline?.phone} participants={room.participants} eyebrow={stageEyebrow(room.activity.kind, view.agenda?.find(s => s.id === room.activity!.segmentId)?.title, room.activity.prompt)} />
          {notes && <YourNotes notes={notes} />}
        </div>
      )
    } else if (seg) {
      // This slide's activity (an activity slide's own, a results slide's `of`), closed or not yet open.
      const key = activityKeyFor(view.agenda!, seg.id)
      const mineAct = room?.activity && room.activity.segmentId === key ? room.activity : null
      body = (
        <div key={`seg-${seg.id}:${mineAct?.status ?? ''}`} className="gb-swap-in">
          <PhoneSlide seg={seg} agenda={view.agenda!} index={segIdx} posts={view.posts ?? {}} notes={notes} activity={mineAct} mine={pickOf(view.mine, mineAct)} mineValue={mineAct && view.mine?.activityId === mineAct.id ? view.mine.values[0] ?? null : null} score={scoring ? score : null} stageScores={stageScores} onOffStage={scoring ? offStage : undefined} scoreBusy={scoreBusy} />
        </div>
      )
    } else if (!room?.warm) {
      body = <Notice kers="thinking" title="Kers is setting up…" text={people(room?.participants ?? 0)} />
    } else {
      const verdict = (room?.activity?.kind === 'boss' || isQuiz(room?.activity?.kind)) && room?.activity?.status === 'closed'
      body = <Notice kers="watching" title="Watch the screen" text={verdict ? 'The answer is up there.' : ''} />
    }
  }

  return (
    <div data-meet-theme={theme['data-meet-theme']} className={`${theme.className} @container flex min-h-dvh flex-col bg-parchment text-ink`}>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        <Link href="/" aria-label="GuildBoard by SkillRev, home" className="press">
          <Wordmark />
        </Link>
        {live && room && (
          <p className="ml-auto flex items-center gap-2 text-[14px] text-ink-muted">
            <span aria-hidden className="size-2 rounded-full bg-matcha" />
            <span><span className="tabular-nums text-ink">{room.participants}</span> joined</span>
          </p>
        )}
      </header>
      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col px-4 py-8 @3xl:max-w-[1100px] @3xl:px-10 @3xl:py-12">
        {/* One quiet line: the meeting, a rehearsal, the Boss Round stage that's open. */}
        {view.label && live && (
          <p className="truncate text-[14px] text-ink-muted">
            {[`${view.label} guild meeting`, rehearsal ? 'rehearsal, nothing is kept' : '', room?.activity?.status === 'open' ? STAGE_LINE[room.activity.kind] ?? '' : ''].filter(Boolean).join(' · ')}
          </p>
        )}
        {/* The question the presenter spotlit: everyone sees which one is being answered. */}
        {joined && room?.shownQuestion && (
          <section aria-label="Question on screen" className="gb-swap-in mt-4 rounded-(--radius-card) border border-border bg-paper px-4 py-3">
            <p className="text-[14px] text-ink-muted">On screen now</p>
            <p className="mt-1 text-[16px] font-medium leading-snug text-ink text-pretty">{room.shownQuestion.text}</p>
          </section>
        )}
        {live && task && <TaskCard task={task} className="gb-swap-in mt-4" />}
        <div className="flex flex-1 flex-col">{body}</div>
        {/* Between activities, under what's on screen, never over it: the name card until it's confirmed, then one line. */}
        {live && joined && scoring && score && room?.activity?.status !== 'open' && !pastStage && (
          <ScoreName key={score.name ?? ''} name={score.name} offStage={score.offStage} confirmed={named} onSave={keepName} onOffStage={offStage} />
        )}
      </main>
      {/* One slim row at the foot: the page scrolls above it, never under it. */}
      {extras && <RoomDock onReact={react} questions={room!.questions ?? []} voted={view.voted ?? []} shownId={room!.shownQuestion?.id ?? null} onAsk={ask} onVote={vote} />}
    </div>
  )
}

/** The phone's goodbye when the meeting ended today (one place, for the copy). */
const MEETING_ENDED = { title: 'That’s a wrap', text: 'Thanks for coming. See you next month.' }

/** Whether `segment` is a Standings or Podium slide, or comes after the podium. */
function stageReached(agenda: PublicSegment[] | undefined, segment: string | null | undefined): boolean {
  if (!agenda || !segment) return false
  const at = agenda.findIndex(s => s.id === segment)
  if (at < 0) return false
  const kind = slideKind(agenda[at], false)
  if (kind === 'standings' || kind === 'podium') return true
  const podium = agenda.findIndex(s => slideKind(s, false) === 'podium')
  return podium >= 0 && at > podium
}

/** A Boss Round stage's name, on the phone's one header line while it's open. */
const STAGE_LINE: Partial<Record<string, string>> = { fill: 'Fill the blank', boss: 'Boss Round' }

/**
 * The slide on the shared screen, on the phone, by its kind. Real cards are
 * tappable (a source, a board post, in a new tab); the next section is a
 * line at the bottom so nobody wonders what's coming.
 */
function PhoneSlide({
  seg,
  agenda,
  index,
  posts,
  notes,
  activity,
  mine,
  mineValue,
  score,
  stageScores,
  onOffStage,
  scoreBusy,
}: {
  seg: PublicSegment
  agenda: PublicSegment[]
  index: number
  posts: Record<string, MeetPost>
  notes: PresenterNotes[string] | null
  activity: PublicActivity | null
  mine: number | null
  mineValue: Record<string, unknown> | null
  score: MyScore | null | undefined
  stageScores: StageScores
  onOffStage?: (on: boolean) => void
  scoreBusy: boolean
}) {
  const kind = slideKind(seg, !!activity)
  const sections = sectionsOf(agenda)
  const here = sections.findIndex(x => index >= x.start && index < x.start + x.slides)
  const last = index === agenda.length - 1
  const real = seg.cards.filter(isRealCard)
  // The slide's guiding questions ("Look up: …"): under its cards, to look up from here.
  const questions = seg.cards.filter(c => c.kind === 'note')
  const eyebrow = (text: string) => (
    <p className="flex items-center gap-2 text-[14px] text-ink-muted">
      <span aria-hidden className="size-2 rounded-full bg-matcha" />
      {text}
    </p>
  )
  let main: React.ReactNode
  if (kind === 'standings' || kind === 'podium') {
    main = <PhoneRank final={kind === 'podium'} title={seg.title} data={stageScores} score={score} onOffStage={onOffStage} busy={scoreBusy} />
  } else if (score?.reading && kind !== 'activity' && kind !== 'results') {
    // After the podium: this phone's own reading list (the screen has the meme; nothing to watch for).
    main = (
      <div className="pt-5">
        <ReadingList items={score.reading} heading="h1" />
        {kind === 'text' && last && (
          <a href={SURVEY_PATH} target="_blank" rel="noopener noreferrer" className="press mt-6 inline-flex h-11 items-center rounded-full bg-ink px-5 text-[16px] font-medium text-parchment hover:bg-ink/85">
            Take the 2-minute survey
          </a>
        )}
      </div>
    )
  } else if (kind === 'meme' && (seg.meme?.src || seg.meme?.panels?.length)) {
    // A meme with something to see: the same picture as the screen (a diagram to follow, a GIF to laugh at),
    // or Kers' own panels (when he hosts and teaches, phones follow along).
    main = (
      <div className="pt-5">
        <MemeSlide meme={seg.meme} size="phone" />
      </div>
    )
  } else if (kind === 'title' || kind === 'meme' || (kind === 'text' && !last)) {
    // Between activities: nothing to do but look up. The slide's title says where we are.
    main = <WatchScreen title={seg.title || (kind === 'meme' ? '' : sections[here]?.title ?? '')} />
  } else if (kind === 'text') {
    // The last slide: the survey, one tap.
    main = (
      <WatchScreen title={seg.title}>
        <a href={SURVEY_PATH} target="_blank" rel="noopener noreferrer" className="press mt-6 inline-flex h-11 items-center rounded-full bg-ink px-5 text-[16px] font-medium text-parchment hover:bg-ink/85">
          Take the 2-minute survey
        </a>
      </WatchScreen>
    )
  } else if (kind === 'activity' || kind === 'results') {
    // One headline (the question), then the one thing: the results, or a line that it opens soon.
    main = (
      <div className="pt-5">
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink text-balance @3xl:text-[36px]">{activity?.prompt || (kind === 'results' ? seg.cue || seg.title : seg.title)}</h1>
        {activity && activity.status !== 'ready' ? (
          <div className="mt-4"><ActivityResults activity={activity} mine={mine} mineValue={mineValue} score={score?.last?.activityId === activity.id ? score.last : null} /></div>
        ) : (
          <p className="mt-3 text-[16px] text-ink-muted">Opens in a moment. Watch the screen.</p>
        )}
      </div>
    )
  } else {
    // A content slide: watch the screen; its links (Radar news, board posts) are here to tap.
    main = real.length > 0 || questions.length > 0 ? (
      <div className="pt-5">
        {eyebrow('On screen')}
        <h1 className="mt-2 text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink text-balance @3xl:text-[36px]">{seg.title || 'Watch the screen'}</h1>
        {real.length > 0 && <SegmentCards cards={real} posts={posts} size="phone" className="mt-4" />}
        {questions.length > 0 && <SlideText cards={questions} size="phone" className="mt-5" />}
      </div>
    ) : (
      <WatchScreen title={seg.title} />
    )
  }
  return (
    <section aria-label={`Now: ${seg.title || 'on screen'}`}>
      {/* The presenter's own phone: their notes first, it's what they glance at. */}
      {notes && <YourNotes notes={notes} />}
      {main}
    </section>
  )
}

/** The presenter's own phone only: what to say and raise (never on the shared screen). */
function YourNotes({ notes }: { notes: PresenterNotes[string] }) {
  if (!notes.opener && !notes.points.length) return null
  return (
    <aside aria-label="Your notes" className="mt-4 rounded-(--radius-card) border border-dashed border-border-strong bg-sumi/60 px-4 py-4">
      <p className="text-[14px] text-ink-muted">Your notes · only you</p>
      {notes.opener && <p className="mt-2 text-[16px] leading-relaxed text-ink"><span className="font-medium">Say: </span>{notes.opener}</p>}
      {notes.points.length > 0 && (
        <ul className="mt-2 space-y-2">
          {notes.points.map((p, i) => (
            <li key={i} className="flex gap-3 text-[16px] leading-relaxed text-ink-soft">
              <span aria-hidden className="mt-3 size-1 shrink-0 rounded-full bg-ink-muted" />
              {p}
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}

/** Between activities: "Watch the screen", and the slide's title, quietly. */
function WatchScreen({ title, children }: { title?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center pt-12 text-center">
      <MeetKers size={80} colour="meeting" expression="nosy" motion="idle" />
      <p className="mt-5 text-[22px] font-semibold tracking-[-0.02em] text-ink">Watch the screen</p>
      {title && <p className="mt-2 max-w-[30ch] text-[16px] leading-snug text-ink-muted text-balance">{title}</p>}
      {children}
    </div>
  )
}

/** This person's poll vote on `activity`, for "you picked" on its results. */
function pickOf(mine: Mine | null | undefined, activity: PublicActivity | null): number | null {
  if (!activity || (activity.kind !== 'poll' && activity.kind !== 'predict') || mine?.activityId !== activity.id) return null
  const o = mine.values[0]?.option
  return typeof o === 'number' ? o : null
}

function people(n: number) {
  return n === 1 ? 'Just you in the room so far.' : `${n} people in the room.`
}

type KersLook = 'sleepy' | 'excited' | 'thinking' | 'watching' | 'idle'

function Notice({ kers, title, text, children }: { kers: KersLook; title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="m-auto flex flex-col items-center py-10 text-center" aria-live="polite">
      <MeetKers
        size={112}
        colour="meeting"
        expression={kers === 'sleepy' ? 'sleepy' : kers === 'watching' ? 'nosy' : kers === 'idle' ? 'smug' : 'excited'}
        state={kers === 'thinking' ? 'thinking' : null}
        motion={kers === 'sleepy' ? 'still' : 'idle'}
      />
      <p className="mt-6 text-[22px] font-semibold tracking-[-0.02em] text-ink">{title}</p>
      {text && <p className="mt-2 max-w-[32ch] text-[16px] text-ink-muted">{text}</p>}
      {children}
    </div>
  )
}

function GuestJoin({ busy, error, onJoin }: { busy: boolean; error: string | null; onJoin: (name: string) => void }) {
  const [name, setName] = useState('')
  return (
    <form
      className="m-auto flex w-full flex-col items-center py-10 text-center"
      onSubmit={e => {
        e.preventDefault()
        if (name.trim()) onJoin(name.trim())
      }}
    >
      <MeetKers size={96} colour="meeting" expression="excited" />
      <p className="mt-6 text-[22px] font-semibold tracking-[-0.02em] text-ink">Join the room</p>
      <p className="mt-2 max-w-[32ch] text-[16px] text-ink-muted">What should Kers call you? The screen never shows who answered.</p>
      <label htmlFor="meet-name" className="sr-only">Your name</label>
      <div className="mt-6 flex w-full gap-2">
        <Input
          id="meet-name"
          value={name}
          onChange={e => setName(e.target.value)}
          maxLength={40}
          autoComplete="given-name"
          placeholder="Your name"
          className="h-8 min-w-0 flex-1 pointer-coarse:h-11"
        />
        <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Joining…' : 'Join'}</Button>
      </div>
      {error && <p role="alert" className="mt-3 text-[16px] text-vermillion-text">{error}</p>}
      <Link href="/login" className="mt-6 text-[16px] text-ink-muted underline underline-offset-2 hover:text-ink">Have an account? Sign in</Link>
    </form>
  )
}
