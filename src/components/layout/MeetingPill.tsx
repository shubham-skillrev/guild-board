'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useOverlaySlot, OVERLAY_PRIORITY } from '@/components/ui/OverlaySlot'
import type { Cycle } from '@/types'
import { defaultMeetingAt } from '@/lib/cycles/dates'

/* ── Helpers ── */

function getMeetingDate(cycle: Cycle | null | undefined): Date | null {
  if (!cycle) return null
  if (cycle.meeting_at) {
    const d = new Date(cycle.meeting_at)
    if (!Number.isNaN(d.getTime())) return d
  }
  return defaultMeetingAt(cycle.year, cycle.month)
}

/* ── Countdown logic ── */

interface Countdown {
  totalMs: number
  hours: number
  minutes: number
  seconds: number
  isToday: boolean
  isPast: boolean
  isWithin48h: boolean
}

function getCountdown(meeting: Date): Countdown {
  const now = Date.now()
  const diff = meeting.getTime() - now
  const isPast = diff <= 0
  const totalMs = Math.max(0, diff)
  const totalSec = Math.floor(totalMs / 1000)
  const hours = Math.floor(totalSec / 3600)
  const minutes = Math.floor((totalSec % 3600) / 60)
  const seconds = totalSec % 60

  const today = new Date()
  const isToday =
    meeting.getFullYear() === today.getFullYear() &&
    meeting.getMonth() === today.getMonth() &&
    meeting.getDate() === today.getDate()

  return { totalMs, hours, minutes, seconds, isToday, isPast, isWithin48h: totalMs <= 48 * 60 * 60 * 1000 }
}

function useMeetingCountdown(cycle: Cycle | null | undefined) {
  const meetingDate = getMeetingDate(cycle)
  const [countdown, setCountdown] = useState<Countdown | null>(null)

  useEffect(() => {
    if (!meetingDate) return
    setCountdown(getCountdown(meetingDate))
    const id = setInterval(() => {
      const c = getCountdown(meetingDate)
      setCountdown(c)
      if (c.isPast) clearInterval(id)
    }, 1000)
    return () => clearInterval(id)
  }, [meetingDate?.getTime()]) // eslint-disable-line react-hooks/exhaustive-deps

  return { meetingDate, countdown }
}

/* ────────────────────────────────────────────────────────
   MeetingPill - portalled floating timer (≤ 48 h)
      • bottom-20 mobile (clears the ~64px tab nav)
      • bottom-6 desktop
      • click pill → collapses to dot; click dot → expands
      • portalled to document.body to escape Framer Motion
        scale transform that traps position:fixed children
   ──────────────────────────────────────────────────────── */

interface MeetingPillProps {
  cycle: Cycle | null | undefined
  phase: string
}

export function MeetingPill({ cycle, phase }: MeetingPillProps) {
  const { meetingDate, countdown } = useMeetingCountdown(cycle)
  const [collapsed, setCollapsed] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])

  /* Highest priority in the shared slot: it is time-bound and it disappears on
     its own, whereas both PWA prompts keep until the next session. */
  const hasSlot = useOverlaySlot(
    'meetingPill',
    OVERLAY_PRIORITY.meetingPill,
    mounted &&
      !!meetingDate &&
      !!countdown &&
      phase !== 'upcoming' &&
      !countdown.isPast &&
      countdown.isWithin48h,
  )
  if (!hasSlot || !countdown) return null

  const isToday = countdown.isToday
  const timerText =
    countdown.hours > 0 || countdown.minutes > 0
      ? `${countdown.hours}h ${String(countdown.minutes).padStart(2, '0')}m ${String(countdown.seconds).padStart(2, '0')}s`
      : 'Starting now'

  /* Both states sit one step above the GuildBot button, and a step higher
     again while its welcome card is up (--gb-bubble-h, set by that card). */
  /* ── Collapsed: small pulsing dot ── */
  if (collapsed) {
    return createPortal(
      <button
        onClick={() => setCollapsed(false)}
        aria-label="Show meeting countdown"
        className="fixed bottom-[calc(10.25rem+var(--gb-bubble-h,0px))] right-4 md:bottom-[calc(6.5rem+var(--gb-bubble-h,0px))] md:right-6 z-(--z-overlay) hit-area w-9 h-9 rounded-full bg-paper/95 border border-saffron/40 shadow-lg shadow-black/30 backdrop-blur-sm flex items-center justify-center transition-[transform,bottom] duration-300 hover:scale-110"
      >
        <span className="relative flex h-3 w-3">
          <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-saffron opacity-50" />
          <span className="relative inline-flex rounded-full h-3 w-3 bg-saffron" />
        </span>
      </button>,
      document.body
    )
  }

  /* ── Expanded pill - click anywhere to collapse ── */
  return createPortal(
    // Named by what it shows ("Today 1h 02m"), plus what a press does, so a
    // voice user can say the words on it (WCAG 2.5.3).
    <button
      onClick={() => setCollapsed(true)}
      className={[
        'hit-area fixed bottom-[calc(10.25rem+var(--gb-bubble-h,0px))] right-4 md:bottom-[calc(6.5rem+var(--gb-bubble-h,0px))] md:right-6 z-(--z-overlay)',
        'flex items-center gap-2.5 px-3 py-2 rounded-(--radius-card) border',
        'shadow-lg backdrop-blur-sm transition-all active:scale-95',
        isToday
          ? 'bg-saffron-fill border-saffron-fill shadow-saffron/20 text-on-saffron'
          : 'bg-paper/95 border-saffron/30 shadow-black/20',
      ].join(' ')}
    >
      {/* Pulsing dot */}
      <span aria-hidden className="relative flex h-2 w-2 shrink-0">
        <span className={[
          'motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full opacity-50',
          isToday ? 'bg-on-saffron' : 'bg-saffron',
        ].join(' ')} />
        <span className={[
          'relative inline-flex rounded-full h-2 w-2',
          isToday ? 'bg-on-saffron' : 'bg-saffron',
        ].join(' ')} />
      </span>

      {/* Label + timer */}
      <div className="flex flex-col items-start leading-none gap-0.75">
        <span className={[
          // 12px at full strength: the 9px label at 70% was 3.6:1.
          'text-[12px] font-semibold uppercase tracking-[0.08em]',
          isToday ? '' : 'text-cha',
        ].join(' ')}>
          {isToday ? 'Today' : 'Meeting in'}
        </span>
        <span className={[
          'text-[15px] font-bold tabular-nums',
          isToday ? '' : 'text-saffron-text',
        ].join(' ')}>
          {timerText}
        </span>
      </div>
      <span className="sr-only">, hide the countdown</span>
    </button>,
    document.body
  )
}
