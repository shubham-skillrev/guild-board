import { cn } from '@/lib/utils/cn'

/**
 * A poll option's tile identity, the same on the shared screen and on every
 * phone, so people match screen to phone at a glance: a shape and a colour
 * per option. The colours, and how strongly each layer mixes them in, are
 * the meeting theme's tokens (globals.css "Meeting mode: its theme",
 * .meet-t0..3 and .meet-tile*), so a theme restyles every tile at once. Text
 * on them stays ink (AAA in both themes); the shape keeps its AAA `-text` ink.
 */
export const TILES = [
  { shape: 'triangle', name: 'Triangle', ink: 'text-vermillion-text', tile: 'meet-t0 meet-tile', fill: 'meet-t0 meet-tile-fill', bar: 'meet-t0 meet-tile-bar', key: 'meet-t0 meet-tile-key', on: 'meet-t0 meet-tile-on' },
  { shape: 'diamond', name: 'Diamond', ink: 'text-indigo-text', tile: 'meet-t1 meet-tile', fill: 'meet-t1 meet-tile-fill', bar: 'meet-t1 meet-tile-bar', key: 'meet-t1 meet-tile-key', on: 'meet-t1 meet-tile-on' },
  { shape: 'circle', name: 'Circle', ink: 'text-matcha-text', tile: 'meet-t2 meet-tile', fill: 'meet-t2 meet-tile-fill', bar: 'meet-t2 meet-tile-bar', key: 'meet-t2 meet-tile-key', on: 'meet-t2 meet-tile-on' },
  { shape: 'square', name: 'Square', ink: 'text-wisteria-text', tile: 'meet-t3 meet-tile', fill: 'meet-t3 meet-tile-fill', bar: 'meet-t3 meet-tile-bar', key: 'meet-t3 meet-tile-key', on: 'meet-t3 meet-tile-on' },
] as const

export type Tile = (typeof TILES)[number]
export const tileFor = (i: number): Tile => TILES[i % TILES.length]

/** The option's shape, filled in its colour. Decorative: the option's text is its name. */
export function OptionShape({ i, size = 20, className }: { i: number; size?: number; className?: string }) {
  const t = tileFor(i)
  return (
    <svg aria-hidden viewBox="0 0 20 20" width={size} height={size} className={cn('shrink-0', t.ink, className)}>
      {t.shape === 'triangle' && <path d="M10 2.5 18 17H2z" fill="currentColor" strokeLinejoin="round" stroke="currentColor" strokeWidth="1.5" />}
      {t.shape === 'diamond' && <path d="M10 1.5 18.5 10 10 18.5 1.5 10z" fill="currentColor" strokeLinejoin="round" stroke="currentColor" strokeWidth="1" />}
      {t.shape === 'circle' && <circle cx="10" cy="10" r="8" fill="currentColor" />}
      {t.shape === 'square' && <rect x="2.5" y="2.5" width="15" height="15" rx="2.5" fill="currentColor" />}
    </svg>
  )
}

/** The option's letter: the arcade look's key says A-D (the classic look keeps the shape). */
export const optionLetter = (i: number) => String.fromCharCode(65 + (i % 26))

/**
 * The option's key: on the shared screen and every phone the same, so people
 * match screen to phone at a glance. Classic: the shape, white, on a chip of
 * its colour. Arcade: a small keycap in its hue with the letter on it, the
 * only place a tile's colour shows. Decorative, as OptionShape.
 */
export function OptionKey({ i, size = 'screen', className }: { i: number; size?: 'screen' | 'phone' | 'row'; className?: string }) {
  const t = tileFor(i)
  const box = size === 'phone' ? 'size-8 rounded-[8px] text-[20px]' : size === 'row' ? 'size-12 rounded-[12px] text-[28px]' : 'size-16 rounded-[16px] text-[36px]'
  return (
    <span aria-hidden className={cn('grid shrink-0 place-items-center shadow-[inset_0_-3px_0_rgba(0,0,0,0.18)]', box, t.key, className)}>
      <OptionShape i={i} size={size === 'phone' ? 16 : size === 'row' ? 24 : 32} className="text-white" />
      <span className="meet-letter">{optionLetter(i)}</span>
    </span>
  )
}
