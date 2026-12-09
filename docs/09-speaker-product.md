# 09. stdin: the speaker product

Specced 2026-12-09 from a product grill with the owner. Nothing here is built yet. The product is called **stdin**, lowercase like the Unix stream: the audience is the talk's input. Below it's often just "the product".

## 1. What it is

A free, global tool for people who give tech talks. The speaker uploads their deck and drops interactive slides between its pages: polls, quizzes, word clouds and code rounds. The audience scans a QR code with their phone and joins with a nickname. Whenever an interactive slide comes up, they play and earn points. At the end a podium honours the three most attentive people, and every phone shows its own rank.

It is built from GuildBoard's meeting mode (docs/06, docs/08), but it is a **separate product**: its own name, app, sign-in and database. GuildBoard becomes its first customer, and the guild's monthly meeting is one deck in it.

**Who it's for first:** tech speakers. That means conference talks, meetups, workshops and internal tech talks.

**Why anyone would pick it over Slido, Mentimeter, Kahoot or AhaSlides:** those are general tools, and this one is built for code. Predict the output, fill the blank, write a function against tests that run in the browser, and repo and link cards with previews. Plain polls, word clouds and Q&A are there too, as the minimum anyone expects.

**The one test:** did the audience take their phones out, and keep answering until the end?

## 2. Decisions

From the grill, 2026-12-09. Each row is settled: change it here first, then build.

| # | Topic | Decision |
|---|---|---|
| 1 | Shape | Separate product. GuildBoard is a customer, and the guild meeting is a deck. Board, Bytes, people and survey stay in GuildBoard. |
| 2 | Audience | Tech speakers first. Code-native activities are the edge. |
| 3 | Authoring | Upload the deck as a PDF. Pages become slides, and activities go in between them. |
| 4 | Scoring | Attention plus accuracy: points for taking part in any activity, more for a right answer, and a small capped speed bonus. Passing a code round earns a **badge, not points** (decided 2026-12-09, so laptop users don't dominate a phone audience's podium). |
| 5 | Joining | Scan the QR code, pick a nickname (filtered, one suggested), and play. At the end, optionally "save my score" with GitHub or Google. |
| 6 | Podium | The top 3 on stage at the end, and every phone sees its own rank. The speaker can add a Standings slide mid-talk. Poll and word-cloud answers stay anonymous; only scores are public, under nicknames. |
| 7 | Guild | Scoring is a per-deck setting. The guild turns it on, which reverses November's "no leaderboard". |
| 8 | Scale | v1 handles up to 300 phones a room. Keynote halls (1,000+) come later. |
| 9 | Free model | Free for speakers, with soft caps: 300 phones a room, rooms close 4 h after they start, results are kept 30 days, and AI help is rate-limited. A profanity filter, the speaker can kick a nickname, and every room needs a signed-in speaker. |
| 10 | Order | The 11 Dec guild meeting runs on GuildBoard as it is. Then this spec. Then extract into the new app, aiming for the January guild meeting to run on it. Then a smaller grill on GuildBoard's admin pages. |

## 3. Who uses it

- **Speaker** (signed in): builds decks, runs rooms, sees results. Usually on a laptop that is shared to a projector or a call. Their phone can be the clicker.
- **Attendee** (no account): joins a room by QR code or room code, on a phone, mid-talk, on venue Wi-Fi. They have a few seconds of patience at most.
- **Co-host** (later, not v1): a second speaker on the same room, e.g. a workshop with two teachers.

## 4. Flows

### 4.1 Speaker, before the talk

