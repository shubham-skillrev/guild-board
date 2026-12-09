'use client'

import { useEffect, useId, useState } from 'react'
import { ArrowRight, CaretLeft, CaretRight, PencilSimple, Play } from '@phosphor-icons/react/dist/ssr'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/lib/utils/cn'
import { lookOf, meetThemeProps, type MeetTheme } from '@/lib/meet/theme'
import { useBodyLook } from '@/components/meet/Arcade'
import { CLOSE_LABEL, KIND_NAME } from '@/components/meet/ActivityPanel'
import { CountdownRing, useCountdown } from '@/components/meet/CountdownRing'
import { QuestionQueue } from '@/components/meet/RoomExtras'
import { QuestionPopCard } from '@/components/meet/QuestionPops'
import { POP_SHOWN } from '@/lib/meet/questionPops'
import { remoteNav } from '@/lib/meet/clicker'
import { isQuiz } from '@/lib/meet/bossStages'
import { EXTEND_S } from '@/lib/meet/timer'
import { notesDraft, type NotesDraft } from '@/lib/meet/notesEdit'
import { PACES, paceGauge, paceLevel, paceLine, type PaceSignal } from '@/lib/meet/pace'
import { LIMITS, type Segment } from '@/lib/meeting'
import type { PublicActivity } from '@/lib/meet/activity'
import type { PublicQuestion } from '@/lib/meet/questions'

type Call = (action: string, payload?: Record<string, unknown>, done?: string) => Promise<unknown>

/** How often the remote asks for the room's pace (it's never broadcast). */
const PACE_POLL_MS = 5_000

/**
 * The room's pace signals for the remote (GET /api/admin/meeting/pace):
 * undefined while the first read is out, null when migration 053 isn't
 * there (the gauge stays hidden). Polled while the page is visible.
 */
