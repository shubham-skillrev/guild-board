'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { CaretUp, Check, X } from '@phosphor-icons/react/dist/ssr'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { Input } from '@/components/ui/Input'
import { Sheet } from '@/components/ui/Sheet'
import { cn } from '@/lib/utils/cn'
import { useReduceMotionSetting } from '@/lib/a11y/motionPreference'
import { openCount, QUESTION_MAX, type PublicQuestion } from '@/lib/meet/questions'
import { FLASH_MS, noReactions, planStream, REACT_GAP_MS, REACTION_EMOJI, REACTION_LABEL, REACTIONS, reactionBursts, reactionDelta, riseFrames, STREAM_MS, streamLive, type Reaction, type ReactionTotals, type StreamItem } from '@/lib/meet/reactions'
import { PixelReaction } from '@/components/meet/PixelReactions'

/**
 * Meeting mode's extras (docs/08-meeting-mode-v2.md, Batch 4, migration 051),
 * kept small and quiet:
 *
 *   phones      RoomDock: one slim row under the page (🔥 😂 👏, "Ask"
 *               opening a sheet to send a question and upvote others')
 *   the screen  ReactionStream (what's new floats up the edge and fades by
 *               mid-screen: pixel sprites in arcade, emoji in classic;
 *               under reduced motion a brief flash in place), QuestionQueue (the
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

type Combo = { n: number; at: number }
type Flash = { id: number; by: ReactionTotals; born: number }

/** The combo count ("x12") stays this long after the last reaction lands, fading out. */
const COMBO_MS = 2000
/** The combo count shows from this many in one run. */
const COMBO_MIN = 3

/** A burst, kinds taken in turn (fire, laugh, clap, fire, ...), so a capped lane still shows the mix. */
function inTurn(burst: Reaction[]): Reaction[] {
  const by = REACTIONS.map(r => burst.filter(b => b === r))
  const out: Reaction[] = []
  for (let i = 0; out.length < burst.length; i++) for (const k of by) if (k[i]) out.push(k[i])
  return out
}

/** One sprite pixel on the shared screen: 3 px on a wide screen (the gutter is wider), else 2. */
const subscribeResize = (on: () => void) => {
  window.addEventListener('resize', on)
  return () => window.removeEventListener('resize', on)
}
function useSpritePx(): number {
  return useSyncExternalStore(subscribeResize, () => (window.innerWidth >= 1720 ? 3 : 2), () => 2)
}

/**
 * Where the stream runs: the right gutter, above the footer, outside the
 * slide (W-40 and in at 1440); in rehearsal, the gap between the slide
 * (W-420) and the phone preview (W-369). Inline, so
 * it holds even while a stylesheet is out of date.
 */
const LANE_STYLE: Record<'edge' | 'phone', React.CSSProperties> = {
  edge: { right: 0, width: 'clamp(40px, calc((100vw - 1600px) / 2 + 40px), 120px)' },
  phone: { right: 370, width: 48 },
}

/**
 * The shared screen's reactions, like a video call's: each new one (the
 * room's totals moved) floats up from the foot of the stage with a gentle
 * sway and is faded out by mid-screen, ~2 s, a loose column in a lane at
 * the edge, never over the slide. At most LANE_CAP at once; a run of them
 * lifts a small combo count ("x12") at the lane's foot, which fades too.
 * Arcade: pixel sprites rising in whole-pixel steps; Classic: the emoji,
 * smooth. Under reduced motion nothing floats: what came in fades in and
 * out in place, icon over count, ~1 s.
 *
 * Every one is out of the DOM within STREAM_TTL_MS (lib/meet/reactions.ts)
 * by a sweep on a clock and on the tab coming back, whatever its animation
 * did. Decorative (aria-hidden).
 */
