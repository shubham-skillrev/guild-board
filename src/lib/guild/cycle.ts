import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface OpenCycle {
  id: string
  label: string
  meeting_at: string | null
}

/** The month the guild is working towards: the newest open cycle. */
export async function openCycle(admin: SupabaseClient): Promise<OpenCycle | null> {
  const { data } = await admin
    .from('cycles')
    .select('id, label, meeting_at')
    .in('status', ['open', 'frozen'])
    .order('year', { ascending: false })
    .order('month', { ascending: false })
    .limit(1)
    .maybeSingle()
  return data ?? null
}
