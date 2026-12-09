'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { CaretUp, Check, X } from '@phosphor-icons/react/dist/ssr'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { Input } from '@/components/ui/Input'
import { Sheet } from '@/components/ui/Sheet'
import { cn } from '@/lib/utils/cn'
import { useReduceMotionSetting } from '@/lib/a11y/motionPreference'
import { openCount, QUESTION_MAX, type PublicQuestion } from '@/lib/meet/questions'
import { REACT_GAP_MS, REACTION_EMOJI, REACTION_LABEL, REACTIONS, reactionBursts, type Reaction, type ReactionTotals } from '@/lib/meet/reactions'
import { PACE_GAP_MS, PACE_LABEL, PACE_WINDOW_MS, PACES, type Pace } from '@/lib/meet/pace'

/**
 * Meeting mode's extras (docs/08-meeting-mode-v2.md, Batch 4, migration 051),
 * kept small and quiet:
 *
 *   phones      RoomDock: one slim row under the page (🔥 😂 👏, "Ask"
 *               opening a sheet to send a question and upvote others',
 *               and "Pace" with the speaker-only pair)
 *   the screen  ReactionFloats (what's new floats up and fades; under
 *               reduced motion only a quiet count), QuestionQueue (the
 *               presenter's side panel, Q), HiddenWords (a word cloud's
 *               hidden words, to bring back). New questions popping up and
 *               the spotlit one: QuestionPops.tsx
 */

/** The OS setting or the in-app Reduce motion switch. */
function useReducedMotion(): boolean {
  const setting = useReduceMotionSetting()
  const [os, setOs] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setOs(mq.matches)
    const first = setTimeout(on, 0)
    mq.addEventListener('change', on)
    return () => {
      clearTimeout(first)
      mq.removeEventListener('change', on)
    }
  }, [])
  return os || setting
}

// ─── Reactions ─────────────────────────────────────────────────────────────

type Float = { id: number; r: Reaction; x: number; delay: number }

/**
 * The shared screen's reactions: each new one (the room's totals moved)
 * floats up from the bottom corner and fades, ~2.4 s. Decorative (aria-hidden).
 * Under reduced motion nothing moves: a quiet running count instead.
 */
export function ReactionFloats({ totals, className }: { totals: ReactionTotals | null | undefined; className?: string }) {
  const reduce = useReducedMotion()
  const prev = useRef<ReactionTotals | null>(null)
  const seq = useRef(0)
  const [floats, setFloats] = useState<Float[]>([])
  useEffect(() => {
    const was = prev.current
    prev.current = totals ? { ...totals } : null
    if (reduce) return
    const burst = reactionBursts(was, totals)
    if (!burst.length) return
    const add = burst.map((r, i) => ({ id: ++seq.current, r, x: Math.round(Math.random() * 96), delay: i * 140 }))
    const id = setTimeout(() => setFloats(f => [...f, ...add].slice(-24)), 0)
    return () => clearTimeout(id)
  }, [totals, reduce])
  const done = useCallback((id: number) => setFloats(f => f.filter(x => x.id !== id)), [])

  if (reduce) {
    const any = totals && REACTIONS.some(r => totals[r] > 0)
    if (!any) return null
    return (
      <p className={cn('pointer-events-none flex items-center gap-3 text-footnote text-ink-muted', className)}>
        <span className="sr-only">Reactions:</span>
        {REACTIONS.map(r => (
          <span key={r} className="tabular">
            <span aria-hidden>{REACTION_EMOJI[r]}</span> {totals![r]}
            <span className="sr-only"> {REACTION_LABEL[r]}</span>
          </span>
        ))}
      </p>
    )
  }
  return (
    <div aria-hidden className={cn('pointer-events-none relative h-0 w-32', className)}>
      {floats.map(f => (
        <FloatingEmoji key={f.id} f={f} onDone={done} />
      ))}
    </div>
  )
}

