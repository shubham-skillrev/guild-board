/**
 * "Learn it": a scored round's one link to learn from (the guild's aim is
 * learning something new). Any scored activity (predict and its bug / guess /
 * order modes, fill, the Boss Round's write stage) may carry
 *
 *   config.learn = { why, title, url }
 *
 *   why    one sentence, at most LEARN_WHY_MAX characters
 *   title  the link's text, at most LEARN_TITLE_MAX
 *   url    http(s) only
 *
 * An agenda file (docs/agendas/*.json) keeps it beside the activity's
 * prompt and config (`activities[].learn`); the seed and apply scripts copy
 * it into `config.learn` (agendaConfig). No migration: config is jsonb.
 *
 * Once a round closes, a phone that got it wrong (or didn't answer) shows
 * the why and the link; a right one only the why. After the podium, each
 * phone gets its own reading list: the rounds it missed (scoring.ts
 * readingList), sent to that phone only.
 *
 * No imports: runs under `node --test`, in the scripts (Node strips the
 * types) and on the client.
 */

export const LEARN_WHY_MAX = 140
export const LEARN_TITLE_MAX = 80
export const LEARN_URL_MAX = 500
/** A reading-list row's prompt, cut to this many characters. */
export const SHORT_PROMPT_MAX = 56

export interface Learn {
  why: string
  title: string
  url: string
}

const one = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

/** An http(s) URL as stored, or null (another scheme, credentials, not a URL, too long). */
export function learnUrl(raw: unknown): string | null {
  const t = one(raw)
  if (!t || t.length > LEARN_URL_MAX) return null
  try {
    const u = new URL(t)
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname || u.username || u.password) return null
    return u.href
  } catch {
    return null
  }
}

/**
 * `learn` as stored and shown: all three fields, each in its limit, the URL
 * http(s). Null when anything is missing, too long or not a web link: then
 * it is dropped, never cut (half a sentence teaches nothing).
 */
export function cleanLearn(raw: unknown): Learn | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const why = one(r.why)
  const title = one(r.title)
  const url = learnUrl(r.url)
  if (!why || why.length > LEARN_WHY_MAX || !title || title.length > LEARN_TITLE_MAX || !url) return null
  return { why, title, url }
}

/**
 * The editor's draft of `learn` (lib/meeting.ts cleanActivity): each field a
 * string, cut to its limit, kept while half typed. Null when all are empty.
 * Only a complete one reaches the room (withLearn).
 */
export function learnDraft(raw: unknown): Learn | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const cut = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\r\n]+/g, ' ').slice(0, max) : '')
  const d = { why: cut(r.why, LEARN_WHY_MAX), title: cut(r.title, LEARN_TITLE_MAX), url: cut(r.url, LEARN_URL_MAX) }
  return d.why.trim() || d.title.trim() || d.url.trim() ? d : null
}

/** A config with its `learn` cleaned: kept when complete and valid, else removed. Other keys untouched. */
export function withLearn(config: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const c = config ?? {}
  if (!('learn' in c)) return c
  const { learn: raw, ...rest } = c
  const learn = cleanLearn(raw)
  return learn ? { ...rest, learn } : rest
}

/** A config's learn link, if it has a valid one. */
export function learnOf(config: unknown): Learn | null {
  return config && typeof config === 'object' && !Array.isArray(config) ? cleanLearn((config as Record<string, unknown>).learn) : null
}

/** The link's site, as the phone shows it in mono: "developer.mozilla.org". */
export function learnDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** A prompt short enough for one reading-list row: cut at a word, with an ellipsis. */
export function shortPrompt(prompt: string, max = SHORT_PROMPT_MAX): string {
  const t = one(prompt)
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const at = cut.lastIndexOf(' ')
  return `${(at > max * 0.5 ? cut.slice(0, at) : cut).replace(/[\s,.:;!?–-]+$/, '')}…`
}

/** One entry of an agenda file's `activities` (docs/agendas/*.json), as far as its config goes. */
export interface AgendaFileActivity {
  config?: unknown
  learn?: unknown
}

/**
 * The config an agenda file's activity is stored with (meeting_activities
 * .config; the slide's activity.config): its `config`, with its `learn`
 * copied in as `config.learn` when valid. An invalid one is left out (and
 * reported: `dropped`). A `learn` already inside `config` is cleaned the same.
 */
export function agendaConfig(a: AgendaFileActivity): { config: Record<string, unknown>; dropped: boolean } {
  const base = a.config && typeof a.config === 'object' && !Array.isArray(a.config) ? (a.config as Record<string, unknown>) : {}
  const raw = a.learn !== undefined ? a.learn : base.learn
  const { learn: _drop, ...rest } = base
  void _drop
  if (raw === undefined || raw === null) return { config: rest, dropped: false }
  const learn = cleanLearn(raw)
  return learn ? { config: { ...rest, learn }, dropped: false } : { config: rest, dropped: true }
}
