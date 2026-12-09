-- ============================================================
-- Migration 052: Meeting mode's points, standings and podium
-- ============================================================
--
-- Points for taking part and for right answers, a Standings slide and a
-- Podium slide (src/lib/meet/scoring.ts). Scores are not stored: they are
-- worked out when read, from meeting_responses and each activity's
-- opened_at / closes_at (src/lib/meet/scoreboard.ts). This only adds what
-- can't be worked out:
--
--   meetings.scoring                   points on for this meeting (default
--                                      on). Off: no names, no points, the
--                                      Standings and Podium slides say so
--   meeting_participants.score_name    the name on the scoreboard: one is
--                                      assigned (adjective-animal) the first
--                                      time the phone loads the room, and the
--                                      person may change it (filtered by
--                                      Kers). Unique per meeting, case and
--                                      spacing aside. Shown on the big screen
--                                      next to points only: poll, cloud and
--                                      question answers stay anonymous
--   meeting_participants.off_stage     "Keep me off the stage": still ranked
--                                      on their own phone, never named on the
--                                      big screen
--
-- Additive and idempotent. Until it's applied, scoring is simply off: no
-- name step on phones, no points, and the two slides say so. The rehearsal
-- wipe (lib/meet/liveRehearsal.ts) deletes participants, so names go with
-- them. Service role only, like the rest of meeting mode (041, 046).

ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS scoring boolean NOT NULL DEFAULT true;

ALTER TABLE public.meeting_participants
  ADD COLUMN IF NOT EXISTS score_name text CHECK (score_name IS NULL OR char_length(score_name) BETWEEN 2 AND 24),
  ADD COLUMN IF NOT EXISTS off_stage  boolean NOT NULL DEFAULT false;

-- One name per meeting, however it's typed ("Sleepy Otter" = "sleepy-otter").
CREATE UNIQUE INDEX IF NOT EXISTS meeting_participants_score_name
  ON public.meeting_participants (cycle_id, (regexp_replace(lower(score_name), '[\s_.-]+', '-', 'g')))
  WHERE score_name IS NOT NULL;
