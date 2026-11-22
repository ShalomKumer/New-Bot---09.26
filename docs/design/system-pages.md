# The system pages (stage 3, `feature/design-system-pages`)

The design of the pages the site shows when something is not where the person expected: the page that does not exist
(404), the page an admin without two-factor sees in place of the admin tools, the page for something the site did not
foresee, the loading screens, and the errors shown inside a page. It is built on the approved DNA (`docs/design.md`) and on
the rules the sign-in pages set (`docs/design/auth.md`). It was built in stage 4, branch 4 (`feature/web-design-system-pages`): see "What stage 4 built" at the end.

## Round 1: the layout of a system page (decided 2026-10-19)

Five layouts of the 404 page were shown in one private artifact (https://claude.ai/artifact/SU4n8mujeFUAWCJwwSY3bs), all
with the site's real texts (`NotFoundPage.tsx`), in both themes, on a desktop and on a phone:

1. **הצצה**: the card of the sign-in pages, the character peeking over it, sad and looking around.
2. **מספר ענק**: a big "404", the character looking out of the zero.
3. **שלט דרכים**: text and button on one side, a list of places to go on the other.
4. **פתק**: a taped butter note, a "404" sticker, the character behind it (the collage half of the DNA).
5. **חצי חצי**: a big sky block with the character coming up from its edge, the text beside it.

The user left the choice to me ("I trust your opinion") and **הצצה** was chosen, for three reasons: it is the same family as
the sign-in pages, so the other system pages ("something went wrong", "two-factor needed", "locked") are the same card with
another title, sentence and face; it has one action (a sentence and one orange button), where 3 adds choices and 2, 4 and 5
add decoration that competes with the button; and it is the cheapest and safest to build and keep accessible.

From the others: two quiet links under the button, "עזרה" and "יצירת קשר" (from 2 and 5: a way out for a person who does not
want the home page, without a choice that competes). Not taken: the "404" sticker of layout 4, because the other system
pages have no number and the pages must look like siblings.

The same page is shown for an address that has no page and for an address in the admin area when the person is not an admin
(the guard renders it), so nothing hints that something is there.

## Round 2: the five pages (approved 2026-10-19)

All five in https://claude.ai/artifact/MRDfngrbkruEpoENhUTVqM, one tab each, every state, both themes, desktop and phone.
The user approved them together. The words are the site's (`NotFoundPage.tsx`, `TwoFactorNeededPage.tsx`,
`TwoFactorNotice.tsx`, `LoadingState.tsx`, `api/messages.ts`); what this design wrote is marked "mine".

- **The page that does not exist** (`/*`): the card, the character sad and looking around (one sweep of the eyes), the title,
  the sentence, the orange "לדף הבית" and two quiet links, "עזרה" and "יצירת קשר".
- **Two-factor required** (an admin without it, in place of any admin page): the card without the character, because it is the
  operator's area. The sentence is a note with a shield icon (rule 4 of `auth.md`: a real consequence gets its own note); the
  one button, "לעמוד החשבון". The inline link "להפעלה בעמוד החשבון" of `TwoFactorNotice` stays where the notice sits inside
  another page: here it would be a second way to the same place. The header is the signed-in one, with only a sign-out button
  (the full one is in `docs/design/home.md`).
- **Something went wrong** (a crash or a failure the site did not foresee; there is no such page in the code today): the card,
  the character sad and sinking a little, no code and no technical text, the orange "טעינה מחדש" (mine) and quiet links to the
  home page and to contact. The sentence is mine: "נסו לטעון את הדף מחדש. אם זה חוזר, כתבו לנו."
- **Loading**: _full window_ (the session check): nothing for the first 400 ms, so a quick check does not flash; then the
  character thinking (eyes up, three dots) over a small card with the icon and the word "טוען". _Inside a page_: the icon and
  the word, no character (these are the pages of money and of the operator). _Taking long_ (mine): after 8 seconds "זה לוקח
  יותר מהרגיל." and a "רענון" button (secondary in the full window, a text button inside a page); a load that never ends and
  never says so is a trap.
- **Errors inside a page**: for a page that did not load, the page's title stays and under it comes the card with the plain
  alert (a warning icon and the text chosen by the error's code: no connection, service unavailable, too many requests,
  account locked, something went wrong), the character sad and sinking, and "לדף הבית". "נסו שוב" appears only where a retry
  can succeed (no connection, unavailable, generic); **never on "too many requests" or "locked"**, where an immediate retry
  counts as an attempt and can lengthen the lock. On the operator's screens it is the same card without the character. A
  section that fails inside a page keeps the plain alert of the sign-in pages and a text button "נסו שוב", no character.

