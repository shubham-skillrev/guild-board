/**
 * Meeting mode's look: one scope on each meeting surface's root (the
 * presenter screen, the phone remote, the phone room) and one block of
 * tokens per look in globals.css ("Meeting mode: its theme"). Components
 * carry hook classes (`hud`, `meet-tile`, `meet-card`, `meet-key`…) and
 * never hard-code the look, so a look is swapped here and in that CSS block.
 *
 *   arcade   the default: "arcade night", one dark cabinet screen whatever
 *            the device's own setting, pixel HUD, keycaps, coins.
 *   classic  the fallback: the board's own look, light or dark.
 *
 * The presenter switches it from the Menu, for the screen, every phone and
 * the remote at once. Where it lives: on the meeting's agenda (no column of
 * its own, no migration), as `look` on the first slide; any slide's `look`
 * counts, so an editor that reorders slides keeps it. A new agenda starts
 * on the default.
 */
export const MEET_THEMES = ['arcade', 'classic'] as const
export type MeetTheme = (typeof MEET_THEMES)[number]

export const MEET_THEME: MeetTheme = 'arcade'

export const isMeetTheme = (raw: unknown): raw is MeetTheme => (MEET_THEMES as readonly unknown[]).includes(raw)

/** The look an agenda carries, else the default. */
export function lookOf(agenda: readonly { look?: unknown }[] | null | undefined): MeetTheme {
  const found = (agenda ?? []).find(s => isMeetTheme(s?.look))?.look
  return isMeetTheme(found) ? found : MEET_THEME
}

/** The agenda with `look` on its first slide only (the default is stored too: it's an explicit choice). */
export function withLook<T extends { look?: MeetTheme }>(agenda: readonly T[], look: MeetTheme): T[] {
  return agenda.map((s, i) => {
    const { look: _drop, ...rest } = s
    void _drop
    return (i === 0 ? { ...rest, look } : rest) as T
  })
}

/**
 * The props for a meeting surface's root. Arcade is one dark design: the
 * `dark` class turns the board's dark tokens on inside it, then the arcade
 * block overrides them, whatever the device says.
 */
export function meetThemeProps(look: MeetTheme | null | undefined): { 'data-meet-theme': MeetTheme; className: string } {
  const theme = look ?? MEET_THEME
  return { 'data-meet-theme': theme, className: theme === 'arcade' ? 'meet-theme dark' : 'meet-theme' }
}
