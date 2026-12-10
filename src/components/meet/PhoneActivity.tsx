'use client'

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Check, X } from '@phosphor-icons/react/dist/ssr'
import { MeetKers } from '@/components/meet/PixelKers'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { Input, Textarea } from '@/components/ui/Input'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils/cn'
import { CLOUD_MAX_WORDS, CLOUD_WORD_MAX, type Mine, type PublicActivity } from '@/lib/meet/activity'
import { BOSS_LANGS, bossProblem, callText, CHEER_GAP_MS, CHEER_MAX, isBossLang, showValue, summarise, type BossLang, type CaseResult } from '@/lib/meet/boss'
import { bugConfig, fillPublic, formatGuess, guessConfig, numberOf, predictPublic } from '@/lib/meet/bossStages'
import { looksLikeCode } from '@/lib/meet/highlight'
import { BlankCode, BugLines, CHIP, CodeBlock, orderPublic, PieceRow, rowsFit } from '@/components/meet/BossStages'
import { runBoss } from '@/lib/meet/bossRunner'
import { loadPython, onPyState, PY_FAILED, pyState, runPython, type PyState } from '@/lib/meet/bossPyRunner'
import { OptionKey, OptionShape, tileFor } from '@/components/meet/tiles'
import { CountdownRing, useCountdown, type Countdown } from '@/components/meet/CountdownRing'
import { buzz, Hurry, LockBurst, LockedIn } from '@/components/meet/PhoneFun'

type Post = (body: Record<string, unknown>) => Promise<{ ok?: boolean; blocked?: boolean; message?: string; mine?: Mine }>
type Toast = ReturnType<typeof useToast>

interface Props {
  activity: PublicActivity
  mine: Mine | null
  onMine: (mine: Mine) => void
  post: Post
  toast: Toast
  /** The browser's clock corrected by the server's: the countdown agrees with the shared screen. */
  now: () => number
  /** The countdown hit zero: pull the room (the server closes it on that read). */
  onExpire?: () => void
  /** Treat this as a phone whatever its screen (the rehearsal's phone preview): the write stage's watch view. */
  phone?: boolean
  /** People in the room (the room pulse under a locked answer). */
  participants?: number
  /** A Boss stage's slide title, small above the question (stageEyebrow). */
  eyebrow?: string | null
}

/** What each kind gets: the countdown (null when untimed). At zero it stops taking answers. */
type KindProps = Omit<Props, 'now' | 'onExpire' | 'phone' | 'eyebrow'> & { countdown: Countdown | null }

/** The eyebrow, for every kind's Prompt without threading it through each. */
const Eyebrow = createContext<string | null>(null)

/** Said once the countdown is out, before the room catches up. */
const TIMES_UP = 'Time’s up. Watch the screen.'

/**
 * The open activity on a phone, by kind. Each sends its answer to
 * POST /api/meet { action: 'respond', activity_id, value } and shows what
 * this person has answered (`mine`). The Boss Round runs its tests in a Web
 * Worker on this device and sends only { passed, tests, of }, never the code.
 */
export function PhoneActivity({ eyebrow, ...props }: Props) {
  return (
    <Eyebrow.Provider value={eyebrow ?? null}>
      <ByKind {...props} />
    </Eyebrow.Provider>
  )
}

function ByKind({ now, onExpire, phone, ...props }: Omit<Props, 'eyebrow'>) {
  const countdown = useCountdown(props.activity, now, onExpire)
  switch (props.activity.kind) {
    case 'poll':
      return <PhonePoll {...props} countdown={countdown} />
    case 'predict':
      return <PhonePoll {...props} countdown={countdown} code={predictPublic(props.activity.config).code} />
    case 'fill':
      return <PhoneFill {...props} countdown={countdown} />
    case 'bug':
      return <PhoneBug {...props} countdown={countdown} />
    case 'guess':
      return <PhoneGuess {...props} countdown={countdown} />
    case 'order':
      return <PhoneOrder {...props} countdown={countdown} />
    case 'cloud':
      return <PhoneCloud {...props} countdown={countdown} />
    case 'boss':
      return <PhoneBoss {...props} countdown={countdown} phone={phone} />
  }
}

/** A phone, or a narrow window: the write stage is for laptops, so these watch and cheer. */
const PHONE_QUERY = '(pointer: coarse), (max-width: 640px)'

