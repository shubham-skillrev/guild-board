-- ============================================================
-- Migration 053: Meeting mode pace signal
-- ============================================================
--
-- A phone in /meet can tell the speaker "Too fast" or "Lost me"
-- (src/lib/meet/pace.ts). Unscored and anonymous; only the presenter's
-- phone remote shows it, as a gauge over the last minute. The shared screen
-- and the other phones never see it.
--
--   meeting_reactions.pace     the person's latest signal: 'fast' or 'lost'
--   meeting_reactions.pace_at  when it went (the server allows one per 5 s,
--                              and the gauge counts the last 60 s)
--
-- Two nullable columns on the per-participant row 051 made, so the rehearsal
-- wipe and an undone start clear them like reactions. Additive and safe to
-- re-run. Until it's applied the pace buttons simply don't show. Service role
-- only, like 051. Apply after 051.

ALTER TABLE public.meeting_reactions
  ADD COLUMN IF NOT EXISTS pace    text CHECK (pace IN ('fast', 'lost')),
  ADD COLUMN IF NOT EXISTS pace_at timestamptz;
