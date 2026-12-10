'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, ArrowsOutSimple, CaretLeft, CaretRight, PencilSimple, Play, X } from '@phosphor-icons/react/dist/ssr'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/lib/utils/cn'
import { lookOf, meetThemeProps, type MeetTheme } from '@/lib/meet/theme'
import { useBodyLook } from '@/components/meet/Arcade'
import { CLOSE_LABEL, KIND_NAME } from '@/components/meet/ActivityPanel'
import { CountdownRing, useCountdown } from '@/components/meet/CountdownRing'
import { buzz } from '@/components/meet/PhoneFun'
import { upNext } from '@/components/meet/MemeSlide'
import { remoteNav } from '@/lib/meet/clicker'
import { isQuiz } from '@/lib/meet/bossStages'
import { EXTEND_S } from '@/lib/meet/timer'
import { notesDraft, type NotesDraft } from '@/lib/meet/notesEdit'
import { LIMITS, type Segment } from '@/lib/meeting'
import type { PublicActivity } from '@/lib/meet/activity'
import type { PublicQuestion } from '@/lib/meet/questions'

type Call = (action: string, payload?: Record<string, unknown>, done?: string) => Promise<unknown>

/** How long a new question flashes on the remote before it goes (it stays in the screen's queue). */
export const FLASH_MS = 9_000

/**
 * The presenter's phone as a remote (docs/08-meeting-mode-v2.md, Batch 4):
 * /meet/present opened on a phone, signed in as the presenter. It sends the
 * laptop's own actions (goto, open / close / extend activity, show a
 * question), so the big screen follows; the last action wins.
 *
 * Only what runs the meeting:
 *   top      slide n / N (and dots while the slide still builds: its
 *            cards and questions arrive one Next at a time, lib/meet/builds.ts);
 *            a new question flashes here (Spotlight or Dismiss,
 *            gone on its own after FLASH_MS); the spotlit one, to put away
 *   slide    its title; the open activity's ring, +30s and Close
 *   notes    big enough to read at arm's length; Edit saves them to the
 *            agenda (only that slide's notes; allowed live, never shown)
 *   thumb    Back and Next, big. While the slide's activity is open Back is
 *            off and Next closes it, as on the laptop (lib/meet/clicker.ts).
 *            Next and Back step a build first: the screen (PresenterView)
 *            owns the step and keeps it with the place
 */
