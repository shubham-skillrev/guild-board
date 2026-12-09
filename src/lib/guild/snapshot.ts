import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { openCycle } from '@/lib/guild/cycle'
import { sanitizeTheme } from '@/lib/themes'

export interface GuildSnapshot {
  members: number
  meeting: { label: string; at: string | null; theme: string | null; themeLine: string | null } | null
  /** Up to three topics on the board, titles only (as any guest sees them). */
  topics: string[]
}

/** What a newcomer should see first: when we meet and what's being talked about. */
export async function getGuildSnapshot(): Promise<GuildSnapshot> {
  const admin = createAdminClient()
  const [cycle, { count }] = await Promise.all([
    openCycle(admin),
    admin.from('users').select('id', { count: 'exact', head: true }).eq('is_system', false),
  ])
  if (!cycle) return { members: count ?? 0, meeting: null, topics: [] }

  const [{ data: row }, { data: topics }] = await Promise.all([
    admin.from('cycles').select('theme').eq('id', cycle.id).maybeSingle(),
    admin.from('topics').select('title').eq('cycle_id', cycle.id).eq('is_deleted', false).order('score', { ascending: false }).limit(3),
  ])
  const theme = sanitizeTheme(row?.theme)
  return {
    members: count ?? 0,
    meeting: { label: cycle.label, at: cycle.meeting_at, theme: theme?.name ?? null, themeLine: theme?.title ?? null },
    topics: (topics ?? []).map(t => t.title),
  }
}
