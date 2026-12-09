'use client'

import { cn } from '@/lib/utils/cn'
import { sectionsOf, type Segment } from '@/lib/meeting'

/**
 * Where the meeting is: one thin segment per section, as long as its slides,
 * the current section in saffron, the ones done in muted ink; then "12 / 41"
 * in quiet mono. The presenter can click a segment to jump to its first
 * slide; each segment's section is its accessible name and tooltip.
 */
export function AgendaProgress({
  agenda,
  index,
  onPick,
  className,
}: {
  agenda: Segment[]
  index: number
  /** Jump to a slide (the presenter only). */
  onPick?: (i: number) => void
  className?: string
}) {
  const sections = sectionsOf(agenda)
  return (
    <nav aria-label="Agenda" className={cn('flex items-center gap-4', className)}>
      <ol className="flex min-w-0 flex-1 items-center gap-1">
        {sections.map(sec => {
          const end = sec.start + sec.slides - 1
          const past = index > end
          const here = index >= sec.start && index <= end
          const Tag = onPick ? 'button' : 'span'
          return (
            <li key={sec.start} className="min-w-0" style={{ flexGrow: Math.max(1, sec.slides), flexBasis: 0 }}>
              <Tag
                {...(onPick ? { type: 'button' as const, onClick: () => onPick(sec.start) } : {})}
                aria-current={here ? 'step' : undefined}
                aria-label={`${sec.title}, slides ${sec.start + 1} to ${end + 1}`}
                title={sec.title}
                className={cn('group flex h-6 w-full items-center', onPick && 'hit-area relative cursor-pointer')}
              >
                <span
                  aria-hidden
                  className={cn(
                    'block h-1 w-full rounded-full transition-colors duration-300 ease-(--motion-out)',
                    here ? 'bg-saffron-fill' : past ? 'bg-ink-muted/70' : 'bg-fill-strong',
                    onPick && !here && 'group-hover:bg-ink-soft',
                  )}
                />
              </Tag>
            </li>
          )
        })}
      </ol>
      <p className="shrink-0 font-mono text-[14px] tabular-nums text-ink-muted">
        <span className="sr-only">Slide </span>{index + 1} / {agenda.length}
      </p>
    </nav>
  )
}