function FloatingEmoji({ f, onDone }: { f: Float; onDone: (id: number) => void }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const drift = (f.x % 2 ? 1 : -1) * (8 + (f.x % 18))
    const anim = el.animate(
      [
        { transform: 'translate(0, 0) scale(0.6)', opacity: 0 },
        { transform: `translate(${drift / 2}px, -50px) scale(1)`, opacity: 1, offset: 0.18 },
        { transform: `translate(${drift}px, -240px) scale(1)`, opacity: 0 },
      ],
      { duration: 2400, delay: f.delay, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'both' },
    )
    anim.onfinish = () => onDone(f.id)
    return () => anim.cancel()
  }, [f, onDone])
  return (
    <span ref={ref} className="absolute bottom-0 text-[28px] leading-none opacity-0" style={{ left: f.x }}>
      {REACTION_EMOJI[f.r]}
    </span>
  )
}

/**
 * The phone's dock: one slim row (56 px) under the page, never over it.
 * 🔥 😂 👏, "Ask" (the sheet: send a question, upvote others'), and with
 * `onPace` (migration 053) a small "Pace" button whose popover holds the
 * speaker-only pair, "Too fast" / "Lost me" (lib/meet/pace.ts). A reaction
 * is sent; the server drops one that comes too fast.
 */
export function RoomDock({
  onReact,
  onPace,
  questions,
  voted,
  shownId = null,
  onAsk,
  onVote,
}: {
  onReact: (r: Reaction) => void
  onPace?: (p: Pace) => void
  questions: PublicQuestion[]
  voted: string[]
  /** The one on the big screen now: marked in the list. */
  shownId?: string | null
  /** Send it: resolves to an error or Kers' quiet drop message to show, or null when it went. */
  onAsk: (text: string) => Promise<string | null>
  onVote: (id: string, on: boolean) => void
}) {
  const [cool, setCool] = useState(false)
  const [asking, setAsking] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const tap = (r: Reaction) => {
    if (cool) return
    onReact(r)
    setCool(true)
    timer.current = setTimeout(() => setCool(false), REACT_GAP_MS)
  }
  const waiting = openCount(questions)
  return (
    <div className="sticky bottom-0 z-10 border-t border-border bg-parchment pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex h-14 w-full max-w-[440px] items-center gap-1 px-2 @3xl:max-w-[1100px] @3xl:px-8">
        <div role="group" aria-label="React" className="flex items-center">
          {REACTIONS.map(r => (
            <button
              key={r}
              type="button"
              aria-label={REACTION_LABEL[r]}
              onClick={() => tap(r)}
              aria-disabled={cool}
              className={cn('press-sm inline-flex size-11 items-center justify-center rounded-full text-[22px] transition-opacity hover:bg-fill', cool && 'opacity-50')}
            >
              <span aria-hidden>{REACTION_EMOJI[r]}</span>
            </button>
          ))}
        </div>
        {/* Ask stands apart at the far edge: reactions are taps, Ask opens a sheet. */}
        <button type="button" onClick={() => setAsking(true)} aria-haspopup="dialog" className="meet-key press-sm ml-auto inline-flex h-11 items-center gap-2 rounded-full bg-kinu/70 px-4 text-[16px] font-medium text-ink hover:bg-kinu">
          Ask
          {waiting > 0 && <span className="tabular-nums text-ink-muted" aria-label={`${waiting} ${waiting === 1 ? 'question' : 'questions'}`}>{waiting}</span>}
        </button>
        {onPace && <PaceMenu onPace={onPace} className="ml-auto" />}
      </div>
      {asking && (
        <Sheet title="Ask anything" subtitle="Anonymous: nobody sees it was you." onClose={() => setAsking(false)} className="bg-paper! backdrop-blur-none!">
          <AskPanel questions={questions} voted={voted} shownId={shownId} onAsk={onAsk} onVote={onVote} />
        </Sheet>
      )}
    </div>
  )
}

/**
 * "Pace": a small button, and a popover with "Too fast" / "Lost me", for the
 * speaker's phone only, never the shared screen. The one tapped stays marked
 * while it counts (a minute); another tap inside the server's gap is ignored.
 */
