'use client'

import { useCallback, useEffect, useId, useLayoutEffect, useState } from 'react'
import { BodyPortal } from '@/components/ui/BodyPortal'
import { Button } from '@/components/ui/Button'
import { useModalDialog } from '@/components/ui/useModalDialog'
import { cn } from '@/lib/utils/cn'
import { JoinQr } from '@/components/meet/JoinQr'
import { REMOTE_PATH } from '@/components/meet/PresenterChrome'

/**
 * The presenter's welcome tour: a few steps, one sentence each, each
 * spotlighting the real control it's about (`data-tour` on the screen). It
 * opens by itself the first time this browser presents (localStorage), and
 * again from the menu or the `?` sheet.
 *
 * A real modal dialog (useModalDialog): focus moves in and stays, the screen
 * behind goes inert, Escape skips, focus goes back where it was. Each step
 * is announced politely. A step whose target isn't on screen (no room count
 * before the meeting starts) shows centred, without a spotlight.
 */

export const TOUR_KEY = 'gb-meet-tour'

export type TourStepId = 'nav' | 'room' | 'updates' | 'remote' | 'menu'

interface Step {
  id: TourStepId
  /** The `data-tour` it spotlights. */
  target: string
  title: string
  text: string
}

export const TOUR_STEPS: Step[] = [
  { id: 'nav', target: 'nav', title: 'Move the slides', text: 'Use the arrow keys or a clicker; every phone in the room follows.' },
  { id: 'room', target: 'room', title: 'Who’s here', text: 'Everyone who joins on their phone is counted here, never named.' },
  { id: 'updates', target: 'updates', title: 'Questions and updates', text: 'New questions and big moments pop up here, then wait on the menu.' },
  { id: 'remote', target: 'menu', title: 'Your phone as a remote', text: 'Scan and sign in as you: your notes, Next and Back, right in your hand.' },
  { id: 'menu', target: 'menu', title: 'Everything else', text: 'Full screen, notes, shortcuts (?) and End meeting live in this menu.' },
]

/** Whether this browser has seen the tour (read after mount: the server has no storage). */
export function useTourSeen(): [boolean | null, () => void] {
  const [seen, setSeen] = useState<boolean | null>(null)
  useEffect(() => {
    const id = setTimeout(() => {
      try { setSeen(localStorage.getItem(TOUR_KEY) === 'done') } catch { setSeen(true) }
    }, 0)
    return () => clearTimeout(id)
  }, [])
  const markSeen = useCallback(() => {
    try { localStorage.setItem(TOUR_KEY, 'done') } catch {}
    setSeen(true)
  }, [])
  return [seen, markSeen]
}

type Box = { top: number; left: number; width: number; height: number }
const PAD = 8
const CARD_W = 360
const GAP = 14

function boxOf(target: string): Box | null {
  const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return null
  return { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
}

export function PresenterTour({ onClose, onStep }: { onClose: () => void; onStep?: (id: TourStepId | null) => void }) {
  const [i, setI] = useState(0)
  const step = TOUR_STEPS[i]
  const last = i === TOUR_STEPS.length - 1
  const titleId = useId()
  const textId = useId()
  const dialogRef = useModalDialog(onClose)
  // Next has the focus, also when the tour opens from a sheet that hands focus back as it closes.
  useEffect(() => {
    const id = setTimeout(() => document.querySelector<HTMLElement>('[data-tour-next]')?.focus({ preventScroll: true }), 0)
    return () => clearTimeout(id)
  }, [])

  // Tell the screen which step is up (the updates step shows a sample pill to point at).
  useEffect(() => {
    onStep?.(step.id)
  }, [step.id, onStep])
  useEffect(() => () => onStep?.(null), [onStep])

  // Where the target is, kept current on resize (and once the sample pill has drawn).
  const [box, setBox] = useState<Box | null>(null)
  const [view, setView] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const measure = () => {
      setBox(boxOf(step.target))
      setView({ w: window.innerWidth, h: window.innerHeight })
    }
    measure()
    const late = setTimeout(measure, 60)
    window.addEventListener('resize', measure)
    return () => {
      clearTimeout(late)
      window.removeEventListener('resize', measure)
    }
  }, [step.target])

  // The card: under the target if it fits, else over it; centred when there's no target.
  let card: React.CSSProperties = { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
  if (box && view.w) {
    const w = Math.min(CARD_W, view.w - 32)
    const left = Math.min(Math.max(16, box.left + box.width - w), view.w - w - 16)
    const below = box.top + box.height + GAP
    const roomBelow = view.h - below
    card = roomBelow > (step.id === 'remote' ? 380 : 200) ? { left, top: below, width: w } : { left, bottom: view.h - box.top + GAP, width: w }
  }

  return (
    <BodyPortal>
      <div className="fixed inset-0 z-(--z-scrim)">
        {/* The spotlight: everything else dims. Clicks on the dim do nothing (Skip is a button). */}
        {box ? (
          <div
            aria-hidden
            className="pointer-events-none absolute rounded-[18px] shadow-[0_0_0_2px_rgba(255,255,255,0.9),0_0_0_9999px_rgba(10,10,12,0.62)] dark:shadow-[0_0_0_2px_rgba(255,255,255,0.75),0_0_0_9999px_rgba(0,0,0,0.72)] motion-safe:transition-[top,left,width,height] motion-safe:duration-300 motion-safe:ease-out"
            style={box}
          />
        ) : (
          <div aria-hidden className="absolute inset-0 bg-[rgba(10,10,12,0.62)] dark:bg-black/70" />
        )}

        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={textId}
          className={cn('absolute w-[min(360px,calc(100vw-32px))] rounded-[20px] border border-border bg-paper p-5 shadow-[0_24px_60px_rgba(0,0,0,0.35)]')}
          style={card}
        >
          <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-ink-muted">
            <span className="tabular">{i + 1}</span> of <span className="tabular">{TOUR_STEPS.length}</span>
          </p>
          <h2 id={titleId} className="mt-1.5 text-[20px] font-semibold leading-tight tracking-[-0.02em] text-ink">{step.title}</h2>
          <p id={textId} className="mt-1.5 text-[15px] leading-relaxed text-ink-soft text-pretty">{step.text}</p>
          {step.id === 'remote' && <JoinQr path={REMOTE_PATH} size={148} className="mt-4" />}
          {/* Each new step said once, politely. */}
          <p className="sr-only" aria-live="polite">{i > 0 ? `${step.title}. ${step.text}` : ''}</p>
          <div className="mt-5 flex items-center gap-2">
            <Button variant="ghost" onClick={onClose}>Skip</Button>
            <div className="ml-auto flex items-center gap-2">
              {i > 0 && <Button variant="secondary" onClick={() => setI(i - 1)}>Back</Button>}
              <Button data-tour-next autoFocus onClick={() => (last ? onClose() : setI(i + 1))}>{last ? 'Done' : 'Next'}</Button>
            </div>
          </div>
        </div>
      </div>
    </BodyPortal>
  )
}
