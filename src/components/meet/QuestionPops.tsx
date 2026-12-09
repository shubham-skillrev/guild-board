'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowsOutSimple, CaretUp, X } from '@phosphor-icons/react/dist/ssr'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/lib/utils/cn'
import type { PublicQuestion } from '@/lib/meet/questions'
import { addHandled, duePops, newestPop, pendingPops, popStack, readHandled } from '@/lib/meet/questionPops'

/**
 * Questions from the room, on the presenter screen (lib/meet/questionPops.ts):
 *
 *   QuestionPopStack   a new question pops up in its own lane at the start of
 *                      the footer (it never covers the slide): one at a time,
 *                      two lines at most, two keys on it, [S] Spotlight and
 *                      [X] Dismiss; "+n" beside it opens the queue. Ignored,
 *                      one tucks into the Menu's badge after 20 s (held while
 *                      the pointer or focus is on it)
 *   QuestionSpotlight  the one the presenter pulled up, big over the slide,
 *                      for everyone watching; click, Esc or × puts it away
 *                      and marks it answered
 *
 * The phone remote shows the same cards (PresenterRemote).
 */

const TICK_MS = 1000

/**
 * The pops for this screen: what's waiting, the stack to draw, and what
 * dismissing or tucking does. `storeKey` keeps the handled ones per browser
 * (live: localStorage; rehearsal: this tab's sessionStorage). `on` false:
 * nothing pops (not live, not presenting).
 */
export function useQuestionPops({ questions, shownId, storeKey, session, on }: { questions: PublicQuestion[]; shownId: string | null; storeKey: string; session?: boolean; on: boolean }) {
  const store = useCallback(() => (session ? sessionStorage : localStorage), [session])
  const [handled, setHandled] = useState<string[] | null>(null)
  useEffect(() => {
    const id = setTimeout(() => {
      try { setHandled(readHandled(JSON.parse(store().getItem(storeKey) ?? '[]'))) } catch { setHandled([]) }
    }, 0)
    return () => clearTimeout(id)
  }, [store, storeKey])

  const handle = useCallback(
    (ids: string[]) => {
      setHandled(list => {
        const next = addHandled(list ?? [], ids)
        try { store().setItem(storeKey, JSON.stringify(next)) } catch {}
        return next
      })
    },
    [store, storeKey],
  )

  // Nothing pops until the handled list is read (a refresh shouldn't flash old ones).
  const pending = useMemo(() => (on && handled ? pendingPops(questions, handled, shownId) : []), [on, handled, questions, shownId])

  // When this screen first saw each one; held while the presenter is on the stack.
  const seen = useRef<Record<string, number>>({})
  const [held, setHeld] = useState(false)
  const heldAt = useRef<number | null>(null)
  useEffect(() => {
    if (held) {
      heldAt.current = Date.now()
      return
    }
    if (heldAt.current === null) return
    const paused = Date.now() - heldAt.current
    heldAt.current = null
    for (const k of Object.keys(seen.current)) seen.current[k] += paused
  }, [held])

  const pendingKey = pending.map(q => q.id).join(',')
  useEffect(() => {
    if (!pendingKey) return
    const now = Date.now()
    for (const id of pendingKey.split(',')) if (seen.current[id] === undefined) seen.current[id] = now
    if (held) return
    const tick = setInterval(() => {
      const due = duePops(pendingKey.split(',').map(id => ({ id })), seen.current, Date.now())
      if (due.length) handle(due)
    }, TICK_MS)
    return () => clearInterval(tick)
  }, [pendingKey, held, handle])

  // One at a time on the screen (the rest wait behind "+n"); the phone remote lists its own.
  const { shown, more } = popStack(pending, 1)
  return { pending, shown, more, newest: newestPop(pending), handle, setHeld }
}

/**
 * One question, as a small card: its votes (quiet mono), its words (two
 * lines at most on the screen), Spotlight and Dismiss. On the screen those
 * are two keycaps, [S] and [X]; on the phone remote, two 44px icon buttons.
 */
export function QuestionPopCard({ question, onSpotlight, onDismiss, busy, size = 'screen', className }: { question: PublicQuestion; onSpotlight: () => void; onDismiss: () => void; busy?: boolean; size?: 'screen' | 'phone'; className?: string }) {
  const phone = size === 'phone'
  return (
    <li className={cn('meet-card flex items-center gap-3 rounded-(--radius-card) border border-border bg-paper', phone ? 'py-2 pl-4 pr-2' : 'h-14 pl-3 pr-2', className)}>
      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[14px] tabular-nums text-ink-muted">
        <Icon icon={CaretUp} size="sm" weight="bold" />
        {question.votes}
        <span className="sr-only">{question.votes === 1 ? ' upvote' : ' upvotes'}</span>
      </span>
      <p className={cn('min-w-0 flex-1 leading-5 text-ink text-pretty', phone ? 'text-[16px]' : 'line-clamp-2 text-[15px]')}>{question.text}</p>
      <div className="flex shrink-0 items-center gap-2">
        <PopButton label="Spotlight" keyHint={phone ? undefined : 'S'} icon={ArrowsOutSimple} onClick={onSpotlight} disabled={busy} />
        <PopButton label="Dismiss" keyHint={phone ? undefined : 'X'} icon={X} onClick={onDismiss} />
      </div>
    </li>
  )
}