export function usePaceSignals(cycleId: string, on: boolean): PaceSignal[] | null | undefined {
  const [signals, setSignals] = useState<PaceSignal[] | null | undefined>(undefined)
  useEffect(() => {
    if (!on) return
    let alive = true
    const tick = async () => {
      if (document.hidden) return
      try {
        const res = await fetch(`/api/admin/meeting/pace?cycle_id=${encodeURIComponent(cycleId)}`, { cache: 'no-store' })
        if (!res.ok || !alive) return
        const data = await res.json()
        setSignals(data?.ready ? (Array.isArray(data.signals) ? data.signals : []) : null)
      } catch {
        /* offline for a moment */
      }
    }
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, PACE_POLL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      alive = false
      clearTimeout(first)
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [cycleId, on])
  return signals
}

/**
 * The presenter's phone as a remote (docs/08-meeting-mode-v2.md, Batch 4):
 * /meet/present opened on a phone, signed in as the presenter. It sends the
 * laptop's own actions (goto, open / close / extend activity, show a
 * question), so the big screen follows; the last action wins.
 *
 *   top      where the deck is, and what's next; the pace gauge (only here,
 *            never on the shared screen)
 *   activity the slide's own: its ring, +30s, and the one saffron button
 *   notes    big enough to read at arm's length; Edit saves them to the
 *            agenda (only that slide's notes; allowed live, never shown)
 *   questions new ones as cards, Spotlight or Dismiss (as on the laptop);
 *            the spotlit one with "Answered"; then the whole queue
 *   thumb    Back and Next, big. While the slide's activity is open Back is
 *            off and Next closes it, as on the laptop (lib/meet/clicker.ts)
 */
export function PresenterRemote({
  label,
  agenda,
  idx,
  activity,
  participants,
  busy,
  now,
  t,
  refresh,
  go,
  call,
  onClose,
  rehearsal,
  questions,
  shownId,
  extrasReady,
  onShow,
  onAnswer,
  pops,
  onSpotlight,
  onDismiss,
  onScreenView,
  onSaveNotes,
  pace,
}: {
  label: string
  agenda: Segment[]
  idx: number
  /** The slide's activity as the room shows it (an activity slide's own, a results slide's `of`). */
  activity: PublicActivity | null
  participants: number
  busy: string | null
  now: () => number
  /** The time, ticking each second: the pace gauge fades by it. */
  t: number
  refresh?: () => void
  go: (to: number) => void
  call: Call
  /** Close it: on to its results slide if that's next, else in place (the laptop's "Close voting"). */
  onClose: () => void
  /** A rehearsal: the live one (with phones) or the solo preview. */
  rehearsal?: boolean
  questions: PublicQuestion[]
  shownId: string | null
  extrasReady: boolean
  onShow: (id: string | null) => void
  onAnswer: (id: string, answered: boolean) => void
  /** New questions waiting to pop (lib/meet/questionPops.ts), oldest first. */
  pops: PublicQuestion[]
  onSpotlight: (id: string) => void
  onDismiss: (id: string) => void
  /** Show the full presenter screen here instead. */
  onScreenView: () => void
  /** Save this slide's notes; resolves to whether it saved. */
  onSaveNotes: (segmentId: string, draft: NotesDraft) => Promise<boolean>
  /** The room's pace signals; null or undefined: no gauge (migration 053 missing, or not read yet). */
  pace?: PaceSignal[] | null
}) {
  const seg = agenda[idx]
  const next = agenda[idx + 1] ?? null
  const nav = remoteNav(agenda, idx, activity)
  const own = nav.action ? activity : null
  const countdown = useCountdown(own, now, refresh)
  const theme = meetThemeProps(lookOf(agenda))
  useBodyLook(lookOf(agenda))
  const shown = shownId ? questions.find(q => q.id === shownId) ?? null : null
  const newest = pops.slice(-POP_SHOWN).reverse()

  return (
    <div data-meet-theme={theme['data-meet-theme']} className={cn(theme.className, 'fixed inset-0 z-(--z-overlay) flex flex-col bg-parchment text-ink')}>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Remote</p>
        {rehearsal && <span className="inline-flex h-6 items-center rounded-[4px] border border-border-strong px-2 text-[12px] text-ink-muted">Rehearsal</span>}
        <p className="ml-auto flex items-center gap-2 whitespace-nowrap text-footnote text-ink-muted"><span aria-hidden className="size-2 rounded-full bg-matcha" /><span><span className="tabular-nums text-ink">{participants}</span> connected</span></p>
        <Button variant="ghost" onClick={onScreenView}>Screen</Button>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-4">
        <p className="text-[14px] text-ink-muted">
          {label} · <span className="tabular">{idx + 1}</span>/<span className="tabular">{agenda.length}</span>
        </p>
        <h1 className="mt-1 text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink text-balance">{own?.prompt || seg?.title || 'Untitled slide'}</h1>
        <p className="mt-1 text-footnote text-ink-muted">{next ? <>Next: <span className="text-ink-soft">{next.title || 'untitled'}</span></> : 'Last slide.'}</p>

        {pace && <PaceGauge signals={pace} now={t} room={participants} />}

        {own && (
          <section aria-label={KIND_NAME[own.kind]} className="mt-4 rounded-(--radius-card) border border-border px-4 py-4">
            <div className="flex items-center gap-3">
              {countdown && <CountdownRing countdown={countdown} size="phone" />}
              <p className="min-w-0 flex-1 text-footnote text-ink-soft">
                {own.status === 'ready' ? 'Not open yet' : own.status === 'open' ? 'Open' : 'Closed'}
                {own.status !== 'ready' && <> · <span className="tabular text-ink">{own.answered}</span> answered</>}
              </p>
              {own.status === 'open' && countdown && (
                <Button variant="secondary" disabled={!!busy} onClick={() => call('extend_activity', { activity_id: own.id })} aria-label={`Add ${EXTEND_S} seconds`}>+{EXTEND_S}s</Button>
              )}
            </div>
            <Button
              icon={nav.action === 'open' ? Play : nav.action === 'close' ? ArrowRight : undefined}
              variant={nav.action === 'reopen' ? 'secondary' : 'primary'}
              disabled={!!busy}
              onClick={() => (nav.action === 'close' ? onClose() : call('open_activity', { activity_id: own.id }))}
              className="mt-3 h-12! w-full justify-center text-[16px]!"
            >
              {nav.action === 'open' ? (isQuiz(own.kind) ? 'Open it' : `Open the ${KIND_NAME[own.kind].toLowerCase()}`) : nav.action === 'close' ? CLOSE_LABEL[own.kind] : 'Reopen'}
            </Button>
          </section>
        )}

        {shown && (
          <section aria-label="On screen now" className="mt-4 rounded-(--radius-card) border border-border bg-paper px-4 py-4">
            <p className="text-[14px] text-ink-muted">On screen</p>
            <p className="mt-1 text-[18px] font-medium leading-snug text-ink text-pretty">{shown.text}</p>
            <Button variant="secondary" disabled={!!busy} onClick={() => onAnswer(shown.id, true)} className="mt-3 w-full justify-center">Answered: put it away</Button>
          </section>
        )}

        {newest.length > 0 && (
          <section aria-label="New questions" className="mt-4">
            <p className="text-[14px] text-ink-muted">New questions{pops.length > newest.length ? ` · ${pops.length}` : ''}</p>
            <ul className="mt-2 space-y-2">
              {newest.map(q => (
                <QuestionPopCard key={q.id} question={q} size="phone" busy={!!busy} onSpotlight={() => onSpotlight(q.id)} onDismiss={() => onDismiss(q.id)} className="shadow-none" />
              ))}
            </ul>
          </section>
        )}

        {seg && seg.slide !== 'meme' && <RemoteNotes key={seg.id} seg={seg} onSave={onSaveNotes} />}

        {extrasReady && (
          <QuestionQueue className="mt-4 max-h-[60vh] [&_li_p]:text-[15px]!" questions={questions} shownId={shownId} ready={extrasReady} busy={!!busy} onShow={onShow} onAnswer={onAnswer} />
        )}
      </main>

      <footer className="grid shrink-0 grid-cols-2 gap-3 border-t border-border px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3">
        <RemoteButton label="Back" icon={CaretLeft} disabled={nav.prev === null || !!busy} onClick={() => nav.prev !== null && go(nav.prev)} />
        <RemoteButton label="Next" icon={CaretRight} disabled={nav.next === null || !!busy} onClick={() => nav.next !== null && go(nav.next)} trailing />
      </footer>
    </div>
  )
}

/**
 * The slide's notes, big; Edit turns them into the slide editor's two
 * fields ("Say first", up to three points). Saving keeps the form open on
 * failure and says so.
 */
function RemoteNotes({ seg, onSave }: { seg: Segment; onSave: (segmentId: string, draft: NotesDraft) => Promise<boolean> }) {
  const prep = seg.prep
  const say = prep?.opener?.trim()
  const points = prep?.points ?? []
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<NotesDraft>(() => notesDraft(prep))
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const sayId = useId()
  const pointsId = useId()

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setFailed(false)
    const ok = await onSave(seg.id, draft)
    setSaving(false)
    if (ok) setEditing(false)
    else setFailed(true)
  }

  if (editing) {
    return (
      <form onSubmit={save} aria-label="Edit your notes" className="mt-4 space-y-3 rounded-(--radius-card) border border-dashed border-border-strong px-4 py-4">
        <div>
          <label htmlFor={sayId} className="text-footnote font-medium text-ink">Say first</label>
          <textarea
            id={sayId}
            rows={2}
            maxLength={LIMITS.opener}
            value={draft.say}
            onChange={e => setDraft(d => ({ ...d, say: e.target.value }))}
            className="mt-1 block w-full resize-y rounded-(--radius-control) border border-border-strong bg-paper px-3 py-2 text-[16px] leading-relaxed text-ink outline-none focus-visible:ring-2 focus-visible:ring-ink/60"
          />
        </div>
        <div>
          <label htmlFor={pointsId} className="text-footnote font-medium text-ink">Points <span className="font-normal text-ink-muted">· one per line, up to {LIMITS.points}</span></label>
          <textarea
            id={pointsId}
            rows={4}
            value={draft.points}
            onChange={e => setDraft(d => ({ ...d, points: e.target.value }))}
            className="mt-1 block w-full resize-y rounded-(--radius-control) border border-border-strong bg-paper px-3 py-2 text-[16px] leading-relaxed text-ink outline-none focus-visible:ring-2 focus-visible:ring-ink/60"
          />
        </div>
        {failed && <p role="alert" className="text-footnote text-vermillion-text">Not saved. Try again.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => { setDraft(notesDraft(prep)); setFailed(false); setEditing(false) }}>Cancel</Button>
          <Button type="submit" variant="secondary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
        </div>
      </form>
    )
  }

  return (
    <section aria-label="Your notes" className="mt-4 rounded-(--radius-card) border border-dashed border-border-strong px-4 pb-4 pt-3">
      <div className="flex items-center">
        <p className="text-[14px] text-ink-muted">Your notes</p>
        <Button variant="ghost" icon={PencilSimple} onClick={() => { setDraft(notesDraft(prep)); setEditing(true) }} className="-mr-2 ml-auto">
          {say || points.length ? 'Edit' : 'Add'}
        </Button>
      </div>
      {say && <p className="mt-1 text-[19px] font-medium leading-snug text-ink text-pretty">{say}</p>}
      {points.length > 0 && (
        <ul className={cn('space-y-2', say && 'mt-3')}>
          {points.map((p, i) => (
            <li key={i} className="flex gap-3 text-[17px] leading-snug text-ink-soft">
              <span aria-hidden className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-ink-muted" />
              {p}
            </li>
          ))}
        </ul>
      )}
      {!say && !points.length && <p className="mt-1 text-[15px] text-ink-muted">None for this slide.</p>}
    </section>
  )
}