function PaceMenu({ onPace, className }: { onPace: (p: Pace) => void; className?: string }) {
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState<{ pace: Pace; at: number } | null>(null)
  const [said, setSaid] = useState('')
  const clear = useRef<ReturnType<typeof setTimeout> | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const menuId = useId()
  useEffect(() => () => { if (clear.current) clearTimeout(clear.current) }, [])
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  // `now`: the click's own time stamp (page time), enough to space taps.
  const tap = (p: Pace, now: number) => {
    setOpen(false)
    if (sent && now - sent.at < PACE_GAP_MS) return
    onPace(p)
    setSent({ pace: p, at: now })
    setSaid(`${PACE_LABEL[p]}: sent to the speaker only.`)
    if (clear.current) clearTimeout(clear.current)
    clear.current = setTimeout(() => setSent(null), PACE_WINDOW_MS)
  }
  return (
    <div ref={box} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls={menuId}
        className={cn('meet-key press-sm inline-flex h-11 items-center rounded-full px-4 text-[16px] font-medium', sent ? 'bg-ink text-parchment' : 'bg-kinu/70 text-ink-soft hover:bg-kinu hover:text-ink')}
      >
        {sent ? PACE_LABEL[sent.pace] : 'Pace'}
      </button>
      {open && (
        <div id={menuId} role="group" aria-label="Pace, for the speaker only" className="meet-card absolute bottom-full right-0 mb-2 w-48 rounded-[12px] border border-border bg-paper p-2 shadow-[0_8px_24px_var(--shadow-tint)]">
          {PACES.map(p => (
            <button key={p} type="button" onClick={e => tap(p, e.timeStamp)} aria-pressed={sent?.pace === p} className="flex h-11 w-full items-center rounded-[8px] px-3 text-left text-[16px] text-ink hover:bg-fill">
              {PACE_LABEL[p]}
            </button>
          ))}
          <p className="px-3 pb-1 pt-0.5 text-[13px] text-ink-muted">Only the speaker sees it.</p>
        </div>
      )}
      <span role="status" className="sr-only">{said}</span>
    </div>
  )
}

// ─── Ask anything (phones) ─────────────────────────────────────────────────

/**
 * Ask anything, in the dock's sheet: a line to type a question (anonymous,
 * 200 characters) and the queue to upvote, most votes first. Answered ones
 * sink, in muted ink.
 */
