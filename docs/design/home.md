# The home page (stage 3, `feature/design-home`)

The design of the page at `/`: what a visitor sees, what a signed-in person sees, and the signed-in header with its phone
menu. It is built on the approved DNA (`docs/design.md`) and on the rules of the sign-in, legal and system pages
(`docs/design/auth.md`, `legal.md`, `system-pages.md`). It was built in stage 4, branch 5 (`feature/web-design-home`): see "What stage 4 built" at the end.

## Round 1: the layout of the visitor's page (decided 2026-10-22)

Five layouts of the visitor's page were shown in one private artifact (https://claude.ai/artifact/LRzyZFMU46xwY9VjkHEGjj),
all with the site's real texts (`home/content.ts`, `notice.ts`, the risk disclosure's summary), in both themes, full width and
on a phone:

1. **שער**: one card with the character peeking over it, the risk in a straight box right under the card, the rest in clean cards.
2. **פוסטר**: a big sky block, the sentence as the headline, the character whole on a sticker at the far end, the risk inside the block.
3. **שולחן**: a collage, the sentence on a taped note, the steps on tilted cards, the risk and the facts straight.
4. **מלווה**: two columns, a card that stays in view with the name, the sentence, the buttons and the risk.
5. **מסך אחד**: everything a visitor must see on one screen, the other three subjects open on request, no character in the body.

The user left the choice to me ("I trust you with the choices"). **שער** was chosen, with the three taped step cards of
**שולחן**, for three reasons: it is the same family as the nine pages already approved (one card, one orange button, the
character peeking over it), so the site looks drawn by one hand; the risk sits under the way in and the character is on the
other side of the title, the sentence and the buttons, so the two are never one group; and it is the simplest to build and keep
accessible (no sticky card, no accordion, no tilt on anything that speaks of money or loss) and keeps the page's title as the
site's name, so no text changes.

What was taken from the others: only the three step cards of **שולחן**, tilted at most 1.2 degrees and taped, straightening
when the pointer is over them or focus is inside (the one place where the DNA allows a sticker on this page: marketing and
onboarding). The four facts and the risk stay straight, because they speak of money and loss (`docs/design.md`, rule 1).
Not taken: the sentence as the page's title (2, 3: a change to the `h1`), the whole character (2: the rule "it only peeks" was
set for the sign-in cards), a card that stays in place (4: about one screen of scrolling because the second column is short, and
it is the same as 1 on a phone) and the facts behind a click (5: whoever does not open them does not read "no advice" and "no
promise of a result").

**Replaced on 2026-12-10 (the owner):** the gate card itself is gone; the visitor's page is the opening described at the end of this file ("The opening of 2026-12-10"), which keeps this round's step cards, straight facts and help, and takes Or from the gate to the help card.

**Changed on 2026-12-10 (the owner):** the risk box under the card was taken off the visitor's page (the component and its heading are gone;
the page has three sections). The risk is still told in the facts ("trading carries a risk of loss", a past result says nothing about a
future one), in the footer's link to the disclosure and in the document a person accepts when registering. A test pins that the box is gone
and that the facts still say it.

Found while measuring the five layouts (all fixed in the sketch, to build in stage 4):

- A link inside the risk note and the footer's short links were under 44 px: the risk link is `min-height: 44px`, the footer's
  links `min-width: 44px`. The footer is shared, so every page has it.
- The word "בתת-החשבון" broke at its hyphen in the large headline: keep it whole (`white-space: nowrap` on a span).
- Tape strips are placed with physical offsets (`left`), not `inset-inline-start`: a translation to centre a strip is not mirrored
  in right-to-left.

## The signed-in home (decided 2026-10-22)

The user was torn between a greeting and "several dashboards and data about the account" and left the decision to me. **A
control panel**, built only from the data that exists today:

- _What needs attention_: documents waiting to be accepted, a strategy an admin switched off, a bot that lost its link to the
  sub-account, a strategy that came back (the bot stays off until its owner turns it on).
- _My bots_: the strategy's name, its symbol and timeframe, the exchange and the sub-account's label, and a state that is an icon
  and a word (never colour alone): running, not running, needs attention.
- _Mini statistics_ (the user, 2026-10-22, "cards of mini statistics about the bots"): one row of small clean cards between the
  notes and the list, counts of the person's own bots from their real state: how many bots, how many running, how many not,
  how many need attention (that card gets the red border and the warning icon only when its count is above zero). A person with
  no bots sees the empty state instead of four zeros.
- _No shortcut buttons_ (the user, 2026-10-22, "they are in the navigation bar"): the strategies and the bots are the header's
  two links, so the page repeats neither. The only buttons are the one that accepts documents (the header has no place for it;
  it sits inside the documents note) and the first-step button of a person with no bots yet.

There is no card of the account's details on this page (the user, 2026-10-22, "take it off"): the address, two-factor and the
documents belong to the account page, "the address is verified" is always true here (an unverified person is sent to verify),
and a document waiting is already a note above the bots. The "data about the account" the user meant is most likely the money
data of rule 1.

Rules decided with it:

