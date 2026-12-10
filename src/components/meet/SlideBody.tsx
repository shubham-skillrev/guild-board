'use client'

import { MeetKers } from '@/components/meet/PixelKers'
import { ActivityHero, ResultsHero } from '@/components/meet/ActivityPanel'
import { MemeSlide } from '@/components/meet/MemeSlide'
import { pieceProps, SegmentCards, SlideText } from '@/components/meet/SegmentCards'
import { SURVEY_PATH, TopicBody, topicPost } from '@/components/meet/TopicBody'
import { JoinQr } from '@/components/meet/JoinQr'
import { Podium, Standings, type StageScores } from '@/components/meet/Scoreboard'
import { cn } from '@/lib/utils/cn'
import { stageEyebrow, type PublicActivity } from '@/lib/meet/activity'
import { buildSteps, cueShown, revealed } from '@/lib/meet/builds'
import { isRealCard, segmentCards, type MeetPost, type Segment, type SlideKind } from '@/lib/meeting'

/** What the activity hero needs from the screen around it (PresenterView's handlers; the editor's no-ops). */
export type HeroControls = Omit<React.ComponentProps<typeof ActivityHero>, 'activity' | 'cue' | 'eyebrow' | 'participants'>

/**
 * One slide's content on the shared screen, laid out by its kind: an
 * activity (ActivityHero), its results (ResultsHero), a meme, one big line,
 * a title, a board topic, or cards. The presenter screen draws it live; the
 * slide editor draws the same thing as its preview, so what's edited is what
 * the room sees.
 */
export function SlideBody({
  seg,
  kind,
  activity,
  posts,
  section,
  first,
  last,
  participants,
  joinPath,
  hero,
  scores,
  shared = false,
  step,
}: {
  seg: Segment
  kind: SlideKind
  activity: PublicActivity | null
  posts: Record<string, MeetPost>
  /** The section's title (the eyebrow). */
  section?: string
  first: boolean
  last: boolean
  participants: number
  /** The first title slide's QR to join (null: none). */
  joinPath: string | null
  hero: HeroControls
  /** A Standings or Podium slide's rows (lib/meet/scoring.ts). Missing: points off. */
  scores?: StageScores
  /** The live shared screen: the podium's Skip is a key there (Enter or →), never a button the room sees. */
  shared?: boolean
  /** A content slide's build (lib/meet/builds.ts): how many pieces are in. Undefined: all at once (the editor's preview). */
  step?: number
}) {
  const cue = seg.cue?.trim() || null
  const topic = kind === 'content' ? topicPost(segmentCards(seg), posts) : null
  const pieces = step === undefined || kind !== 'content' ? [] : buildSteps(seg, { hasActivity: !!activity, hasPost: id => !!posts[id] })
  // No pieces (one piece, or none): the slide appears whole.
  const shown = pieces.length ? revealed(pieces, step) : undefined
  // A questions-only slide: the cue waits for the first question (undefined: it's simply there).
  const cueIn = shown && !cueShown(pieces, 0) ? cueShown(pieces, step) : undefined
  if (kind === 'activity' && activity) {
    return <ActivityHero key={activity.id} activity={activity} cue={cue} eyebrow={stageEyebrow(activity.kind, seg.title, activity.prompt)} participants={participants} {...hero} />
  }
  if (kind === 'results' && activity) {
    return <ResultsHero key={`${activity.id}:${activity.status}`} activity={activity} title={seg.title} cue={cue} participants={participants} moderation={hero.presenting ? hero.moderation : null} />
  }
  if (kind === 'standings') return <Standings key={seg.id} data={scores ?? { on: false, scores: null }} title={seg.title} cue={cue} section={section} />
  if (kind === 'podium') return <Podium key={seg.id} data={scores ?? { on: false, scores: null }} title={seg.title} cue={cue} section={section} skipButton={!shared} />
  if (kind === 'meme' && seg.meme) return <MemeSlide key={seg.id} meme={seg.meme} size="screen" />
  if (kind === 'text') {
    const text = (
      <div key={seg.id} className="animate-fade-up my-auto w-full max-w-[62rem]">
        <p className="eyebrow">{section}</p>
        <h1 className="mt-5 text-[clamp(48px,3.8vw,76px)] font-semibold leading-[1.04] tracking-[-0.035em] text-ink text-balance">{seg.title}</h1>
        {cue && <p className="mt-7 max-w-[48rem] text-[clamp(21px,1.4vw,27px)] leading-[1.4] text-ink-soft text-pretty">{cue}</p>}
      </div>
    )
    // The last slide: the guild survey, to scan.
    if (!last) return text
    return (
      <div key={seg.id} className="my-auto flex w-full items-center gap-16">
        <div className="min-w-0 flex-1">{text}</div>
        <JoinQr path={SURVEY_PATH} size={260} caption="Take the 2-minute survey" className="shrink-0" />
      </div>
    )
  }
  if (kind === 'title' || kind === 'activity' || kind === 'results' || kind === 'meme') {
    // An activity or results slide with no activity seeded: its title and cue, nothing to break.
    // The first slide: a QR to join, big (the rehearsal's own link in a live rehearsal).
    if (joinPath) {
      return (
        <div key={seg.id} className="my-auto flex w-full items-center gap-16">
          <TitleStage eyebrow={seg.detail?.trim() || 'Welcome'} title={seg.title} cue={cue} kers={false} />
          <JoinQr path={joinPath} size={280} caption="Scan to join" className="mr-6 shrink-0" />
        </div>
      )
    }
    // The first slide's label is its own line ("Insert coin to join"), alone; others say where we are.
    return <TitleStage key={seg.id} eyebrow={kind !== 'title' ? section ?? '' : first ? seg.detail?.trim() || 'Welcome' : 'Next up'} title={seg.title} cue={cue} kers={kind === 'title'} section={kind === 'title' && !first ? section : undefined} />
  }
  if (topic) {
    // A guided discussion: the slide's own title and cue lead (they're the direction), the post is the card, its questions beside it.
    const cards = segmentCards(seg)
    const extra = cards.some(c => c.kind === 'side' || c.kind === 'note')
    return (
      <div key={seg.id} className="animate-fade-up my-auto flex min-h-0 w-full flex-col py-2">
        <SlideHeading section={section} title={seg.title} cue={cue} />
        <div className="mt-[clamp(14px,3.5vh,40px)] flex min-h-0 flex-1 items-center gap-[clamp(24px,3vw,56px)]">
          <div {...pieceProps(shown && shown.cards > 0, cn('flex max-h-full min-h-0 flex-col self-center', extra ? 'min-w-0 flex-[1.4]' : 'min-w-0 max-w-[62rem] flex-1'))}>
            <TopicBody post={topic} size="screen" framed slideTitle={seg.title} className="w-full min-w-0" />
          </div>
          {extra && <SlideText cards={cards} size="screen" reveal={shown} className="min-w-0 flex-1" />}
        </div>
      </div>
    )
  }
  const cards = segmentCards(seg)
  const real = cards.filter(isRealCard)
  // An agenda written before cue and cards: its detail, as before.
  const fallback = !cue && !seg.cards?.length ? seg.detail : ''
  return (
    // At the optical centre, like a section's intro: a little above the stage's middle.
    <div key={seg.id} className="my-auto flex w-full flex-col pt-2 pb-[8vh]">
      <SlideHeading section={section} title={seg.title} cue={cue} cueIn={cueIn} fallback={fallback} className="animate-fade-up" />
      {real.length > 0 ? (
        <div className={cn('mt-[clamp(16px,4vh,48px)] grid items-start gap-[clamp(16px,3.5vh,48px)]', cards.length > real.length && real.length === 1 ? 'grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]' : 'grid-cols-1')}>
          <SegmentCards cards={real} posts={posts} size="screen" reveal={shown?.cards} className={real.length === 1 && cards.length === 1 ? 'max-w-[52rem]' : ''} />
          {/* Beside one source, its questions read as the facing column: the same hairline, the same top. */}
          <SlideText cards={cards} size="screen" reveal={shown} className={cn(real.length === 1 && 'border-t pt-[clamp(14px,2.2vh,22px)] transition-colors duration-300', real.length === 1 && (!shown || shown.sides + shown.notes > 0 ? 'border-border-strong' : 'border-transparent'))} />
        </div>
      ) : (
        <SlideText cards={cards} size="screen" reveal={shown} className="mt-[clamp(16px,4vh,48px)] max-w-[64rem]" />
      )}
    </div>
  )
}

