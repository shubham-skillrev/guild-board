'use client'

import { useEffect, useRef, useState } from 'react'
import { SlackLogo, Sparkle } from '@phosphor-icons/react/dist/ssr'
import { Button } from '@/components/ui/Button'
import { Input, Label, Textarea } from '@/components/ui/Input'
import { SectionHeader } from '@/components/ui/Section'
import { useMeeting } from '@/components/admin/run/useMeeting'
import { LIMITS, RECAP_AUTO_MS, recapDue, type Meeting } from '@/lib/meeting'
import { ReportButton } from '@/components/meet/ReportButton'
import { rehearsalOn } from '@/lib/meet/liveRehearsal'

/**
 * After the meeting: Kers drafts the recap by himself (agenda, notes and
 * decisions, topic outcomes) once it's due: when the admin ends the meeting
 * or at 12:15 (RECAP_AUTO_MS after an 11:00 start), whichever comes first
 * (lib/guild/meeting.ts autoRecap: on End, by cron, or here on opening).
 * Before that there's nothing to write, so the panel only says when. You
 * add the recording, fix the words, and post it to Slack.
 */
export function RecapPanel({ initial, meetingAt }: { initial: Meeting; meetingAt: string | null }) {
  const { meeting, busy, call } = useMeeting(initial)
  const [recap, setRecap] = useState(initial.recap ?? '')
  const [recording, setRecording] = useState(initial.recordingUrl ?? '')
  const dirty = recap !== (meeting.recap ?? '') || recording !== (meeting.recordingUrl ?? '')
  const [now] = useState(() => Date.now())
  const due = recapDue(meeting, meetingAt, now)
  const asked = useRef(false)

  // Due and still empty (cron hasn't run, or End's draft failed): draft it now, once.
  useEffect(() => {
    if (!due || initial.recap || asked.current) return
    asked.current = true
    call<{ meeting?: Meeting }>('auto_recap').then(d => { if (d?.meeting?.recap) setRecap(d.meeting.recap) })
  }, [due, initial.recap, call])

  if (!due) {
    const at = meetingAt ? new Date(new Date(meetingAt).getTime() + RECAP_AUTO_MS).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }) : null
    return (
      <section aria-labelledby="run-recap" className="space-y-2">
        <SectionHeader id="run-recap" title="Recap" hint="After the meeting" />
        <p className="text-footnote leading-relaxed text-ink-soft">
          Kers drafts it by himself when you end the meeting{at ? `, or at ${at}` : ''}, whichever comes first. You check it and post it to Slack.
        </p>
      </section>
    )
  }

  const draft = async () => {
    const data = await call<{ recap: string; byAi: boolean }>('draft_recap')
    if (data?.recap) setRecap(data.recap)
  }

  return (
    <section aria-labelledby="run-recap" className="space-y-3">
      <SectionHeader
        id="run-recap"
        title="Recap"
        hint={meeting.recapPostedAt ? `Posted to Slack ${new Date(meeting.recapPostedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : meeting.endedAt ? 'The meeting’s over: tell everyone who missed it' : 'After the meeting'}
      />
      <Button variant="secondary" icon={Sparkle} className="w-full" disabled={!!busy} onClick={draft}>
        {busy === 'draft_recap' || busy === 'auto_recap' ? 'Kers is writing…' : recap ? 'Redraft with Kers' : 'Draft with Kers'}
      </Button>
      <div>
        <Label htmlFor="run-recap-text">Recap</Label>
        {/* The guidance stays on screen and is read with the field, instead of
            living in a placeholder that disappears once Kers drafts. */}
        <p id="run-recap-hint" className="-mt-0.5 mb-1.5 text-meta text-ink-muted">Thanks, who presented, decisions and owners, what’s next.</p>
        <Textarea id="run-recap-text" aria-describedby="run-recap-hint" rows={7} maxLength={LIMITS.recap} value={recap} onChange={e => setRecap(e.target.value)} className="font-sans text-footnote" />
        {recap.length > LIMITS.recap * 0.8 && <p className="mt-1 text-right text-meta text-ink-muted tabular">{recap.length}/{LIMITS.recap}</p>}
      </div>
      <div>
        <Label htmlFor="run-recording">Recording link</Label>
        <Input id="run-recording" type="url" placeholder="https://drive.google.com/…" value={recording} onChange={e => setRecording(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant={dirty ? 'primary' : 'secondary'} disabled={!!busy || !dirty} onClick={() => call('save', { recap, recording_url: recording }, 'Recap saved')}>
          {busy === 'save' ? 'Saving…' : dirty ? 'Save' : 'Saved'}
        </Button>
        <Button variant="secondary" icon={SlackLogo} disabled={!!busy || dirty || !meeting.recap} onClick={() => call('post_recap', {}, 'Recap posted to Slack')}>
          {busy === 'post_recap' ? 'Posting…' : meeting.recapPostedAt ? 'Post again' : 'Post to Slack'}
        </Button>
      </div>
      {/* The anonymous report image for Slack: only once the real meeting has ended (never a rehearsal's answers). */}
      {meeting.endedAt && !rehearsalOn(meeting) && <ReportButton cycleId={meeting.cycleId} />}
    </section>
  )
}