function AskPanel({
  questions,
  voted,
  shownId,
  onAsk,
  onVote,
}: {
  questions: PublicQuestion[]
  voted: string[]
  shownId: string | null
  onAsk: (text: string) => Promise<string | null>
  onVote: (id: string, on: boolean) => void
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim() || busy) return
    setBusy(true)
    setNote(null)
    const said = await onAsk(text.trim())
    setBusy(false)
    if (said) setNote(said)
    else {
      setText('')
      setNote('Sent. Nobody sees it was you.')
    }
  }
  return (
    <div className="px-(--pad-card) pb-5 pt-4">
      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="meet-ask" className="sr-only">Your question</label>
        <Input id="meet-ask" value={text} onChange={e => setText(e.target.value)} maxLength={QUESTION_MAX} placeholder="Your question" autoComplete="off" className="h-11 min-w-0 flex-1 text-[16px]" />
        <Button type="submit" disabled={busy || !text.trim()} className="h-11! px-4!">{busy ? 'Sending…' : 'Send'}</Button>
      </form>
      {note && <p role="status" className="mt-2 text-[14px] text-ink-muted">{note}</p>}
      {questions.length > 0 && (
        <ul className="mt-4 space-y-2">
          {questions.map(q => {
            const mine = voted.includes(q.id)
            return (
              // Answered reads as muted ink, not faded opacity (which fell under 3:1).
              <li key={q.id} className="flex items-start gap-3 py-1">
                <button
                  type="button"
                  onClick={() => onVote(q.id, !mine)}
                  disabled={q.answered && !mine}
                  aria-pressed={mine}
                  aria-label={`${mine ? 'Take back your upvote' : 'Upvote'} (${q.votes})`}
                  className={cn('press-sm inline-flex h-11 min-w-12 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-[14px] tabular', mine ? 'bg-ink text-parchment' : 'bg-kinu/70 text-ink-soft hover:bg-kinu')}
                >
                  <Icon icon={CaretUp} size="sm" weight="bold" />
                  {q.votes}
                </button>
                <p className={cn('min-w-0 flex-1 pt-3 text-[16px] leading-snug text-pretty', q.answered ? 'text-ink-muted' : 'text-ink')}>
                  {q.text}
                  {q.answered && <span className="ml-2 text-[14px] text-ink-muted">· answered</span>}
                  {q.id === shownId && !q.answered && <span className="ml-2 text-[14px] text-ink-muted">· on screen</span>}
                </p>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// ─── The presenter's side ──────────────────────────────────────────────────

/**
 * The presenter's question queue, a side panel (Q): most votes first, each
 * with "Show" (pull it onto the slide; "Take down" when it's up) and
 * "Answered". Text and counts only: nobody's name, ever.
 */
export function QuestionQueue({
  questions,
  shownId,
  ready,
  busy,
  onShow,
  onAnswer,
  onClose,
  className,
}: {
  questions: PublicQuestion[]
  shownId: string | null
  /** False before migration 051. */
  ready: boolean
  busy?: boolean
  onShow: (id: string | null) => void
  onAnswer: (id: string, answered: boolean) => void
  onClose?: () => void
  className?: string
}) {
  const waiting = openCount(questions)
  return (
    <aside aria-label="Questions from the room" className={cn('flex flex-col rounded-(--radius-card) border border-border bg-parchment', className)}>
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border pl-4 pr-2">
        <p className="text-footnote font-medium text-ink">Questions</p>
        <p className="text-footnote text-ink-muted">{waiting} waiting</p>
        {onClose && <Button variant="ghost" icon={X} onClick={onClose} aria-label="Close questions" className="ml-auto" />}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {!ready ? (
          <p className="text-footnote text-ink-muted">Ask-anything needs migration 051.</p>
        ) : !questions.length ? (
          <p className="text-footnote text-ink-muted">No questions yet. Phones ask from /meet.</p>
        ) : (
          <ul className="space-y-3">
            {questions.map(q => (
              <li key={q.id} className={cn('rounded-(--radius-control) px-2 py-2', q.id === shownId && 'bg-fill')}>
                <p className={cn('text-[13px] leading-snug text-pretty', q.answered ? 'text-ink-muted' : 'text-ink')}>{q.text}</p>
                <div className="mt-1 flex items-center gap-1">
                  <span className="mr-auto inline-flex items-center gap-1 text-footnote tabular text-ink-muted">
                    <Icon icon={CaretUp} size="sm" weight="bold" />
                    {q.votes}
                  </span>
                  {!q.answered && (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => onShow(q.id === shownId ? null : q.id)}>
                      {q.id === shownId ? 'Take down' : 'Show on screen'}
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" icon={q.answered ? undefined : Check} disabled={busy} onClick={() => onAnswer(q.id, !q.answered)}>
                    {q.answered ? 'Not answered' : 'Answered'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  )
}

/**
 * A word cloud's hidden words, under the cloud on the presenter screen:
 * "Hidden (n)", each to bring back. Nothing until a word is hidden (how to
 * hide one is in the `?` sheet, and on each word's tooltip).
 */
export function HiddenWords({ words, onUnhide, busy }: { words: string[]; onUnhide: (word: string) => void; busy?: boolean }) {
  const [open, setOpen] = useState(false)
  if (!words.length) return null
  return (
    <div className="mt-2 flex shrink-0 flex-wrap items-center gap-2 text-footnote text-ink-muted">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="press-sm hit-area relative inline-flex h-8 items-center rounded-full px-2 underline-offset-2 hover:text-ink hover:underline">
        Hidden ({words.length})
      </button>
      {open &&
        words.map(w => (
          <button key={w} type="button" disabled={busy} onClick={() => onUnhide(w)} title="Show it again" className="press-sm hit-area relative inline-flex h-8 items-center gap-2 rounded-full bg-fill px-3 text-ink-soft line-through decoration-ink-muted/60 hover:text-ink hover:no-underline">
            {w}
          </button>
        ))}
    </div>
  )
}
