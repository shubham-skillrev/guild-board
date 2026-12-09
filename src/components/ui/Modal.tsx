'use client'

import { useEffect, useId } from 'react'
import { motion, useReducedMotionConfig } from 'framer-motion'
import { cn } from '@/lib/utils/cn'
import { BodyPortal } from '@/components/ui/BodyPortal'
import { useModalDialog } from '@/components/ui/useModalDialog'

interface ModalProps {
  title: string
  /** Small line under the title - cycle label, context, etc. */
  subtitle?: string
  onClose: () => void
  children: React.ReactNode
  className?: string
}

/**
 * Dialog shell extracted from SubmitModal. Focus moves in, Tab is trapped,
 * the page behind is inert, Escape closes and focus goes back where it came
 * from (useModalDialog); the body scroll is locked while open.
 */
export function Modal({ title, subtitle, onClose, children, className }: ModalProps) {
  const reduceMotion = useReducedMotionConfig()
  const dialogRef = useModalDialog(onClose)
  const titleId = useId()
  const subtitleId = useId()
  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [])

  return (
    // Portalled: inside the page's animated wrapper, `fixed inset-0` sized
    // itself to the whole page, so on a scrolled phone the dialog sat off
    // screen and its bottom was cut.
    <BodyPortal>
    {/* A modal is a blocking task, so it pairs the surface with a dimming
        scrim that pushes the background back. */}
    <motion.div
      className="fixed inset-0 z-(--z-scrim) flex items-center justify-center bg-black/35 dark:bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        className={cn(
          'material-raised border border-border-strong rounded-(--radius-card) w-full max-w-lg mx-4',
          // dvh, not vh: on phones vh includes the area under the browser bars,
          // which cut off the dialog's last row (the Post button).
          'max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain',
          className,
        )}
        onClick={e => e.stopPropagation()}
        // Materialize rather than fade: scale and opacity move together so the
        // surface reads as arriving, not just appearing. Critically damped, so
        // no overshoot on something the user did not throw.
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
        animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.35 }}
      >
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-ink focus:outline-none">{title}</h2>
            {subtitle && <p id={subtitleId} className="text-meta text-cha mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            data-dialog-close
            // 24px to the eye, 44px to the finger.
            className="hit-area relative text-cha hover:text-ink transition-colors p-1 rounded-(--radius-control) hover:bg-kinu shrink-0"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        {children}
      </motion.div>
    </motion.div>
    </BodyPortal>
  )
}
