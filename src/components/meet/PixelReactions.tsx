import { cn } from '@/lib/utils/cn'
import type { Reaction } from '@/lib/meet/reactions'

/**
 * The three reactions as 12×12 pixel sprites (the arcade look; Classic keeps
 * the emoji). Original art, drawn as SVG with crisp edges like PixelCoin
 * (Arcade.tsx), from the arcade palette in globals.css: no outline (the
 * stage is near-black), 3-4 colours each. Decorative: the button or the
 * count beside one says what it is.
 */

const SPRITES: Record<Reaction, { rows: string[]; fill: Record<string, string> }> = {
  // A flame: coral tongues round a saffron body, a pale core.
  fire: {
    rows: [
      '......R.....',
      '.....RR.....',
      '.....ROR....',
      '....ROOR..R.',
      '.R..ROYOR.RR',
      '.RRROYYORROR',
      'RROOYYYYOOOR',
      'ROOYYWYYYOOR',
      'ROYYWWWYYYOR',
      'ROYYWWWWYYOR',
      '.ROYYWWYYOR.',
      '..RROOOORR..',
    ],
    fill: { R: '#C2412F', O: '#FF7A69', Y: '#FFCF3F', W: '#FFF1A6' },
  },
  // A mint face laughing: eyes shut tight, mouth wide open, a coral tongue.
  laugh: {
    rows: [
      '....MMMM....',
      '..MMMMMMMM..',
      '.MMMMMMMMMM.',
      '.MMMKMMMKMM.',
      'MMMKMKMKMKMM',
      'MMMMMMMMMMMS',
      'MMKKKKKKKKMS',
      'MMKKKKKKKKMS',
      '.MMKKRRKKMS.',
      '.MMMKRRKMMS.',
      '..SMMMMMMS..',
      '....SSSS....',
    ],
    fill: { M: '#4CC38A', S: '#24774F', K: '#0C0E0D', R: '#FF7A69' },
  },
  // Two palms coming together, a lit and a shaded one, saffron sparks either side.
  clap: {
    rows: [
      '..Y......Y..',
      'Y..........Y',
      '..S.S..H.H..',
      '..S.S..H.H..',
      '.SSSSS.HHHHH',
      'SSSSSS.HHHHH',
      '.SSSSSHHHHH.',
      '..SSSSHHHH..',
      '..SSSSHHHH..',
      '...SSSHHH...',
      '...YYYYYY...',
      '...YYYYYY...',
    ],
    fill: { H: '#EEF3EF', S: '#ADB6B1', Y: '#FFCF3F' },
  },
}

/** One reaction's sprite. `size` in px (a multiple of 12 stays crisp); CSS may size it instead. */
export function PixelReaction({ r, size = 24, className }: { r: Reaction; size?: number; className?: string }) {
  const { rows, fill } = SPRITES[r]
  return (
    <svg aria-hidden viewBox="0 0 12 12" width={size} height={size} shapeRendering="crispEdges" className={cn('inline-block shrink-0', className)}>
      {rows.flatMap((row, y) => [...row].map((c, x) => (c === '.' ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fill[c]} />)))}
    </svg>
  )
}
