# The legal pages (stage 3, `feature/design-legal`)

The design of the pages that say what the law and the site's own rules ask of a person: the terms of use, the privacy
policy, the risk disclosure, the page that asks for a new acceptance, and the accessibility statement. It is built on the
approved DNA (`docs/design.md`) and on the rules the sign-in pages set (`docs/design/auth.md`). It was built in stage 4, branch 3
(`feature/web-design-legal`): see "What stage 4 built" at the end.

**One rule decides what is different here:** these pages are law, so the character (Or, אור) is not in them, and there is
no sticker, tilt or tape (the user, 2026-10-19; `docs/design.md`, "The serious zone"). They are still drawn in the site's own
colours, type and shapes. The small mark in the site header is the same on every page, these included (the user left it to
my judgment, 2026-10-19).

## Round 1: the layout of a document (decided 2026-10-19)

Five layouts of the terms page were shown in one private artifact
(https://claude.ai/artifact/8LjWmX4oRYi7mHoWt62ipN), all with the real text of the site (`apps/web/src/legal/terms.ts`,
whole), in both themes, on a desktop and on a phone:

1. **גליל**: one column in a card, a big numeral in the margin, a folded table of contents at the top.
2. **אינדקס**: a table of contents fixed beside the text that shows where the reader is; on a phone, a fixed bar.
3. **בקצרה**: six short points taken from sentences of the text, then sections that open on a click.
4. **מסמך**: numbered clauses and sub-clauses (1, 1.1, 1.2), lettered lists, the draft's blanks marked.
5. **שורות**: a ledger, the heading in a rail and the text beside it.

The user chose **אינדקס**, which was my pick, for three reasons: a reader of a long text comes to find a clause and the
index shows where they are (on a phone, one bar); every word stays visible, where layout 3 hides text behind a click and
every point of its summary would be one more text for the lawyer to approve; and one layout serves all the documents (13
and 9 sections, and the accessibility statement) with plain links and anchors, the follow-the-reader marking being an
addition and not a need. From the runner-up (4) the marking of a draft's blanks was taken. Layout 3's summary was not.

### The layout

- **The page:** the site's header and footer, then a head and a grid. The head is the title (Suez One, the display size), the
  date of the text ("נוסח מיום ..."), the draft notice, and the summary of the document.
- **The grid, from a 900px frame:** an index of 280px beside the text, fixed while the text scrolls (`position: sticky`, so
  the frame must not be a scroll container). Below 900px the index is a bar that stays at the top of the screen.
- **The index:** a number and the heading of each section; the section being read is marked in three ways (`aria-current`,
  bold, a surface tint and a green bar at the start), and the marking follows the reader (a scroll listener, an addition: the
  links work without it). On a phone the bar says "סעיף 5 מתוך 16" and the heading, opens to the same list and closes
  after a choice.
- **The text:** one card; a section is a number and a heading (Rubik 600, the section size, a green number), then its
  paragraphs and a bulleted list when it has one; a hairline between sections. Choosing a section in the index moves focus
  to its heading (it is focusable with `tabindex="-1"`), so a keyboard or a screen reader lands there.
- **Both themes:** every text of the three documents passes 4.5:1 in light and in dark (measured, 5.66:1 the lowest in light,
  7.36:1 in dark), and the page does not scroll sideways at 1360px or 375px.

### Decisions the user left to me (2026-10-19)

- **A long-reading line:** the documents use the body size (15px, type A) with a line of 1.7 (`--lh-read`) instead of the
  1.55 of the body token. A new non-colour token; it joins the type scale in `docs/design.md` when the pages are built.