function usePhone(forced?: boolean): boolean {
  const [phone, setPhone] = useState(!!forced)
  useEffect(() => {
    if (forced) return
    const mq = window.matchMedia(PHONE_QUERY)
    const on = () => setPhone(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [forced])
  return !!forced || phone
}

/** The question, with the small countdown ring beside it (the same clock as the shared screen's). */
function Prompt({ children, countdown }: { children: React.ReactNode; countdown: Countdown | null }) {
  const eyebrow = useContext(Eyebrow)
  return (
    <div className="mt-6 flex items-start gap-3">
      <div className="min-w-0 flex-1">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink text-balance @3xl:text-[36px]">{children}</h1>
      </div>
      {countdown && <CountdownRing countdown={countdown} size="phone" />}
    </div>
  )
}

/** Kers' reaction to a vote: one per option. */
const LOCKED = ['Locked in.', 'Bold. Locked in.', 'Noted. Locked in.', 'Brave. Locked in.']

/**
 * One vote, locked on the first tap (the server keeps the first one too:
 * lib/meet/room.ts respond). The options are the shared screen's tiles (the
 * same shape and colour per option), big tap targets; the chosen one fills,
 * the rest step back and stop answering, and Kers locks it in.
 */
function PhonePoll({ activity, mine, onMine, post, toast, countdown, code, participants }: KindProps & { code?: string }) {
  // A Boss Round predict stage: the same one-tap lock, over its code; the answer shows once it closes.
  const quiz = code !== undefined
  const saved = typeof mine?.values[0]?.option === 'number' ? (mine.values[0].option as number) : null
  const [picked, setPicked] = useState<number | null>(null)
  // The server's answer wins: a vote from another tab is the one that counts.
  const chosen = saved ?? picked
  const timeUp = !!countdown?.timeUp && chosen === null
  const locked = chosen !== null || timeUp
  const long = activity.options.some(o => o.length > 22)

  const vote = async (option: number) => {
    if (locked) return
    setPicked(option)
    buzz()
    try {
      const r = await post({ action: 'respond', activity_id: activity.id, value: { option } })
      if (r.mine) onMine(r.mine)
    } catch (err) {
      // Shown as locked in straight away; a refusal unlocks it again (or the clock says time's up).
      setPicked(null)
      toast(err instanceof Error ? err.message : 'Could not vote. Try again.', 'error')
    }
  }

  return (
    <div>
      <Prompt countdown={countdown}>{activity.prompt}</Prompt>
      {quiz && code.trim() && <CodeBlock code={code} size="phone" className="mt-4" />}
      {/* Buttons that press, not radios: one tap locks the vote, so there is
          no moving between options with arrow keys to offer. */}
      <div role="group" aria-label={activity.prompt} className={cn(quiz ? 'mt-4' : 'mt-6', 'grid gap-3', long ? 'grid-cols-1' : 'grid-cols-2')}>
        {activity.options.map((o, i) => {
          const on = chosen === i
          const tile = tileFor(i)
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              aria-disabled={locked && !on ? true : undefined}
              onClick={() => vote(i)}
              className={cn(
                'meet-keycap relative flex w-full items-center gap-3 overflow-visible rounded-[16px] border-2 px-4 text-left text-[16px] font-medium leading-snug text-ink transition-[opacity,background-color,border-color,transform,box-shadow] duration-200 ease-(--motion-out)',
                !locked && 'press',
                long ? 'min-h-16 py-3' : 'min-h-28 flex-col items-start justify-between py-4',
                on ? cn(tile.on, 'gb-lock') : tile.tile,
                locked && !on && 'opacity-55',
                locked && 'cursor-default',
              )}
            >
              <OptionShape i={i} size={long ? 22 : 26} className="meet-classic-only" />
              <OptionKey i={i} size="phone" className="meet-arcade-only" />
              {on && picked === i && <LockBurst i={i} />}
              <span className={cn('min-w-0 flex-1', quiz && looksLikeCode(o) && 'font-mono')}>{o}</span>
              {on && <Icon icon={Check} size="sm" weight="bold" className={cn('meet-classic-only absolute right-3 top-3', tile.ink)} />}
            </button>
          )
        })}
      </div>
      {chosen !== null ? (
        <LockedIn key={chosen} className="mt-5" text={quiz ? 'Locked in.' : LOCKED[chosen % LOCKED.length]} answered={activity.answered} total={participants ?? activity.total} />
      ) : (
        <div className="mt-5 flex min-h-12 items-center" aria-live="polite">
          {timeUp ? <p className="text-[16px] font-medium text-ink">{TIMES_UP}</p> : <Hurry countdown={countdown} fallback={null} />}
        </div>
      )}
    </div>
  )
}

/** Under a locked quiz answer: one line, the room beside you (the answer comes when it closes). */
function QuizLocked({ activity, participants, text = 'Locked in.' }: Pick<KindProps, 'activity' | 'participants'> & { text?: string }) {
  return <LockedIn className="mt-5" text={text} answered={activity.answered} total={participants ?? activity.total} />
}

/**
 * Spot the bug: the code, a numbered raised key per line. One tap locks it,
 * as a poll (lib/meet/room.ts respond keeps the first). Whether it was the
 * bug shows once it closes.
 */
function PhoneBug({ activity, mine, onMine, post, toast, countdown, participants }: KindProps) {
  const { code } = bugConfig(activity.config)
  const saved = typeof mine?.values[0]?.line === 'number' ? (mine.values[0].line as number) : null
  const [picked, setPicked] = useState<number | null>(null)
  const chosen = saved ?? picked
  const timeUp = !!countdown?.timeUp && chosen === null
  const locked = chosen !== null || timeUp
  const tap = async (line: number) => {
    if (locked) return
    setPicked(line)
    buzz()
    try {
      const r = await post({ action: 'respond', activity_id: activity.id, value: { line } })
      if (r.mine) onMine(r.mine)
    } catch (err) {
      setPicked(null)
      toast(err instanceof Error ? err.message : 'Could not send that. Try again.', 'error')
    }
  }
  return (
    <div>
      <Prompt countdown={countdown}>{activity.prompt}</Prompt>
      <div role="group" aria-label={activity.prompt} className="mt-4">
        <BugLines code={code} size="phone" picked={chosen} onPick={tap} locked={locked} />
      </div>
      {chosen !== null ? (
        <QuizLocked activity={activity} participants={participants} text={`Line ${chosen}. Locked in.`} />
      ) : (
        <div className="mt-5 flex min-h-12 items-center" aria-live="polite">
          {timeUp ? <p className="text-[16px] font-medium text-ink">{TIMES_UP}</p> : <Hurry countdown={countdown} fallback={null} />}
        </div>
      )}
    </div>
  )
}

/**
 * Guess the number: a big number field (the decimal keypad) and a slider
 * across the range, kept in step. Lock it in sends it; one guess each.
 */
function PhoneGuess({ activity, mine, onMine, post, toast, countdown, participants }: KindProps) {
  const g = guessConfig(activity.config)
  const saved = typeof mine?.values[0]?.value === 'number' ? (mine.values[0].value as number) : null
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const value = numberOf(text)
  const valid = Number.isFinite(value) && value >= g.min && value <= g.max
  const timeUp = !!countdown?.timeUp
  const step = (g.max - g.min) / 100
  const send = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!valid || sending || saved !== null || timeUp) return
    setSending(true)
    try {
      const r = await post({ action: 'respond', activity_id: activity.id, value: { value } })
      if (r.mine) onMine(r.mine)
      buzz()
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send that. Try again.', 'error')
    } finally {
      setSending(false)
    }
  }
  const unit = g.unit ? <span className="shrink-0 text-[20px] font-medium text-ink-soft">{g.unit}</span> : null
  return (
    <div>
      <Prompt countdown={countdown}>{activity.prompt}</Prompt>
      {saved !== null ? (
        <>
          <p className="mt-6 flex items-baseline gap-2">
            <span className="num text-[48px] font-semibold leading-none tracking-[-0.03em] text-ink">{formatGuess(saved)}</span>
            {unit}
          </p>
          <QuizLocked activity={activity} participants={participants} />
        </>
      ) : timeUp ? (
        <p className="mt-6 text-[16px] font-medium text-ink" aria-live="polite">{TIMES_UP}</p>
      ) : (
        <form onSubmit={send} className="mt-6">
          <label htmlFor="meet-guess" className="sr-only">Your guess{g.unit ? `, in ${g.unit}` : ''}</label>
          <div className="flex items-center gap-3">
            <input
              id="meet-guess"
              value={text}
              onChange={e => setText(e.target.value.slice(0, 16))}
              inputMode="decimal"
              enterKeyHint="send"
              autoComplete="off"
              placeholder="?"
              aria-invalid={text.trim() !== '' && !valid}
              className="num h-20 min-w-0 flex-1 rounded-[16px] border-2 border-ink/15 bg-paper px-4 text-center text-[44px] font-semibold tracking-[-0.03em] text-ink outline-none placeholder:text-ink-muted focus-visible:border-ink"
            />
            {unit}
          </div>
          <input
            type="range"
            min={g.min}
            max={g.max}
            step={step}
            value={valid ? value : (g.min + g.max) / 2}
            onChange={e => setText(String(Number(Number(e.target.value).toFixed(2))))}
            aria-label="Slide to guess"
            className="mt-4 h-11 w-full cursor-pointer accent-[var(--color-ink)]"
          />
          <div className="flex justify-between font-mono text-[12px] tabular text-ink-muted">
            <span>{formatGuess(g.min)}</span>
            <span>{formatGuess(g.max)}</span>
          </div>
          <div className="mt-4 flex min-h-12 items-center gap-3" aria-live="polite">
            <Button type="submit" disabled={!valid || sending}>{sending ? 'Sending…' : 'Lock it in'}</Button>
            <div className="min-w-0 flex-1">
              {text.trim() !== '' && !valid ? (
                <p className="text-[16px] text-vermillion-text">{formatGuess(g.min)} to {formatGuess(g.max)}</p>
              ) : (
                <Hurry countdown={countdown} fallback={null} />
              )}
            </div>
          </div>
        </form>
      )}
    </div>
  )
}