1. Sign in with GitHub or Google.
2. **New deck** → upload a PDF. Pages appear as slides in a rail.
3. **+ Add** between any two pages: Poll, Word cloud, Quiz, Predict the output, Fill the blank, Code round, Standings, Podium, Text, Meme (GIF link), Link card. Each activity slide gets its results slide right after it, automatically, as in GuildBoard today (docs/08, Batch 3).
4. Write notes per slide. Notes go only to the speaker's own phone and the rehearsal.
5. Deck settings: scoring on/off (default **on**); whether phones show the deck's pages or only the activities (default: show pages).
6. **Preview** alone, with sample answers (GuildBoard's rehearse.ts behaviour), or **Rehearse** with a few real phones on a private code. A rehearsal's answers are wiped afterwards.

### 4.2 Attendee

1. Scan the QR code on the title slide, or open the short link and type the 6-character room code.
2. "Pick a name": one is suggested (adjective-animal, e.g. *sleepy-otter*). The attendee can edit it, and it's filtered. One tap and they're in. No account, no email.
3. Waiting screen: the talk's title, "X people here", and the current slide's page.
4. On an activity slide, the phone switches to it by itself. One tap locks an answer (as in GuildBoard today). After it closes, the phone shows "+150" and whether they were right.
5. Standings slide: the top 5 on screen, and "You're 12th of 214" on the phone.
6. Podium: the top 3 on stage. The phone shows the final rank and points, plus **Save my score** (GitHub or Google, optional). Signing in attaches this result to a profile that keeps their wins across talks.
7. Closing the tab and coming back keeps the score: the device token is an httpOnly cookie, and only its hash is stored, as for GuildBoard guests today.

### 4.3 Speaker, during the talk

- The presenter screen is full screen on the shared display. Arrow keys or the phone clicker (GuildBoard's `PresenterRemote`) move through it.
- Arriving on an activity slide opens it, and leaving closes it (`gotoPlan`). The countdown ring runs from the server (`closes_at`). The speaker can add 30 s or close early.
- The header shows the room code and joined count. The QR code is on the title slide and in a corner overlay the speaker can toggle with `Q`.
- The speaker's phone shows notes, next/back, +30 s, and the moderation menu: kick a nickname, hide a word, and show or answer a question.
- End: the room closes for everyone and the results page opens.

### 4.4 After the talk

- The results page (speaker only): joined count, per-activity results, quiz % right, the podium and full standings, and questions asked.
- Download a share image (GuildBoard's next/og report, restyled) and a CSV of aggregate results. Neither one contains any attendee's individual poll answers.
- After 30 days, the room's participants, answers and nicknames are deleted. The deck stays.

## 5. Activities

v1 catalogue. Kinds marked *new* don't exist in GuildBoard yet.

| Kind | What the room does | Scored | Notes |
|---|---|---|---|
| Poll | Tap one of 2-4 options | taking part | Anonymous. Results are tiles with a % fill (the existing renderer). |
| Word cloud | Type one word | taking part | Profanity filter. The speaker can hide a word. |
| Quiz *new* | Tap the right one of 2-4 answers, no code | yes | A `predict` without code. The right answer is hidden until it closes (`publicConfig`). |
| Predict the output | Read code, tap the output | yes | Existing `predict`. |
| Fill the blank | Tap code chips into one or two gaps | yes | Existing `fill`. |
| Code round | Write a function; the tests run in the browser | taking part; passing earns a badge | Existing `boss`: a Web Worker with a timeout. Laptops write it; phones watch and cheer. Problems come from a fixed list in v1. |
| Q&A | Ask anonymously, upvote | no | Existing ask-anything queue. Not scored, so it isn't spammed for points. |
| Reactions | 🔥 😂 👏 float up on the screen | no | Existing, rate-limited. |
| Standings *new* | — | — | The top 5 and the phone's own rank, mid-talk. |
| Podium *new* | — | — | The top 3 on stage and the final rank on every phone. Must be the last scored slide. |

Content slides: PDF page, text, meme (a GIF/meme host link with a setup line and caption, as shipped in GuildBoard on 2026-12-09) and link card (title, source, one line, preview image).

**Spot the bug** (tap the line with the bug) is the next code-native kind after v1.

## 6. Scoring

Only for decks with scoring on. **The server grades everything**, from what was tapped or what the tests reported, never from a phone saying "I was right" (as `bossStages.ts` does today).

Starting values, to tune after the first real talks:

| Event | Points |
|---|---|
| Answered any poll, word cloud, quiz, predict or fill | +100 |
| Right answer on a quiz, predict or fill | +200 |
| Speed bonus on a right answer | +0 to +50: `round(50 × (1 − t / T))`, where `t` is the time from open to the answer and `T` is the activity's duration |
| Code round: started it (laptop) or cheered (phone) | +100 |
| Code round: all tests passed | no points: a **Passed** badge |

**Badges.** Passing a code round earns a badge (`</> Passed`), shown on the attendee's phone and next to their nickname on Standings and the Podium. Badges never count towards rank, so the podium stays a measure of attention, which a phone audience can win. A saved attendee profile keeps its badges.

- **Ties:** more right answers wins, then the lower total answer time. If they're still tied, they share the rank.
- **Late joiners** get no catch-up points. The podium honours attention.
- **Kicked** nicknames keep their answers in the aggregates but leave the standings.
- **"Keep me off the stage"**: a toggle on the phone. The attendee is still ranked on their own phone, but never shown on the big screen.
- **When it's computed:** when each activity closes, in one pass. Points are written onto the responses, and the standings are a sum. Nothing is computed per answer, so 300 phones answering at once is still one write each.
- **Cheating:**
  - One participant per device token.
  - Answers are locked on the first tap.
  - The right answers never reach a phone before close.
  - Code-round passes are trusted from the browser, as today. A cheater only moves themselves, and the speaker can kick them.
  - Server re-runs of the tests are not v1.

## 7. Identity and privacy

- **Speakers:** an account (GitHub or Google). Every room belongs to one.
- **Attendees:** nickname plus device token, and nothing else. No email, no IP stored, no tracking scripts on the attendee pages. Room pages are `noindex`.
- **Save my score** links the device's participants to an attendee account. After that, the attendee profile shows the talks they joined, rank and points, and nothing they answered.
- **On screen:** never any attendee's individual poll, word-cloud or question content tied to their nickname. Only scores carry a nickname.
- **Retention:** the room's participants, responses, questions and reactions are deleted 30 days after the room ends. The deck and the speaker's aggregate results stay.
- It's global, so it needs a privacy page and terms before launch (an open question below).

## 8. Decks and PDF import

- The PDF is **rendered in the speaker's browser** with pdf.js. Each page becomes a WebP: 1920 px wide for the screen and 960 px for phones. The page images go to storage. The server never parses PDFs, so it's cheaper and there's no file-parsing attack surface.
- Limits: 50 MB and 150 pages a PDF. Re-uploading a PDF replaces its pages and keeps the inserted activities: they're anchored to "after page N", and the speaker confirms any that drift.
- Lost in the export, and said plainly: links, animations, builds and embedded video. Link cards and memes cover the common cases.
- Speaker notes from Keynote, PowerPoint or Slides aren't in a PDF. The product has its own notes field per slide.
- Phones show the current page image by default. A deck setting switches phones to "activities only" for talks with dense slides.

## 9. Rooms

- A **room** is one run of a deck. Its 6-character code avoids look-alike characters, and it has a QR code and a short link.
- States: `draft → rehearsal → live → ended`.
  - A room closes by itself 4 h after it goes live.
  - An ended room is read-only for 30 days.
  - A deck can have many rooms: the same talk at two conferences.
- Joining needs the room to be live, or a rehearsal with its private code. Before that, the link shows "Starts soon" with the talk's title.

## 10. Architecture

**Start from GuildBoard's meeting code, generalised.** It already carries everything this needs except scoring, nicknames and PDF pages.

| Carries over (src/lib/meet, src/components/meet) | Changes |
|---|---|
| Slides model and flow: `slides.ts` (`gotoPlan`, `navBlocked`), `agendaEdit.ts` | Segment → Slide; `section`, `topicIds`, `prep.ask` and board posts go. A `page` slide kind is added. |
| Activities: `activity.ts` (`cleanResponse`, `aggregate`), `bossStages.ts`, `boss.ts`, `bossRunner.ts`, `profanity.ts`, `results.ts` | Add `quiz`. Add grading and points at close. Add standings. |
| Timers: `timer.ts` (server `closes_at`) | As is. |
| Room: `room.ts`, `roomExtras.ts`, `questions.ts`, `reactions.ts`, `clicker.ts` | Keyed by room, not by month. Guests become attendees with nicknames. Members-by-session goes. |
| Rehearsal: `rehearse.ts`, `liveRehearsal.ts` | As is, per room. |
| UI: PresenterScreen, PhoneActivity, ActivityPanel, SlideEditor, CountdownRing, MemeSlide, SegmentCards, PresenterRemote, JoinQr | Remove GuildBoard's chrome, Kers prep and board cards. Restyle to the product's own brand. AAA rules from GuildBoard carry over (tokens, hit areas, focus, live regions). |
| Report: `report.ts`, `reportImage.tsx` | Add the podium and standings. |
| Stress: `scripts/meet-stress.mjs` | Default to 300 phones, room-keyed, and add a scoring check. |

**Guild-only, stays in GuildBoard:** Kers' agenda and prep drafting from the board, topic and Radar cards from the board, the Slack agenda and recap posts, the month recap, and the survey.

**Stack:** Next.js 16, a new Supabase project (Postgres, Auth, Storage, Realtime) and Vercel, as GuildBoard. It lives in its own repo. Shared code is copied over once at extraction, not kept as a shared package: the two products will move at different speeds.

**Data model (first cut):**

```text
speakers        id, auth user, name
decks           id, speaker_id, title, scoring bool, phones_show_pages bool, created_at
slides          id, deck_id, position, kind (page|activity|results|text|meme|link|standings|podium),
                page_image, page_image_phone, notes, body jsonb, activity jsonb, duration_s
rooms           id, deck_id, code, status, rehearsal_code, presenter_slide, started_at, ended_at, closes_at
attendees       id (account, optional), provider, name
participants    id, room_id, nickname, token_hash, attendee_id null, off_stage bool, kicked_at, joined_at
activities      id, room_id, slide_id, kind, prompt, options, config, status, opened_at, closes_at, hidden_words
responses       id, activity_id, participant_id, slot, value jsonb, created_at, correct bool null, points int
questions, question_votes, reactions   as GuildBoard migration 051, keyed by room
standings       view: sum(points), count(correct), sum(answer time) per participant, per room
```

**Realtime at 300 phones:**
- Keep GuildBoard's pattern. Answers go to the server, and the server pushes one aggregate `RoomState` per room at most once a second, on `room:{id}`. Phones never subscribe to the database.
- Scores aren't broadcast per person. When an activity closes, each phone fetches its own points and rank, with 0-2 s of random delay so 300 requests don't land in the same instant.
- **Check before milestone 3:** the Supabase plan's limits on concurrent Realtime connections and messages a second must cover 300 phones, a presenter and a clicker per room, across several rooms. Size the plan from the stress test, not from guesses.

## 11. Free limits and safety

| Limit | Value |
|---|---|
| Phones per room | 300. The 301st sees "This room is full" |
| Room life | 4 h after going live, then it closes by itself |
| Live rooms per speaker | 3 at the same time |
| Results kept | 30 days after the room ends |
| PDF | 50 MB, 150 pages |
| AI help (drafting quizzes from a slide or a topic, if added) | 20 drafts a month per speaker |

**Safety:**
- Profanity filter on nicknames, word-cloud words and questions (`profanity.ts`).
- The speaker can kick a nickname, which also blocks that device token from the room. The speaker can hide a cloud word.
- Join attempts are rate-limited per IP; IPs are used for the limit only, never stored.
- Every room has a signed-in speaker, so abuse traces to an account, and accounts can be disabled.

## 12. Accessibility

- Same bar as GuildBoard after 2026-12-09: AAA text contrast, 44 px hit areas, focus that's visible and never hidden, real dialogs, live regions that don't flood, and a Reduce motion switch.
- Phones:
  - Every activity works with a screen reader. The question is announced when the activity opens, and "time's up" when it closes.
  - The countdown is never the only cue: the phone also says "Locked in" and "Time's up" in text.
  - Answer tiles carry shape and colour, never colour alone.
- Podium: announced as text ("1st sleepy-otter, 2,350 points"), and the animation can be skipped.
- PDF page images need alt text. The speaker gets one optional field per page, and the fallback is "Slide N".

## 13. How we'll know it works

- **Join rate:** joined phones ÷ the speaker's estimate of the room (asked when going live). Target 60%+.
- **Answer rate per activity:** answered ÷ joined. Target 70%+. Watch the drop from the first activity to the last.
- **Stayed to the podium:** phones still connected at the podium ÷ joined.
- **Speakers who run a second room** within 60 days.
- **The guild:** turnout above November's 7. The January meeting is the first real test.

## 14. Milestones

| # | What | Done when |
|---|---|---|
| M0 | This spec | Owner signs off on §2 and the open questions |
| M1 | New app skeleton: speaker sign-in, decks, PDF import, slide rail, insert activities, notes, Preview | A real talk's PDF goes from upload to a previewed deck with three activities |
| M2 | Rooms: QR and code join, nicknames, presenter screen, phone flow, all §5 activities, scoring, standings, podium, results page | A 10-phone rehearsal plays a full deck and ends on a correct podium |
| M3 | Scale and safety: 300-phone stress test, limits, kick, rate limits, retention job, privacy page | The stress test passes at 300 with scoring on; limits are enforced |
| M4 | The guild's January meeting runs on it | The meeting runs, turnout and answer rates are recorded, and GuildBoard's banner links to the room |

After M4: the slim grill on GuildBoard's admin pages (with meeting mode gone, the Run tab shrinks), then Spot the bug, co-hosts and keynote scale.

## 15. Not in v1

- Keynote scale (1,000+ phones)
- A paid tier
- Native apps
- Video or audio streaming
- Team workspaces
- Importing PowerPoint or Keynote files directly (PDF only)
- Keeping slide animations
- Editing the deck while it's live
- AI writing whole decks
- Server-side re-running of code-round tests
- Exporting individual attendee answers

## 16. Open questions

1. **Domain.** The name is **stdin** (decided 2026-12-09). Domain check on 2026-12-09, from the registries' RDAP and WHOIS:
   - **Unregistered:** `stdin.live`, `stdin.show`, `stdin.events`, `stdin.so`, `stdin.fm`, `stdin.tv`, `stdin.party`, `stdin.ing`, `getstdin.com`, `joinstdin.com`, `usestdin.com`, `stdinapp.com`.
   - **Taken:** `stdin.com`, `stdin.io`, `stdin.dev`, `stdin.app`, `stdin.sh`, `stdin.chat`.
   - Unregistered doesn't mean cheap: short names on new TLDs are often premium-priced. Confirm the price at a registrar.
   - Proposed: `stdin.live` for rooms (`stdin.live/K7QF2M`), plus `joinstdin.com` redirecting to it ("join stdin" reads as the instruction on stage).
   - Trademark not checked: "stdin" is a generic Unix term, which makes it hard to register as a mark.
2. ~~**Code rounds and fairness.**~~ Decided 2026-12-09: code rounds score only "took part" (+100), and passing earns a badge, not points (§6).
3. **Does GuildBoard keep its own meeting mode** as a fallback after January, or retire it once M4 succeeds? Proposed: retire it one month after a successful M4. The board banner then links to the product's room.
4. **Privacy and terms for a global audience** (GDPR and similar): who writes them, and where the data lives (the Supabase project's region).
5. **The quiz kind:** a plain quiz needs no code, but the screen layout for a long question with four long answers needs a design pass.
6. **The attendee profile:** what it shows publicly, if anything ("won 3 talks" badges?). Proposed: private to the attendee in v1.