/**
 * The pace gauge: who said "too fast" or "lost" in the last minute, each
 * signal fading as it ages (lib/meet/pace.ts). Quiet: muted ink, thin bars,
 * no colour; "All quiet" when nobody has.
 */
function PaceGauge({ signals, now, room }: { signals: PaceSignal[]; now: number; room: number }) {
  const g = paceGauge(signals, now)
  const any = PACES.some(p => g[p].people > 0)
  return (
    <section aria-label="Pace, the last minute" className="mt-3 rounded-(--radius-card) bg-fill/70 px-4 py-3">
      {!any ? (
        <p className="text-footnote text-ink-muted">Pace · all quiet</p>
      ) : (
        <ul className="space-y-2">
          {PACES.filter(p => g[p].people > 0).map(p => (
            <li key={p} className="flex items-center gap-3">
              <span className="w-32 shrink-0 text-footnote text-ink">{paceLine(p, g[p].people)}</span>
              <span aria-hidden className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-border">
                <span className="block h-full rounded-full bg-ink-soft transition-[width] duration-700" style={{ width: `${Math.round(paceLevel(g[p], room) * 100)}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * Before the meeting starts: the phone is paired (it's the presenter page,
 * signed in) and turns into the remote once the laptop starts.
 */
export function RemoteWaiting({ label, look, onScreenView }: { label: string; look: MeetTheme; onScreenView: () => void }) {
  const theme = meetThemeProps(look)
  useBodyLook(look)
  return (
    <div data-meet-theme={theme['data-meet-theme']} className={cn(theme.className, 'fixed inset-0 z-(--z-overlay) flex flex-col bg-parchment text-ink')}>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Remote</p>
        <Button variant="ghost" onClick={onScreenView} className="ml-auto">Screen</Button>
      </header>
      <main className="m-auto max-w-[30ch] px-6 text-center">
        <p className="text-[14px] text-ink-muted">{label}</p>
        <p className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">Your phone is ready.</p>
        <p className="mt-2 text-[16px] leading-relaxed text-ink-soft">Start the meeting on your laptop and this becomes your remote.</p>
      </main>
    </div>
  )
}

function RemoteButton({ label, icon, disabled, onClick, trailing }: { label: string; icon: typeof CaretLeft; disabled: boolean; onClick: () => void; trailing?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="press inline-flex h-16 items-center justify-center gap-2 rounded-(--radius-card) bg-kinu/70 text-[17px] font-medium text-ink outline-none hover:bg-kinu focus-visible:ring-2 focus-visible:ring-ink/60 disabled:opacity-35"
    >
      {!trailing && <Icon icon={icon} size="md" weight="bold" />}
      {label}
      {trailing && <Icon icon={icon} size="md" weight="bold" />}
    </button>
  )
}