1. **No numbers about money yet.** Balance, results and trades need a real exchange connection and the worker (stage 5); "0" in a
   results card of a site that does not trade yet would mislead (H1). Their cards are designed in `feature/design-data-pages`
   (done: three cards in a row of their own under the counters, `docs/design/data-pages.md`) and appear only when there is real data.
2. **No switch on the home page.** Turning a bot off leaves an open position unmanaged, so the bot's own page says so first
   (`MyBotsPage`); the home page links to the bot, it does not repeat the act without its note.
3. **A page of bots is a page of money:** clean straight cards, no sticker and no character in its body; the character stays as
   the small mark in the header.
4. **A count of the person's own bots is not a result**: "2 of 3 bots are running" is allowed; any figure of gain or loss waits for
   rule 1.
5. **Loading and failing** use the system pages' pieces (`system-pages.md`): the icon and the word, and the card with the words
   chosen by the error's code, a retry only where it can succeed.

## Round 2: the control panel and the header (decided 2026-10-22)

The visitor's page as decided in round 1, the control panel in five layouts and the signed-in header in every state are in one
private artifact (https://claude.ai/artifact/SgVx8Zk8JiSLiT6BfGPqDx; the panel in five states: bots running and one off, no bots
yet, problems, documents waiting, a strategy that came back). Sample names, accounts and the address are for the drawing only.

The five layouts: **רשימה** (the bots as rows of one card), **כרטיסים** (a card for each bot), **שתי עמודות** (the bots, and the
statistics as a column beside them), **לפי מצב** (grouped: what needs attention first) and **הצעד הבא** (one big card that says
what to do next). The user chose **רשימה**, my pick ("I go with your recommendation"), for three reasons: it is the most compact
and the one that scales (a row of the same shape per bot, so a person with twenty bots and one with a single bot read the same
page); it is the same page on a phone (no side column and no grid to reflow: the rows stack and the statistics become two by two);
and the place of the money cards is clear and moves nothing (the row of statistics between the notes and the list). Not chosen:
the cards repeat four lines per bot and are long with many; two columns works but leaves the side with only the statistics; the
groups are nearly empty with one to three bots and a bot moves on the screen when its state changes; the next-step card is poor for
a person whose everything is ordinary.

### The control panel (the chosen layout)

Top to bottom: the site's notice; the greeting "שלום, <name>" (the page's title, Suez One; the tab's title stays the site's name,
so a name never stays in the history of a shared device, S9) and under it "N of M bots are running" (mine); the notes; the
mini statistics; the bots. The states:

- _Bots running and one off_: no note; statistics 3 / 2 / 1 / 0.
- _No bots yet_: **replaced on 2026-12-11** by the empty home of "The empty home and the lower foot" below (the button now reads
  "התחברות לאסטרטגיה" and stands by the greeting; the money and the table are drawn empty).
- _Problems_: a note for each case in the words of `MyBotsPage` (the strategy an admin switched off, with its bot's name; the lost
  link to the sub-account), red border and a warning icon; in the list the bot's pill says "האסטרטגיה הושבתה" or "אין קישוריות".
- _Documents waiting_: the site's note (`HOME_PENDING_NOTICE`) with the orange button "לאישור המסמכים" inside it; the bots stay.
- _A strategy came back_: the site's note that its bots stay off until their owners turn them on.

A row: the strategy's name (`h3`), "ETHUSDT · 4h · Binance · <the sub-account's label>" (the pair and the timeframe left to right,
isolated), a state pill (an icon and a word: פעיל, לא פעיל, or the problem words) and the link "ניהול" whose accessible name is
"ניהול הבוט <name>" (the visible word is inside it). The statistics: "בוטים", "פעילים", "לא פעילים", "דורשים טיפול" (the numbers in
Rubik 600, tabular; Suez One is for large headings only, `docs/design.md`).