export function ReactionStream({ totals, arcade, side }: { totals: ReactionTotals | null | undefined; arcade: boolean; side: 'edge' | 'phone' }) {
  const reduce = useReducedMotion()
  const px = useSpritePx()
  const prev = useRef<ReactionTotals | null>(null)
  const seq = useRef(0)
  const [items, setItems] = useState<StreamItem[]>([])
  const [flash, setFlash] = useState<Flash | null>(null)
  const [combo, setCombo] = useState<Combo | null>(null)
  useEffect(() => {
    const was = prev.current
    prev.current = totals ? { ...totals } : null
    const n = reactionDelta(was, totals)
    if (!n || !was || !totals) return
    const by = noReactions()
    for (const r of REACTIONS) by[r] = Math.max(0, (totals[r] ?? 0) - (was[r] ?? 0))
    const burst = inTurn(reactionBursts(was, totals))
    const id = setTimeout(() => {
      const now = Date.now()
      if (reduce) {
        setFlash({ id: ++seq.current, by, born: now })
        return
      }
      setCombo(c => ({ n: (c && now - c.at < COMBO_MS ? c.n : 0) + n, at: now }))
      setItems(list => {
        const live = streamLive(list, now)
        const add = planStream(burst, live.length, now, seq.current + 1)
        seq.current = Math.max(seq.current, ...add.map(a => a.id))
        return add.length ? [...live, ...add] : live
      })
    }, 0)
    return () => clearTimeout(id)
  }, [totals, reduce])
  // The sweep: whatever is past its time goes, on a clock and when a hidden tab comes back.
  const busy = items.length > 0 || !!flash || !!combo
  useEffect(() => {
    if (!busy) return
    const sweep = () => {
      const now = Date.now()
      setItems(list => streamLive(list, now))
      setFlash(f => (f && now - f.born >= FLASH_MS ? null : f))
      setCombo(c => (c && now - c.at >= COMBO_MS ? null : c))
    }
    const id = setInterval(sweep, 250)
    document.addEventListener('visibilitychange', sweep)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', sweep)
    }
  }, [busy])
  const done = useCallback((id: number) => setItems(list => list.filter(x => x.id !== id)), [])

  const style: React.CSSProperties = { position: 'fixed', bottom: 72, zIndex: 10, height: 0, pointerEvents: 'none', ...LANE_STYLE[side] }
  if (reduce) {
    if (!flash) return null
    return (
      <div aria-hidden data-reaction-stream style={style}>
        <StreamFlash key={flash.id} by={flash.by} arcade={arcade} px={px} />
      </div>
    )
  }
  if (!items.length && !combo) return null
  return (
    <div aria-hidden data-reaction-stream style={style}>
      {items.map(s => (
        <StreamFloat key={s.id} s={s} arcade={arcade} px={px} onDone={done} />
      ))}
      {combo && combo.n >= COMBO_MIN && <StreamCombo key={combo.n} n={combo.n} arcade={arcade} px={px} />}
    </div>
  )
}

/** How a reaction looks on the screen: the pixel sprite (arcade) or the emoji. */
function StreamIcon({ r, arcade, px }: { r: Reaction; arcade: boolean; px: number }) {
  return arcade ? <PixelReaction r={r} size={12 * px} className="block" /> : <span className="block text-[28px] leading-none">{REACTION_EMOJI[r]}</span>
}

/** The combo count sits at the lane's foot; floats leave from just above it. */
const FOOT = 28

function StreamFloat({ s, arcade, px, onDone }: { s: StreamItem; arcade: boolean; px: number; onDone: (id: number) => void }) {
  const ref = useRef<HTMLSpanElement>(null)
  const size = arcade ? 12 * px : 28
  // Icon plus sway on both sides fits the narrowest lane (40 px).
  const sway = arcade ? 2 * px : 6
  useEffect(() => {
    const el = ref.current
    if (!el || typeof el.animate !== 'function') return
    // From the foot to mid-screen, gone by then.
    const rise = Math.max(120, Math.round(el.getBoundingClientRect().bottom - window.innerHeight / 2))
    const frames = arcade ? riseFrames(rise, sway * s.sway, px, 30, 4) : riseFrames(rise, sway * s.sway, 1, 12)
    const anim = el.animate(
      frames.map(f => ({ transform: `translate(${f.x}px, ${f.y}px)`, opacity: f.o, ...(arcade ? { easing: 'steps(1, end)' } : {}) })),
      { duration: STREAM_MS, delay: s.delay, fill: 'both', easing: 'linear' },
    )
    anim.onfinish = () => onDone(s.id)
    return () => anim.cancel()
  }, [s, arcade, px, sway, onDone])
  return (
    <span
      ref={ref}
      style={{ position: 'absolute', bottom: FOOT, left: `calc(${s.x} * (100% - ${size + 2 * sway}px) + ${sway}px)`, opacity: 0 }}
    >
      <StreamIcon r={s.r} arcade={arcade} px={px} />
    </span>
  )
}

/** "x12": small, at the foot of the stream; pops in (arcade: a sprite step), holds, fades. */
function StreamCombo({ n, arcade, px }: { n: number; arcade: boolean; px: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof el.animate !== 'function') return
    const step = arcade ? { easing: 'steps(1, end)' } : {}
    const anim = el.animate(
      [
        { transform: arcade ? 'scale(1.3)' : 'none', opacity: 1, ...step },
        { transform: 'none', opacity: 1, offset: 0.08, ...step },
        { transform: 'none', opacity: 1, offset: 0.6, ...(arcade ? { easing: 'steps(3, end)' } : {}) },
        { transform: 'none', opacity: 0 },
      ],
      { duration: COMBO_MS, fill: 'both', easing: 'linear' },
    )
    return () => anim.cancel()
  }, [arcade])
  return (
    <span
      ref={ref}
      className={cn('hud whitespace-nowrap leading-none', arcade ? 'text-ink' : 'text-footnote text-ink-muted')}
      style={{ position: 'absolute', right: 6, bottom: 0, transformOrigin: 'right bottom', ...(arcade ? { fontSize: 10 * px, textShadow: '2px 2px 0 #000000' } : {}) }}
    >
      x{n}
    </span>
  )
}

