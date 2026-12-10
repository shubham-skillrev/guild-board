import { useEffect, useRef, useState } from 'react'
import { Markdown } from '@/components/ui/Markdown'
import { AuthorMark } from '@/components/topics/AuthorMark'
import { cn } from '@/lib/utils/cn'
import type { MeetPost } from '@/lib/meeting'

/**
 * A discussion topic's slide: who posted it (avatar and @handle, as on the
 * board card; a ghost post keeps its @ghost_ handle, which lib/guild/meetingPrep.ts
 * meetPosts resolves server-side), the post's title and its complete description,
 * rendered as markdown the way the board does (react-markdown, no raw HTML,
 * so nothing unsafe gets through). On the shared screen the type and the
 * columns scale with the length so a long post still fits 1920×1080.
 *
 * `framed`: the post as a card under the slide's own title and cue (a guided
 * discussion, SlideBody): no eyebrow, its title a step down, and a
 * repeated title (the slide's own) left out.
 */
export function TopicBody({ post, eyebrow, size, framed, slideTitle, className }: { post: MeetPost; eyebrow?: string | null; size: 'screen' | 'phone'; framed?: boolean; slideTitle?: string; className?: string }) {
  const body = post.description.trim()
  const n = body.length
  if (size === 'phone') {
    return (
      <article className={cn('pt-5', className)}>
        {eyebrow && <p className="text-[14px] text-ink-muted">{eyebrow}</p>}
        <AuthorMark username={post.author_username} isSystem={post.is_system} size={20} className="mt-3 text-footnote" />
        <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink text-balance @3xl:text-[34px]">{post.title}</h1>
        {body && <div className="prose-guild mt-4 text-[15px] leading-relaxed @3xl:text-[18px]"><Markdown>{body}</Markdown></div>}
      </article>
    )
  }
  // Longer posts: smaller type, then two or three columns.
  const text = n > 1800 ? 'text-[clamp(15px,0.95vw,18px)]' : n > 900 ? 'text-[clamp(17px,1.1vw,21px)]' : 'text-[clamp(20px,1.35vw,26px)]'
  const cols = n > 2600 ? 'columns-3' : n > 900 ? 'columns-2' : ''
  if (framed) return <FramedPost post={post} body={body} slideTitle={slideTitle} className={className} />
  return (
    <article className={cn('flex min-h-0 w-full flex-col', className)}>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <AuthorMark username={post.author_username} isSystem={post.is_system} size={32} className="mt-4 gap-3! text-[clamp(17px,1.05vw,20px)]" />
      <h1 className="mt-3 max-w-[40ch] text-[clamp(36px,2.6vw,52px)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink text-balance">{post.title}</h1>
      {body && (
        <div className={cn('prose-guild mt-8 min-h-0 gap-14 leading-[1.5] text-ink-soft [&_*]:break-inside-avoid-column', text, cols, cols ? 'max-w-none' : 'max-w-[62rem]')}>
          <Markdown>{body}</Markdown>
        </div>
      )}
    </article>
  )
}

/**
 * The post as a card under the slide's title (TopicBody `framed`): a step
 * smaller, two columns at most (the questions sit beside it). It never grows
 * past the stage: a post too long to fit is cut, its foot fading out, and
 * the whole of it is a tap away on the phones.
 */
function FramedPost({ post, body, slideTitle, className }: { post: MeetPost; body: string; slideTitle?: string; className?: string }) {
  const n = body.length
  const text = n > 1800 ? 'text-[clamp(14px,0.9vw,17px)]' : n > 700 ? 'text-[clamp(16px,1vw,19px)]' : 'text-[clamp(18px,1.2vw,23px)]'
  const cols = n > 1100 ? 'columns-2' : ''
  const same = !!slideTitle && slideTitle.trim().toLowerCase() === post.title.trim().toLowerCase()
  const prose = useRef<HTMLDivElement>(null)
  const [cut, setCut] = useState(false)
  useEffect(() => {
    const el = prose.current
    if (!el) return
    const check = () => setCut(el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [body])
  return (
    <article className={cn('meet-card flex max-h-full min-h-0 flex-col self-center overflow-hidden rounded-(--radius-card) border border-border bg-paper px-[clamp(20px,2vw,36px)] py-[clamp(16px,2.6vh,32px)]', className)}>
      <AuthorMark username={post.author_username} isSystem={post.is_system} size={28} className="shrink-0 gap-3! text-[clamp(16px,1vw,19px)]" />
      {!same && <h2 className="mt-3 max-w-[44ch] shrink-0 text-[clamp(22px,1.6vw,32px)] font-semibold leading-[1.15] tracking-[-0.02em] text-ink text-balance">{post.title}</h2>}
      {body && (
        <div
          ref={prose}
          className={cn(
            'prose-guild mt-[clamp(10px,2vh,24px)] min-h-0 max-w-none flex-1 gap-12 overflow-hidden leading-[1.5] text-ink-soft [&_*]:break-inside-avoid-column',
            text,
            cols,
            cut && '[mask-image:linear-gradient(to_bottom,black_80%,transparent)]',
          )}
        >
          <Markdown>{body}</Markdown>
        </div>
      )}
    </article>
  )
}

/** The post a content slide is about, when the slide is a discussion topic: its only real card is one board post. */
export function topicPost(cards: { kind: string; postId?: string }[], posts: Record<string, MeetPost>): MeetPost | null {
  const real = cards.filter(c => c.kind === 'post' || c.kind === 'news')
  if (real.length !== 1 || real[0].kind !== 'post' || !real[0].postId) return null
  return posts[real[0].postId] ?? null
}

/** The guild survey (src/app/survey): shown on the agenda's last slide, a QR on the screen and a button on phones. */
export const SURVEY_PATH = '/survey'