/** The screen: a keycap with its letter. The phone remote: a 44px icon button. Never both. */
function PopButton({ label, keyHint, icon, onClick, disabled }: { label: string; keyHint?: string; icon: typeof X; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={keyHint ? `${label} (${keyHint})` : label}
      title={keyHint ? `${label} (${keyHint})` : label}
      aria-keyshortcuts={keyHint}
      className={cn(
        'meet-key press-sm hit-area relative inline-flex shrink-0 items-center justify-center rounded-full bg-kinu/70 text-ink-soft transition-colors hover:bg-kinu hover:text-ink disabled:opacity-40',
        keyHint ? 'hud size-8 text-[16px]' : 'size-11',
      )}
    >
      {keyHint ?? <Icon icon={icon} size="sm" weight="bold" />}
    </button>
  )
}

/**
 * The newest question, in the footer's lane (PresenterScreen): one card,
 * and "+n" beside it (more waiting) to open the queue. Hovering or focusing
 * it holds the tuck timer. Its arrival is said once, politely.
 */
export function QuestionPopStack({
  shown,
  more,
  busy,
  onSpotlight,
  onDismiss,
  onMore,
  onHold,
  className,
}: {
  shown: PublicQuestion[]
  more: number
  busy?: boolean
  onSpotlight: (id: string) => void
  onDismiss: (id: string) => void
  onMore: () => void
  onHold: (held: boolean) => void
  className?: string
}) {
  const newest = shown[shown.length - 1] ?? null
  return (
    <section
      aria-label="New questions"
      data-tour="questions"
      onPointerEnter={() => onHold(true)}
      onPointerLeave={() => onHold(false)}
      onFocus={() => onHold(true)}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onHold(false) }}
      className={cn('flex items-center gap-3', className)}
    >
      <p role="status" className="sr-only">{newest ? `New question: ${newest.text}` : ''}</p>
      <ul className="w-[400px] min-w-0">
        {newest && <QuestionPopCard key={newest.id} question={newest} busy={busy} onSpotlight={() => onSpotlight(newest.id)} onDismiss={() => onDismiss(newest.id)} className="animate-fade-up" />}
      </ul>
      {more > 0 && (
        <button type="button" onClick={onMore} aria-label={`${more} more ${more === 1 ? 'question' : 'questions'}: open the queue`} className="press-sm hit-area relative inline-flex h-8 shrink-0 items-center px-1 font-mono text-[14px] tabular-nums text-ink-muted hover:text-ink">
          +{more}
        </button>
      )}
    </section>
  )
}

/**
 * The question in the spotlight: big, centred over the slide, the slide
 * dimmed behind it. The presenter puts it away (click anywhere, Esc, or ×),
 * which marks it answered. Everyone else watching just sees it.
 */
export function QuestionSpotlight({ question, onDone, className }: { question: PublicQuestion; onDone?: () => void; className?: string }) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!onDone) return
    const id = setTimeout(() => close.current?.focus({ preventScroll: true }), 0)
    return () => clearTimeout(id)
  }, [onDone, question.id])
  return (
    <div className={cn('fixed inset-0 flex items-center justify-center p-10', className)}>
      <div aria-hidden onClick={onDone} className={cn('gb-fade-late absolute inset-0 bg-parchment/85', onDone && 'cursor-zoom-out')} />
      <section aria-label="Question from the room" className="meet-card animate-fade-up relative w-full max-w-[60rem] rounded-[20px] border border-border bg-paper px-[clamp(28px,4vw,64px)] pb-[clamp(28px,5vh,56px)] pt-[clamp(24px,4vh,44px)] shadow-[0_24px_60px_var(--shadow-tint-strong)]">
        <p role="status" className="sr-only">On screen: {question.text}</p>
        <div className="flex items-center gap-3">
          <p className="meet-label flex items-center gap-2 text-[14px] text-ink-muted">
            <span>From the room</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums"><Icon icon={CaretUp} size="sm" weight="bold" />{question.votes}</span>
          </p>
          {onDone && (
            <button
              ref={close}
              type="button"
              onClick={onDone}
              aria-label="Answered: put it away"
              title="Answered: put it away (Esc)"
              className="press-sm hit-area relative -mr-3 ml-auto inline-flex size-8 items-center justify-center rounded-full text-ink-muted outline-none transition-colors hover:bg-kinu hover:text-ink focus-visible:ring-2 focus-visible:ring-ink/60"
            >
              <Icon icon={X} size="sm" weight="bold" />
            </button>
          )}
        </div>
        <p className="mt-4 text-[clamp(32px,3.2vw,60px)] font-semibold leading-[1.12] tracking-[-0.03em] text-ink text-balance">{question.text}</p>
      </section>
    </div>
  )
}
