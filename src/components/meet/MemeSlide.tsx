'use client'

import { MeetKers } from '@/components/meet/PixelKers'
import type { KersColour } from '@/components/kers/look'
import { cn } from '@/lib/utils/cn'
import type { Meme, MemeFace } from '@/lib/meeting'

/** A face's blush: only the strong moods. */
const COLOUR: Partial<Record<MemeFace, KersColour>> = { proud: 'proud', dramatic: 'dramatic', excited: 'proud', grumpy: 'dramatic', bored: 'bored' }
/** Each panel gets its own soft tint, like the poll tiles: two panels never match. */
const PANEL = ['bg-indigo-jp/[0.06] border-indigo-jp/20 dark:bg-indigo-jp/[0.1]', 'bg-vermillion/[0.06] border-vermillion/20 dark:bg-vermillion/[0.1]'] as const

/**
 * A meme slide (lib/meeting.ts Meme): a joke between sections, on the shared
 * screen and every phone. A Kers meme is drawn here from text: one or two
 * panels, each Kers with a face, a small label and a line, then an optional
 * punchline. An image meme is a file under public/meet/memes/, an upload,
 * or a GIF host's link (lib/meeting.ts memeSrcOk), with an optional setup
 * line above it and its alt text. Each panel lands in turn (none under reduced motion).
 */
/**
 * A section break's "Next: Radar · 6 min" caption, split out so it reads as the
 * agenda, not as part of the joke: the section and its length. Anything else
 * (the last slide's "See you in January") stays the meme's own caption.
 */
export function upNext(caption: string | undefined): { name: string; time: string | null } | null {
  const m = /^Next:\s*(.+?)(?:\s*·\s*(\d+\s*min))?$/.exec(caption?.trim() ?? '')
  return m ? { name: m[1].charAt(0).toUpperCase() + m[1].slice(1), time: m[2] ?? null } : null
}

/** The section break's header: where the meeting goes next, top-left like every slide's title. */
function UpNext({ next, screen }: { next: { name: string; time: string | null }; screen: boolean }) {
  return (
    <div className="animate-fade-up shrink-0">
      <p className={cn('eyebrow meet-label', screen ? 'text-[14px]' : 'text-[12px]')}>Up next</p>
      <div className={cn('flex flex-wrap items-baseline', screen ? 'mt-2 gap-x-4' : 'mt-1 gap-x-3')}>
        <h2 className={cn('font-semibold leading-[1.1] tracking-[-0.03em] text-ink text-balance', screen ? 'text-[clamp(30px,min(2.5vw,5vh),48px)]' : 'text-[20px]')}>{next.name}</h2>
        {next.time && <span className={cn('font-mono tabular-nums text-ink-muted', screen ? 'text-[clamp(16px,1.1vw,20px)]' : 'text-[13px]')}>{next.time}</span>}
      </div>
    </div>
  )
}

export function MemeSlide({ meme, size }: { meme: Meme; size: 'screen' | 'phone' }) {
  const screen = size === 'screen'
  const next = upNext(meme.caption)
  const caption = next ? null : meme.caption
  const body = memeBody(meme, screen, caption, !!next)
  if (!next) return body
  return (
    <div className={cn('flex w-full flex-col', screen ? 'min-h-0 flex-1 gap-6' : 'gap-3')}>
      <UpNext next={next} screen={screen} />
      {body}
    </div>
  )
}

function memeBody(meme: Meme, screen: boolean, caption: string | null | undefined, headed: boolean) {
  if (meme.src) {
    return (
      <figure className="gb-meme-in flex min-h-0 flex-1 flex-col items-center justify-center">
        {meme.top && <p className={cn('mb-5 max-w-[48ch] text-center font-semibold tracking-[-0.02em] text-ink text-balance', screen ? 'text-[clamp(28px,2.1vw,40px)] leading-[1.2]' : 'text-[19px] leading-snug')}>{meme.top}</p>}
        {/* eslint-disable-next-line @next/next/no-img-element -- a local file, an upload or a GIF host's link; any size, animated */}
        <img src={meme.src} alt={meme.alt || 'A meme'} referrerPolicy="no-referrer" className={cn('min-h-0 rounded-(--radius-card) border border-border object-contain', screen ? (headed ? (meme.top ? 'max-h-[44vh]' : 'max-h-[54vh]') : meme.top ? 'max-h-[52vh]' : 'max-h-[62vh]') + ' max-w-full' : 'max-h-[52vh] w-full')} />
        {caption && <figcaption className={cn('mt-6 text-center font-semibold tracking-[-0.02em] text-ink text-balance', screen ? 'text-[clamp(26px,1.9vw,36px)]' : 'text-[20px]')}>{caption}</figcaption>}
      </figure>
    )
  }
  const panels = meme.panels ?? []
  return (
    <figure className={cn('flex flex-col items-center justify-center', screen && 'min-h-0 flex-1')}>
      {panels.length > 0 && (
        <div className={cn('grid w-full', screen ? 'max-w-[78rem] gap-6' : 'gap-3', panels.length === 2 ? 'grid-cols-2' : 'max-w-[40rem] grid-cols-1')}>
          {panels.map((p, i) => (
            <div
              key={i}
              className={cn('gb-meme-in flex flex-col items-center rounded-(--radius-card) border text-center', PANEL[i % 2], screen ? 'px-10 pb-10 pt-8' : 'px-3 pb-4 pt-3')}
              style={{ animationDelay: `${i * 450}ms` }}
            >
              {p.label && <p className={cn('font-mono text-ink-muted', screen ? 'text-[16px]' : 'text-[12px]')}>{p.label}</p>}
              <MeetKers size={screen ? 190 : 72} expression={p.face} colour={COLOUR[p.face] ?? 'smug'} motion={i === panels.length - 1 ? 'hop' : 'idle'} className={screen ? 'mt-6' : 'mt-2'} />
              <p className={cn('font-semibold tracking-[-0.025em] text-ink text-balance', screen ? 'mt-7 text-[clamp(28px,2.1vw,40px)] leading-[1.15]' : 'mt-3 text-[15px] leading-snug')}>{p.text}</p>
            </div>
          ))}
        </div>
      )}
      {caption && (
        <figcaption
          className={cn('gb-meme-in text-center text-ink-soft text-balance', screen ? 'mt-10 text-[clamp(22px,1.5vw,28px)]' : 'mt-4 text-[15px]')}
          style={{ animationDelay: `${panels.length * 450}ms` }}
        >
          {caption}
        </figcaption>
      )}
    </figure>
  )
}
