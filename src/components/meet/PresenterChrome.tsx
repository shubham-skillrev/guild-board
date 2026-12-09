'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { CaretRight, List } from '@phosphor-icons/react/dist/ssr'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { Sheet } from '@/components/ui/Sheet'
import { cn } from '@/lib/utils/cn'
import { JoinQr } from '@/components/meet/JoinQr'
import { queueUpdate, reactionBurst, roomUpdates, UPDATE_MS, updateText, type RoomSnapshot, type RoomUpdate } from '@/lib/meet/updates'

/**
 * The presenter screen's chrome, kept to one menu (docs/08-meeting-mode-v2.md):
 *
 *   PresenterMenu   everything the presenter rarely needs, behind one button,
 *                   with the waiting questions as a badge on it
 *   UpdatePill      one quiet pill under the menu when something happens in
 *                   the room; it settles into the badge
 *   ShortcutsSheet  the keys (`?`), and the tour again
 *   RemoteSheet     the QR that pairs the presenter's phone as a remote
 */

// ─── The menu ──────────────────────────────────────────────────────────────

export interface MenuItem {
  id: string
  label: string
  /** The key that does the same, shown quietly at the end. */
  keys?: string
  onSelect: () => void
  /** A switch: on or off. */
  pressed?: boolean
  /** A count beside the label (questions waiting). */
  count?: number
  /** End: last, under a divider, in red. */
  danger?: boolean
}

/**
 * One button, "Menu", and its list: a disclosure, not an ARIA menu (the
 * list is buttons, reached with Tab or the arrow keys). Escape or a click
 * outside closes it and puts focus back on the button. `badge` is the
 * waiting questions: it pops once when it goes up.
 */
export function PresenterMenu({ items, badge, note, open, onOpenChange, className }: { items: MenuItem[]; badge: number; note?: string | null; open: boolean; onOpenChange: (open: boolean) => void; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!wrap.current?.contains(e.target as Node)) onOpenChange(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      if (e.key === 'Escape') {
        e.preventDefault()
        onOpenChange(false)
        trigger.current?.focus()
        return
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
      const rows = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])
      if (!rows.length) return
      e.preventDefault()
      const at = rows.indexOf(document.activeElement as HTMLButtonElement)
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : e.key === 'ArrowDown' ? (at + 1) % rows.length : (at - 1 + rows.length) % rows.length
      rows[to].focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    // Focus the first row, so the arrows and Enter work at once.
    const id = setTimeout(() => list.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus(), 0)
    return () => {
      clearTimeout(id)
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onOpenChange])

  // The badge pops when it goes up (never on the first render).
  const [pop, setPop] = useState(0)
  const was = useRef(badge)
  useEffect(() => {
    if (badge > was.current) {
      const id = setTimeout(() => setPop(p => p + 1), 0)
      was.current = badge
      return () => clearTimeout(id)
    }
    was.current = badge
  }, [badge])

  const safe = items.filter(i => !i.danger)
  const danger = items.filter(i => i.danger)
  const row = (item: MenuItem) => (
    <button
      key={item.id}
      type="button"
      aria-pressed={item.pressed}
      onClick={() => {
        onOpenChange(false)
        trigger.current?.focus()
        item.onSelect()
      }}
      className={cn(
        'flex h-10 w-full items-center gap-3 rounded-(--radius-control) px-3 text-left text-footnote outline-none transition-colors focus-visible:bg-kinu/70 focus-visible:ring-2 focus-visible:ring-ink/60',
        item.danger ? 'text-vermillion-text hover:bg-vermillion/10' : 'text-ink-soft hover:bg-kinu/60 hover:text-ink',
      )}
    >
      <span className="min-w-0 flex-1 truncate">
        {item.label}
        {item.count ? <span className="tabular text-ink-muted"> · {item.count}</span> : null}
        {item.pressed !== undefined && <span className="text-ink-muted"> · {item.pressed ? 'on' : 'off'}</span>}
      </span>
      {item.keys && <kbd className="shrink-0 font-mono text-[12px] text-ink-muted">{item.keys}</kbd>}
    </button>
  )

  return (
    <div ref={wrap} data-tour="menu" className={cn('relative', className)}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={badge ? `Menu, ${badge} ${badge === 1 ? 'question' : 'questions'} waiting` : 'Menu'}
        onClick={() => onOpenChange(!open)}
        className="press hit-area relative inline-flex h-8 items-center gap-2 rounded-full bg-kinu/70 pl-3 pr-3 text-footnote font-medium text-ink-soft transition-colors hover:bg-kinu hover:text-ink"
      >
        <Icon icon={List} size="sm" weight="bold" />
        Menu
        {badge > 0 && (
          <span key={pop} aria-hidden className={cn('tabular -mr-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1.5 text-[12px] font-semibold text-parchment', pop > 0 && 'animate-vote-pop')}>
            {badge}
          </span>
        )}
      </button>
      {open && (
        <div ref={list} id={listId} className="absolute right-0 top-full z-(--z-chrome) mt-2 w-64 rounded-(--radius-card) border border-border bg-paper p-1.5 shadow-[0_16px_40px_var(--shadow-tint-strong)]">
          {safe.map(row)}
          {danger.length > 0 && <div aria-hidden className="mx-2 my-1.5 border-t border-border" />}
          {danger.map(row)}
          {note && <p className="border-t border-border px-3 pb-1.5 pt-2.5 text-[12px] leading-snug text-ink-muted">{note}</p>}
        </div>
      )}
    </div>
  )
}

