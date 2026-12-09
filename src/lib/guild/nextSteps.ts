import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { SURVEY_KEY } from '@/lib/survey'
import { getSurveyState } from '@/lib/surveyResults'
import { openCycle } from '@/lib/guild/cycle'
import { isNewMember } from '@/lib/onboarding'

/**
 * What one person could do next, most important first. The board shows only
 * the top one (one Kers card, not a stack of banners); the profile lists the
 * standing ones as "Ways to take part".
 *
 *   note             an organiser sent them a note
 *   getting_started  their first two weeks, checklist not finished
 *   survey           the survey is open and they haven't answered
 *   radar            they haven't put a link on this month's Radar
 */

export type StepKind = 'note' | 'getting_started' | 'survey' | 'radar'

export interface Step {
  kind: StepKind
}

/** Their standing on the profile's "Ways to take part". */
export interface Involvement {
  answeredSurvey: boolean
  radarThisMonth: boolean
  pushOn: boolean
  meetingOpen: boolean
}

export async function getInvolvement(userId: string): Promise<Involvement & { email: string; createdAt: string | null; surveyOpen: boolean; onboardingOpen: boolean; notes: number }> {
  const admin = createAdminClient()
  const head = { count: 'exact' as const, head: true }
  const { data: me } = await admin.from('users').select('email, created_at').eq('id', userId).maybeSingle()
  const email = (me?.email ?? '').toLowerCase()
  const cycle = await openCycle(admin)

  const [{ data: answer }, radar, push, posts, notes, state, votes, comments, app] = await Promise.all([
    admin.from('survey_responses').select('email').eq('survey', SURVEY_KEY).eq('email', email).maybeSingle(),
    cycle ? admin.from('radar_links').select('id', head).eq('cycle_id', cycle.id).eq('user_id', userId).eq('is_deleted', false) : Promise.resolve({ count: 0 }),
    admin.from('push_subscriptions').select('id', head).eq('user_id', userId),
    admin.from('topics').select('id', head).eq('user_id', userId).eq('is_anonymous', false).eq('is_deleted', false),
    admin.from('nudges').select('id', head).eq('user_id', userId).in('channel', ['inbox', 'push']).is('seen_at', null),
    getSurveyState(),
    admin.from('votes').select('id', head).eq('user_id', userId),
    admin.from('comments').select('id', head).eq('user_id', userId).eq('is_deleted', false),
    admin.from('user_visits').select('day', head).eq('user_id', userId).eq('app', true),
  ])

  // The getting-started checklist is "open" until every step is done.
  const checklistDone = !!answer && (votes.count ?? 0) > 0 && (posts.count ?? 0) + (comments.count ?? 0) > 0 && (push.count ?? 0) > 0 && (app.count ?? 0) > 0

  return {
    email,
    createdAt: me?.created_at ?? null,
    answeredSurvey: !!answer,
    radarThisMonth: (radar.count ?? 0) > 0,
    pushOn: (push.count ?? 0) > 0,
    meetingOpen: !!cycle,
    surveyOpen: state.open,
    onboardingOpen: isNewMember(me?.created_at) && !checklistDone,
    notes: notes.count ?? 0,
  }
}

/** The board's queue for a member, most important first. */
export async function nextSteps(userId: string): Promise<Step[]> {
  const i = await getInvolvement(userId)
  const steps: Step[] = []
  if (i.notes > 0) steps.push({ kind: 'note' })
  if (i.onboardingOpen) steps.push({ kind: 'getting_started' })
  // New members see the survey inside the checklist, so it isn't asked twice.
  if (i.surveyOpen && !i.answeredSurvey && !i.onboardingOpen) steps.push({ kind: 'survey' })
  if (i.meetingOpen && !i.radarThisMonth) steps.push({ kind: 'radar' })
  return steps
}
