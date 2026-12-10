'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CaretLeft, CaretRight } from '@phosphor-icons/react/dist/ssr'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { Wordmark } from '@/components/ui/Wordmark'
import { cn } from '@/lib/utils/cn'
import { lookOf, meetThemeProps, withLook, type MeetTheme } from '@/lib/meet/theme'
import { OVERLAY_PRIORITY, useOverlaySlot } from '@/components/ui/OverlaySlot'
import { segmentActivity } from '@/components/meet/ActivityPanel'
import { AgendaProgress } from '@/components/meet/AgendaProgress'
import { SlideBody, TitleStage } from '@/components/meet/SlideBody'
import { SlideEditor } from '@/components/meet/SlideEditor'
import { PresenterKers, useKersLine } from '@/components/meet/PresenterKers'
import { bossPhase } from '@/lib/meet/boss'
import { REHEARSE_ROOM, rehearseActivity, withAnswer, type RehearsedLocal } from '@/lib/meet/rehearse'
import { closesAtFor, durationFor, expired, extendClosesAt } from '@/lib/meet/timer'
import { gotoPlan, resultsAfter } from '@/lib/meet/slides'
import { buildSteps, clampStep, stepBack, stepNext, storedStep, withBuild } from '@/lib/meet/builds'
import { rehearsalActivities } from '@/lib/meet/agendaEdit'
import { rehearsalLeft, rehearsalOn, rehearsalPath } from '@/lib/meet/liveRehearsal'
import { PhonePreview } from '@/components/meet/PhonePreview'
import { useRehearsalScores } from '@/components/meet/useRehearsalScores'
import type { StageScores } from '@/components/meet/Scoreboard'
import { ReportButton } from '@/components/meet/ReportButton'
import { hideWord, unhideWord, withoutHidden, type PublicActivity } from '@/lib/meet/activity'
import { PresenterRemote, RemoteWaiting } from '@/components/meet/PresenterRemote'
import { JoinSheet, PresenterMenu, RemoteSheet, ShortcutsSheet, type MenuItem } from '@/components/meet/PresenterChrome'
import { PresenterTour, useTourSeen, type TourStepId } from '@/components/meet/PresenterTour'
import { prepFromDraft, withPrep, type NotesDraft } from '@/lib/meet/notesEdit'
import { QuestionQueue, ReactionStream } from '@/components/meet/RoomExtras'
import { QuestionPopStack, QuestionSpotlight, useQuestionPops } from '@/components/meet/QuestionPops'
import type { Moderation } from '@/components/meet/ActivityPanel'
import { REMOTE_QUERY } from '@/lib/meet/clicker'
import { answersLanded, clockRanOut, momentFor, MOMENT_MS, type Moment, type MomentSnap } from '@/lib/meet/moments'
import { JoinTicker, MomentFlash, useBodyLook } from '@/components/meet/Arcade'
import { useChiptune } from '@/components/meet/chiptune'
import { sampleParticipants } from '@/lib/meet/scoring'
import { openCount, SAMPLE_QUESTIONS, sortQueue, type PublicQuestion } from '@/lib/meet/questions'
import { noReactions, type Reaction, type ReactionTotals } from '@/lib/meet/reactions'
import { useMeetingLive, useSecond, useStartLock } from '@/components/meet/useMeetingLive'
import { activityKeyFor, earlyStartWarning, meetingDone, meetingLive, presenterNotes, publicSegments, sectionsOf, slideKind, type MeetingState, type MeetPost, type Segment } from '@/lib/meeting'

/** Where the screen is when migration 045 isn't applied (or in rehearsal): this browser only. */
const localKey = (cycleId: string, rehearsing: boolean) => `${rehearsing ? 'gb-meet-rehearse' : 'gb-meet'}:${cycleId}`
type LocalPos = { segment: string; at: string }

function readLocal(key: string): LocalPos | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

/** Whether the presenter's notes show in rehearsal (P toggles; kept per browser). Never on the live screen. */
const NOTES_KEY = 'gb-meet-notes'

/** Whether this screen is a phone (lib/meet/clicker.ts REMOTE_QUERY): the presenter gets the remote here. */
function useRemote(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(REMOTE_QUERY)
    const read = () => setOn(mq.matches)
    const first = setTimeout(read, 0)
    mq.addEventListener('change', read)
    return () => {
      clearTimeout(first)
      mq.removeEventListener('change', read)
    }
  }, [])
  return on
}

/** Rehearsal's cloud without the words its presenter hid (live, the server's aggregate drops them). */
function hiddenOut(a: PublicActivity, hidden: Record<string, string[]>): PublicActivity {
  return a.words && hidden[a.id]?.length ? { ...a, words: withoutHidden(a.words, hidden[a.id]) } : a
}

/** An activity's state in rehearsal (its countdown too): local only, never sent. */
type RehearsedState = Record<string, RehearsedLocal>

/**
 * The presenter screen (/meet/present), shared full screen on the call:
 * GuildBoard on a big screen. The board's language (the serif title, the
 * mono eyebrows, cards and poll rows, Kers' chat bubble), with only what the
 * room needs to see. The meeting goes at the presenter's pace; only an open
 * activity has a clock, its countdown ring (lib/meet/timer.ts), and when it
 * runs out the server closes it and the screen moves on to its results.
 *
 *   header   the wordmark, the month, who's in the room (anonymous avatar
 *            seeds, never names) and one Menu (PresenterChrome.tsx): the
 *            questions, notes, phone remote, full screen, shortcuts, the
 *            tour, End. "Take over" for another admin
 *   stage    one slide (docs/06-meeting-mode.md, "Slides"), laid out by its
 *            kind and sized to the screen's height, so it never scrolls: a
 *            title ("Next up", Kers bouncing), content (the board's posts
 *            and Radar news as cards, summary as plain text), an activity
 *            (ActivityHero: the question, the clock and the one saffron
 *            "Close voting" in its corner, the room's slim answer line at
 *            its foot), its results (ResultsHero, big), a single big line,
 *            or a meme
 *   notes    never on the live screen: the talking points go to the
 *            presenter's own phone (/meet). In rehearsal only, they float
 *            over the stage's corner (P hides); the phone preview is the
 *            presenter's
 *   questions a new one pops up bottom left (QuestionPops.tsx): Spotlight
 *            (S) pulls it big into the middle for everyone, Dismiss (X)
 *            leaves it in the queue; ignored, it tucks into the menu
 *   footer   a thin line per section with a dot per slide, no text;
 *            subtle Back / Next either side, and Kers, small, at the end
 *
 * Only the presenter moves it (← → or PageUp/PageDown for a clicker, the
 * arrows, the dots); everyone else follows (the meeting channel, polling
 * as the fallback). → never dead-ends: on an open activity it closes it and
 * moves on (lib/meet/slides.ts navBlocked). A content slide builds: its
 * cards and questions arrive one press at a time (lib/meet/builds.ts), ←
 * takes one back, and the step is kept with the place. Keys: `?` lists them.
 * The place lives on the server, so a refresh resumes it. On a phone the presenter
 * gets the remote instead (PresenterRemote: notes, Next / Back, new
 * questions to spotlight or dismiss); reactions float up from the
 * corner. The first time a browser presents, a short tour (PresenterTour)
 * points at all of this.
 *
 * Rehearsal (`rehearsal` set, /meet/present?rehearse=1): the same screen on
 * the real agenda and prep, the day before. Nothing is live and nothing is
 * written: the place is kept in this browser, arriving on an activity slide
 * "opens" it with sample answers (lib/meet/rehearse.ts, the same gotoPlan as
 * the server), and no action reaches the API. "Preview alone".
 *
 * Live rehearsal ("Rehearse with phones", `rehearse_start`): the real
 * pipeline, server and phones, but private and disposable
 * (lib/meet/liveRehearsal.ts). The screen works as live, marked "Rehearsal",
 * with the share link and "End rehearsal", which wipes every answer.
 */
