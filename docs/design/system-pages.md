# The system pages (stage 3, `feature/design-system-pages`)

The design of the pages the site shows when something is not where the person expected: the page that does not exist
(404), the page an admin without two-factor sees in place of the admin tools, the page for something the site did not
foresee, the loading screens, and the errors shown inside a page. It is built on the approved DNA (`docs/design.md`) and on
the rules the sign-in pages set (`docs/design/auth.md`); nothing here is in the code until stage 4.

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