What was written by this design (a proposal; the rest is the site's words): "N of M bots are running", the four statistics'
labels, and the group titles of the layouts that were not chosen.

### The signed-in header

One bar for a regular user and an admin, drawn in seven states (artifact tab "הסרגל העליון"): the mark of Or (44 px) and the
site's name; the links "אסטרטגיות" and "בוטים" (an admin: and "משתמשים", "הסכמות", "פניות", "יומן אבטחה"); the person's name, which
is the way to the account (a user icon and the name, accessible name "החשבון של <name>"); "התנתקות"; the theme button; and, where
the links do not fit, the menu button.

- The links sit in the bar from 720 px wide (an admin's six from 1040 px); below that they are in the menu. Every target is at
  least 44 px, so the bar is wider than the one in the code today. The name leaves the bar below 720 px and is "החשבון שלי" in the
  menu.
- "התנתקות" sits in the bar from the width where the links do, and below it is the last row of the menu, after a line (changed on
  2026-12-10, the owner; the decision of the sign-in branch had kept it in the bar at every width). It is one act with two buttons, so
  a press on either holds both (`aria-disabled`, never `disabled`). A sign-out that failed leaves the menu open and is an alert under the bar,
  never shown as done (S9).
- The current page is a dark pill with `aria-current="page"` (a hover is the light fill, so the two never look alike); in the menu
  it is the light fill and a heavier weight.
- The menu: rows of 48 px, a line before the admin links, before the account row and before the sign-out. Escape, and a tap outside the bar, close it
  and the focus goes back to its button; any navigation closes it (as in the code).
- Under 440 px the site's name is hidden from the eye (the link keeps its accessible name) and Or's mark stays, so the theme
  button and the menu button fit at 375 px and at 320 px (the sign-out is in the menu there); under 360 px the same holds for the visitor's header.

### The rules these pages set

The five of the section above, and:

6. **The page repeats nothing the header has** (the user, "they are in the navigation bar"): a button only where the header has no
   place for it (accepting documents) or a person has no other first step (no bots yet).
7. **A control repeated on every row** names its row ("ניהול הבוט <name>"), with the visible word inside the name.
8. **A state is an icon and a word**, and a count of something that needs attention gets its red border only above zero.
9. **The number in a statistics card is Rubik**, tabular and left to right; Suez One stays for large headings.

### The reviews that closed the branch (2026-10-22)

`design-critique` and `accessibility-review` on the pages, measured in a real browser in every tab and state (108 checks: both
themes, full width and a phone) and again at 640 px (200% zoom of 1280), 375 px and 320 px:

- **Held:** no sideways scroll at 320, 375, 640 and full width; every target at least 44 px; text contrast 5.07:1 at the lowest (the
  orange button's label in light) and 7.36:1 in dark; one `h1`, no heading level skipped; one `header`, `main` and `footer`; the two
  `nav` of the header are never exposed together (one is hidden at each width); every icon `aria-hidden` next to words; no
  `disabled` attribute; a state is never colour alone; the menu opens by keyboard, Escape and a tap outside close it, focus returns.
- **Fixed in the sketches:** the phone header did not fit at 390 px (the name now leaves under 440 px); the footer's short links
  and the risk link were under 44 px; the statistics' numbers used Suez One against the DNA's rule 3; a hover and the current page
  looked the same in the bar; the empty state said "the account is ready" twice.
- **Left on purpose:** on a phone of 667 px or less the visitor's "הרשמה" button sits at the fold (633 px from the top at 375 px:
  the notice, which goes when the site really trades, and Or's larger peek take the room); the visitor's tilted step cards stay
  tilted under reduced motion (a static angle is not motion; only their straightening stops).
- **Open for the user:** Or's idle sway, which loops for ever on every page where it peeks over a card (WCAG 2.2.2), same as in
  `system-pages.md`; recommended: a finite sway (one or two swings, then rest), decided with the pages of stage 4. Not measured: a
  real screen reader, Windows high-contrast mode, and an outside audit.

## What this branch leaves for later

- **Stage 4:** the visitor's page and the control panel as components (the page asks for its data and holds none of the markup of
  its pieces; the plan opens with the folder tree, `CLAUDE.md`): the greeting, the notes, the statistics from the state of each
  bot, the rows, the empty state, the documents note with its button; the header's states as one component with its menu;
  `aria-current`; the footer's 44 px links, the risk link, the unbroken "בתת-החשבון", the tape strips with physical offsets.
- **Tests (stage 4):** every state of the panel; the counts follow the bots' state; no button but the two; no `disabled`; the
  header at its widths and the menu by keyboard; a failed sign-out is an alert; a greeting by name never reaches the tab's title.
- **Other branches:** `design-help-contact` (done: `docs/design/help-contact.md`, with the rule for the lists, `role="list"`, for the whole site); `design-data-pages` (done, 2026-11-02: the money
  row of three cards that joins the counters, the row link "פרטים" to the bot's own page in place of "ניהול", the mode in a row, and the sign of a waiting proposal on the "בוטים" link; `docs/design/data-pages.md`).

## What stage 4 built (branch 5, `feature/web-design-home`, 2026-11-17)

The visitor's page and the control panel, in code, on the DNA. The plan was approved by the user on 2026-11-17; no QA agent (UI only).
The header and the footer are the ones branch 2 built, and the signed-in header is not touched.

**Where it lives**

| Piece                 | File                                    | What it is                                                                                                                                                                                                                                  |
| --------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which page            | `pages/home/HomePage.tsx`               | The check of who is signed in (the loading screen of the system pages), the visitor's page, the way to verify, or the control panel. It only chooses.                                                                                       |
| The visitor's page    | `pages/home/visitor/`                   | `VisitorHome` (the notice while its switch is on, the gate, the steps, the facts, the help), `GateCard`, `StepStickers`, `FactCards`, `HelpSection`.                                                                                        |
| The gate              | `dna/shell/SignInCard.tsx`, prop `size` | `form` (the sign-in pages, unchanged) or `gate`: 640 px wide and the heading in display size, moved together so they cannot be set apart. A test pins the default.                                                                          |
| The control panel     | `pages/home/panel/`                     | `ControlPanel` (the page), `useControlPanel` (the one request), `panelCounts`, `PanelNotes`, `PanelStats`, `BotsSection`, `BotList`, `PanelBotRow`, `BotStatePill`, `EmptyBots`.                                                            |
| What a bot is         | `lib/bots/botState.ts`, `botWords.ts`   | `botStateOf` names exactly one of five states (running, off, strategy off, no link, disabled); the words and the three sentences the bots page and the panel both say. The bots page uses them too, so the two cannot disagree about a bot. |
| The panel's own words | `home/panelContent.ts`                  | The greeting, the heading of the section, the labels of the four counts, the empty state. The notice and the pending-documents note stay in `home/content.ts`.                                                                              |

_Since 2026-12-10 the visitor's page is the opening described at the end of this file: `GateCard` and the `gate` size of `SignInCard` are deleted, and `pages/home/visitor/` also holds `HeroTitle`, `HomeFaq`, `FaqItem`, `faqItems.ts`, `bar/` and `board/`._

**What I decided, for the user to know**

1. **One stable section for the bots, with its heading in every state.** Loading, failed, empty and full all show the same `h2` "הבוטים
   שלי" with what each state shows inside it. In the sketch the empty card replaced the whole section, heading included; then a retry that
   finds no bots would have unmounted the heading focus had just moved to, and focus would have fallen to the top of the document (A3).
   Found by the advisor before any code existed; checked live in the browser: focus is on the same heading node after such a retry.
2. **What comes from the bots waits for them.** The line "N מתוך M", the notes about bots and the statistics are not shown while the bots
   load or when they could not be loaded: never "0 of 0" and never "no problems". The note about documents does not depend on them, so it
   shows at once. A failed load is worded by its code, with a retry only where a retry can succeed, and never with the server's text (S4).
3. **A bot the system disabled counts as "needs attention"** and says "מושבת", as on the bots page. The design had two kinds of
   trouble (a strategy switched off, a lost link); every bot is in exactly one of three counts, and a table over every combination of the
   owner's status, the strategy, the link and the reason it was paused pins that the total is their sum and that a bot reads "פעיל" only
   when its owner, its strategy and its link are all on. The reason a disabled bot gives is a server's text and stays on the bots page.
4. **Documents waiting and no bots: only the documents' button.** The strategies are closed until the documents are accepted, so "לאסטרטגיות"
   would lead to a shut door, and a second orange button would confuse. "ניהול" leads to `/bots`: the bot's own page does not exist yet
   (`data-pages.md`).
5. **The step cards are the DNA's `Sticker`**: white paper in both themes (the DNA rule: a sticker's fill never follows the theme),
   leaning at most 1.2 degrees, alternating, with a sky tape. The sketch gave each card its own angle and used the theme's surface in
   dark. The facts and the risk stay straight (rule 1).
6. **(The visitor's page no longer has this note, the owner's decision of 2026-12-10; the rule stands wherever a note of the risk is
   shown, as on the strategies' pages.)** **The risk is the DNA's serious note** (`SeriousNote`) inside a region of its own; its link is 44 px. "בתת-החשבון" never breaks at its
   hyphen: the span is made in the component, because `content.ts` stays plain text.
7. **The "בוטים" statistic had no icon** in branch 5: the sketch drew Tabler's robot, which was not among the DNA's icons. Branch 6 added it
   (the user said yes to the download, 2026-11-18: `robot.svg` in `dna/icons/tabler/`, with its SHA-256 in `SOURCE.md`, and `RobotIcon`). The numbers use the title size (1.62 rem), a token,
   not the sketch's 1.85 rem.
8. **The tab says the site's name, not the greeting** (S9), as in the design.

**The browser walk** (the Browser pane; the pages were reached through a temporary harness that is not in the branch): the visitor's
page and the panel in every state (mixed, problems, a strategy back, disabled, 12 bots with long names, empty, loading, failed, failed
then empty, documents waiting), at 1280, 390 and 320 px, light and dark. **Dark is the `.dark` class on `html` (from the stored theme),
not the system setting**: the first "dark" cells were light and were redone. Held: 0 contrast failures (the lowest 5.07:1 in light,
7.36:1 in dark, 7.51:1 on the page that could not load), 0 targets under 44 px, no sideways scroll, one `h1`, one `main`, `header` and
`footer`, every list with `role="list"`, no focusable element inside `aria-hidden`, no `disabled`, one orange button in every state, and
a 24 px gap between the greeting and the statistics whether or not the region of notes has anything in it. The walk found two things
that the tests could not, both fixed and pinned: the state pill filled the row on a phone (a grid item is stretched across its
column), and the quiet link of a note sat in the middle of it (the base class of a text action centres itself in a flex column).

**The reviews**

- `accessibility-review` found four things, two fixed in the branch: the notes that come from the bots arrive after the page has
  loaded, above the place a screen reader may have read past, and were silent - they are now said by one polite region that is on the
  page from the first render (the empty region takes back the gap with a negative margin, measured); and the refresh that a long load
  offers moved focus to the heading although its button stays - only the retry of an error does that now. Left on purpose: no "loaded"
  announcement when the list arrives (the same on every loading state of the site; one decision for all), and two links of one name
  to one place when a bot has a note (they name the same act).
- **The user answered all three on 2026-11-22** (`feature/web-design-closing-decisions`): (1) in dark the three step stickers take a softer paper,
  `#D6DBCF`, from a token of their own (`sticker-paper`; white in light, and Or's arch stays white): the fixed ink on it is 11.1:1, and against the
  page it is 12.6:1 where the white was 17.7:1; (2) the row of a bot stays across the whole 1024 px, as drawn; (3) from two bots whose strategy was
  switched off the panel says it once - "5 בוטים הופסקו, כי האסטרטגיה שלהם הושבתה על ידי מנהל ואינה שולחת יותר אותות קנייה ומכירה: A, B, C ועוד 2
  בוטים." - with one link to the bots page (`pages/home/panel/offStrategies.ts`; a strategy is named once, up to three names, a single bot keeps its
  own note). The question as it was put:
- `design-critique` left three decisions to the user, not changed: in dark the three white step stickers are the brightest blocks on the
  visitor's page and out-shine the risk and the register button (the DNA's sticker rule; a change belongs to the DNA); a bot's row is
  spread over the whole 1024 px on a wide screen, as drawn; and with many bots switched off each gets a full note of its own.
- `/code-review` (high effort) found seven things, all small: five fixed (the negative margin of the empty region of notes was coupled to
  the gap of the column in another file - both are named in `panelLayout.ts` and a test fails when their steps differ; the three notes with
  a quiet link are one `NoteWithLink`; the section heading class is shared by the two halves of the page; the link text of a note is not the
  section's heading; `Stat` has its comment), two left: splitting the visitor's page and the panel into chunks (one more loading state for a
  small saving), and the two notes a bot with both problems raises (the bots page does the same). `/security-review` found nothing: no
  `innerHTML`, no URL built from data, no server text on the page, the tab never says the name, nothing stored, no new host or request.
- **Not measured, and said so:** axe (not installed), the motion (the stickers' straightening), the focus ring on screen, forced
  colours, a real screen reader (how the region of notes and the pill are read), a phone, and a production build.

**Rule 9 for the pages after them:** a page whose body changes with its state keeps, in every state, the heading that a retry moves focus
to; and a refresh whose button stays does not move focus.

## The opening of 2026-12-10 (`feature/web-visitor-home`)

The owner asked for the visitor's page to take inspiration from another trading site's home page: a bar at the top with the sections and the
way in, one big heading, a picture of how a signal travels, an explanation, questions and answers. Five versions and a sixth (a mix of
two) were drawn on a design canvas (https://claude.ai/artifact/9Lqx67gsp3jESEsgG2iMG3), and the owner chose **version 1 with the opening
of the reference** (page 7 of that canvas): the shape of round 1 below the opening, the reference's floating bar, big heading and board of
the signal above it. The owner decided three things on the way: **no buttons in the opening** (the bar carries the way in), **the board
must be drawn on a phone too, as square tiles in one row**, and the big heading's size, which is a new token.

### What the page is, top to bottom

1. **The bar** (`bar/VisitorBar.tsx`): a card that floats and stays at the top (`sticky`), 64 px high with 14 px above it: Or's mark and
   the name (the name leaves the eye under 440 px), the three sections as links from **880 px** (below it a menu button, the same
   disclosure as the signed-in header's: `useMenuDisclosure`, which gained `close`), "התחברות" (a word of the bar), the orange "הרשמה"
   (44 px: `buttonClassName('primary', …, 'compact')`), and the theme button, which moves into the menu as a row **under 360 px**
   (at 320 px the mark, the two ways in and the menu button fill 268 of the 278 px the bar has). **The bar's "הרשמה" is the page's one
   filled button** (rule 9 of `docs/design.md`): the opening has none, so there is no second orange. The other pages of a visitor keep
   the usual bar (`PageShell` takes the bar as a prop and falls back to `SiteHeader`).
2. **The opening** (`HeroTitle.tsx`): the site's name as the one `h1`, in the big size - **46 px, and 88 px from 720 px** (two tokens,
   `--text-hero-sm` and `--text-hero`, never a `clamp()`; a test pins both) - and the one sentence under it, with "בתת-החשבון" kept
   whole. No card and no button. Only this heading uses the two sizes.
3. **The board of the signal** (`board/`): the strategy sends a signal, the site passes it to every bot connected to the strategy, each to
   a sub-account of its own, and a bot in manual mode gets a proposal to approve instead of an order. Drawn twice from pixel positions
   (`boardLayout.ts`), one name for each (`role="img"`, so the name carries every word): **wide from 1024 px, 960 px wide** (the page's
   column is 992 there) and **tall below it, 288 px wide** (what a 320 px screen leaves), four square tiles in one row. It is made of the
   site's own shapes: no logo of another company, and not Or. The strategy is named "TradingView" in words (the alert comes from it, and
   the terms and the strategy pages already say so). The exchange tag comes from `SUPPORTED_EXCHANGES` in `@app/shared`, the list the start
   path reads, so the picture never names an exchange the product does not offer; a test pins that the unsupported ones are absent. The
   words of the bots are "הבוט שלכם", "בוט אחר", "בוט אחר" and "בוט במסחר ידני" (the site's own word for the mode, `MODE_WORDS`): "אחר",
   and not "של משתמש אחר", because the picture shows the fan-out and does not claim who uses the site (H2).
4. **How it works**: the three taped step cards of round 1, unchanged.
5. **What to know**: the four facts, open and straight, unchanged (never behind a click: round 1 rejected version 5 for that).
6. **Questions and answers** (`HomeFaq.tsx`): six of the help page's own questions, picked by id (`HOME_FAQ_IDS`), so the words cannot drift:
   what the site does, how to connect a bot, which permission, the mail that did not come, the forgotten password and the data. Each is
   a button in a heading with `aria-expanded` and `aria-controls`, the answer a `region` that is `hidden` while shut; the first is open and
   each opens on its own. **No question that speaks of money, risk or stopping is in the list** (they are the four facts, open, and the
   serious answers stay on the help page where nothing is behind a click). An answer keeps only the links a visitor can open
   (`faqItems.ts`): "איפוס סיסמה" and the privacy policy, not the strategies and the account that are behind the sign-in.
7. **The help card** (`HelpSection.tsx`): the card of the help page's end, with **Or peeking over it - the only place the character is on
   this page**, a sentence and two quiet links.

### The rules this opening sets

34. **The big heading is the visitor's home page's and nothing else's**: two sizes, 46 px and 88 px from 720 px, in Suez One, as tokens.
35. **A page with a floating bar keeps 104 px above whatever is scrolled to** (`html:has([data-visitor-bar])`, `globals.css`): a link of the
    bar, a Tab and the skip link all land with the element 24 px under the bar's lower edge (80 px), never under it (WCAG 2.4.11). A link
    to a section is a real `#` link that also scrolls the heading and puts the focus on it (`jumpToSection`; a click with a modifier key
    keeps the browser's own meaning), and shuts the menu, which a jump on the same page would not.

### What was not taken from the reference, and why

A price and a trial (no billing and no refund policy: H4, H5), the ratings and the logo of a review site and the testimonials (H2: no
invented or unsourced review, no user count), the founder's block (real business details, L11, are the owner's), the trend radar, the
AI agent, the strategy lab and the stocks (products the site does not have: H1), the other exchanges' logos (a trademark: C3, and only
one exchange is wired up), and the claims that cannot be backed ("no security incident to date", "beats the market": H1).

### The walk and the reviews (2026-12-10)

Measured in the Browser pane against the running dev server (a visitor, so the 401 of the "who am I" request is the page's normal state):
at 1024 px (the viewport is wider than the pane, so the page was shown with `zoom` on `body` to see all of it), 375 px and 320 px, in light
and dark. **Held:** no sideways scroll at 1024, 375 and 320; the bar's targets 44 px and its items inside the card at 320 (13 and 12 px of
air); a jump from the bar and from the menu lands the heading 104 px down with the focus on it and the menu shut; the Tab order is skip
link, the mark, the three sections, sign-in, registration, theme, then the first question; the focus ring is 2.4 px on all of them; Enter
opens a question and its region says which button names it; the contrast of **every** visible text (63 text nodes, computed from the
styles) is **5.07:1 at the lowest in light** (the orange button's label) and **7.36:1 in dark**; the wires are the `ink` token in both themes.
**The walk found three things the tests could not, all fixed and pinned:** the tall board was 340 px and overflowed a 320 px screen by
52 px (it is 288 now, and `boardLayout.test.ts` holds both widths to their columns); the theme switch left the bar at 400 px though it
fits from 360; and a jump stopped 184 px down because the page already keeps 72 px (the headings' own margin was added to it; the page
now keeps 104 px while the bar is there).

`accessibility-review` and `design-critique` (done as the checklists say, against this file and `docs/design.md`): no critical or major
finding open. **Minor and left on purpose:** (1) between 720 and 1023 px the tall board (288 px) sits small in the middle of a wide
screen - a third, medium drawing is possible later; (2) the lead sentence is small (18 px) beside an 88 px heading, as in the reference;
(3) "תת-חשבון משלו" is said three times on the wide board, on purpose: it is the picture's point; (4) `aria-controls` of the menu button
names an element that exists only while the menu is open, as in the signed-in header. **Not measured, and said so:** axe (not installed,
and a script from another host is refused in the pane: A1 and A5), a real screen reader (how the board's one long name is read), forced
colours, a real phone, and a production build.

## The signed-in home and the foot of 2026-12-10 (`feature/web-home-dashboard`)

The owner asked to sharpen the signed-in home and showed a screenshot of the page as it was and three of another trading platform's dashboard
(a total net worth, a pie of the funds by asset, a table of the funds by asset, a table of the spot assets of each bot with the exchange's logo
and the state, a pie of the funds by exchange, a switch for dust and a refresh button). Five versions were drawn on a design canvas
(https://claude.ai/artifact/UNLJ5XsmhRNZg7nbWQupxh, with the page of the foot as page 6): **1** the board of the reference (cards of the sums, a
ring, a card of the state, a table), **2** one band for each network and a table with a row of totals, **3** the bots with a column of money
beside them, **4** a card for each bot, **5** one big number. The owner chose **version 1**, and by comments on the canvas decided what the
page does not show: **nothing that is not real money** ("כל מה שקשור למסחר לא עם כסף אמיתי - כרגע לא יופיע באתר"), so no network tag and no
play-market block; **a button in the bar that hides the amounts of money** and leaves the percentages; the name of the first card; and **the foot,
version 4**, which also has a light form.

### What the page is, top to bottom

1. The site's notice, the greeting (the page's `h1`) and "N מתוך M הבוטים פעילים" - counted over the bots on the real exchange.
2. The notes (what a bot needs, what waits for a decision): about **every** bot, the play market's too - nothing that is wrong is hidden.
3. **"הכסף בבוטים"** (`HomeMoneySection`; `h2`), for a person with a bot on the real exchange and accepted documents:
   - **four cards** (`MoneyCards`): the balance, named `יתרה בבוט "<name>"` with one bot and `יתרה ב־N בוטים` with several; the cost of what the bots
     hold and have not sold; the closed result; the trades. The balance, the result and the trades are the totals the server computed, with every
     qualifier they had (the unconfirmed order and its notice, what was sold beyond what was recorded, fees left out, orders left out, bots not read,
     the oldest reading); the cost of the positions is the one sum the page makes (`addDecimals`, exact, per coin: a coin is never added to another)
     and carries "the cost includes fees; the value of the coin today is not shown" (H1: the site reads no live price);
   - beside each other, **the balance by bot** (a ring and a legend of each bot, its balance and its share in percent) and **the state of the bots**
     (one card of four tiles instead of the row of four cards; the one that needs attention keeps its red edge and its warning above zero).
4. **"הבוטים שלי"**: a **table** from 720 px (the bot as the row header, its state, balance, what it holds, its closed result, its trades and the way
   to the bot) and **cards** below it - the same facts; one of the two is on the screen and the other is not in the page. The figures wait for their
   numbers, which are asked for apart: the rows never wait, and say "נטען…" or "לא נטען" instead of a figure. A bot with a proposal or an order that
   waits for the person keeps its flag in both forms.

### The rules this page sets

36. **Hidden amounts are dots and the figure is not in the page.** `HiddenAmount`: "•••••" (the same for every value, so the size does not show) and
    the coin, with "סכום מוסתר" for a screen reader; no figure behind a style, none in the text a person copies. A hidden result shows neither its
    arrow nor its word (nothing says whether it is a gain or a loss). Percentages and counts stay. The eye of the bar has ONE label that never changes
    ("הסתרת הסכומים") and its state in `aria-pressed`. A press hides at once; if it cannot be saved the page keeps what was pressed and says so, and a hidden
    amount is never shown again by a failure.
37. **A chart is drawn only where it says something.** The ring of the balance by bot needs bots that hold the same coin and have had their balance
    read - **one bot is a whole ring, 100%** (changed on 2026-12-11 by the owner's comment: "data from one bot too"), but only when it is the person's only
    bot: with several bots and one balance read, "100%" would claim a whole that is not known. With a mix of coins or with nothing read the card says when it
    will appear. Its meaning is in the legend (words and
    percentages): the light pieces on white reach 1.4:1 and are never what the page relies on. No ring with a gap in it for one piece, and no dollar total: the site reads
    no price, so a "net worth" would be a number it cannot back (H1).
38. **The foot is a band of the site's own tokens.** The dark theme: `fixed-ink` with `paper` text; the light one: the page's own shade (`bg`) with a line
    above it. The risk sentence is the home's own (`RISK_LINE`), the name of the site is plain text, and **no mark and no character stand near the risk**.
    The operator's business details are not written until they are real (L11 is still a gap): no placeholder.

### What was not taken from the reference, and why

The total net worth in dollars and any value in dollars (the site has no price source: H1), the pies of one asset and of one exchange (a circle of one
piece), "show dust" and the refresh button (the numbers are read when the page opens and the page says so), the exchange's logo (a trademark, C3), and a
table of the funds by asset (the site holds one coin for each bot, so it is the balance card).

### Iron rules this branch touched

L1 (the privacy text and its version), L8 and L9 (the new field is classified, given back and erased), S9 (the choice lives on the account, nothing on the device),
A1, A3, A4, A5 (the new pieces: contrast, keyboard, labels), H1 (no dollar value; every qualifier of a figure kept) and L11 (still a gap: the foot writes no details until they
are real). The rows of `docs/compliance.md` keep their status and the way each is met; the facts that moved are in `docs/legal.md` (the version), `docs/personal-data.md`
and `docs/account.md` (the field and the route).

## The empty home and the lower foot of 2026-12-11 (`feature/web-home-empty-state`)

The owner asked for two things on the signed-in home: **the foot much lower on the page**, and **the page of a person with no bots to look almost like the page
with bots, without content, plus a button "התחברות לאסטרטגיה"**. Five versions were drawn on a design canvas
(https://claude.ai/artifact/HqCnSKPaiGUmBML3nEMYtk; the foot as page 6): **1** the same board, empty, with the button inside the empty table, **2** the button by the
greeting, **3** three steps in place of the figures, **4** a column to start, **5** outlines of the board. The owner chose **version 2** and **foot "א"**, and by
comments on the canvas decided three more things: the balance by bot shows its data from **one** bot (desktop and phone), the foot is **25% lower on a phone too**,
and version 2 gets **the way to the strategies inside the empty table too** (outlined: the orange stays by the greeting).

### What the empty home is, top to bottom

1. The greeting (`h1`), the line "עדיין אין לך בוטים. הבוט הראשון מתחיל מאסטרטגיה." under it, and **the orange button "התחברות לאסטרטגיה"** at the end of the row (a column on
   a phone, full width) - `PanelGreeting`, `StartLink`. It is the page's one filled button.
2. The notes, as on every home (the documents' note, with its own orange button, when documents wait).
3. **"הכסף בבוטים"** drawn empty (`EmptyMoneySection`): ONE card of the four figures - each a dash for the eyes and "אין עדיין" for a screen reader, under one line that says
   when they will come - then the empty balance by bot (an empty ring and "כאן יופיע כמה כסף יש בכל בוט, כבר מהבוט הראשון.") beside the real state of the bots, zero of each.
4. **"הבוטים שלי"** as the frame of the table (its heads from 720 px, a drawing and not a table) with a note and the same way, outlined (`EmptyBots`).

The page asks the server for nothing about money: there is no real bot to ask about. A person with only play-market bots has the same empty home (the home shows real
money only, rule 36's decision).

### The rules this page sets

39. **The empty home has the shape of the full one, and ONE orange button.** The button shows only when the bots were loaded, there is no real bot and no documents wait.
    While they load nothing says there are none; when they could not be loaded the retry is the orange one; while documents wait their button is. The second way (in the
    table) is outlined (rule 9: one filled button for a screen).
40. **Empty is not zero.** A figure that has no bot behind it is a dash for the eyes and "אין עדיין" for a screen reader - never a `0` or a `0.00`, which would say the bots hold
    nothing. A count of the person's own bots is real and may be zero ("מצב הבוטים").
41. **The foot begins under the first screen, on every page, and is a quarter lower than version 4.** `main` is at least `100lvh - 4.1rem` tall (the bar's own height; the large unit
    holds still while a phone's bars come and go) and it is a MINIMUM on `main`, not a box around the bar and `main`: the bar is `sticky` and would let go of the page
    where that box ends. The legal documents are two by two with 24 px between the columns (every link still 44 px). Measured in the browser against version 4: 346 to 246 px
    at 1280, 477 to 341 at 375, 621 to 341 at 320; the foot's top is under the first screen at all three.

### The walk and the reviews (2026-12-11)

Walked in the browser pane on a stand-in API (none, one and three bots), light and dark, at 320, 375, 1024 and 1280 px: no sideways scroll at any of them; both buttons 52 px
high and one filled button for each state; the focus ring of the orange button is 2.4 px solid `ink`; the bar stays `sticky` to the end of the page. The foot, measured before
and after: **346 to 246 px at 1280, 477 to 341 at 375, 621 to 341 at 320**; its top is under the first screen at 640, 720, 768 and 812 px of height. Contrast (computed from the tokens):
`muted` on `surface` 6.47:1 light and 7.36:1 dark, on `surface-2` 5.85:1 and 6.51:1; the foot's `ink` on `bg` 13.69:1 and `paper` on `fixed-ink` 11.10:1; the label of the orange button
5.07:1 light and 7.92:1 dark; the outlined button's edge 3.84:1 and 3.96:1 on `surface`.

`design-critique`: the order of the eye is the greeting, the one orange button, then the empty money; the button is on the first screen on a phone and on a laptop (the reason version 2
was picked over version 1, whose button was about 860 px down). Two links with one name and one place ("התחברות לאסטרטגיה", by the greeting and in the table) are allowed (WCAG 2.4.4: the same
words, the same destination). `accessibility-review`: one finding, **fixed in the branch** - with the text at 150% or 200% on a 320 px screen the name block (`min-w-60`) and the legal
list (`max-content` columns) pushed out of the foot; the columns now shrink below their words (`minmax(0, max-content)`) and a link wraps. Found and **not** a regression: at 200% text on a
320 px screen the bar (`SiteHeader`) also leaves its box; WCAG 1.4.10 is tested by zoom, which narrows the screen as well, and at 320 px by zoom nothing overflows. The
`modern-web-guidance` tool could not be run on this machine (`npx` and `pnpm dlx` both failed on the folder's name), so no guide was applied; the viewport unit was chosen by hand (`lvh`).

### Iron rules this branch touched

H1 (no figure invented: dashes and "אין עדיין"; the ring of one bot says why it is whole), A1 (the dash and the empty ring are `muted` / `surface-2` tokens, as before), A3 and A4 (the
button is a link with its words; no tab stop for an empty table), A5 (accessibility is fixed in the branch that finds it) and A6 (the accessibility statement is still linked from the foot).
The rows of `docs/compliance.md` keep their status. L11 is still a gap: the foot writes no details.
