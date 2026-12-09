/**
 * An agenda file's `activities` (docs/agendas/*.json) as
 * scripts/seed-meeting-activities.mjs writes them to meeting_activities:
 * the slide each names (`segment`), that slide's kind (for the fallback
 * match), and the row's kind, prompt, options and config. `learn` beside an
 * activity is copied into `config.learn` (./learn.ts agendaConfig); an
 * invalid one is dropped and its slide listed in `dropped`.
 *
 * Pure, imports by path: the seed script (Node strips the types) and the
 * unit tests both load it.
 */

import { agendaConfig } from './learn.ts'

export interface SeedItem {
  segment: string | undefined
  /** The slide's kind on the file's agenda (else the segment id): the seed's fallback match. */
  kind: string
  /** The row's kind: poll, cloud, predict, fill, boss. */
  activity: string
  prompt: string
  options: string[] | undefined
  config: Record<string, unknown>
}

interface FileShape {
  agenda?: { id?: unknown; kind?: unknown }[]
  activities?: { segment?: string; kind?: string; prompt?: string; options?: string[]; config?: unknown; learn?: unknown }[]
}

export function seedItems(file: FileShape): { items: SeedItem[]; dropped: string[] } {
  const kindOf = new Map((file.agenda ?? []).map(s => [s.id, s.kind]))
  const dropped: string[] = []
  const items = (file.activities ?? []).map(a => {
    const { config, dropped: bad } = agendaConfig(a)
    if (bad) dropped.push(a.segment ?? '?')
    const kind = kindOf.get(a.segment)
    return {
      segment: a.segment,
      kind: typeof kind === 'string' ? kind : a.segment ?? '',
      activity: a.kind ?? '',
      prompt: a.prompt ?? '',
      options: a.options,
      config,
    }
  })
  return { items, dropped }
}