// ─── Updates from the room ─────────────────────────────────────────────────

/**
 * The room's notable moments, one at a time: compares each read of the room
 * with the last (lib/meet/updates.ts) and keeps a short line of what's
 * waiting to show. `on` false (not live, or another admin presenting): it
 * keeps watching but shows nothing.
 */
export function useRoomUpdates(snapshot: RoomSnapshot, reactions: number, on: boolean) {
  const [queue, setQueue] = useState<RoomUpdate[]>([])
  const prev = useRef<RoomSnapshot | null>(null)
  const key = JSON.stringify(snapshot)
  useEffect(() => {
    const was = prev.current
    const next = JSON.parse(key) as RoomSnapshot
    prev.current = next
    if (!on) return
    const found = roomUpdates(was, next)
    if (!found.length) return
    const id = setTimeout(() => setQueue(q => found.reduce(queueUpdate, q)), 0)
    return () => clearTimeout(id)
  }, [key, on])

  // Reactions: the running total over time; a burst is news, then a cooldown.
  const samples = useRef<{ at: number; total: number }[]>([])
  const lastBurst = useRef(0)
  useEffect(() => {
    const now = Date.now()
    samples.current = [...samples.current.filter(s => now - s.at < 30_000), { at: now, total: reactions }]
    if (!on || samples.current.length < 2) return
    if (!reactionBurst(samples.current, now, lastBurst.current)) return
    lastBurst.current = now
    const id = setTimeout(() => setQueue(q => queueUpdate(q, { kind: 'reactions' })), 0)
    return () => clearTimeout(id)
  }, [reactions, on])

  const shift = useCallback(() => setQueue(q => q.slice(1)), [])
  return { current: queue[0] ?? null, shift }
}

/**
 * The one pill: appears (a short rise), stays UPDATE_MS, then shrinks into
 * the menu's badge. Clicking it (a question) opens the queue. Under reduced
 * motion it simply appears and goes. Its words go to a polite status line,
 * one update at a time.
 */
