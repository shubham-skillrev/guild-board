// ROUTE: GET /api/cron/meeting-recap
// AUTH: shared secret via Authorization: Bearer $CRON_SECRET (NOT a user session)
// PURPOSE: The recap's time trigger. Kers drafts the month's recap at 12:15
//          IST on meeting day (lib/meeting.ts RECAP_AUTO_MS after an 11:00
//          start) unless End already did. Only drafts and saves it: posting
//          to Slack stays the admin's click on the Run tab.
// DB TABLES: cycles, meetings, topics
// RLS: service-role client (no user context exists here)

import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { rejectIfNotCron } from '@/lib/bytes/cron'
import { autoRecap } from '@/lib/guild/meeting'

// One model call with a fallback.
export const maxDuration = 120

/* Runs once a day (vercel.json: 06:45 UTC, 12:15 IST). autoRecap does
   nothing unless the recap is due and still empty, so the other 29 days of
   the month are no-ops. The month is the one whose meeting started in the
   last day, whatever its status (the next month may already be open). */
export async function GET(request: Request) {
  const rejected = rejectIfNotCron(request)
  if (rejected) return rejected

  const now = Date.now()
  const { data: cycle } = await createAdminClient()
    .from('cycles')
    .select('id, label, meeting_at')
    .lte('meeting_at', new Date(now).toISOString())
    .gte('meeting_at', new Date(now - 86_400_000).toISOString())
    .order('meeting_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!cycle) return NextResponse.json({ skipped: true, reason: 'no_cycle' })
  return NextResponse.json(await autoRecap(cycle, now))
}