## The rules these pages set

For the pages after them (the same way as `auth.md` and `legal.md`):

1. **A system page is the sign-in card**, the character peeking over it, one orange button and quiet text links under it. No
   sticker, no number.
2. **The character's mood is chosen by the event:** searching and sad (not found), sinking and sad (an error), thinking (a
   full-window check). It is never in the operator's area (the same card without it), and never inside a page of money.
3. **A message is chosen by the error's code, never taken from the server, and no code is shown** (S4).
4. **A retry only where a retry can succeed**; none on a lock or a rate limit.
5. **A load is an icon and the word "טוען"** in a status region; a full-window check shows nothing for 400 ms; a long load says
   so after 8 seconds and offers a refresh (approved with the page; the wording is mine).
6. **A section that fails keeps the plain alert and a text "נסו שוב"**, with no character.
7. **A decoration that moves stops within five seconds** (WCAG 2.2.2): the searching eyes sweep once. A spinner and the
   thinking dots show a process that is running and are not decoration.

## The reviews that closed the branch (2026-10-19)

`design-critique` and `accessibility-review` on the five pages, measured in a real browser in all 60 states (every tab and
state, light and dark, desktop and 390px):

- **Held:** no sideways scroll; every target at least 44px; text contrast 5.07:1 at the lowest (the orange button's label in
  light), 7.92:1 in dark; one `h1` per page (the full-window loading screen has none: it is a status region); one
  `header`, `main` and `footer` and a skip link where there is a page around them; every icon `aria-hidden` next to words;
  no `disabled` attribute (a retry is a real button); an error is a warning icon and words, never colour alone; the
  character is `aria-hidden`.
- **Fixed in the sketches:** the searching eyes looped for ever, and a loop over five seconds is a failure of WCAG 2.2.2 (Level
  A): they sweep once now. The spinner and the thinking dots are exempt (an indicator of a running process).
- **Left on purpose:** on a wide screen the page title keeps the place the page gives it, so the page does not jump when it
  recovers, and the error card sits in the middle under it.
- **Open for the user:** the character's idle sway (the approved _idle_ pose) also loops for ever on every page that shows it;
  by the same rule it should stop within five seconds of arriving, or come with a pause control. Recommended: a finite sway
  (one or two swings, then rest), decided with the pages of stage 4. Not measured: a real screen reader and an outside audit.

## What this branch leaves for later

- **Stage 4:** an error boundary around the routes that renders "something went wrong" (no message, no stack, the words by
  code only); `NotFoundPage` as the card with the quiet links (the guard keeps rendering it to a non-admin, so the admin area
  is not hinted); `TwoFactorNeededPage` with the note and the one button; `LoadingState` with the word, and `SessionCheck` with
  the thinking character after 400 ms and the long-load state after 8 seconds; a load-error component that picks its words by
  code and shows "נסו שוב" only for no connection, unavailable and generic; the status region present before its words
  appear (so a screen reader announces it); the moods (searching, sinking, thinking) in the character component.
- **Tests (stage 4):** every message by its code, no retry button on a lock or a rate limit, no `disabled` attribute, the roles
  `status` and `alert`, the same 404 for an unknown address and for the admin area.
- **Other branches:** the signed-in header and its menu (home, done: `docs/design/home.md`), the retry on the pages of the account, trading and admin
  branches (they use the load-error component).

## What stage 4 built (branch 4, `feature/web-design-system-pages`, 2026-11-17)

The five pages above, in code, on the DNA. The plan was approved by the user on 2026-11-17, with one decision of theirs: **the pieces
for the inside of a page (the loading state, the card of a page that did not load, the alert of a part) are built now, in this branch,
not when the first page needs them.** No QA agent (UI only).

**Where it lives**

