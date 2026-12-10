'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowCounterClockwise, ArrowLeft, DeviceMobile, Eye, NotePencil, Play, Presentation, Stop, Trash } from '@phosphor-icons/react/dist/ssr'
import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { Input } from '@/components/ui/Input'
import { cn } from '@/lib/utils/cn'
import { useMeetingLive, useStartLock } from '@/components/meet/useMeetingLive'
import { canReopen, earlyStartWarning, LIMITS, meetingLive, slideKind, type MeetingState, type Segment } from '@/lib/meeting'
import { rehearsalLeft, rehearsalOn } from '@/lib/meet/liveRehearsal'

/**
 * The meeting's control page (/admin/run/meeting): what you can do right
 * now, as three big blocks, and nothing else in the way.
 *
 *   before   Preview slides · Rehearse with phones · Start the meeting
 *   live     Presenter screen · Notes (optional) · End the meeting
 *   after    Write the recap · Reopen (within the hour) · Presenter screen
 *
 * Notes are optional: a small form that opens from its block, feeding the
 * recap. The running order underneath is read-only (the presenter screen
 * moves the slides).
 */
export function MeetingMode({ initial }: { initial: MeetingState }) {
  const router = useRouter()
  const { state, meeting, busy, call, now } = useMeetingLive(initial)
  // Going live opens 10 minutes before the planned start (lib/meeting.ts startLocked).
  const locked = useStartLock(state.cycle.meeting_at, now)
  const label = state.cycle.label
  const [notesOpen, setNotesOpen] = useState(false)

  const live = meetingLive(meeting)
  const rehearsing = !live && rehearsalOn(meeting)
  const ended = !live && !!meeting.endedAt
  const agenda = meeting.agenda
  const current = agenda.findIndex(s => s.id === meeting.currentSegment)

  if (!agenda.length) {
    return (
      <div className="rounded-[20px] border border-dashed border-border-strong p-10 text-center">
        <p className="text-[17px] text-ink">No agenda yet.</p>
        <p className="mt-1 text-footnote text-ink-muted">Build one on the Run tab first, then come back here.</p>
        <Link href="/admin/run" className="mt-4 inline-block text-footnote text-ink underline underline-offset-2">Back to Run</Link>
      </div>
    )
  }

  const start = async () => {
    const warning = earlyStartWarning(state.cycle.meeting_at, now())
    if (warning && !window.confirm(warning)) return
    if (rehearsalLeft(meeting) && !window.confirm('A rehearsal is still on. Starting the meeting ends it and deletes its answers.')) return
    if (await call('start')) router.push('/meet/present')
  }
  const rehearse = async () => {
    if (rehearsing) return router.push('/meet/present')
    if (meeting.rehearsalReady === false) return void window.alert('Rehearsing with phones needs migration 047 applied in Supabase first.')
    if (await call('rehearse_start')) router.push('/meet/present')
  }
  const end = async () => {
    if (!window.confirm('End the meeting for everyone? Kers drafts the recap right after.')) return
    await call('end', {}, 'Meeting ended. Kers is drafting the recap.')
  }

  const status = live
    ? `Live${state.presenterName ? ` · @${state.presenterName} presenting` : ''}`
    : rehearsing ? 'Rehearsal on' : ended ? 'Ended' : 'Not started'

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/run" className="inline-flex items-center gap-1 text-footnote text-ink-muted hover:text-ink"><Icon icon={ArrowLeft} size="sm" /> Run</Link>
        <h1 className="text-footnote font-medium text-ink">{label} meeting</h1>
        <p className="text-footnote text-ink-muted" aria-live="polite">· {status}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {live ? (
          <>
            <Block href="/meet/present" icon={Presentation} title="Presenter screen" text="Share this tab on the call. Slides, polls and quizzes run from there." primary />
            <Block icon={NotePencil} title={notesOpen ? 'Hide notes' : 'Take notes'} text="Optional. Decisions and owners go into the recap." onClick={() => setNotesOpen(o => !o)} pressed={notesOpen} />
            <Block icon={Stop} title="End the meeting" text="Closes the room for everyone. Kers drafts the recap right after." onClick={end} disabled={!!busy} />
          </>
        ) : ended ? (
          <>
            <Block href="/admin/run#run-recap" icon={NotePencil} title="Check the recap" text="Kers has drafted it. Add the recording, fix the words, post to Slack." primary />
            {canReopen(meeting, now()) && (
              <Block icon={ArrowCounterClockwise} title="Reopen the meeting" text="Ended too soon? Live again within the hour, every answer kept." onClick={() => call('reopen', {}, 'Meeting reopened').then(d => d && router.push('/meet/present'))} disabled={!!busy} />
            )}
            <Block href="/meet/present" icon={Presentation} title="Presenter screen" text="The slides and every result, as the room saw them." />
          </>
        ) : (
          <>
            <Block href="/meet/present?rehearse=1" icon={Eye} title="Preview slides" text="Step through every slide alone, with sample answers. Edit them there too." />
            <Block icon={DeviceMobile} title={rehearsing ? 'Rejoin the rehearsal' : 'Rehearse with phones'} text="A private link for a few real phones. No banner, answers wiped after." onClick={rehearse} disabled={!!busy} />
            <Block icon={Play} title={busy === 'start' ? 'Starting…' : 'Start the meeting'} text={locked ? `${locked}, 10 minutes before the meeting. Preview and rehearse until then.` : 'Go live: everyone sees the banner and joins from their phone. You present.'} onClick={start} disabled={!!busy || !!locked} primary />
          </>
        )}
      </div>

      {live && notesOpen && <Notes state={state} busy={busy} call={call} current={agenda[current] ?? null} />}
      {!live && meeting.notes.length > 0 && <NoteList state={state} call={call} />}

      <section aria-labelledby="running-order">
        <h2 id="running-order" className="mb-2 text-footnote font-medium text-ink">Running order <span className="font-normal text-ink-muted">· {agenda.length} slides</span></h2>
        <ol className="grid grid-cols-1 gap-x-6 rounded-(--radius-card) border border-border bg-paper p-2 sm:grid-cols-2 xl:grid-cols-3">
          {agenda.map((s, i) => {
            const on = i === current && (live || rehearsing)
            // Secondary bits in muted ink rather than at 75% opacity.
            return (
            <li
              key={s.id}
              aria-current={on ? 'step' : undefined}
              className={cn(
                'flex items-baseline gap-3 rounded-(--radius-control) px-3 py-2 text-footnote',
                on ? 'bg-ink text-parchment' : 'text-ink',
              )}
            >
              <span className={cn('font-mono text-[12px] tabular', !on && 'text-ink-muted')}>{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1 truncate">{slideLabel(s)}</span>
              <span className={cn('shrink-0 text-[12px]', !on && 'text-ink-muted')}>{slideTag(s)}</span>
            </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}

/** A slide in the running order: its title, or what a meme says. */
function slideLabel(s: Segment): string {
  if (s.title) return s.title
  if (s.slide === 'meme') return s.meme?.caption || s.meme?.alt || s.meme?.panels?.map(p => p.text).join(' / ') || 'Meme'
  return s.section ?? 'Untitled'
}

const TAGS: Record<string, string> = { poll: 'Poll', cloud: 'Word cloud', predict: 'Quiz', fill: 'Quiz', boss: 'Code' }

/** What kind of slide it is, in a word. */
function slideTag(s: Segment): string {
  const kind = slideKind(s, !!s.activity)
  if (kind === 'activity') return s.activity ? TAGS[s.activity.kind] ?? 'Activity' : 'Activity'
  return ({ title: 'Title', content: 'Content', results: 'Results', text: 'Talk', meme: 'Meme', standings: 'Standings', podium: 'Podium' } as Record<string, string>)[kind] ?? ''
}

/** One big action. A link (`href`) or a button (`onClick`). The primary one carries the view's one saffron. */
function Block({ icon, title, text, href, onClick, disabled, primary, pressed }: {
  icon: PhosphorIcon
  title: string
  text: string
  href?: string
  onClick?: () => void
  disabled?: boolean
  primary?: boolean
  pressed?: boolean
}) {
  const cls = cn(
    'press group flex min-h-[132px] flex-col items-start gap-3 rounded-(--radius-card) border p-5 text-left transition-colors duration-150',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-55',
    primary ? 'border-saffron/60 bg-saffron/12 hover:bg-saffron/18' : 'border-border bg-paper hover:border-border-strong hover:bg-kinu/40',
    pressed && 'border-ink/60',
  )
  const body = (
    <>
      <span className={cn('inline-flex size-10 items-center justify-center rounded-full', primary ? 'bg-saffron-fill text-on-saffron' : 'bg-kinu text-ink')}>
        <Icon icon={icon} size="md" weight={primary ? 'fill' : 'regular'} />
      </span>
      <span>
        <span className="block text-[17px] font-semibold leading-snug text-ink">{title}</span>
        <span className="mt-1 block text-footnote leading-relaxed text-ink-soft">{text}</span>
      </span>
    </>
  )
  if (href) return <Link href={href} className={cls}>{body}</Link>
  return <button type="button" onClick={onClick} disabled={disabled} aria-pressed={pressed} className={cls}>{body}</button>
}

type Call = ReturnType<typeof useMeetingLive>['call']

/** The optional notes form: what was said or decided, who owns it. */
function Notes({ state, busy, call, current }: { state: MeetingState; busy: string | null; call: Call; current: Segment | null }) {
  const [text, setText] = useState('')
  const [owner, setOwner] = useState('')
  const [decision, setDecision] = useState(false)
  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    const ok = await call('note', { note: { text, owner, decision, segment: current?.id ?? state.meeting.agenda[0]?.id } })
    if (ok) { setText(''); setOwner(''); setDecision(false) }
  }
  return (
    <div className="space-y-3">
      <form onSubmit={add} aria-label="Add a note" className="space-y-2.5 rounded-(--radius-card) border border-border bg-paper p-4">
        <label htmlFor="meet-note" className="block text-footnote font-medium text-ink">Note <span className="font-normal text-ink-muted">· on “{current ? slideLabel(current) : 'the meeting'}”</span></label>
        <Input id="meet-note" placeholder="What was said or decided" maxLength={LIMITS.note} value={text} onChange={e => setText(e.target.value)} />
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="meet-owner" className="sr-only">Owner</label>
          <Input id="meet-owner" placeholder="Owner (optional)" maxLength={LIMITS.owner} value={owner} onChange={e => setOwner(e.target.value)} className="max-w-[14rem]" />
          <label className="inline-flex cursor-pointer items-center gap-2 text-footnote text-ink-soft">
            <input type="checkbox" checked={decision} onChange={e => setDecision(e.target.checked)} className="size-4 accent-ink" /> It’s a decision
          </label>
          <Button type="submit" variant="secondary" className="ml-auto" disabled={!text.trim() || busy === 'note'}>{busy === 'note' ? 'Adding…' : 'Add note'}</Button>
        </div>
      </form>
      <NoteList state={state} call={call} />
    </div>
  )
}

function NoteList({ state, call }: { state: MeetingState; call: Call }) {
  const { notes, agenda } = state.meeting
  if (!notes.length) return null
  return (
    <ul aria-label="Notes" className="divide-y divide-border border-y border-border">
      {[...notes].reverse().map(n => {
        const seg = agenda.find(s => s.id === n.segment)
        return (
          <li key={n.id} className="flex items-start gap-3 py-2.5 text-footnote">
            <span className={cn('mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[12px]', n.decision ? 'bg-ink text-parchment' : 'bg-kinu text-ink-soft')}>
              {n.decision ? 'Decision' : 'Note'}
            </span>
            <p className="min-w-0 flex-1 text-ink">
              {n.text}
              {n.owner && <span className="text-ink-soft"> · {n.owner}</span>}
              {seg && <span className="block text-meta text-ink-soft">{slideLabel(seg)}</span>}
            </p>
            <button type="button" aria-label={`Delete note: ${n.text}`} onClick={() => call('delete_note', { id: n.id })} className="press-sm inline-flex size-8 items-center justify-center rounded-full text-ink-soft hover:text-vermillion-text">
              <Icon icon={Trash} size="sm" />
            </button>
          </li>
        )
      })}
    </ul>
  )
}