- **The blanks of a draft** (`[...]`: the operator's name, the address, a limit of liability) are marked in butter, the only
  colour on these pages, until the text a lawyer approved replaces them. A line explains the mark, and it is shown only
  where the document has a blank. The draft notice above each document stays (`DRAFT_NOTICE`).
- **The header mark stays** on these pages, the same as on every page.

## Round 2: the three documents (approved 2026-10-19)

The terms, the privacy policy and the risk disclosure, each with its real text (`apps/web/src/legal/`), whole, in the
chosen layout (https://claude.ai/artifact/TKym1oYtZEziQZboo3TbHX, one tab each; a draft and a final state, both themes,
desktop and phone). The user approved each, on 2026-10-19.

- **The terms** (16 sections) and **the privacy policy** (13): the layout of round 1. The long lists of the policy stay
  lists with a space between the items, so no word of the text changes. A list keeps its markers, so a screen reader that
  drops list semantics for `list-style: none` still gets it (the open item of the lists in `docs/roadmap.md` does not touch
  these pages).
- **The risk disclosure** (9): the same layout, but its summary is the serious zone's note: a plain note with a 2px ink
  border on the surface and a warning icon, nothing else. The whole text stays visible. The box that is ticked before a bot
  starts is in the start-trading page, designed in the trading branch.

## Round 3: the acceptance page (`/legal/accept`, approved 2026-10-19)

https://claude.ai/artifact/2cbo5hVDAvxjwJbQxu5Cmw. Where a person lands after signing in with Google for the first time, or
when a document moved on. A form, so the card of the sign-in pages (`docs/design/auth.md`, rule 1) without the character.

- **The card:** the title, the lead, one box ("קראתי ואני מסכים/ה ל... וכן ל..., ואני בן/בת 18 או יותר", a link to each
  document in another tab) and the only orange button, "אישור והמשך". The box carries the documents still pending (both, or
  the one that moved).
- **A line under the box** names the date of each text being accepted ("נוסח תנאי השימוש מיום ..."): the consent is recorded
  per version, so the person sees which one.
- **Declining is a path:** "אם אתם לא מסכימים, אפשר להתנתק..." was a sentence with nowhere to go. It is now the note of
  rule 4 (a real consequence gets its own note), with a "התנתקות" text button inside it, and the link to the bots page.
- **The states:** both pending, one pending, ticked, not ticked (the message and the focus go to the box), sending
  (`aria-busy`, never `disabled`), the texts moved while reading (the tick stays), no connection, too many requests. The
  texts are the site's (`AcceptLegalPage.tsx`, `LegalCheckboxes.tsx`, `api/messages.ts`).
- **The signed-in header** is drawn with only what this page needs, a sign-out button; the full one (menu, account) is
  designed in the home branch (`docs/design/home.md`).

## Round 4: the accessibility statement (`/accessibility`, approved 2026-10-19)

The fourth document, a new page (iron rule A6), in the same layout: seven sections, the same draft notice, the blanks in
butter. Its text was drafted for this branch (`docs/design/accessibility-statement.md`, with the source of each claim) and is
**not legal advice**. It says the site aims at the Israeli standard 5568, level AA (WCAG 2.1 at least), and that no outside
audit has been done; what it did, what is known not to be accessible, and how to reach the accessibility coordinator.

- **Open in the text** (all in brackets, in butter): the coordinator's name, email, phone and address, the days to answer,
  the date, which screen readers were really tried (and when), and three notes to the lawyer (who is bound, which edition of
  the standard, whether to point to the Commission for Equal Rights of Persons with Disabilities). It cannot be filled
  before the operator's details (L11).
- **The contact form** had no topic "accessibility" (a closed list that is stored), so the text said to choose "אחר" and
  say so. The topic was added in stage 4, branch 6 (2026-11-18) and the statement now says to choose "נגישות" (a new version of
  the statement, `ACCESSIBILITY_VERSION` 2026-11-18).

## The rules these pages set

For the pages after them (the same way as `docs/design/auth.md`):

1. **No character, sticker, tilt or tape on a page of law**; colours, type and shapes are the site's. The small mark in the
   header is the same on every page.
2. **A document is an index beside the text** (a fixed bar on a phone), every word visible, one layout for all of them.
3. **A draft's blanks are marked in butter** (a `<mark>`, the brackets stay in the text, a line explains it) and the marking
   goes with the draft notice when the lawyer's text arrives.
4. **A long text is read at 15px with a line of 1.7** (`--lh-read`).
5. **A text claims only what it can back**: "aims at the standard", not "meets it", and what was not checked is a limit.
6. **A target is 44px**, an index link and the skip link included (a short word in a row of links is 44px high and as wide
   as the word, with a gap).

## The reviews that closed the branch (2026-10-19)

`design-critique` and `accessibility-review` on the five pages, measured in a real browser (1360, 375 and 320px; light and
dark; draft and final):

- **Held:** the text contrast of all four documents and the acceptance page (5.07:1 the lowest in light, 7.36:1 in dark, the
  edge of the box 3.84:1, of the sign-out button 3.36:1); no sideways scroll at 1360, 375 or 320px; one `h1` and no skipped
  heading level; one `header`, `main` and `footer`, and the index `nav` named once (the phone bar and the desktop index are
  never both visible); `aria-current` on the section being read; focus to the heading after a jump and to the box after a
  missing tick.
- **Fixed in the sketches:** the index links were 40px high (now 44, rule 6); the skip link was 43px (now 44; the one in the
  approved sign-in sketches is 43px as well, so `Layout`'s skip link is built at 44); on a short screen the fixed index was
  cut off at the bottom (it now scrolls inside itself and keeps the section being read in view).
- **Not done, on purpose:** a bold label at the start of a bullet ("מקלדת:") would be easier to scan, but it is a rule for
  the renderer over approved text; left to the build if the user wants it. Not measured: a real screen reader and an outside
  audit (the statement says so).

## What this branch leaves for later

- **Stage 4:** the document page with its index (the follow-the-reader marking an addition to plain links; smooth scrolling
  only when motion is not reduced), the route `/accessibility` and its footer link, `accessibility.ts` pinned by a test, the
  butter marking while `DRAFT_NOTICE` is not null, the acceptance page's date line (from `CURRENT_LEGAL_VERSIONS`) and its
  decline note with the existing sign-out (S9), `--lh-read` in `@theme`, a print stylesheet for the documents (the artifact
  cannot open a print dialog), the skip link at 44px.
- **The operator and the lawyer:** the details of L11, the review of the four texts, the accessibility coordinator, a
  screen-reader test and an outside audit before launch.
- **Other branches:** the signed-in header and the footer (home, done: `docs/design/home.md`), the box of the risk disclosure on starting a bot (trading).

## What stage 4 built (branch 3, `feature/web-design-legal`, 2026-11-15)

The four documents, the acceptance page and the route of the statement, in the new look. Nothing else changed: no API, no stored field, no cookie, no
third-party host, and not one word of the three approved texts (their fingerprints still pass).

| Part                   | Where                                                         | What                                                                                                                                         |
| ---------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| The page of a document | `dna/document/`                                               | The head, the index (a column from 900 px, a bar below it), the text card, the butter blanks, the stylesheet (heading margins, glide, print) |
| The blanks of a draft  | `lib/draftBlanks.ts`                                          | Cuts a text into plain parts and `[...]` blanks; the brackets stay in the words                                                              |
| The date of a version  | `lib/versionDate.ts`                                          | "10 באוקטובר 2026", read as UTC so no time zone moves the day                                                                                |
| The three documents    | `pages/legal/LegalDocumentPage.tsx`                           | One `DocumentPage` over `legal/documents.ts`; the risk disclosure's summary is the serious zone's note                                       |
| The statement          | `legal/accessibility.ts`, `pages/legal/AccessibilityPage.tsx` | The text as data, pinned to a date by a fingerprint; `/accessibility` (`ACCESSIBILITY_PATH`), linked from both feet                          |
| The acceptance page    | `dna/shell/CardPage.tsx`, `pages/legal/AcceptLegalPage.tsx`   | The sign-in card without Or; the date of each text, one orange button, the note for whoever does not agree (`DeclineNote.tsx`)               |

### Decisions of mine, for the user to look at

- **The statement's sentence about tests changed.** The approved draft said "we run an automatic accessibility check (axe) on every change". Nothing in the repo
  runs axe (it is not installed) and it did not run in this branch's walk (the pane refused to load a script from another host, and the wall was not worked around),
  so the claim could not be backed. It now says what the code does check: colour pairs and lists are pinned by tests, and contrast and keyboard are checked by hand.
  A test keeps the text from naming a tool that is not installed. `docs/compliance.md`, A5, still says "every browser walk also runs axe": it did not in this one.
- **The header of an account with something to accept is the full one**, not only a sign-out as the sketch of round 3 drew it: such an account may still see and
  stop its bots and manage its account (`docs/legal.md`), and those two links are the way there.
- **The index is one list in one `nav`**, with a bar button that shows only below 900 px, so a screen reader meets the index once; the open list on a phone closes after a
  choice, on Escape (focus back to the bar) and when focus moves out of it.
- **The old look's scroll padding is off on a document.** The browser walk found it added to the heading's margin, so a chosen section landed 72 px lower than meant.
- **The old layout's skip link is 46 px high when it shows** (it was 38), like the new shell's: rule 6 above.
- **The accessibility topic of the contact form** was added in branch 6 (help and contact), as the user decided (2026-11-18); the statement says "choose נגישות" since then.

### What walking it in a browser found

- **Walked**, both themes, at 1280, 390 and 320 px: the terms, the privacy policy, the risk disclosure and the statement. 0 contrast failures (the lowest 5.66:1 in light,
  7.36:1 in dark; the butter blanks included), every target 44 px or more, no sideways scroll, one `h1`, one bar, one `main`, one foot, the index named once, the
  card 680 px beside a 280 px index (358 and 288 px on a phone), the line 25.5 px on 15 px, the fonts loaded. A choice in the index puts focus on the heading, marks it, closes the bar,
  and lands the heading 89 px from the top on a desktop and 130 px on a phone, clear of the bars.
- **Found and fixed:** the scroll padding above; the unbacked claim of axe; the focus ring of the index links would have been cut off by the scrolling column (it has
  8 px of room now); the open list on a phone stayed over the text when Tab left it (it closes now).
- **Left, with a reason:** the open list does not close on a click elsewhere on the page (a close on blur breaks a mouse press in Safari, where a button does not take
  focus); the bar assumes the site's bar is 65 px high, so it would sit under it for a moment when that bar grows (a failed sign-out, the open menu).

### Not measured here, for a person to look at

The Browser pane does not draw frames while it is in the background, so **no screenshot was taken, the index does not follow the reader there (an observer sends nothing),
a glide does not move and a transition does not finish** (the contrast was measured with transitions off). Not verified: **axe** (refused, above), the follow-the-reader
marking and the glide in a real browser (the first is unit-tested with a fake observer), the focus ring on screen, Windows' forced-colours mode, a real screen reader
(NVDA, VoiceOver; how `<mark>` is read), a phone, the printed page, and **the acceptance page in a browser** (it needs a signed-in account, which needs the database;
it is covered by tests). To look: `pnpm dev`, then `/legal/terms`, `/legal/risk` and `/accessibility`, and press Ctrl+P on one of them.
