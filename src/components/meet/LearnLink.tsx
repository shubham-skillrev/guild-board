import { cn } from '@/lib/utils/cn'
import { learnDomain, type Learn } from '@/lib/meet/learn'
import type { ReadingItem } from '@/lib/meet/scoring'
import type { MonthTask } from '@/lib/meeting'

/**
 * "Learn it" on a phone (lib/meet/learn.ts): a scored round's one link to
 * learn from, under the verdict once the round has closed. Wrong or no
 * answer: the why, then the link. Right: only the why, quietly. And after
 * the podium, this phone's own reading list.
 */

/** The link: its title underlined, its site small in mono. A 44px target, in a new tab. */
function LearnAnchor({ title, url, className, children }: { title: string; url: string; className?: string; children?: React.ReactNode }) {
  const domain = learnDomain(url)
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={cn('press group flex min-h-11 flex-col justify-center py-1.5', className)}>
      {children}
      <span className="text-[16px] font-medium leading-snug text-ink underline decoration-ink-muted underline-offset-[3px] group-hover:decoration-ink text-pretty">{title}</span>
      {domain && <span className="mt-0.5 font-mono text-[13px] leading-none text-ink-muted">{domain}</span>}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

/** Under a closed round's verdict. `missed`: wrong or no answer (the link); else only the why. */
export function LearnIt({ learn, missed, className }: { learn: Learn; missed: boolean; className?: string }) {
  if (!missed) return <p className={cn('text-[15px] leading-snug text-ink-muted text-pretty', className)}>{learn.why}</p>
  return (
    <section aria-label="Learn it" className={cn('meet-learn border-l-2 border-border-strong pl-3', className)}>
      <p className="meet-label text-[13px] text-ink-muted">Learn it</p>
      <p className="mt-1 text-[15px] leading-snug text-ink-soft text-pretty">{learn.why}</p>
      <LearnAnchor title={learn.title} url={learn.url} className="mt-1" />
    </section>
  )
}

/** The month's task (lib/meeting.ts monthTask): pinned on every phone from its slide on, and on the goodbye. */
export function TaskCard({ task, className }: { task: MonthTask; className?: string }) {
  return (
    <section aria-labelledby="meet-task" className={cn('meet-card w-full rounded-(--radius-card) border border-border bg-paper px-4 py-3 text-left', className)}>
      {/* A label, not a heading: it sits above the page's own h1 (the reading list after the podium). */}
      <p id="meet-task" className="meet-label text-[14px] text-ink-muted">This month’s task</p>
      <LearnAnchor title={task.title} url={task.url} className="mt-1" />
      <p className="mt-1 text-[15px] leading-snug text-ink-soft text-pretty">{task.why}</p>
    </section>
  )
}

/** After the podium: the scored rounds this phone missed, one link each. Only ever this phone's. */
export function ReadingList({ items, heading = 'h2', className }: { items: ReadingItem[]; /** h1: the phone's main thing (a slide after the podium); h2: under another heading. */ heading?: 'h1' | 'h2'; className?: string }) {
  const H = heading
  return (
    <section aria-labelledby="meet-reading" className={cn('w-full text-left', className)}>
      <H id="meet-reading" className={H === 'h1' ? 'text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink @3xl:text-[36px]' : 'meet-label text-[14px] text-ink-muted'}>Your reading list</H>
      {items.length === 0 ? (
        <p className={cn('text-[16px]', H === 'h1' ? 'mt-3 text-ink-soft' : 'mt-2 text-ink')}>All green. Nothing to read.</p>
      ) : (
        <ul className={cn('divide-y divide-border border-y border-border', H === 'h1' ? 'mt-4' : 'mt-2')}>
          {items.map(r => (
            <li key={r.activityId}>
              <LearnAnchor title={r.title} url={r.url} className="py-2.5">
                <span className="mb-1 text-[14px] leading-snug text-ink-muted">{r.prompt}</span>
              </LearnAnchor>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