/** Reduced motion: what came in, icon over count, fading in and out in place, ~1 s. */
function StreamFlash({ by, arcade, px }: { by: ReactionTotals; arcade: boolean; px: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof el.animate !== 'function') return
    const anim = el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: FLASH_MS, fill: 'both' })
    return () => anim.cancel()
  }, [])
  return (
    <div ref={ref} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, opacity: 0 }}>
      {REACTIONS.filter(r => by[r] > 0).map(r => (
        <span key={r} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
          <StreamIcon r={r} arcade={arcade} px={px} />
          <span className={cn('hud leading-none', arcade ? 'text-ink' : 'text-footnote text-ink-muted')} style={arcade ? { fontSize: 10 * px, textShadow: '2px 2px 0 #000000' } : undefined}>x{by[r]}</span>
        </span>
      ))}
    </div>
  )
}

/** How long the arcade "+1" stays over a pressed reaction key. */
const PLUS_MS = 450

/**
 * The phone's dock: one slim row (56 px) under the page, never over it.
 * 🔥 😂 👏 and "Ask" (the sheet: send a question, upvote others'). A
 * reaction is sent; the server drops one that comes too fast.
 */
export function RoomDock({
  onReact,
  questions,
  voted,
  shownId = null,
  onAsk,
  onVote,
}: {
  onReact: (r: Reaction) => void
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
  // The arcade look's "+1" over the key just pressed, for a beat.
  const [plus, setPlus] = useState<{ r: Reaction; n: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const plusTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
    if (plusTimer.current) clearTimeout(plusTimer.current)
  }, [])
  const tap = (r: Reaction) => {
    if (cool) return
    onReact(r)
    setCool(true)
    timer.current = setTimeout(() => setCool(false), REACT_GAP_MS)
    setPlus(p => ({ r, n: (p?.n ?? 0) + 1 }))
    if (plusTimer.current) clearTimeout(plusTimer.current)
    plusTimer.current = setTimeout(() => setPlus(null), PLUS_MS)
  }
  const waiting = openCount(questions)
  return (
    <div className="sticky bottom-0 z-10 border-t border-border bg-parchment pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex h-14 w-full max-w-[440px] items-center gap-1 px-2 @3xl:max-w-[1100px] @3xl:px-8">
        {/* Classic: the emoji. Arcade: pixel sprites on keycaps that press down 3px, a "+1" popping off. */}
        <div role="group" aria-label="React" className="meet-rx-keys flex items-center">
          {REACTIONS.map(r => (
            <button
              key={r}
              type="button"
              aria-label={REACTION_LABEL[r]}
              onClick={() => tap(r)}
              aria-disabled={cool}
              className="meet-key press-sm relative inline-flex size-11 items-center justify-center rounded-full text-[22px] hover:bg-fill"
            >
              {/* Cooling down dims the icon, not the key, so the "+1" pops at full strength. */}
              <span aria-hidden className={cn('meet-classic-only transition-opacity', cool && 'opacity-50')}>{REACTION_EMOJI[r]}</span>
              <PixelReaction r={r} size={24} className={cn('meet-arcade-only transition-opacity', cool && 'opacity-50')} />
              {plus?.r === r && <span key={plus.n} aria-hidden className="meet-arcade-only meet-rx-plus hud" style={{ position: 'absolute', left: '50%', top: -10, translate: '-50% 0', pointerEvents: 'none' }}>+1</span>}
            </button>
          ))}
        </div>
        {/* Ask stands apart at the far edge: reactions are taps, Ask opens a sheet. */}
        <button type="button" onClick={() => setAsking(true)} aria-haspopup="dialog" className="meet-key press-sm ml-auto inline-flex h-11 items-center gap-2 rounded-full bg-kinu/70 px-4 text-[16px] font-medium text-ink hover:bg-kinu">
          Ask
          {waiting > 0 && <span className="tabular-nums text-ink-muted" aria-label={`${waiting} ${waiting === 1 ? 'question' : 'questions'}`}>{waiting}</span>}
        </button>
      </div>
      {asking && (
        <Sheet title="Ask anything" subtitle="Anonymous: nobody sees it was you." onClose={() => setAsking(false)} className="bg-paper! backdrop-blur-none!">
          <AskPanel questions={questions} voted={voted} shownId={shownId} onAsk={onAsk} onVote={onVote} />
        </Sheet>
      )}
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
          <p className="text-footnote text-ink-muted">No questions yet. Phones send them with Ask</p>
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
