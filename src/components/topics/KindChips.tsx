'use client'

import { useRef } from 'react'
import { KINDS, type Kind } from '@/lib/kinds'
import { cn } from '@/lib/utils/cn'

/**
 * Pick what you are bringing. A radio group drawn as pills: the selected kind
 * is ink, the rest are hairline outlines. The kind the month's theme features
 * carries a small "this month" mark, so the theme is suggested without closing
 * the other kinds.
 *
 * Keyboard follows the radio pattern: one Tab stop (the selected kind), arrow
 * keys move the selection.
 *
 * `onChange` omitted renders it read-only, which is how the landing page's
 * demo composer uses it.
 */
export function KindChips({
  value,
  onChange,
  featured,
  className,
}: {
  value: Kind
  onChange?: (kind: Kind) => void
  /** The theme's featured kind. Omitted (a month with no theme) marks none. */
  featured?: Kind | null
  className?: string
}) {
  const interactive = !!onChange
  const refs = useRef<(HTMLElement | null)[]>([])
  const move = (from: number, step: number) => {
    const next = (from + step + KINDS.length) % KINDS.length
    onChange?.(KINDS[next].value)
    refs.current[next]?.focus()
  }
  return (
    <div
      role={interactive ? 'radiogroup' : undefined}
      aria-label={interactive ? 'What are you bringing?' : undefined}
      className={cn('flex flex-wrap gap-1.5', className)}
    >
      {KINDS.map((k, i) => {
        const selected = k.value === value
        const Tag = interactive ? 'button' : 'span'
        return (
          <Tag
            key={k.value}
            {...(interactive
              ? {
                  type: 'button' as const,
                  role: 'radio',
                  'aria-checked': selected,
                  tabIndex: selected ? 0 : -1,
                  ref: (el: HTMLElement | null) => { refs.current[i] = el },
                  onClick: () => onChange(k.value),
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(i, 1) }
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(i, -1) }
                  },
                }
              : {})}
            className={cn(
              'inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[13px] font-medium transition-colors duration-200',
              selected
                ? 'bg-ink border-ink text-parchment'
                : 'border-border-strong text-ink-soft',
              interactive && !selected && 'hover:text-ink hover:border-ink/40',
              interactive && 'press hit-area relative focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron',
            )}
          >
            {k.label}
            {k.value === featured && (
              <span className={cn('font-mono text-[12px] tracking-wide', selected ? 'text-parchment' : 'text-saffron-text')}>
                this month
              </span>
            )}
          </Tag>
        )
      })}
    </div>
  )
}
