import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/lib/utils/cn'

/**
 * Small status pill. Replaces the old Badge.
 *
 * Tones are deliberately few. Anything that is merely a label (a category, a
 * source) uses `neutral`; colour is reserved for state the reader should act
 * on or feel good about. Eight categories in eight colours is noise, not
 * information.
 */

type Tone = 'neutral' | 'accent' | 'success' | 'danger'

const TONES: Record<Tone, string> = {
  neutral: 'bg-fill text-label-2',
  accent: 'bg-accent-tint text-accent-text',
  success: 'bg-success-tint text-success-text',
  danger: 'bg-danger-tint text-danger-text',
}

interface ChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: Tone
  icon?: PhosphorIcon
}

export function Chip({ tone = 'neutral', icon, className, children, ...props }: ChipProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-(--radius-control) px-1.5 py-0.5 text-caption whitespace-nowrap',
        TONES[tone],
        className,
      )}
      {...props}
    >
      {icon && <Icon icon={icon} size="sm" />}
      {children}
    </span>
  )
}
