import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { getStaff } from '@/lib/guild/staff'
import { serializeTopic } from '@/lib/utils/anonymity'
import { readBriefing } from '@/lib/guild/kers'
import { topicsBriefing } from '@/lib/guild/runBriefing'
import { KersBriefing } from '@/components/admin/pulse/KersBriefing'
import { PipelineBoard, type PipelineTopic } from '@/components/admin/topics/PipelineBoard'
import { SectionHeader } from '@/components/ui/Section'

export const metadata: Metadata = { title: 'Topics' }

/**
 * The meeting's content: this month's topics as a pipeline (board → picked
 * → what came of it). Anonymous topics show their ghost handle here like
 * everywhere else.
 */
export default async function TopicsPage() {
  const staff = await getStaff()
  if (!staff) notFound()
  const adminId = staff.userId
  const admin = createAdminClient()

  const { data: cyclesData } = await admin.from('cycles').select('id, label, status').order('year', { ascending: false }).order('month', { ascending: false })
  const cycles = cyclesData ?? []
  const month = cycles.find(c => c.status === 'open' || c.status === 'frozen') ?? cycles.find(c => c.status !== 'upcoming') ?? null

  const [{ data: topics }, briefing] = await Promise.all([
    month
      ? admin.from('topics').select('*, users!topics_user_id_fkey(username)').eq('cycle_id', month.id).eq('is_deleted', false).eq('is_system', false).order('score', { ascending: false })
      : Promise.resolve({ data: [] }),
    topicsBriefing().then(b => readBriefing('topics', b.fallback)),
  ])

  const serialized = (topics ?? []).map(t => serializeTopic(t, adminId))
  const { data: signals } = serialized.length
    ? await admin.from('topic_signals').select('topic_id').in('topic_id', serialized.map(t => t.id))
    : { data: [] as { topic_id: string }[] }
  const signalCount = new Map<string, number>()
  for (const s of signals ?? []) signalCount.set(s.topic_id, (signalCount.get(s.topic_id) ?? 0) + 1)

  const pipeline: PipelineTopic[] = serialized.map(t => ({
    id: t.id,
    title: t.title,
    category: t.category ?? null,
    by: t.author_username ? `@${t.author_username}` : 'GuildBot',
    votes: t.vote_count ?? 0,
    comments: t.comment_count ?? 0,
    signals: signalCount.get(t.id) ?? 0,
    selected: !!t.is_selected,
    outcome: t.outcome_tag ?? null,
    outcomeNote: t.outcome_note ?? null,
  }))

  return (
    <div className="space-y-12">
      <KersBriefing scope="topics" initial={briefing} readOnly={staff.readOnly} />

      <section aria-labelledby="topics-pipeline">
        <SectionHeader id="topics-pipeline" title={month ? `${month.label} topics` : 'Topics'} hint="Drag a card to move it, or use “Move to”. Ranked by votes in each column." />
        <PipelineBoard topics={pipeline} readOnly={staff.readOnly} />
      </section>
    </div>
  )
}
