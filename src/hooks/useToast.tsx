'use client'

import { X, Check, Info, Warning } from '@phosphor-icons/react/dist/ssr'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BodyPortal } from '@/components/ui/BodyPortal'

type ToastVariant = 'success' | 'error' | 'info' | 'warning'

interface Toast {
  id: string
  message: string
  variant: ToastVariant
  emoji?: string
}

interface ToastContextValue {
  toast: (message: string, variant?: ToastVariant, emoji?: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

/* Long enough to read a sentence at a relaxed pace. Errors never time out:
   they stay until dismissed (WCAG 2.2.1, 2.2.4). */
const LIFETIME_MS = 6000

const VARIANT_STYLES: Record<ToastVariant, string> = {
  success: 'border-matcha/30 bg-matcha-light text-matcha-text',
  error:   'border-vermillion/30 bg-vermillion-light text-vermillion-text',
  warning: 'border-saffron/30 bg-saffron-light text-saffron-text',
  info:    'border-indigo-jp/30 bg-indigo-light text-indigo-text',
}

const VARIANT_ICONS: Record<ToastVariant, React.ReactNode> = {
  success: <Check aria-hidden className="w-3.5 h-3.5 shrink-0" />,
  error:   <X aria-hidden className="w-3.5 h-3.5 shrink-0" />,
  warning: <Warning aria-hidden className="w-3.5 h-3.5 shrink-0" />,
  info:    <Info aria-hidden className="w-3.5 h-3.5 shrink-0" />,
}

interface Timer { handle: ReturnType<typeof setTimeout> | null; startedAt: number; remaining: number }

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const counter = useRef(0)
  const timers = useRef(new Map<string, Timer>())
  const paused = useRef(false)

  const dismiss = useCallback((id: string) => {
    const t = timers.current.get(id)
    if (t?.handle) clearTimeout(t.handle)
    timers.current.delete(id)
    setToasts(prev => prev.filter(x => x.id !== id))
  }, [])

  const arm = useCallback((id: string, ms: number) => {
    const t: Timer = { handle: null, startedAt: Date.now(), remaining: ms }
    if (!paused.current) t.handle = setTimeout(() => dismiss(id), ms)
    timers.current.set(id, t)
  }, [dismiss])

  const toast = useCallback((message: string, variant: ToastVariant = 'success', emoji?: string) => {
    const id = `t-${++counter.current}`
    setToasts(prev => [...prev, { id, message, variant, emoji }])
    if (variant !== 'error') arm(id, LIFETIME_MS)
  }, [arm])

  // Hovering or focusing the stack holds every timer (WCAG 2.2.1), so a
  // toast cannot vanish while it is being read or its button reached.
  const pause = useCallback(() => {
    if (paused.current) return
    paused.current = true
    const now = Date.now()
    const map = timers.current
    for (const [id, t] of map) {
      if (t.handle) clearTimeout(t.handle)
      map.set(id, { handle: null, startedAt: now, remaining: Math.max(1000, t.remaining - (now - t.startedAt)) })
    }
  }, [])
  const resume = useCallback(() => {
    if (!paused.current) return
    paused.current = false
    const map = timers.current
    for (const [id, t] of map) {
      map.set(id, { handle: setTimeout(() => dismiss(id), t.remaining), startedAt: Date.now(), remaining: t.remaining })
    }
  }, [dismiss])

  useEffect(() => {
    const all = timers.current
    return () => { for (const t of all.values()) if (t.handle) clearTimeout(t.handle) }
  }, [])

  const value = useMemo(() => ({ toast }), [toast])

  const render = (t: Toast) => (
    <motion.div
      key={t.id}
      layout
      initial={{ opacity: 0, y: 16, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 20, scale: 0.9 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      className={`
        flex items-start gap-2 pl-3.5 pr-1.5 py-2 rounded-(--radius-card)
        border text-footnote font-medium
        shadow-[0_4px_24px_var(--shadow-tint)]
        pointer-events-auto
        max-w-[320px]
        ${VARIANT_STYLES[t.variant]}
      `}
    >
      <span className="mt-0.5 flex shrink-0">
        {t.emoji ? (
          <span aria-hidden className="text-base leading-none">{t.emoji}</span>
        ) : (
          VARIANT_ICONS[t.variant]
        )}
      </span>
      <span className="min-w-0 flex-1 py-px">
        {t.variant === 'error' && <span className="sr-only">Error: </span>}
        {t.message}
      </span>
      <button
        type="button"
        onClick={() => dismiss(t.id)}
        aria-label="Dismiss"
        className="hit-area relative -my-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
      >
        <X aria-hidden className="w-3.5 h-3.5" />
      </button>
    </motion.div>
  )

  const errors = toasts.filter(t => t.variant === 'error')
  const notes = toasts.filter(t => t.variant !== 'error')

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Its own child of <body>, so an open dialog's `inert` skips it
          (data-keep-interactive) and a confirmation raised from inside a
          dialog is still announced and reachable. Both live regions are
          always mounted, so the first toast is heard too: errors as alerts,
          everything else politely. */}
      <BodyPortal>
        <div
          data-keep-interactive
          className="fixed bottom-5 right-5 z-(--z-toast) flex flex-col gap-2 pointer-events-none max-md:bottom-24"
          onMouseEnter={pause}
          onMouseLeave={resume}
          onFocus={pause}
          onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) resume() }}
        >
          <div role="alert" className="flex flex-col gap-2">
            <AnimatePresence mode="popLayout">{errors.map(render)}</AnimatePresence>
          </div>
          <div role="status" aria-live="polite" className="flex flex-col gap-2">
            <AnimatePresence mode="popLayout">{notes.map(render)}</AnimatePresence>
          </div>
        </div>
      </BodyPortal>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx.toast
}