export function PresenterRemote({
  agenda,
  idx,
  activity,
  busy,
  now,
  refresh,
  onNext,
  onBack,
  build,
  call,
  onClose,
  rehearsal,
  questions,
  shownId,
  onAnswer,
  pops,
  onSpotlight,
  onDismiss,
  onScreenView,
  onSaveNotes,
}: {
  agenda: Segment[]
  idx: number
  /** The slide's activity as the room shows it (an activity slide's own, a results slide's `of`). */
  activity: PublicActivity | null
  busy: string | null
  now: () => number
  refresh?: () => void
  /** The screen's → and ←: the next (or last) piece of a building slide, else the next (or previous) slide. */
  onNext: () => void
  onBack: () => void
  /** This slide's build: how many pieces are in, of how many (0 of 0: it doesn't build). */
  build: { step: number; pieces: number }
  call: Call
  /** Close it: on to its results slide if that's next, else in place (the laptop's "Close voting"). */
  onClose: () => void
  /** A rehearsal: the live one (with phones) or the solo preview. */
  rehearsal?: boolean
  questions: PublicQuestion[]
  shownId: string | null
  onAnswer: (id: string, answered: boolean) => void
  /** New questions waiting to pop (lib/meet/questionPops.ts), oldest first. */
  pops: PublicQuestion[]
  onSpotlight: (id: string) => void
  /** Handled here (it stays in the queue): Dismiss, or the flash running out. */
  onDismiss: (id: string) => void
  /** Show the full presenter screen here instead. */
  onScreenView: () => void
  /** Save this slide's notes; resolves to whether it saved. */
  onSaveNotes: (segmentId: string, draft: NotesDraft) => Promise<boolean>
}) {
  const seg = agenda[idx]
  const nav = remoteNav(agenda, idx, activity)
  const own = nav.action ? activity : null
  const countdown = useCountdown(own, now, refresh)
  const theme = meetThemeProps(lookOf(agenda))
  useBodyLook(lookOf(agenda))
  const shown = shownId ? questions.find(q => q.id === shownId) ?? null : null

  return (
    <div data-meet-theme={theme['data-meet-theme']} className={cn(theme.className, 'fixed inset-0 z-(--z-overlay) flex flex-col overflow-x-hidden bg-parchment text-ink')}>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        <p className="hud text-[20px] leading-none text-ink">
          <span className="sr-only">Slide </span>
          <span className="tabular-nums">{idx + 1}</span>
          <span className="text-ink-muted"><span aria-hidden>/</span><span className="sr-only"> of </span><span className="tabular-nums">{agenda.length}</span></span>
        </p>
        {build.pieces > 0 && <BuildDots step={build.step} pieces={build.pieces} />}
        {rehearsal && <span className="inline-flex h-6 items-center rounded-[4px] border border-border-strong px-2 text-[12px] text-ink-muted">Rehearsal</span>}
        <Button variant="ghost" onClick={onScreenView} className="ml-auto">Screen view</Button>
      </header>

      <QuestionFlash pops={pops} busy={!!busy} onSpotlight={onSpotlight} onDismiss={onDismiss} />

      {shown && (
        <section aria-label="On screen" className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2">
          <Icon icon={ArrowsOutSimple} size="sm" weight="bold" className="shrink-0 text-ink-muted" />
          <p className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug text-ink"><span className="sr-only">On screen: </span>{shown.text}</p>
          <Button variant="secondary" disabled={!!busy} onClick={() => onAnswer(shown.id, true)} aria-label="Answered: put it away">Put away</Button>
        </section>
      )}

      <main className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-4">
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink text-balance line-clamp-2">{own?.prompt || seg?.title || memeName(seg) || 'Untitled slide'}</h1>

        {own && nav.action === 'close' && (
          <section aria-label={KIND_NAME[own.kind]} className="mt-4">
            <div className="flex items-center gap-3">
              {countdown && <CountdownRing countdown={countdown} size="phone" />}
              <p className="min-w-0 flex-1 text-[15px] text-ink-soft"><span className="hud text-ink">{own.answered}</span> answered</p>
              {countdown && (
                <Button variant="secondary" disabled={!!busy} onClick={() => call('extend_activity', { activity_id: own.id })} aria-label={`Add ${EXTEND_S} seconds`}>+{EXTEND_S}s</Button>
              )}
            </div>
            <Button icon={ArrowRight} disabled={!!busy} onClick={onClose} className="mt-3 h-12! w-full justify-center text-[17px]!">
              {CLOSE_LABEL[own.kind]}
            </Button>
          </section>
        )}
        {/* Going to an activity slide opens it; this is only for when that didn't happen. */}
        {own && nav.action === 'open' && (
          <Button icon={Play} disabled={!!busy} onClick={() => call('open_activity', { activity_id: own.id })} className="mt-4 h-12! w-full justify-center text-[17px]!">
            {isQuiz(own.kind) ? 'Open it' : `Open the ${KIND_NAME[own.kind].toLowerCase()}`}
          </Button>
        )}

        {seg && seg.slide !== 'meme' && <RemoteNotes key={seg.id} seg={seg} onSave={onSaveNotes} />}
      </main>

      <footer className="grid shrink-0 grid-cols-2 gap-3 border-t border-border px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3">
        <RemoteButton label="Back" icon={CaretLeft} disabled={(nav.prev === null && build.step === 0) || nav.locked || !!busy} onClick={onBack} />
        <RemoteButton label="Next" icon={CaretRight} disabled={(nav.next === null && build.step >= build.pieces) || !!busy} onClick={onNext} trailing />
      </footer>
    </div>
  )
}

/** A building slide's pieces, quietly: a dot each, filled once it's on the screen. */
function BuildDots({ step, pieces }: { step: number; pieces: number }) {
  return (
    <p className="flex items-center gap-1">
      <span className="sr-only">{step} of {pieces} pieces shown</span>
      {Array.from({ length: pieces }, (_, i) => (
        <span key={i} aria-hidden className={cn('size-1.5 rounded-full', i < step ? 'bg-ink-soft' : 'border border-ink-muted')} />
      ))}
    </p>
  )
}

/**
 * A new question, flashed: the newest waiting, big, with Spotlight (on the
 * big screen, as S) and Dismiss (as X); "+n" when more came in. Left alone
 * it goes after FLASH_MS (handled here, still in the screen's queue), and
 * the next one waiting flashes. A finger on the card (or keyboard focus)
 * holds it; letting go starts its seconds again. A short buzz as one lands.
 */
