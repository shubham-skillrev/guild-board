'use client'

import { useCallback, useState } from 'react'
import { PhoneActivity } from '@/components/meet/PhoneActivity'
import { useToast } from '@/hooks/useToast'
import { meetThemeProps, type MeetTheme } from '@/lib/meet/theme'
import type { Mine, PublicActivity } from '@/lib/meet/activity'

/** The write stage, open, with a post that answers locally (the last run comes back as `mine`). */
export function BossMock({ look, problem }: { look: MeetTheme; problem: number }) {
  const toast = useToast()
  const [mine, setMine] = useState<Mine | null>(null)
  const [activity] = useState<PublicActivity>(() => ({
    id: `mock-boss-${problem}`,
    segmentId: 'boss-write',
    kind: 'boss',
    prompt: 'Balanced brackets',
    options: [],
    config: { problem },
    status: 'open',
    openedAt: new Date().toISOString(),
    closedAt: null,
    closesAt: null,
    answered: 0,
    total: 0,
    counts: null,
    words: null,
    tally: { passed: 0, trying: 0, pct: 0, coding: 0, cheers: 0 },
  }))
  const post = useCallback(async (body: Record<string, unknown>) => {
    const value = body.value as Record<string, unknown>
    const next = { activityId: activity.id, values: typeof value?.tests === 'number' ? [value] : [] }
    if (next.values.length) (window as { __bossSent?: unknown[] }).__bossSent = [...((window as { __bossSent?: unknown[] }).__bossSent ?? []), value]
    return { ok: true, mine: next.values.length ? next : undefined }
  }, [activity.id])
  const now = useCallback(() => Date.now(), [])
  const theme = meetThemeProps(look)
  return (
    <div data-meet-theme={theme['data-meet-theme']} className={`${theme.className} @container flex min-h-dvh flex-col bg-parchment text-ink`}>
      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col px-4 py-8 @3xl:max-w-[1100px] @3xl:px-10 @3xl:py-12">
        <PhoneActivity activity={activity} mine={mine} onMine={setMine} post={post} toast={toast} now={now} participants={12} />
      </main>
    </div>
  )
}