export function UpdatePill({ update, onDone, onOpen, sticky, className }: { update: RoomUpdate | null; onDone: () => void; onOpen: (u: RoomUpdate) => void; sticky?: boolean; className?: string }) {
  const [leaving, setLeaving] = useState(false)
  const text = update ? updateText(update) : ''
  useEffect(() => {
    if (!update || sticky) return
    const out = setTimeout(() => setLeaving(true), UPDATE_MS)
    const gone = setTimeout(() => {
      setLeaving(false)
      onDone()
    }, UPDATE_MS + 320)
    return () => {
      clearTimeout(out)
      clearTimeout(gone)
    }
  }, [update, sticky, onDone])

  return (
    <div data-tour="updates" className={cn('pointer-events-none flex min-h-10 min-w-56 justify-end', className)}>
      <p role="status" className="sr-only">{text}</p>
      {update && (
        <button
          key={text}
          type="button"
          aria-label={update.kind === 'question' ? `${text}: open the questions` : `${text}: dismiss`}
          onClick={() => {
            onOpen(update)
            setLeaving(false)
            onDone()
          }}
          className={cn(
            'animate-fade-up press pointer-events-auto inline-flex h-10 items-center gap-2.5 rounded-full border border-border bg-paper pl-3.5 pr-4 text-footnote font-medium text-ink shadow-[0_8px_24px_var(--shadow-tint)]',
            'origin-top-right transition-[opacity,transform] duration-300 ease-out',
            leaving && 'opacity-0 motion-safe:translate-x-4 motion-safe:-translate-y-3 motion-safe:scale-50',
          )}
        >
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-saffron-fill" />
          {text}
          {update.kind === 'question' && <Icon icon={CaretRight} size="sm" weight="bold" className="-mr-1 text-ink-muted" />}
        </button>
      )}
    </div>
  )
}

// ─── Sheets ────────────────────────────────────────────────────────────────

const KEYS: { keys: string; what: string; rehearsal?: boolean }[] = [
  { keys: '→  PgDn', what: 'Next slide' },
  { keys: '←  PgUp', what: 'Back' },
  { keys: 'Q', what: 'Questions' },
  { keys: 'F', what: 'Full screen' },
  { keys: 'P', what: 'Notes', rehearsal: true },
  { keys: 'M', what: 'Phone preview', rehearsal: true },
  { keys: 'E', what: 'Edit slides', rehearsal: true },
  { keys: '?', what: 'This list' },
  { keys: 'Esc', what: 'Leave' },
]

export function ShortcutsSheet({ rehearsing, onClose, onTour }: { rehearsing: boolean; onClose: () => void; onTour: () => void }) {
  return (
    <Sheet title="Shortcuts" onClose={onClose} className="bg-paper! backdrop-blur-none! sm:max-w-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 px-(--pad-card) py-4">
        {KEYS.filter(k => !k.rehearsal || rehearsing).map(k => (
          <div key={k.what} className="contents">
            <dt><kbd className="inline-flex h-7 min-w-9 items-center justify-center rounded-md border border-border-strong bg-paper px-2 font-mono text-[12px] text-ink">{k.keys}</kbd></dt>
            <dd className="self-center text-footnote text-ink-soft">{k.what}</dd>
          </div>
        ))}
      </dl>
      <div className="flex justify-end border-t border-separator px-(--pad-card) py-3">
        <Button variant="secondary" onClick={onTour}>Take the tour</Button>
      </div>
    </Sheet>
  )
}

/** Where the presenter's phone pairs as a remote: the presenter page itself, signed in as them. */
export const REMOTE_PATH = '/meet/present'

export function RemoteSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Phone remote" subtitle="Scan, sign in as you: notes, Next and Back in your hand." onClose={onClose} className="bg-paper! backdrop-blur-none! sm:max-w-sm">
      <div className="flex justify-center px-(--pad-card) py-6">
        <JoinQr path={REMOTE_PATH} size={200} />
      </div>
    </Sheet>
  )
}

/** The live rehearsal's join link, on demand (the first slide shows it big). */
export function JoinSheet({ path, onClose }: { path: string; onClose: () => void }) {
  return (
    <Sheet title="Join the rehearsal" subtitle="Answers are deleted afterwards." onClose={onClose} className="bg-paper! backdrop-blur-none! sm:max-w-sm">
      <div className="flex justify-center px-(--pad-card) py-6">
        <JoinQr path={path} size={200} />
      </div>
    </Sheet>
  )
}
