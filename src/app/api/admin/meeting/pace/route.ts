// ROUTE: GET /api/admin/meeting/pace?cycle_id=  -> { ready, signals: [{ pace, at }], serverNow }
// AUTH: admin only (404 for everyone else)
// PURPOSE: The pace gauge on the presenter's phone remote (lib/meet/pace.ts):
//          the room's "Too fast" / "Lost me" signals from the last ~90 s,
//          which and when, never who. Polled by the remote alone; never
//          broadcast, never on the shared screen. `ready: false` before
//          migration 053 (or 051), and the remote shows no gauge.
// DB TABLES: meeting_reactions (pace, pace_at: migration 053)

import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAdminId } from '@/lib/guild/staff'
import { paceFor } from '@/lib/meet/roomExtras'

export async function GET(request: Request) {
  const adminId = await getAdminId()
  if (!adminId) return new NextResponse(null, { status: 404 })
  const cycleId = new URL(request.url).searchParams.get('cycle_id') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(cycleId)) return NextResponse.json({ error: 'No such month' }, { status: 400 })
  const signals = await paceFor(createAdminClient(), cycleId)
  return NextResponse.json({ ready: signals !== null, signals: signals ?? [], serverNow: new Date().toISOString() }, { headers: { 'Cache-Control': 'no-store' } })
}