| Piece                        | File                                                                    | What it is                                                                                                                                                                                              |
| ---------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The page that does not exist | `pages/system/NotFoundPage.tsx`                                         | `SignInPage` with Or `searching`, the orange "לדף הבית", `QuietLinks` (עזרה, יצירת קשר). Moved from `pages/`.                                                                                           |
| Two-factor needed            | `pages/system/TwoFactorNeededPage.tsx`                                  | `CardPage` (no Or), an info `Alert` with the shield, one button. The inline link of `TwoFactorNotice` is not repeated.                                                                                  |
| Something went wrong         | `pages/system/SomethingWentWrongPage.tsx`                               | Or `sad` (sinking), the orange "טעינה מחדש" (a full reload), quiet links home and contact. **Stands on its own, no header and no auth**: it is what is shown when the page around it could not be.      |
| The error boundary           | `pages/system/RouteErrorBoundary.tsx`                                   | A class around `<Routes>` in `App.tsx`, below the providers. Keeps one bit (it failed), never the error; tries again when the location key changes.                                                     |
| The session check            | `pages/system/SessionCheck.tsx` over `dna/system/FullWindowLoading.tsx` | Nothing for 400 ms, then Or `thinking` over a small card with the icon and the word; after 8 s the line and a secondary "רענון". `guards.tsx` still exports `SessionCheck`, so no waiting page changed. |
| Loading inside a page        | `dna/system/LoadingState.tsx`                                           | The turning icon and the word, no character; after 8 s the line and a text "רענון". The old `components/ui/LoadingState.tsx` was deleted with the old look in branch 13.                                |
| A page that did not load     | `dna/system/PageLoadError.tsx`                                          | The card with sad Or over it, the plain alert and a warning, the retry and the way home - on EVERY page that uses it (2026-11-22). Now `LoadErrorCard`, wrapped by `PageLoadError`.                     |
| A part that did not load     | `dna/system/SectionLoadError.tsx` (deleted in branch 13)                | The plain alert and a text "נסו שוב", no character. After branch 12 no page used it: its place is the card of a page that did not load.                                                                 |
| The words and the retry rule | `lib/loadError.ts`                                                      | Sorts what the API client threw by code and status into no connection, unavailable, rate limited, locked, refused or generic; the words come from `describeError`, never the server's text.             |
| The two timings              | `lib/loadTiming.ts`, `hooks/useAfter.ts`                                | 400 ms and 8 s, named once.                                                                                                                                                                             |
| Or's two new faces           | `dna/character/faces.ts`, `character.css`                               | `searching` (the sad face; the eyes look around once) and `thinking` (the eyes up at three dots that arrive one after the other). Both play a fixed number of times and end on their resting frame.     |

**What I decided, for the user to know**

1. **A sixth kind of failure: `refused`.** The design lists five (no connection, unavailable, too many requests, locked, generic). An
   answer the server chose on purpose (a suspended account, a link that expired, `401`, `404`) is a decision, and a second try gets the
   same answer, so it has the words of its code and no "נסו שוב" (rule 4: a retry only where a retry can succeed).
2. **When the card has a retry, the retry is the one orange button and the way home is a quiet link; without a retry the way home is
   the orange button.** One orange button on a screen (rule 1).
3. **The crash page has no header and no footer.** It is the one system page that does not wear the shell, because the shell reads the
   signed-in person and the theme, and any of it may be what broke. The 404 and the 2FA page wear the full shell: the sketch of the 2FA
   page had a header with only a sign-out button, drawn before the full header existed (`docs/design/home.md`).
4. **Sad Or is over the card of every page that did not load** (changed by the user on 2026-11-22; it was: off unless the page said so, so
   that a page of money could not get her by forgetting a prop). The trading pages, the operator's and the control panel have her too: the
   card replaces what the page would have shown, so no figure, risk, law or operator's data stands beside her. The page's own heading,
   and the notes the site always shows above it, stay as they are. `docs/design.md` has the exception in its four places.
   4a. **The card is centred on the page, and quiet where the page has an orange button of its own** (2026-11-22). A narrow column of a page
   (`max-w-3xl`, which starts at the edge) opens up around the card (`COLUMN_OPENS_FOR_LOAD_ERROR`, a test fails for a page without it); the
   heading and the back link stay at the start. `quiet` makes the retry (and the way home, when it is the card's button) an outline, for the
   operator's "new strategy" and for the home page's note of the documents waiting: one orange button on a screen (rule 1). The card of the
   home page has no "לדף הבית" (it is the home page). The card does not move focus: `PageLoadError` takes it to the page's heading, the control
   panel to its section's heading (rule 8).
5. **The thinking dots sit on the white blob.** They are the dark fixed ink, and the third one first stood on the blob's edge, where in
   the dark theme half of it would have been dark on dark. `dna/character/faces.test.ts` samples the blob's outline and fails for a dot
   that is not wholly on it.
6. **Not-found pages of the old look.** `StrategyDetailPage`, `StartTradingPage` and `SwitchAccountPage` (old look) still return
   `NotFoundPage`, which is now the new page whole; each returns it instead of its own frame, so nothing is mixed on a screen.

**The browser walk** (the Browser pane, computed styles and a canvas contrast audit; the pages were reached through temporary
development routes that are not in the branch): the 404, two-factor needed, the crash page and the full-window loading screen at 1280,
390 and 320 px in light and dark, and the gallery's new section at 390 px in both. Held: 0 contrast failures (the lowest 5.07:1 in
light, 7.36:1 in dark), 0 targets under 44 px in the new pages, no sideways scroll, one `h1` (none on the loading screen, a status
region), one `main`, no focusable element inside anything `aria-hidden`, the card 448 / 358 / 288 px wide, the crash page focused on its
heading with the tab saying "משהו השתבש", the long-load note and a 52 px "רענון" after 8 s. A navigation after a crash tried the next
page again, and a navigation without a key (a hand-made `pushState`) did not - a real link always has one.