function QuestionFlash({ pops, busy, onSpotlight, onDismiss }: { pops: PublicQuestion[]; busy: boolean; onSpotlight: (id: string) => void; onDismiss: (id: string) => void }) {
  const q = pops.length ? pops[pops.length - 1] : null
  const more = pops.length - 1
  const qid = q?.id ?? null
  // Held by id, so a card that leaves mid-press never holds the next one.
  const [heldId, setHeldId] = useState<string | null>(null)
  const held = !!qid && heldId === qid

  const expire = useRef(onDismiss)
  useEffect(() => {
    expire.current = onDismiss
  })
  useEffect(() => {
    if (!qid || held) return
    const id = setTimeout(() => expire.current(qid), FLASH_MS)
    return () => clearTimeout(id)
  }, [qid, held])

  const buzzed = useRef(new Set<string>())
  useEffect(() => {
    if (!qid || buzzed.current.has(qid)) return
    buzzed.current.add(qid)
    buzz(30)
  }, [qid])

  return (
    <>
      <p role="status" className="sr-only">{q ? `New question: ${q.text}` : ''}</p>
      {q && (
        <section
          aria-label="New question"
          onPointerDown={() => setHeldId(q.id)}
          onPointerUp={() => setHeldId(null)}
          onPointerCancel={() => setHeldId(null)}
          onFocus={e => { if (e.target.matches(':focus-visible')) setHeldId(q.id) }}
          onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeldId(null) }}
          className="shrink-0 px-4 pt-3"
        >
          <div key={q.id} className="animate-fade-up relative overflow-hidden rounded-(--radius-card) border-2 border-saffron bg-saffron-light px-4 pb-4 pt-3">
            {more > 0 && (
              <p className="hud absolute right-3 top-2.5 text-[17px] leading-none text-ink-muted">
                +{more}<span className="sr-only"> more</span>
              </p>
            )}
            <p className={cn('line-clamp-4 text-[20px] font-medium leading-snug text-ink text-pretty', more > 0 && 'pr-9')}>{q.text}</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Button variant="secondary" icon={ArrowsOutSimple} disabled={busy} onClick={() => onSpotlight(q.id)} className="h-12! justify-center text-[17px]! text-ink!">Spotlight</Button>
              <Button variant="secondary" icon={X} onClick={() => onDismiss(q.id)} className="h-12! justify-center text-[17px]!">Dismiss</Button>
            </div>
            {!held && <span aria-hidden className="meet-flash-clock absolute inset-x-0 bottom-0 h-1 bg-saffron" style={{ animationDuration: `${FLASH_MS}ms` }} />}
          </div>
        </section>
      )}
    </>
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

  const empty = !say && !points.length
  return (
    <section aria-label="Your notes" className="relative mt-4 rounded-(--radius-card) border border-dashed border-border-strong py-3 pl-4 pr-3">
      <Button
        variant="ghost"
        icon={PencilSimple}
        aria-label={empty ? 'Add notes' : 'Edit notes'}
        onClick={() => { setDraft(notesDraft(prep)); setEditing(true) }}
        className="absolute right-2 top-2"
      >
        {empty ? 'Add' : 'Edit'}
      </Button>
      {say && <p className="mr-16 text-[19px] font-medium leading-snug text-ink text-pretty">{say}</p>}
      {points.length > 0 && (
        <ul className={cn('space-y-2', say ? 'mt-3' : 'mr-16')}>
          {points.map((p, i) => (
            <li key={i} className="flex gap-3 text-[17px] leading-snug text-ink-soft">
              <span aria-hidden className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-ink-muted" />
              {p}
            </li>
          ))}
        </ul>
      )}
      {empty && <p className="py-1.5 text-[15px] text-ink-muted">No notes.</p>}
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
        <Button variant="ghost" onClick={onScreenView} className="ml-auto">Screen view</Button>
      </header>
      <main className="m-auto max-w-[30ch] px-6 text-center">
        <p className="text-[14px] text-ink-muted">{label}</p>
        <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">Remote ready</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-ink-soft">Start the meeting on your laptop.</p>
      </main>
    </div>
  )
}

/** Back and Next: big keys for the thumb (a keycap in the arcade look). */
function RemoteButton({ label, icon, disabled, onClick, trailing }: { label: string; icon: typeof CaretLeft; disabled: boolean; onClick: () => void; trailing?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="meet-key press inline-flex h-16 items-center justify-center gap-2 rounded-(--radius-card) bg-kinu/70 text-[19px] font-medium text-ink outline-none hover:bg-kinu focus-visible:ring-2 focus-visible:ring-ink/60 disabled:opacity-35"
    >
      {!trailing && <Icon icon={icon} size="md" weight="bold" />}
      {label}
      {trailing && <Icon icon={icon} size="md" weight="bold" />}
    </button>
  )
}

/** A meme slide has no title: name it by who's up next, else its caption, else just "Meme". */
function memeName(seg: Segment | null | undefined): string | null {
  if (seg?.slide !== 'meme') return null
  const caption = seg.meme?.caption?.trim()
  const next = upNext(caption)
  if (next) return `Up next: ${next.name}`
  if (caption) return caption
  // Kers' own panels: who's talking, so the speaker knows which beat this is ("Kers: The model asks · Your code runs it").
  const labels = (seg.meme?.panels ?? []).map(p => p.label.trim()).filter(Boolean)
  if (labels.length) return `Kers: ${labels.join(' · ')}`
  return seg.meme?.top?.trim() || (seg.meme?.src ? 'Image' : 'Meme')
}