/** A content slide's head: the section, the title, the one cue line (▸), or an old agenda's detail. */
function SlideHeading({ section, title, cue, cueIn, fallback, className }: { section?: string; title: string; cue: string | null; /** The build: false holds the cue back (its space kept). */ cueIn?: boolean; fallback?: string; className?: string }) {
  return (
    <div className={cn('shrink-0', className)}>
      <p className="eyebrow">{section}</p>
      <h1 className="mt-2 max-w-[36ch] text-[clamp(30px,min(2.5vw,5vh),48px)] font-semibold leading-[1.1] tracking-[-0.03em] text-ink text-balance">{title}</h1>
      {cue ? (
        <p {...pieceProps(cueIn, 'mt-3 flex max-w-[60rem] items-start gap-3 text-[clamp(18px,min(1.3vw,3vh),24px)] leading-[1.4] text-ink-soft text-pretty')}>
          <span aria-hidden className="shrink-0 text-matcha-text">▸</span>
          {cue}
        </p>
      ) : fallback ? (
        <p className="mt-6 max-w-[60ch] text-[clamp(18px,1.15vw,22px)] leading-relaxed text-ink-soft">{fallback}</p>
      ) : null}
    </div>
  )
}

/**
 * A section's intro (and the screen before the start): "Next up", the title
 * big, the one cue line, and Kers bouncing beside it, a game show's
 * get-ready beat without any countdown.
 */
export function TitleStage({ eyebrow, title, cue, kers, section, children }: { eyebrow: string; title: string; cue: string | null; kers: boolean; section?: string; children?: React.ReactNode }) {
  return (
    // At the optical centre: a little above the stage's middle.
    <div className="my-auto flex w-full items-center gap-16 pb-[8vh]">
      <div className="animate-fade-up min-w-0 flex-1">
        {/* The one small label: where we are, in sentence case. */}
        <p className="eyebrow meet-label text-[14px]">
          {eyebrow}
          {section && section !== title && <span> · {section}</span>}
        </p>
        <h1 className="mt-4 max-w-[20ch] text-[clamp(56px,5vw,104px)] font-semibold leading-[1.02] tracking-[-0.04em] text-ink text-balance">{title}</h1>
        {cue && <p className="mt-8 max-w-[46rem] text-[clamp(21px,1.4vw,27px)] leading-[1.4] text-ink-soft text-pretty">{cue}</p>}
        {children}
      </div>
      {kers && (
        <div aria-hidden className="animate-fade-up mr-12 shrink-0">
          <MeetKers size={240} expression="excited" colour="meeting" motion="hop" special="happy" />
        </div>
      )}
    </div>
  )
}