**The reviews**

- `accessibility-review` found one thing to fix: pressing "נסו שוב" on the card of a page removes the button with the card, and focus
  fell to the top of the page (iron rule A3). `PageLoadError` now moves focus to the page's own heading, which stays. The same is true
  of a part (`SectionLoadError`) and is **a rule for the page that uses it**: put the focus on the section's heading when the retry is
  pressed (branches 7 to 9, which use it).
- `design-critique`: the pages are siblings (one card, one orange button, quiet links), and the moods say the event (searching,
  sinking, thinking). Left on purpose: the 404's two quiet links repeat the two links in the footer (the user's round 1); the crash page
  does not look like a sibling in its frame (point 3 above).
- **Not measured, and said so:** axe (not installed), the motion (the pane draws no frames in the background: the sweep and the dots were
  checked by their stylesheet and a test, not seen), the focus ring on screen, forced-colours, a real screen reader (how the status
  region and the hidden duplicates are read), a phone, and the crash page of a production build.

**Rule 8 for the pages after them:** a retry keeps the focus: pressing it moves focus to the page's heading (a page) or to the
section's heading (a part), because the button that was pressed leaves with the error.

### What branch 12 built (`feature/web-design-closing-decisions`, 2026-11-22)

The user's five decisions of 2026-11-22: decision 4 and 4a above (sad Or on every load error and the centred, quiet card), and, in `docs/design/home.md`
and `docs/design/emails.md`, the softer paper of the dark step stickers, the one note for several strategies switched off, and the site's own happy Or in the
verification mail.

**The browser walk** (the app's own pages with sample data, the Browser pane for the measurements and headless Chrome for the pictures): the card of every
page that did not load - the control panel with and without the note of the documents, the strategy page, my bots, the person's thread, the operator's thread in
dark, the operator's strategies page - at 1280 and 390 px. Held: the card's centre equals the page's centre (640 px at 1280, 16 px gutters at 390), no sideways
scroll, one orange button on every screen (the retry is an outline beside the documents' button and beside "אסטרטגיה חדשה"), the retry 52 px and the links 44 px,
sad Or in every card and in none of the accessibility trees. **It found one thing the tests could not:** the names in the grouped note were isolated with a bare
`<bdi>`, which takes the direction of its first letter, so "BTC 1D · אסטרטגיה 1" read left to right there and right to left in its row (fixed with `dir="rtl"`,
pinned by a test); and a lone "אחד." on a line (fixed with `text-pretty`).

**The reviews:** `design-critique` found nothing to change (five small notes, all left on purpose: the room above Or in the control panel, a name that breaks
across lines on a phone, the operator's retry being quiet beside "אסטרטגיה חדשה", Or's arch being white in dark as on every Or screen, and the verification
mail's happy face being close to the calm one at 96 px). `accessibility-review` found one small note, left as it is: the grouped note's one link is named "הבוטים שלי"
where a single bot's link names the bot; the sentence before it gives the context.

**Not measured, and said so:** a real screen reader (how it reads a name that begins in Latin letters inside a Hebrew sentence), a real high-contrast window,
and the mail in a real client (stage 7).

**Done in the clean-up (branch 13, 2026-11-22):** `SectionLoadError` and its test, which had no page left, were deleted with the old look.
