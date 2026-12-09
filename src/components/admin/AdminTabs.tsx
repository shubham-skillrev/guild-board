'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils/cn'

const TABS = [
  { href: '/admin', label: 'Pulse' },
  { href: '/admin/people', label: 'People' },
  { href: '/admin/topics', label: 'Topics' },
  { href: '/admin/survey', label: 'Survey' },
  { href: '/admin/run', label: 'Run' },
] as const

// Pages under the control room that render their own visible <h1>.
const OWN_H1 = ['/admin/survey', '/admin/run/meeting']

/** The control room's tabs, each its own URL. Viewers don't get Run. Scrolls
 *  sideways on a narrow phone, with the scrollbar hidden (it showed as a stray
 *  bar at the end of the row on desktop). */
export function AdminTabs({ readOnly = false }: { readOnly?: boolean }) {
  const pathname = usePathname()
  const tabs = readOnly ? TABS.filter(t => t.href !== '/admin/run') : TABS
  const current = tabs.find(t => (t.href === '/admin' ? pathname === '/admin' : pathname.startsWith(t.href)))
  return (
    <>
    {/* The page's one h1 (WCAG 1.3.1, 2.4.6). The tabs are the visible title,
        so it is for screen readers only; it lives here because this is the
        piece that knows which tab is open. Survey results and meeting mode
        bring their own visible h1, so they get none here. */}
    {!OWN_H1.some(p => pathname.startsWith(p)) && (
      <h1 className="sr-only">{current ? `Control room: ${current.label}` : 'Control room'}</h1>
    )}
    <nav aria-label="Control room" className="print:hidden -mx-1 flex gap-1 overflow-x-auto border-b border-border px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map(t => {
        const active = t.href === '/admin' ? pathname === '/admin' : pathname.startsWith(t.href)
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              // py-3 on 20px leading: a 44px target (WCAG 2.5.5). A hit-area
              // pseudo-element would be clipped by the row's sideways scroll.
              'press-sm -mb-px whitespace-nowrap border-b-2 px-3 py-3 text-footnote transition-colors',
              active ? 'border-ink text-ink font-medium' : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {t.label}
          </Link>
        )
      })}
    </nav>
    </>
  )
}