export function PresenterScreen({ initial, posts, rehearsal, board, edit }: { initial: MeetingState; posts: Record<string, MeetPost>; rehearsal?: Record<string, PublicActivity>; board?: MeetPost[]; edit?: boolean }) {
  const { state, busy, call, optimistic, now, refresh } = useMeetingLive(initial)
  return <PresenterView state={state} busy={busy} call={call} optimistic={optimistic} now={now} refresh={refresh} serverNow={initial.serverNow} posts={posts} rehearsal={rehearsal} board={board} edit={edit} />
}

type Call = ReturnType<typeof useMeetingLive>['call']

/** The screen itself, from the meeting's state (PresenterScreen feeds it from the server). */
export function PresenterView({
  state,
  busy,
  call,
  optimistic,
  now,
  refresh,
  serverNow,
  posts,
  rehearsal,
  board,
  edit = false,
}: {
  state: MeetingState
  busy: string | null
  call: Call
  optimistic: (patch: Partial<MeetingState['meeting']>) => void
  now: () => number
  /** Pull the state now: the countdown hit zero, and the server closes the activity on that read. */
  refresh?: () => void
  /** The server's time in the page's props, so the first render agrees. */
  serverNow: string
  posts: Record<string, MeetPost>
  /** Rehearsal: each activity as seeded, keyed by its slide id. Nothing goes live. */
  rehearsal?: Record<string, PublicActivity>
  /** Rehearsal: this month's board posts, for the slide editor's Topic from the board. */
  board?: MeetPost[]
  /** Rehearsal: open in the slide editor (`?rehearse=1&edit=1`). */
  edit?: boolean
}) {
  const router = useRouter()
  const rehearsing = !!rehearsal
  const meeting = state.meeting
  const agenda = meeting.agenda
  // Arcade or Classic: the presenter's Menu sets it for the screen, every phone and the remote (lib/meet/theme.ts).
  const look = lookOf(agenda)
  // A live rehearsal: the server's, with phones. `rehearsing` is the solo preview.
  const dress = !rehearsing && rehearsalOn(meeting)
  const live = rehearsing || meetingLive(meeting) || dress
  const ended = !rehearsing && !dress && meetingDone(meeting, state.cycle.meeting_at)
  const local = rehearsing || !meeting.presenterReady
  const posKey = localKey(meeting.cycleId, rehearsing)
  // Rehearsal's activities: each activity slide's own (edits show at once), else its seeded row's.
  const rehearsalActs = useMemo(() => (rehearsal ? rehearsalActivities(agenda, rehearsal) : undefined), [rehearsal, agenda])
  // Kers' Boss Round intro (its first 20 s), rehearsal's sample answers and its countdowns.
  const t = useSecond(live, now, serverNow)
  // Going live opens 10 minutes before the planned start (lib/meeting.ts startLocked).
  const startLock = useStartLock(state.cycle.meeting_at, now)
  // Hold the floating slot so no install or push prompt lands on the share.
  useOverlaySlot('presenter', OVERLAY_PRIORITY.presenter, true)

  const [localPos, setLocalPos] = useState<LocalPos | null>(null)
  useEffect(() => {
    if (!local) return
    const id = setTimeout(() => setLocalPos(readLocal(posKey)), 0)
    return () => clearTimeout(id)
  }, [local, posKey])

  const [notes, setNotes] = useState(true)
  useEffect(() => {
    const id = setTimeout(() => {
      try { setNotes(localStorage.getItem(NOTES_KEY) !== '0') } catch {}
    }, 0)
    return () => clearTimeout(id)
  }, [])
  const toggleNotes = useCallback(() => {
    setNotes(on => {
      try { localStorage.setItem(NOTES_KEY, on ? '0' : '1') } catch {}
      return !on
    })
  }, [])

  // The slide editor (rehearsal only): it replaces the screen while it's open.
  const [editing, setEditing] = useState(edit && !!rehearsal)
  const allPosts = useMemo(() => ({ ...Object.fromEntries((board ?? []).map(p => [p.id, p])), ...posts }), [board, posts])

  // Rehearsal: opening and closing happen here only, and the phone preview's answers stay here.
  const [rehearsed, setRehearsed] = useState<RehearsedState>({})
  const [phone, setPhone] = useState(true)
  const [mine, setMine] = useState<Record<string, Record<string, unknown>[]>>({})
  const onAnswer = useCallback((id: string, values: Record<string, unknown>[]) => setMine(m => ({ ...m, [id]: values })), [])
  // Rehearsal's extras, local only: sample questions (and the phone preview's), its reactions, hidden cloud words.
  const [sampleQs, setSampleQs] = useState<PublicQuestion[]>(SAMPLE_QUESTIONS)
  const [sampleShown, setSampleShown] = useState<string | null>(null)
  const [sampleVoted, setSampleVoted] = useState<string[]>([])
  const [sampleReactions, setSampleReactions] = useState<ReactionTotals>(noReactions)
  const [sampleHidden, setSampleHidden] = useState<Record<string, string[]>>({})
  const previewAsk = useCallback((text: string) => setSampleQs(qs => [...qs, { id: `local-${qs.length}-${text.length}`, text, votes: 0, answered: false, at: new Date().toISOString() }]), [])
  const previewVote = useCallback((id: string, on: boolean) => {
    setSampleVoted(v => (on ? (v.includes(id) ? v : [...v, id]) : v.filter(x => x !== id)))
    setSampleQs(qs => qs.map(q => (q.id === id ? { ...q, votes: Math.max(0, q.votes + (on ? 1 : -1)) } : q)))
  }, [])
  const previewReact = useCallback((r: Reaction) => setSampleReactions(t => ({ ...t, [r]: t[r] + 1 })), [])
  // The phone remote, unless the presenter asked for the full screen here.
  const remote = useRemote()
  const [screenView, setScreenView] = useState(false)
  const [queueOpen, setQueueOpen] = useState(false)
  // The chrome: one menu, one sheet at a time (the keys, the phone remote's QR, the rehearsal's join link), the tour.
  const [menuOpen, setMenuOpen] = useState(false)
  const [sheet, setSheet] = useState<'keys' | 'remote' | 'join' | null>(null)
  const [tourOpen, setTourOpen] = useState(false)
  const [tourStep, setTourStep] = useState<TourStepId | null>(null)
  const [tourSeen, markTourSeen] = useTourSeen()
  const act: Call = useCallback(
    async (action, payload = {}, done) => {
      if (!rehearsing) return call(action, payload, done)
      const id = String(payload.activity_id ?? '')
      const a = Object.values(rehearsalActs ?? {}).find(x => x.id === id)
      const seg = a?.segmentId
      const t = now()
      // As the server does: opening starts the slide's countdown, +30s moves it on, closing stops it.
      if (a && seg && action === 'open_activity') setRehearsed(r => ({ ...r, [seg]: { status: 'open', openedAt: new Date(t).toISOString(), closesAt: closesAtFor(t, durationFor(a.kind, agenda.find(s => s.id === seg))) } }))
      if (seg && action === 'extend_activity') setRehearsed(r => (r[seg]?.status === 'open' ? { ...r, [seg]: { ...r[seg], closesAt: extendClosesAt(r[seg].closesAt, t) } } : r))
      if (seg && action === 'close_activity') setRehearsed(r => ({ ...r, [seg]: { status: 'closed', openedAt: r[seg]?.openedAt ?? new Date(t).toISOString(), closesAt: r[seg]?.closesAt ?? null } }))
      // The extras, as the server would: one question up at a time, answering takes it down, hidden words per cloud.
      if (action === 'show_question') setSampleShown(typeof payload.question_id === 'string' ? payload.question_id : null)
      if (action === 'answer_question') {
        const qid = String(payload.question_id ?? '')
        const done = payload.answered !== false
        setSampleQs(qs => qs.map(q => (q.id === qid ? { ...q, answered: done } : q)))
        if (done) setSampleShown(s => (s === qid ? null : s))
      }
      if (action === 'hide_word' || action === 'unhide_word') {
        setSampleHidden(h => ({ ...h, [id]: action === 'hide_word' ? hideWord(h[id], payload.word) : unhideWord(h[id], payload.word) }))
      }
      return null
    },
    [rehearsing, rehearsalActs, call, now, agenda],
  ) as Call

  const segmentId = local ? localPos?.segment : meeting.currentSegment
  const idx = Math.max(0, agenda.findIndex(s => s.id === segmentId))
  const seg: Segment | undefined = agenda[idx]
  // The activity this slide is about: an activity slide's own, a results slide's `of`.
  const key = seg ? activityKeyFor(agenda, seg.id) : null
  const sample = rehearsalActs && key && rehearsalActs[key] ? rehearseActivity(rehearsalActs[key], rehearsed[key], t, REHEARSE_ROOM) : null
  const activity = !live || !seg ? null : rehearsing ? (sample ? hiddenOut(withAnswer(sample, mine[sample.id], rehearsalActs?.[key!]?.config), sampleHidden) : null) : segmentActivity(state, seg)
  // Points (lib/meet/scoring.ts): live, the room's; in rehearsal, a sample room plus the phone preview.
  const sampleScores = useRehearsalScores(rehearsing, agenda, rehearsalActs, idx, activity, mine)
  const boardScores: StageScores = rehearsing ? sampleScores.stage ?? { on: true, scores: null } : { on: !!state.room?.scoring, scores: state.room?.scores ?? null }
  const participants = rehearsing ? REHEARSE_ROOM : state.room?.participants ?? 0
  const boss = activity ? bossPhase(activity, t) : null
  const presenting = rehearsing || (live && (local || meeting.presenterId === state.me))
  // The extras (migration 051): the question queue, the one on screen, the reactions. Rehearsal: its samples.
  const extrasReady = rehearsing || (live && state.room?.extrasReady !== false && !!state.room)
  const questions = useMemo(() => (rehearsing ? sortQueue(sampleQs) : state.room?.questions ?? []), [rehearsing, sampleQs, state.room?.questions])
  const shownQuestion = rehearsing ? sampleQs.find(q => q.id === sampleShown) ?? null : state.room?.shownQuestion ?? null
  const reactions = rehearsing ? sampleReactions : state.room?.reactions
  const waiting = openCount(questions)
  const last = idx === agenda.length - 1
  // An open activity holds its slide until it's closed (the server refuses too): only → (the next slide, its results when one follows) goes, and closes it.
  const resultsId = seg && activity ? resultsAfter(agenda, seg.id) : null
  const locked = !!seg && !!activity && activity.status === 'open' && activity.segmentId === seg.id && slideKind(seg, true) === 'activity'

  // `step`: how built the slide arrives (Back: fully, lib/meet/builds.ts); a jump or → arrives at 0.
  const go = useCallback(
    (to: number, step = 0) => {
      if (!presenting || to < 0 || to >= agenda.length || to === idx) return
      if (locked && to !== idx + 1) return
      const at = new Date(now()).toISOString()
      const segment = agenda[to].id
      if (local) {
        optimistic({ agenda: withBuild(agenda, { segment, step }) })
        const pos = { segment, at }
        setLocalPos(pos)
        try { localStorage.setItem(posKey, JSON.stringify(pos)) } catch {}
        // As the API does on goto: what was open closes, an activity slide opens its own (lib/meet/slides.ts).
        if (rehearsing) {
          setRehearsed(r => {
            const refs = Object.values(rehearsalActs ?? {}).map(a => ({ id: a.segmentId, segment_id: a.segmentId, status: r[a.segmentId]?.status ?? 'ready' }))
            const plan = gotoPlan(agenda, segment, refs)
            const next = { ...r }
            for (const k of plan.close) next[k] = { status: 'closed', openedAt: r[k]?.openedAt ?? at, closesAt: r[k]?.closesAt ?? null }
            const kindOf = plan.open ? rehearsalActs?.[plan.open]?.kind : undefined
            if (plan.open && kindOf) next[plan.open] = { status: 'open', openedAt: at, closesAt: closesAtFor(new Date(at).getTime(), durationFor(kindOf, agenda.find(s => s.id === plan.open))) }
            return next
          })
        }
        return
      }
      optimistic({ currentSegment: segment, segmentStartedAt: at, agenda: withBuild(agenda, { segment, step }) })
      call('goto', { segment, step })
    },
    [presenting, agenda, idx, locked, now, local, posKey, rehearsing, rehearsalActs, optimistic, call],
  )

  // Builds (lib/meet/builds.ts): how many of this slide's pieces are in, kept with the agenda (so the phone remote and a refresh agree).
  const piecesAt = useCallback((i: number) => buildSteps(agenda[i], { hasActivity: i === idx && !!activity, hasPost: id => !!posts[id] }).length, [agenda, idx, activity, posts])
  const pieces = seg ? piecesAt(idx) : 0
  const step = seg ? clampStep(storedStep(agenda, seg.id), pieces) : 0
  // Steps go out one at a time, the latest wins: a fast run of presses never lands out of order.
  const stepOut = useRef<{ want: { segment: string; step: number } | null; sending: boolean }>({ want: null, sending: false })
  const setStep = useCallback(
    (n: number) => {
      if (!presenting || !seg) return
      optimistic({ agenda: withBuild(agenda, { segment: seg.id, step: n }) })
      if (local) return
      const q = stepOut.current
      q.want = { segment: seg.id, step: n }
      if (q.sending) return
      q.sending = true
      void (async () => {
        while (q.want) {
          const w = q.want
          q.want = null
          await call('step', w)
        }
        q.sending = false
      })()
    },
    [presenting, seg, agenda, optimistic, local, call],
  )
  // → : the next piece, then the next slide (an open activity: closes it and goes on). ← : a piece back, then the slide before, fully built.
  const advance = useCallback(() => {
    if (locked) return go(idx + 1)
    const p = stepNext({ idx, step }, agenda.length, piecesAt)
    if (p.idx !== idx) go(p.idx)
    else if (p.step !== step) setStep(p.step)
  }, [locked, go, idx, step, agenda.length, piecesAt, setStep])
  const retreat = useCallback(() => {
    if (locked) return
    const p = stepBack({ idx, step }, piecesAt)
    if (p.idx !== idx) go(p.idx, p.step)
    else if (p.step !== step) setStep(p.step)
  }, [locked, go, idx, step, piecesAt, setStep])

  // The countdown ran out and the server closed it: on to its results, as "Close voting" would.
  // Only on the presenting screen, only for a close that came from the clock (Close voting moves on itself).
  const seen = useRef<{ id: string; status: PublicActivity['status'] } | null>(null)
  useEffect(() => {
    const was = seen.current
    seen.current = activity && seg && activity.segmentId === seg.id ? { id: activity.id, status: activity.status } : null
    if (!presenting || !activity || !seg || was?.id !== activity.id || was.status !== 'open' || activity.status !== 'closed') return
    if (!resultsId || !expired(activity.closesAt, now())) return
    const to = agenda.findIndex(s => s.id === resultsId)
    // Not cancelled by the next render: this transition is seen once.
    setTimeout(() => go(to), 0)
  }, [activity, seg, presenting, resultsId, agenda, go, now])

  const start = async () => {
    const warning = earlyStartWarning(state.cycle.meeting_at, now())
    if (warning && !window.confirm(warning)) return
    if (rehearsalLeft(meeting) && !window.confirm('A rehearsal is still on. Starting the meeting ends it and deletes its answers.')) return
    const data = await call('start')
    if (data && local && agenda[0]) {
      const pos = { segment: agenda[0].id, at: new Date(now()).toISOString() }
      setLocalPos(pos)
      try { localStorage.setItem(posKey, JSON.stringify(pos)) } catch {}
    }
  }
  const endRehearsal = () => {
    if (!window.confirm('End the rehearsal? Every answer is deleted and the link stops working.')) return
    call('rehearse_end', {}, 'Rehearsal ended. Its answers are deleted.')
  }
  const end = dress ? endRehearsal : () => call('end', {}, 'Meeting ended: the recap is on the Run tab')
  const rehearseLive = () => call('rehearse_start', {}, 'Rehearsal on. Share the link.')
  const leave = useCallback(() => {
    router.push('/admin/run/meeting')
  }, [router])

  const fullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else document.documentElement.requestFullscreen().catch(() => {})
  }, [])
  const [isFull, setIsFull] = useState(false)
  useEffect(() => {
    const on = () => setIsFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const overlay = menuOpen || !!sheet || tourOpen
  // The questions (keys S, X, Escape): read through a ref, so the key handler stays put.
  const qKeys = useRef<{ spotlight: () => void; dismiss: () => void; putAway: (() => void) | null; mute: () => void }>({ spotlight: () => {}, dismiss: () => {}, putAway: null, mute: () => {} })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The menu, a sheet or the tour has the keys while it's open (Escape closes it, not the screen).
      if (editing || overlay || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable]')) return
      // The podium's reveal: Enter or → (a clicker's PageDown too) skips it first; the room never sees a Skip button.
      const skipReveal = document.querySelector<HTMLButtonElement>('[data-stage] [data-key="skip"]')
      if (skipReveal && presenting && (e.key === 'Enter' || e.key === 'ArrowRight' || e.key === 'PageDown')) { e.preventDefault(); skipReveal.click() }
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); advance() }
      // Space too, unless it's pressing a focused control (that control has it).
      else if (e.key === ' ' && !(e.target as HTMLElement)?.closest?.('button, a, [role="switch"], summary')) { e.preventDefault(); advance() }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); retreat() }
      // A question in the spotlight: Escape puts it away (answered). Escape never leaves: the screen is being shared (Leave is in the menu).
      else if (e.key === 'Escape' && qKeys.current.putAway) { e.preventDefault(); qKeys.current.putAway() }
      else if (e.key === 'f' || e.key === 'F') fullscreen()
      else if (e.key === 'p' || e.key === 'P') toggleNotes()
      else if (e.key === 'm' || e.key === 'M') qKeys.current.mute()
      else if ((e.key === 'v' || e.key === 'V') && rehearsing) setPhone(on => !on)
      else if ((e.key === 'e' || e.key === 'E') && rehearsing) setEditing(true)
      else if ((e.key === 'q' || e.key === 'Q') && presenting) setQueueOpen(on => !on)
      else if ((e.key === 's' || e.key === 'S') && presenting) qKeys.current.spotlight()
      else if ((e.key === 'x' || e.key === 'X') && presenting) qKeys.current.dismiss()
      // C closes the open activity, T adds 30 seconds: the hero's own buttons, so a busy or missing one does nothing.
      else if ((e.key === 'c' || e.key === 'C') && presenting) document.querySelector<HTMLButtonElement>('[data-key="close"]')?.click()
      else if ((e.key === 't' || e.key === 'T') && presenting) document.querySelector<HTMLButtonElement>('[data-key="extend"]')?.click()
      else if (e.key === '?') setSheet('keys')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [advance, retreat, fullscreen, toggleNotes, rehearsing, editing, presenting, overlay])

  // Back from the editor: the preview runs on what was saved, on the slide that was being edited.
  const doneEditing = useCallback(
    (next: Segment[], slideId: string | null) => {
      optimistic({ agenda: next })
      if (slideId) {
        const pos = { segment: slideId, at: new Date(now()).toISOString() }
        setLocalPos(pos)
        try { localStorage.setItem(posKey, JSON.stringify(pos)) } catch {}
      }
      setEditing(false)
    },
    [optimistic, now, posKey],
  )
  const savedEdit = useCallback((next: Segment[]) => optimistic({ agenda: next }), [optimistic])

  // The phone remote's notes edit: this slide's prep, at once here, then saved (live too: notes never reach the room).
  const saveNotes = useCallback(
    async (segId: string, draft: NotesDraft): Promise<boolean> => {
      const prep = prepFromDraft(draft, new Date(now()).toISOString())
      const next = withPrep(agenda, segId, prep)
      if (!next) return false
      optimistic({ agenda: next })
      return !!(await call('save_notes', { segment: segId, prep: { opener: prep.opener, points: prep.points } }))
    },
    [agenda, now, optimistic, call],
  )

  // Where the presenter is on a phone: the remote (live, or the solo preview to rehearse with), else a "ready" screen before the start.
  const onRemote = remote && !screenView && !ended && (rehearsing || (presenting && live && !local))
  const remoteWaits = remote && !screenView && !ended && !live && !rehearsing && !dress

  // The arcade look's sound: this laptop only (never the phone remote, never a phone); M mutes.
  const arcade = look === 'arcade'
  const sound = useChiptune(arcade && !onRemote)

  // New questions pop up for whoever presents (the laptop and the phone remote alike); Spotlight drives the room's shownQuestion.
  const pops = useQuestionPops({
    questions,
    shownId: shownQuestion?.id ?? null,
    storeKey: `gb-meet-pops:${meeting.cycleId}${rehearsing ? ':rehearse' : ''}`,
    session: rehearsing,
    on: live && presenting && !ended && extrasReady,
  })
  const handlePop = pops.handle
  const spotlight = useCallback(
    (id: string) => {
      handlePop([id])
      act('show_question', { question_id: id })
    },
    [handlePop, act],
  )
  const dismiss = useCallback((id: string) => handlePop([id]), [handlePop])
  const putAway = useCallback((id: string) => act('answer_question', { question_id: id, answered: true }), [act])
  useEffect(() => {
    qKeys.current = {
      spotlight: () => { if (pops.newest) spotlight(pops.newest.id) },
      dismiss: () => { if (pops.newest) dismiss(pops.newest.id) },
      putAway: presenting && shownQuestion ? () => putAway(shownQuestion.id) : null,
      mute: sound.toggle,
    }
  })

  // The arcade look's moments (lib/meet/moments.ts): TIME!, SHIPPED, ALL GREEN over the stage for a beat,
  // a blip from this laptop (never the phone remote, never a phone), Kers' face. Coins blip as answers land.
  const [moment, setMoment] = useState<{ kind: Moment; at: number } | null>(null)
  const momentSnap = useRef<MomentSnap | null>(null)
  const clockFired = useRef<string | null>(null)
  const playBlip = sound.play
  useEffect(() => {
    const cur: MomentSnap | null = activity ? { id: activity.id, status: activity.status, closesAt: activity.closesAt ?? null, answered: activity.answered, room: participants } : null
    const prev = momentSnap.current
    momentSnap.current = cur
    if (!arcade || !live || ended || onRemote) return
    if (answersLanded(prev, cur)) playBlip('coin')
    let m = momentFor(prev, cur, t)
    // The clock's zero flashes TIME! at once; the server's close that follows doesn't flash it again.
    if (m === 'time' && clockFired.current === cur?.id) m = null
    if (!m && cur && clockRanOut(cur, t) && clockFired.current !== cur.id) m = 'time'
    if (m === 'time' && cur) clockFired.current = cur.id
    if (!m) return
    playBlip(m)
    const kind = m
    const on = setTimeout(() => setMoment({ kind, at: Date.now() }), 0)
    return () => clearTimeout(on)
  })
  useEffect(() => {
    if (!moment) return
    const off = setTimeout(() => setMoment(null), MOMENT_MS)
    return () => clearTimeout(off)
  }, [moment])
  // The podium cues its own blips and fanfare as its blocks land (Scoreboard.tsx, chiptune.ts cueBlip).
  // "▸ jolly-otter connected": the first minutes only (the server sends names until something opens). Rehearsal: sample names.
  const onTitle = !!seg && slideKind(seg, !!activity) === 'title'
  const joinNames = rehearsing ? REHEARSE_JOINS : state.room?.joins ?? []
  const newestJoin = !arcade || !live || ended || !onTitle || !joinNames.length ? null : rehearsing ? joinNames[Math.floor(t / 2600) % joinNames.length] : joinNames[joinNames.length - 1]
  const [ticker, setTicker] = useState<string | null>(null)
  useEffect(() => {
    if (!newestJoin) return
    const on = setTimeout(() => setTicker(newestJoin), 0)
    const off = setTimeout(() => setTicker(null), 3800)
    return () => {
      clearTimeout(on)
      clearTimeout(off)
    }
  }, [newestJoin])

  // Kers: his mood in the corner (no lines on the shared screen; he reacts to the moments).
  const kersSection = sectionsOf(agenda).find(x => idx >= x.start && idx < x.start + x.slides)
  const kers = useKersLine({
    segmentKey: kersSection ? String(kersSection.start) : seg?.id ?? null,
    live,
    ended,
    boss,
    answers: activity && activity.status === 'open' && activity.kind !== 'boss' ? { id: activity.id, answered: activity.answered, total: participants } : null,
    moment: moment?.kind ?? null,
  })

  // The tour, by itself the first time this browser opens the presenter: before the start or in a
  // rehearsal, never over the real meeting on the shared screen (the menu replays it any time).
  const tourAuto = !ended && !editing && !remote && (rehearsing || dress || !live)
  useEffect(() => {
    if (tourSeen !== false || !tourAuto) return
    const id = setTimeout(() => setTourOpen(true), 600)
    return () => clearTimeout(id)
  }, [tourSeen, tourAuto])
  const closeTour = useCallback(() => {
    setTourOpen(false)
    markTourSeen()
  }, [markTourSeen])
  const startTour = useCallback(() => {
    setSheet(null)
    setMenuOpen(false)
    setTourOpen(true)
  }, [])

  if (editing && rehearsal) {
    return (
      <SlideEditor
        cycleId={state.cycle.id}
        label={state.cycle.label}
        meeting={meeting}
        stored={rehearsal}
        posts={allPosts}
        board={board ?? []}
        serverNow={serverNow}
        now={now}
        onDone={doneEditing}
        onSaved={savedEdit}
        initialSlide={segmentId ?? null}
      />
    )
  }

  if (!agenda.length || !seg) {
    return (
      <Shell look={look}>
        <div className="m-auto max-w-md text-center">
          <p className="font-serif text-[40px] leading-tight text-ink">No agenda yet</p>
          <p className="mt-2 text-[17px] text-ink-muted">Build and save one on the Run tab, then come back.</p>
          <Link href="/admin/run" className="mt-6 inline-block text-footnote text-ink underline underline-offset-2">Back to Run</Link>
        </div>
      </Shell>
    )
  }

  const kind = slideKind(seg, !!activity)
  const sections = sectionsOf(agenda)
  const section = sections.find(x => idx >= x.start && idx < x.start + x.slides) ?? null
  const cue = seg.cue?.trim() || null
  // The hello slide's QR to join (live and a live rehearsal): it takes the big Kers' place, so the footer's stays.
  const joinQr = idx === 0 && kind === 'title' && !rehearsing
  // The presenter's notes: rehearsal only. The live screen is shared.
  const prep = rehearsing && notes && !ended ? seg.prep : null
  const sidePad = rehearsing && phone ? 'pr-[420px]' : ''
  const resultsIdx = resultsId ? agenda.findIndex(x => x.id === resultsId) : -1
  // "Close voting": on to the results slide (moving there closes it), else close in place.
  const closeActivity = () => {
    if (resultsIdx >= 0) go(resultsIdx)
    else if (activity) act('close_activity', { activity_id: activity.id })
  }

  // Tap a cloud word to hide it (the presenter only; the server needs migration 051, said in the header).
  const hiddenNow = !activity || activity.kind !== 'cloud' ? null : rehearsing ? sampleHidden[activity.id] ?? [] : state.hidden?.activityId === activity.id ? state.hidden.words : null
  const moderation: Moderation | null =
    presenting && activity && hiddenNow
      ? {
          hidden: hiddenNow,
          hide: word => act('hide_word', { activity_id: activity.id, word }),
          unhide: word => act('unhide_word', { activity_id: activity.id, word }),
          busy: !rehearsing && (busy === 'hide_word' || busy === 'unhide_word'),
        }
      : null
  const showQuestion = (id: string | null) => act('show_question', { question_id: id })
  const answerQuestion = (id: string, answered: boolean) => act('answer_question', { question_id: id, answered })

  // On a phone the presenter gets the remote (lib/meet/clicker.ts); "Screen" shows the slides instead.
  if (onRemote) {
    return (
      <PresenterRemote
        agenda={agenda}
        idx={idx}
        activity={activity}
        busy={rehearsing ? null : busy}
        now={now}
        refresh={rehearsing ? undefined : refresh}
        onNext={advance}
        onBack={retreat}
        build={{ step, pieces }}
        call={act}
        onClose={closeActivity}
        rehearsal={dress || rehearsing}
        questions={questions}
        shownId={shownQuestion?.id ?? null}
        onAnswer={answerQuestion}
        pops={pops.pending}
        onSpotlight={spotlight}
        onDismiss={dismiss}
        onScreenView={() => setScreenView(true)}
        onSaveNotes={saveNotes}
      />
    )
  }
  if (remoteWaits) return <RemoteWaiting label={`${state.cycle.label} guild meeting`} look={look} onScreenView={() => setScreenView(true)} />

  // Arcade or Classic: here at once, then everyone on the next broadcast (a rehearsal keeps it in this tab).
  const setLook = (next: MeetTheme) => {
    optimistic({ agenda: withLook(agenda, next) })
    if (!rehearsing) void act('set_look', { look: next })
  }

  // The menu: everything the presenter needs now and then, in the order it's needed.
  const menu: MenuItem[] = []
  if (live && presenting && !ended && extrasReady) menu.push({ id: 'questions', label: 'Questions', keys: 'Q', count: waiting, onSelect: () => setQueueOpen(on => !on) })
  if (rehearsing && (seg.prep?.opener || seg.prep?.points.length)) menu.push({ id: 'notes', label: 'Notes', keys: 'P', pressed: notes, onSelect: toggleNotes })
  if (rehearsing) menu.push({ id: 'phone', label: 'Phone preview', keys: 'V', pressed: phone, onSelect: () => setPhone(on => !on) })
  if (look === 'arcade') menu.push({ id: 'sound', label: 'Sound', keys: 'M', pressed: !sound.muted, onSelect: sound.toggle })
  // The look, for the screen, every phone and the remote at once (lib/meet/theme.ts). Arcade is the default; Classic the fallback.
  if (presenting) menu.push({ id: 'look', label: look === 'arcade' ? 'Look: Arcade' : 'Look: Classic', onSelect: () => setLook(look === 'arcade' ? 'classic' : 'arcade') })
  menu.push({ id: 'remote', label: 'Phone remote', onSelect: () => setSheet('remote') })
  if (dress && meeting.rehearsalCode) menu.push({ id: 'join', label: 'Join link', onSelect: () => setSheet('join') })
  if (rehearsing) menu.push({ id: 'edit', label: 'Edit slides', keys: 'E', onSelect: () => setEditing(true) })
  menu.push({ id: 'full', label: isFull ? 'Leave full screen' : 'Full screen', keys: 'F', onSelect: fullscreen })
  menu.push({ id: 'keys', label: 'Shortcuts', keys: '?', onSelect: () => setSheet('keys') })
  menu.push({ id: 'tour', label: 'Take the tour', onSelect: startTour })
  if (presenting && !rehearsing && live && !ended) menu.push({ id: 'end', label: dress ? 'End rehearsal' : 'End meeting', danger: true, onSelect: end })
  menu.push({ id: 'leave', label: 'Leave', onSelect: leave })
  // What's missing on the server, said once, in the menu (not across the header).
  const menuNote = !live || rehearsing ? null
    : local ? 'Apply migration 045 so other admins can follow.'
    : presenting && state.room?.extrasReady === false ? 'Questions and reactions need migration 051.'
    : presenting && state.room?.timerReady === false ? 'Countdowns need migration 048.'
    : null

  let stage: React.ReactNode
  if (ended) {
    stage = (
      <div className="my-auto">
        <h1 className="text-[clamp(40px,2.9vw,56px)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink">That’s a wrap</h1>
        <Link href="/admin/run#run-recap" className="mt-8 inline-block text-[17px] text-ink underline underline-offset-4">Write the recap</Link>
        <ReportButton cycleId={state.cycle.id} label={state.cycle.label} className="mt-8" />
      </div>
    )
  } else if (!live) {
    stage = (
      <TitleStage eyebrow={`${state.cycle.label} guild meeting`} title={seg.title || 'Ready when you are'} cue={cue} kers={false}>
        <div className="mt-10 flex items-center gap-3">
          <Button disabled={!!busy || !!startLock} onClick={start} title={startLock ?? undefined}>{busy === 'start' ? 'Starting…' : startLock ? `Start · ${startLock.toLowerCase()}` : 'Start the meeting'}</Button>
          {meeting.rehearsalReady === false ? (
            <span className="inline-flex h-8 items-center px-1 text-footnote text-ink-muted">Rehearse live: apply migration 047</span>
          ) : (
            <Button variant="secondary" disabled={!!busy} onClick={rehearseLive}>{busy === 'rehearse_start' ? 'Starting…' : 'Rehearse with phones'}</Button>
          )}
          <Link href="/meet/present?rehearse=1" className="press hit-area relative inline-flex h-8 items-center rounded-full px-3 text-footnote font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline">Preview alone</Link>
        </div>
      </TitleStage>
    )
  } else {
    stage = (
      <SlideBody
        seg={seg}
        kind={kind}
        activity={activity}
        posts={posts}
        section={section?.title}
        first={idx === 0}
        last={last}
        participants={participants}
        joinPath={joinQr ? (dress && meeting.rehearsalCode ? rehearsalPath(meeting.rehearsalCode) : '/meet') : null}
        hero={{ presenting, now, call: act, busy: rehearsing ? null : busy, onClose: closeActivity, onResults: resultsIdx >= 0 ? () => go(resultsIdx) : null, onExpire: rehearsing ? undefined : refresh, moderation }}
        scores={boardScores}
        shared={!rehearsing}
        step={step}
      />
    )
  }

  // The question stack: the real one, or a sample while the tour points at it.
  const popShown = tourStep === 'questions' && !pops.shown.length ? [SAMPLE_POP] : pops.shown
  const sideRight = rehearsing && phone ? 'right-[420px]' : 'right-6'

  return (
    <Shell look={look}>
      {/* ─── Header: the meeting, the room, one menu ─── */}
      <header className="relative mx-auto flex h-14 w-full max-w-[1600px] shrink-0 items-center gap-4 px-10">
        <Wordmark />
        <span aria-hidden className="h-5 w-px bg-border-strong" />
        <p className="min-w-0 truncate text-[14px] text-ink-muted">{state.cycle.label} guild meeting</p>
        {(rehearsing || dress || ended) && (
          <span className="inline-flex h-6 shrink-0 items-center rounded-[4px] border border-border-strong px-2 text-[12px] text-ink-muted">{ended ? 'Ended' : 'Rehearsal'}</span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-5">
          {live && <RoomPresence count={participants} />}
          {live && !local && !presenting && (
            <div className="flex items-center gap-2">
              <span className="text-footnote text-ink-muted">{state.presenterName ? `@${state.presenterName} is presenting` : 'View only'}</span>
              <Button variant="secondary" disabled={!!busy} onClick={() => call('take_over', {}, 'You’re presenting now')}>
                {state.presenterName ? 'Take over' : 'Present'}
              </Button>
            </div>
          )}
          <PresenterMenu items={menu} badge={presenting && !ended ? waiting : 0} note={menuNote} open={menuOpen} onOpenChange={setMenuOpen} />
        </div>
      </header>

      {/* ─── Stage: one slide, sized to the screen (it never scrolls) ─── */}
      {/* Not a live region: the whole stage re-announcing on every tick was
          noise. One line says where the deck is when the slide changes. */}
      <main className={cn('mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col px-10 pb-2 pt-[clamp(18px,4.5vh,48px)]', sidePad)}>
        <p role="status" className="sr-only">
          {ended ? 'Meeting ended' : `Slide ${idx + 1} of ${agenda.length}${seg?.title ? `: ${seg.title}` : ''}`}
        </p>
        {/* A safety net only: every slide is laid out to fit (the Playwright check walks them all). */}
        <div data-stage className="flex min-h-0 flex-1 flex-col overflow-y-auto">{stage}</div>
      </main>

      {/* Rehearsal only: the notes float over the stage's corner, so they never squeeze the slide (P hides them). */}
      {prep && (prep.opener || prep.points.length > 0) && (
        <aside aria-label="Your notes (rehearsal only)" tabIndex={0} className={cn('fixed bottom-16 z-10 max-h-[30vh] w-[min(30rem,34vw)] overflow-y-auto rounded-(--radius-card) border border-dashed border-border-strong bg-paper/95 px-4 py-3 shadow-[0_12px_32px_var(--shadow-tint)]', sideRight)}>
          <p className="text-[14px] text-ink-muted">Your notes · only you · P hides</p>
          {prep.opener && <p className="mt-2 text-[14px] leading-relaxed text-ink-soft"><span className="font-medium text-ink">Say: </span>{prep.opener}</p>}
          <ul className="mt-1 space-y-0.5">
            {prep.points.map((pt, i) => (
              <li key={i} className="flex gap-3 text-[13px] leading-relaxed text-ink-muted">
                <span aria-hidden className="mt-[0.7em] size-1 shrink-0 rounded-full bg-ink-muted/70" />
                {pt}
              </li>
            ))}
          </ul>
        </aside>
      )}

      {/* The question in the spotlight: big, over the slide, for everyone watching. */}
      {live && !ended && shownQuestion && (
        <QuestionSpotlight className={cn('z-30', sidePad)} question={shownQuestion} onDone={presenting ? () => putAway(shownQuestion.id) : undefined} />
      )}

      {/* The presenter's queue (Q). */}
      {live && !ended && presenting && queueOpen && (
        <QuestionQueue
          className={cn('fixed bottom-16 top-16 z-40 w-[340px] shadow-[0_16px_40px_var(--shadow-tint-strong)]', sideRight)}
          questions={questions}
          shownId={shownQuestion?.id ?? null}
          ready={extrasReady}
          busy={!rehearsing && !!busy}
          onShow={showQuestion}
          onAnswer={answerQuestion}
          onClose={() => setQueueOpen(false)}
        />
      )}

      {/* Reactions from the phones float up the right gutter and fade by mid-screen, outside the slide (beside the phone preview in rehearsal). */}
      {live && !ended && <ReactionStream totals={reactions} arcade={arcade} side={rehearsing && phone ? 'phone' : 'edge'} />}

      {/* Rehearsal only: the phone side, to tap through. Never on the live screen. */}
      {rehearsing && phone && (
        <PhonePreview
          look={look}
          cycleId={meeting.cycleId}
          label={state.cycle.label}
          segment={seg.id}
          activity={activity}
          agenda={publicSegments(agenda)}
          posts={posts}
          notes={presenterNotes(agenda, 'rehearsal', 'rehearsal')}
          participants={participants}
          mine={mine}
          onAnswer={onAnswer}
          extras={{ questions, shownQuestion, voted: sampleVoted, ask: previewAsk, vote: previewVote, react: previewReact }}
          score={sampleScores.phone}
          onScore={sampleScores.setScore}
          stage={sampleScores.stage}
        />
      )}

      {/* ─── The footer: a new question's lane (it never covers the slide), the line, the arrows, Kers ─── */}
      <footer data-tour="nav" className={cn('mx-auto flex h-16 w-full max-w-[1600px] shrink-0 items-center gap-4 pl-10 pr-6', sidePad)}>
        {live && !ended && presenting && popShown.length > 0 && (
          <QuestionPopStack
            className="shrink-0"
            shown={popShown}
            more={pops.more}
            busy={!rehearsing && !!busy}
            onSpotlight={spotlight}
            onDismiss={dismiss}
            onMore={() => setQueueOpen(true)}
            onHold={pops.setHeld}
          />
        )}
        {presenting && <NavArrow label="Back" icon={CaretLeft} disabled={(idx === 0 && step === 0) || locked} onClick={retreat} />}
        <AgendaProgress agenda={agenda} index={idx} left={pieces - step} onPick={presenting && !locked ? i => go(i) : undefined} className="min-w-[12rem] flex-1" />
        {presenting && (last && step >= pieces ? (
          rehearsing ? (
            <Button variant="secondary" onClick={leave}>Done rehearsing</Button>
          ) : (
            <Button variant="secondary" disabled={!!busy} onClick={end}>{dress ? 'End rehearsal' : 'End meeting'}</Button>
          )
        ) : (
          <NavArrow label={locked ? 'Close it and go on' : 'Next'} icon={CaretRight} onClick={advance} />
        ))}
        {/* Hidden on a title with its own big Kers (not the hello slide: the QR has his place) and on an arcade podium with names (it hosts its own). */}
        <PresenterKers className={cn('ml-2 shrink-0', ((kind === 'title' && live && !ended && !joinQr) || (kind === 'podium' && arcade && boardScores.on && !!boardScores.scores?.top.length)) && 'invisible')} mood={kers.mood} size={kind === 'podium' || (joinQr && live) ? 48 : 36} />
      </footer>

      {/* The arcade look: a moment's word over the stage (never takes a click), and who just connected. */}
      {moment && <MomentFlash key={moment.at} moment={moment.kind} className={cn('z-30', sidePad)} />}
      {ticker && newestJoin && <JoinTicker name={ticker} className="fixed bottom-16 left-10 z-10" />}

      {sheet === 'keys' && <ShortcutsSheet rehearsing={rehearsing} onClose={() => setSheet(null)} onTour={startTour} />}
      {sheet === 'remote' && <RemoteSheet onClose={() => setSheet(null)} />}
      {sheet === 'join' && meeting.rehearsalCode && <JoinSheet path={rehearsalPath(meeting.rehearsalCode)} onClose={() => setSheet(null)} />}
      {tourOpen && <PresenterTour onClose={closeTour} onStep={setTourStep} />}
    </Shell>
  )
}

/** Rehearsal's "▸ … connected" names: the sample room's, on stage. */
const REHEARSE_JOINS = sampleParticipants(REHEARSE_ROOM).filter(p => !p.offStage && p.nickname).map(p => p.nickname!)

/** What the tour's "questions" step points at, when the room hasn't asked anything yet. */
const SAMPLE_POP: PublicQuestion = { id: 'tour-sample', text: 'Questions from the room pop up here, like this one.', votes: 3, answered: false, at: '2026-01-01T00:00:00.000Z' }

/** Who's in: a count and a live dot, never a face or a name. */
function RoomPresence({ count }: { count: number }) {
  return (
    <p data-tour="room" className="flex items-center gap-2 whitespace-nowrap text-[14px] text-ink-soft">
      <span aria-hidden className="size-2 rounded-full bg-matcha" />
      <span><span className="hud text-ink tabular-nums">{count}</span> joined</span>
    </p>
  )
}

function NavArrow({ label, icon, disabled, onClick }: { label: string; icon: typeof CaretLeft; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={`${label} (${label === 'Back' ? '←' : '→'})`}
      disabled={disabled}
      onClick={onClick}
      // Muted ink at full strength (7:1), not half opacity; 44px to the hand.
      className="press-sm hit-area relative inline-flex size-8 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors duration-150 ease-(--motion-out) hover:bg-kinu/70 hover:text-ink disabled:pointer-events-none disabled:opacity-25"
    >
      <Icon icon={icon} size="sm" weight="bold" />
    </button>
  )
}

/** Full screen, no site chrome. */
function Shell({ look, children }: { look: MeetTheme; children: React.ReactNode }) {
  // The meeting's look (lib/meet/theme.ts): its scope on the screen's root.
  const theme = meetThemeProps(look)
  useBodyLook(look)
  return <div data-meet-theme={theme['data-meet-theme']} className={cn(theme.className, 'fixed inset-0 z-(--z-overlay) flex flex-col bg-parchment text-ink')}>{children}</div>
}