/**
 * Order the lines: tap a line to put it next on the numbered stack, tap a
 * stacked one to send it back. One line is a decoy, so the stack is full
 * before the pool is empty; Lock it in sends the order (one go).
 */
function PhoneOrder({ activity, mine, onMine, post, toast, countdown, participants }: KindProps) {
  const o = orderPublic(activity.config)
  const saved = Array.isArray(mine?.values[0]?.lines) ? (mine.values[0].lines as unknown[]).map(String) : null
  // The stack holds piece indexes (two identical lines stay two pieces).
  const [stack, setStack] = useState<number[]>([])
  const [sending, setSending] = useState(false)
  const locked = !!saved || sending || !!countdown?.timeUp
  const full = o.count > 0 && stack.length === o.count
  const style = rowsFit('phone', Math.max(10, ...o.pieces.map(p => p.length)) + 5)
  const put = (i: number) => {
    if (locked || full || stack.includes(i)) return
    setStack(s => [...s, i])
  }
  const back = (i: number) => {
    if (locked) return
    setStack(s => s.filter(x => x !== i))
  }
  const submit = async () => {
    if (locked || !full) return
    setSending(true)
    try {
      const r = await post({ action: 'respond', activity_id: activity.id, value: { lines: stack.map(i => o.pieces[i]) } })
      if (r.mine) onMine(r.mine)
      buzz()
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send that. Try again.', 'error')
    } finally {
      setSending(false)
    }
  }
  const shown = saved ?? stack.map(i => o.pieces[i])
  const pool = o.pieces.map((p, i) => ({ p, i })).filter(x => !stack.includes(x.i))
  return (
    <div>
      <Prompt countdown={countdown}>{activity.prompt}</Prompt>
      <div className="@container mt-4 min-w-0">
        {/* While the pool is there, the slots stay in view (sticky) as the pool scrolls under them: a small phone can't show both. */}
        <ol aria-label="Your order" className={cn('space-y-1.5 font-mono leading-[1.45] text-ink [tab-size:2]', !saved && 'sticky top-0 z-10 -mx-1 border-b border-border bg-parchment px-1 py-2')} style={style}>
          {Array.from({ length: o.count }, (_, k) => {
            const t = shown[k]
            if (t === undefined) {
              return (
                <li key={k} className="flex h-8 items-center gap-2 rounded-[8px] border-2 border-dashed border-ink/25 px-3">
                  <span aria-hidden className={cn('w-[2ch] text-right tabular', k === shown.length ? 'font-semibold text-ink' : 'text-ink-muted')}>{k + 1}</span>
                  <span className="sr-only">Line {k + 1}: empty</span>
                </li>
              )
            }
            return (
              <li key={k}>
                {saved || locked ? (
                  <PieceRow text={t} size="phone" n={k + 1} tone="flat" />
                ) : (
                  <button type="button" onClick={() => back(stack[k])} aria-label={`Line ${k + 1}: ${t.trim()}. Tap to take it out.`} className="press-sm block w-full">
                    <PieceRow text={t} size="phone" n={k + 1} tone="flat" className="bg-fill" />
                  </button>
                )}
              </li>
            )
          })}
        </ol>
        {!saved && (
          <ul aria-label="Lines to place" className="mt-3 space-y-2 font-mono leading-[1.45] text-ink [tab-size:2]" style={style}>
            {pool.map(({ p, i }) => (
              <li key={i}>
                <button type="button" disabled={locked || full} onClick={() => put(i)} aria-label={`${p.trim()}. Tap to place it.`} className="press-sm block w-full transition-opacity duration-200 disabled:cursor-default disabled:opacity-55">
                  <PieceRow text={p} size="phone" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {saved ? (
        <QuizLocked activity={activity} participants={participants} />
      ) : countdown?.timeUp ? (
        <p className="mt-5 text-[16px] font-medium text-ink" aria-live="polite">{TIMES_UP}</p>
      ) : (
        <div className="mt-5 flex min-h-12 flex-wrap items-center gap-3" aria-live="polite">
          {full ? <Button onClick={submit} disabled={sending}>{sending ? 'Sending…' : 'Lock it in'}</Button> : null}
          {stack.length > 0 && <Button variant="ghost" onClick={() => setStack([])}>Clear</Button>}
          <div className="min-w-0 flex-1"><Hurry countdown={countdown} fallback={full ? null : <p className="text-[16px] font-medium text-ink">Tap line {stack.length + 1}</p>} /></div>
        </div>
      )}
    </div>
  )
}

/**
 * Fill the blank: the code with its gaps, and the chips. A tap on a chip
 * fills the next empty gap; a tap on a filled gap clears it. Submit locks the
 * answer (one per person, as a poll; lib/meet/room.ts respond). Whether it was
 * right shows only once the stage closes.
 */
function PhoneFill({ activity, mine, onMine, post, toast, countdown, participants }: KindProps) {
  const f = fillPublic(activity.config)
  const saved = Array.isArray(mine?.values[0]?.tokens) ? (mine.values[0].tokens as unknown[]).map(String) : null
  const [picks, setPicks] = useState<(string | null)[]>(() => Array.from({ length: f.blanks }, () => null))
  const [sending, setSending] = useState(false)
  const shown = saved ?? picks
  const locked = !!saved || sending || !!countdown?.timeUp
  const next = shown.findIndex(t => !t)
  const ready = shown.length > 0 && shown.every(Boolean)

  const tap = (chip: string) => {
    if (locked || next < 0) return
    setPicks(p => p.map((t, i) => (i === next ? chip : t)))
  }
  const clear = (i: number) => {
    if (locked) return
    setPicks(p => p.map((t, j) => (j === i ? null : t)))
  }
  const submit = async () => {
    if (locked || !ready) return
    setSending(true)
    try {
      const r = await post({ action: 'respond', activity_id: activity.id, value: { tokens: picks } })
      if (r.mine) onMine(r.mine)
      buzz()
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send that. Try again.', 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <div>
      <Prompt countdown={countdown}>{activity.prompt}</Prompt>
      <BlankCode code={f.code} size="phone" filled={shown} onBlank={locked ? undefined : clear} active={locked ? undefined : next} className="mt-4" />
      <ul aria-label="Chips" className="mt-5 grid grid-cols-2 gap-3">
        {f.chips.map(c => (
          <li key={c}>
            <button
              type="button"
              disabled={locked || next < 0}
              onClick={() => tap(c)}
              aria-pressed={shown.includes(c)}
              // A one-character chip (-, +, *, =) is set larger, so it reads at a glance.
              className={cn(CHIP, 'press h-14 w-full px-3 transition-opacity duration-200 active:border-b-2 disabled:cursor-default disabled:opacity-50', c.trim().length === 1 ? 'text-[26px] font-medium' : 'text-[17px]', shown.includes(c) && 'border-b-2 opacity-45')}
            >
              {c}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex min-h-12 flex-wrap items-center gap-3" aria-live="polite">
        {saved ? (
          <LockedIn text="Locked in." answered={activity.answered} total={participants ?? activity.total} />
        ) : countdown?.timeUp ? (
          <p className="text-[16px] font-medium text-ink">{TIMES_UP}</p>
        ) : (
          <>
            {ready ? <Button onClick={submit} disabled={sending}>{sending ? 'Sending…' : 'Lock it in'}</Button> : null}
            {shown.some(Boolean) && <Button variant="ghost" onClick={() => setPicks(p => p.map(() => null))}>Clear</Button>}
            <div className="min-w-0 flex-1"><Hurry countdown={countdown} fallback={ready ? null : <p className="text-[16px] font-medium text-ink">Tap a word for gap {next + 1}</p>} /></div>
          </>
        )}
      </div>
    </div>
  )
}

/** Up to three words, 20 characters each. A blocked word is dropped and Kers says so. */
function PhoneCloud({ activity, mine, onMine, post, toast, countdown, participants }: KindProps) {
  const saved = (mine?.values ?? []).map(v => String(v.word ?? '')).filter(Boolean)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  // Words shown at once, before the server confirms; dropped again if it refuses.
  const [pendingWords, setPendingWords] = useState<string[]>([])
  const words = [...saved, ...pendingWords.filter(w => !saved.includes(w))].slice(0, CLOUD_MAX_WORDS)
  const [refused, setRefused] = useState<string | null>(null)
  const left = CLOUD_MAX_WORDS - words.length

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const word = text.trim()
    if (!word || sending || countdown?.timeUp) return
    const shown = word.toLowerCase().slice(0, CLOUD_WORD_MAX)
    setSending(true)
    setRefused(null)
    setText('')
    setPendingWords(p => [...p, shown])
    try {
      const r = await post({ action: 'respond', activity_id: activity.id, value: { word } })
      if (r.mine) onMine(r.mine)
      if (!r.blocked) buzz()
      if (r.blocked) { setRefused(r.message ?? 'Kers didn’t like that one'); setText(word) }
    } catch (err) {
      setText(word)
      toast(err instanceof Error ? err.message : 'Could not send that. Try again.', 'error')
    } finally {
      setPendingWords(p => p.filter(w => w !== shown))
      setSending(false)
    }
  }

  return (
    <div>
      <Prompt countdown={countdown}>{activity.prompt}</Prompt>
      {countdown?.timeUp ? (
        <p className="mt-6 text-[16px] font-medium text-ink" aria-live="polite">{TIMES_UP}</p>
      ) : left > 0 ? (
        <form onSubmit={send} className="mt-6">
          <label htmlFor="meet-word" className="sr-only">Your word</label>
          <div className="flex gap-2">
            <Input
              id="meet-word"
              value={text}
              onChange={e => { setText(e.target.value); setRefused(null) }}
              maxLength={CLOUD_WORD_MAX}
              autoComplete="off"
              autoCapitalize="none"
              enterKeyHint="send"
              placeholder="One word"
              className="h-8 min-w-0 flex-1 pointer-coarse:h-11"
            />
            <Button type="submit" disabled={sending || !text.trim()}>Send</Button>
          </div>
          <div className="mt-2 min-h-5">
            <Hurry countdown={words.length ? null : countdown} fallback={words.length ? <p className="text-[16px] text-ink-muted tabular">{left} more if you like.</p> : null} />
          </div>
        </form>
      ) : null}

      {refused && (
        <div role="status" className="mt-4 flex items-center gap-3">
          <MeetKers size={40} expression="grumpy" state="refusing" colour="meeting" />
          <p className="text-[16px] text-ink-soft">{refused}</p>
        </div>
      )}

      {words.length > 0 && (
        <ul aria-label="Your words" className="mt-6 flex flex-wrap gap-2">
          {words.map(w => (
            <li key={w} className="gb-word-land inline-flex h-8 items-center rounded-full border border-matcha/30 bg-matcha/[0.1] px-3 text-[16px] font-medium text-ink">{w}<span aria-hidden className="ml-2 text-matcha-text">↑</span></li>
          ))}
        </ul>
      )}
      {saved.length > 0 && <LockedIn className="mt-4" text={left > 0 ? 'On the screen.' : 'That’s your three.'} answered={activity.answered} total={participants ?? activity.total} />}
    </div>
  )
}

/**
 * Kers' Boss Round: the problem, a JavaScript | Python picker (remembered
 * on this device; Python loads Pyodide on demand, lib/meet/bossPyRunner.ts,
 * and offers JavaScript if it can't), one editor (BossEditor, CodeMirror,
 * the same on a phone and a laptop; a plain textarea while it loads) and
 * "Run tests". Each language keeps its own draft. Read-only once closed or once its countdown is out: it runs until then,
 * and then this person sees "Watch the screen" for Kers' verdict. The
 * tests run in a Web Worker on this device (lib/meet/bossRunner.ts); each
 * run's result replaces the last one on the screen. The code stays here (and
 * in this browser's storage, so a refresh keeps it).
 */
function PhoneBoss({ phone, ...props }: KindProps & { phone?: boolean }) {
  const isPhone = usePhone(phone)
  const [anyway, setAnyway] = useState(false)
  if (isPhone && !anyway) return <PhoneWatch {...props} onCode={() => setAnyway(true)} />
  return <BossCoder {...props} />
}

/**
 * The write stage on a phone: no editor (it's for laptops). The room's live
 * count ("4 coding · 2 passed"), the ring, and a cheer button: rate-limited
 * here (one per CHEER_GAP_MS) and on the server, which keeps the count. The
 * screen shows the room's cheers. "Code here anyway" for a tablet.
 */
function PhoneWatch({ activity, mine, onMine, post, toast, countdown, onCode }: KindProps & { onCode: () => void }) {
  const { passed = 0, coding = 0, cheers = 0 } = activity.tally ?? {}
  const own = Math.max(0, Number(mine?.values.find(v => typeof v.n === 'number')?.n ?? 0))
  const [sent, setSent] = useState(0)
  const [cool, setCool] = useState(false)
  const mineCheers = Math.max(own, sent)
  const done = mineCheers >= CHEER_MAX || activity.status !== 'open' || !!countdown?.timeUp
  const cheer = async () => {
    if (cool || done) return
    setCool(true)
    setSent(n => Math.max(n, own) + 1)
    setTimeout(() => setCool(false), CHEER_GAP_MS)
    try {
      const r = await post({ action: 'respond', activity_id: activity.id, value: { cheer: true } })
      if (r.mine) onMine(r.mine)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not cheer. Try again.', 'error')
    }
  }
  return (
    <div>
      <Prompt countdown={countdown}>Laptops are coding. Cheer them on.</Prompt>
      {/* Running counts, so not live: they would talk over the room. */}
      <p className="mt-6 font-mono text-[16px] tabular text-ink">
        <span className="text-[24px] font-semibold tracking-[-0.02em]">{coding}</span> coding
        <span aria-hidden className="mx-2 text-ink-muted">·</span>
        <span className="text-[24px] font-semibold tracking-[-0.02em] text-matcha-text">{passed}</span> passed
      </p>
      <div className="mt-6 flex items-center gap-3">
        <Button variant="tinted" onClick={cheer} disabled={cool || done} className="h-11! px-5!">
          Cheer
        </Button>
        <p className="text-[16px] text-ink-muted tabular">
          {cheers > 0 ? `${cheers} ${cheers === 1 ? 'cheer' : 'cheers'}` : null}
          {mineCheers > 0 && ` · ${mineCheers} yours`}
        </p>
      </div>
      <button type="button" onClick={onCode} className="hit-area relative mt-8 text-[16px] text-ink-muted underline underline-offset-2 hover:text-ink">
        Got a keyboard? Code here
      </button>
    </div>
  )
}

/** The language picked last on this device (the write stage remembers it). */
const LANG_KEY = 'gb-boss-lang'
const PY_IDLE: PyState = { status: 'idle' }
const pyFailed = new Set<string>(Object.values(PY_FAILED))

function BossCoder({ activity, mine, onMine, post, toast, countdown }: KindProps) {
  const problem = bossProblem(activity.config)
  // Each language keeps its own draft; JavaScript's under the key it always had, so a refresh keeps it.
  const draftKey = (l: BossLang) => (l === 'js' ? `gb-boss:${activity.id}` : `gb-boss:${activity.id}:${l}`)
  const [lang, setLang] = useState<BossLang>('js')
  const [drafts, setDrafts] = useState<Record<BossLang, string>>(() => ({ js: problem?.starter.js ?? '', py: problem?.starter.py ?? '' }))
  const code = drafts[lang]
  const [running, setRunning] = useState(false)
  const [results, setResults] = useState<CaseResult[] | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)
  const py = useSyncExternalStore(onPyState, pyState, () => PY_IDLE)
  const escaped = useRef(false)
  // The first edit tells the room this person is coding (the screen's "N coding"), once.
  const told = useRef(false)
  const readOnly = activity.status !== 'open' || !!countdown?.timeUp
  // CodeMirror, loaded only now that a Boss Round is on screen; the plain textarea until then, or if it fails.
  const [Editor, setEditor] = useState<typeof import('./BossEditor').BossEditor | null>(null)
  useEffect(() => {
    let on = true
    import('./BossEditor').then(m => { if (on) setEditor(() => m.BossEditor) }).catch(() => {})
    return () => { on = false }
  }, [])

  // Their code and their language survive a refresh.
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const saved = localStorage.getItem(LANG_KEY)
        if (isBossLang(saved)) setLang(saved)
        const js = localStorage.getItem(`gb-boss:${activity.id}`)
        const pyDraft = localStorage.getItem(`gb-boss:${activity.id}:py`)
        setDrafts(d => ({ js: js || d.js, py: pyDraft || d.py }))
      } catch {}
    }, 0)
    return () => clearTimeout(id)
  }, [activity.id])

  // Python loads once it's picked (and again after a test hung it); a failure waits for "Try again".
  useEffect(() => {
    if (lang === 'py' && py.status === 'idle') loadPython().catch(() => {})
  }, [lang, py.status])

  if (!problem) return <p className="m-auto py-10 text-center text-[16px] text-ink-muted">Kers forgot to pick a problem. Watch the screen.</p>

  // Their last run (slot 0); a "started" mark sits beside it.
  const last = mine?.values.find(v => typeof v.tests === 'number')
  const sent = last && typeof last.tests === 'number' ? { tests: last.tests as number, of: Number(last.of), passed: last.passed === true } : null

  const edit = (next: string) => {
    setDrafts(d => ({ ...d, [lang]: next }))
    try {
      localStorage.setItem(draftKey(lang), next)
    } catch {}
    if (!told.current && activity.status === 'open') {
      told.current = true
      post({ action: 'respond', activity_id: activity.id, value: { started: true } }).catch(() => { told.current = false })
    }
  }

  const pick = (next: BossLang) => {
    if (next === lang || running) return
    setLang(next)
    setResults(null)
    setFatal(null)
    try {
      localStorage.setItem(LANG_KEY, next)
    } catch {}
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Tab indents; Esc then Tab leaves the editor, so the keyboard isn't trapped.
    if (e.key === 'Escape') { escaped.current = true; return }
    if (e.key === 'Tab' && !e.shiftKey && !escaped.current && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      const el = e.currentTarget
      el.setRangeText(lang === 'py' ? '    ' : '  ', el.selectionStart, el.selectionEnd, 'end')
      edit(el.value)
    }
    escaped.current = false
  }

  const pyLoading = lang === 'py' && py.status !== 'ready' && py.status !== 'failed'
  const pyDown = lang === 'py' && py.status === 'failed'

  const run = async () => {
    if (running) return
    setRunning(true)
    setFatal(null)
    setResults([])
    try {
      const onCase = (i: number, res: CaseResult) => setResults(prev => [...(prev ?? []).slice(0, i), res])
      const r = lang === 'py' ? await runPython(code, problem, onCase) : await runBoss(code, problem, onCase)
      // Python not loading isn't their code failing: nothing is sent, and the panel below offers JavaScript.
      if (r.fatal && pyFailed.has(r.fatal)) {
        setResults(null)
        return
      }
      setResults(r.results)
      setFatal(r.fatal)
      const res = await post({ action: 'respond', activity_id: activity.id, value: summarise(r.results, problem.cases.length) })
      if (res.mine) onMine(res.mine)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not run the tests', 'error')
    } finally {
      setRunning(false)
    }
  }

  const done = results && !running ? results.filter(r => r.ok).length : null
  const status = countdown?.timeUp && !running
    ? TIMES_UP
    : running
    ? `Running test ${Math.min((results?.length ?? 0) + 1, problem.cases.length)} of ${problem.cases.length}…`
    : pyLoading ? 'Loading Python…'
    : pyDown ? null
    : fatal ? 'It didn’t run. Fix it and try again.'
    : done !== null && results?.length ? (done === problem.cases.length ? `All ${done} passed. The screen knows.` : `${done} of ${problem.cases.length} passed.`)
    : sent ? `Your last run: ${sent.tests} of ${sent.of} passed.`
    : 'Write it, then run the tests. Only the result leaves this device.'

  return (
    <div>
      <div className="mt-2 flex items-center gap-3">
        <MeetKers size={36} colour="meeting" expression="nosy" motion="idle" />
        <p className="text-[14px] text-ink-muted">Kers’ Boss Round</p>
      </div>
      <Prompt countdown={countdown}>{problem.title}</Prompt>
      <p className="mt-2 text-[16px] leading-relaxed text-ink-soft">{problem.description}</p>

      {/* Both run the same tests. Buttons that press (aria-pressed), so Tab reaches each. */}
      <div role="group" aria-label="Language" className="mt-4 inline-grid grid-cols-2 rounded-[12px] border-2 border-ink/15 p-0.5">
        {BOSS_LANGS.map(l => {
          const on = l.id === lang
          return (
            <button
              key={l.id}
              type="button"
              aria-pressed={on}
              disabled={running}
              onClick={() => pick(l.id)}
              className={cn('h-11 min-w-[7.5rem] rounded-[9px] px-4 text-[16px] font-medium transition-colors duration-150 disabled:cursor-default', on ? 'bg-ink text-parchment' : 'text-ink-soft hover:text-ink')}
            >
              {l.label}
            </button>
          )
        })}
      </div>

      {Editor ? (
        <div className="mt-3">
          <Editor key={lang} lang={lang} value={code} onChange={edit} readOnly={readOnly} label={`Your code, ${lang === 'py' ? 'Python' : 'JavaScript'}`} describedBy="boss-code-hint" />
        </div>
      ) : (
        <>
          <label htmlFor="boss-code" className="sr-only">Your code</label>
          <Textarea
            id="boss-code"
            value={code}
            onChange={e => edit(e.target.value)}
            onKeyDown={onKeyDown}
            readOnly={readOnly}
            rows={9}
            wrap="off"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            autoComplete="off"
            data-gramm="false"
            aria-describedby="boss-code-hint"
            className="mt-3 min-h-40 overflow-x-auto font-mono leading-relaxed [tab-size:2] pointer-coarse:text-[16px]"
          />
        </>
      )}
      <p id="boss-code-hint" className="sr-only">Tab indents. Press Escape, then Tab, to leave the editor.</p>

      {pyDown ? (
        <div role="alert" className="mt-3 rounded-(--radius-control) border border-border bg-sumi px-4 py-3">
          <p className="text-[16px] text-ink">{py.status === 'failed' ? py.why : ''}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button onClick={() => pick('js')}>Use JavaScript</Button>
            <Button variant="ghost" onClick={() => loadPython().catch(() => {})}>Try again</Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-3">
          <Button onClick={run} disabled={running || readOnly || !code.trim() || pyLoading}>{running ? 'Running…' : 'Run tests'}</Button>
          <div className="flex min-w-0 flex-1 items-center gap-3" aria-live="polite">
            <p className="min-w-0 text-[16px] text-ink-muted">{status}</p>
            {pyLoading && !running && (
              <span role="progressbar" aria-label="Loading Python" aria-valuemin={0} aria-valuemax={2} aria-valuenow={py.status === 'loading' ? py.step + 1 : 0} className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-fill-strong">
                <span className="block h-full rounded-full bg-ink transition-[width] duration-500 ease-(--motion-out) motion-reduce:transition-none" style={{ width: py.status === 'loading' && py.step === 1 ? '70%' : '20%' }} />
              </span>
            )}
          </div>
        </div>
      )}

      {fatal && <p role="alert" className="mt-4 break-words rounded-(--radius-control) bg-vermillion-light px-3 py-2 font-mono text-[16px] text-vermillion-text">{fatal}</p>}

      <ol aria-label="Tests" className="mt-5 divide-y divide-border border-y border-border">
        {problem.cases.map((c, i) => {
          const r = fatal ? undefined : results?.[i]
          return (
            <li key={i} className="flex gap-3 py-3 font-mono text-[12px] leading-relaxed">
              <span className={cn('mt-0.5 shrink-0', !r ? 'text-ink-muted' : r.ok ? 'text-matcha-text' : 'text-vermillion-text')}>
                {r ? <Icon icon={r.ok ? Check : X} size="sm" weight="bold" /> : <span aria-hidden className="inline-block size-4 text-center">·</span>}
                <span className="sr-only">{!r ? 'Not run' : r.ok ? 'Passed' : 'Failed'}</span>
              </span>
              <div className="min-w-0 flex-1 break-words">
                <p className="text-ink">{callText(problem, c, lang)} <span className="text-ink-muted">→ {showValue(c.expected, lang)}</span></p>
                {r && !r.ok && (
                  <p className="text-vermillion-text">{r.error ?? `got ${r.got}`}</p>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
