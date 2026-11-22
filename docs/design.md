# Design

Two layers live in this file, and it says which is which:

1. **The approved DNA** (below) is the look of the whole site, chosen by the user page by page on 2026-10-18. It is the
   target of stage 4 ("the design, built page by page"). It is built as a layer of its own in `apps/web/src/dna/`
   (`docs/design/foundations.md`); the eight sign-in pages use it since stage 4, branch 2 (`docs/design/auth.md`, "What stage 4 built"), and the other pages move one branch at a time.
2. **The tokens in code today** (after it) are the Apple-style palette `apps/web` still uses, locked and unchanged, until
   stage 4 moves a page to the DNA. Do not mix the two on one page: a page is either all old or all new.

Either way: never hardcode a raw hex value or a generic Tailwind colour (`neutral-*`, `blue-*`, `red-*`, ...) in a
component. Extend the token set in `apps/web/src/styles/globals.css` and in this file instead.

## The approved DNA

### How it was chosen

The user asked for a look that is illustrative and cool on one side and professional and serious on the other, with a
mascot (a green trading candle with eyes), in rough greens and oranges. Five characters were drawn, then five directions
around the chosen one; the user combined two of them (**"סטודיו"**, a clean product, and **"קולאז'"**, stickers and tape)
and rejected a third element (a night-green panel with a chalk chart), and removed a dotted blue board behind the hero.
Inspiration links the user gave were used for tones and style only; nothing was copied from them (iron rule C5).
The mock-up the user approved is a private artifact (https://claude.ai/artifact/AeWzq5Tzgmz5wLybkUt69Z); **this file is the
source of truth**, not the artifact. The data in the mock-up is invented and labelled as a sample; a real page shows real data.

### The character

A tall green trading candle standing on its lower wick, with dot eyes, eyebrows that carry the expression, and a curled
upper wick. It is drawn as an ink doodle in riso print: the green fill and the orange shadow are printed slightly off the
black-green outline. The drawing is `docs/design/mascot.svg` (static, original, drawn for this project: rule C3).

- **Its name is Or (אור, "light"),** the user's decision of 2026-10-19; "Shirbut" (שרבוט, "doodle") was only the design's
  working name. Text on the site and in emails may call it by name. The file is called `mascot.svg`, the same as before.
- **Poses** (specified here, built in stage 4): _idle_ (a slow sway and a blink), _hero_ (the same, and its eyes follow the
  pointer), _sleeping_ (eyes closed, drifting "z" letters: an empty screen or a paused bot), _thinking_ (loading and key
  checks). Every state changes with what the person does or what the app is doing, never with money. The system pages add two moods of the sad face: _searching_ (the 404: the eyes sweep once, in under five seconds) and _droop_ (an error: a small sink), and fix _thinking_ as the eyes looking up with three dots (`docs/design/system-pages.md`).
- **Built (stage 4, branch 2), with a finite sway - the user's decision of 2026-11-15, for WCAG 2.2.2.** Two poses exist: the large one that peeks over a card (288 px, 240 on a narrow screen), and the small mark of the bar (44 px). When a page arrives Or sways twice and blinks twice (2.8 s in all) and then rests; after that it moves only for what the person does: its eyes follow the field in focus and shut for a secret, it blinks at a new field, hops when a form opens, sinks a little for an error and hops twice with sparks for a full success. Nothing loops; under reduced motion the eyes do not move and only the face changes. Its colours are tokens (`or-fill`, `or-shadow` for the large pose, the same in both themes because it sits on white; `or-mark-fill`, `or-mark-shadow` for the mark); the face is always the fixed dark ink (4.6 and 5.0:1 on the mark's body in light and in dark, 4.56 on the large pose) and only the mark's outline meets the page, in `ink`.
- **It responds to the event** (the user's rule of 2026-10-18, for the whole project): happy on a success (a smile and a small hop; a cheer, two hops with smiling eyes and orange sparks, on a full success such as a verified address or a changed password), sad on an error (brows raised in the middle, a downturned mouth, a small droop), calm otherwise. An answer the site cannot confirm keeps it calm (forgot password). Under reduced motion only the face changes, and the words on the page always say the same thing. Never money: a gain, a loss or a trade gets no reaction. It never looks at a secret: its eyes shut for a password or a code.
- **Where it may appear:** the home hero, onboarding and guides, empty states, loading, errors, 404, the site header and
  footer mark, and emails.
- **Where it never appears:** next to the risk disclosure, the legal pages, a money figure, a table, the moment a bot is
  started or a risk is accepted, and the operator's screens - with one exception, decided by the user on 2026-11-22: the card of a page
  that did not load has sad Or over it on every page, the trading pages and the operator's included. What the page would have shown did
  not arrive, so no figure, risk, law or operator's data stands beside her (`docs/design/system-pages.md`, decision 4). It never celebrates a gain or mourns a loss (no confetti and no sad face over
  money): a character that cheers or consoles would read as a promise of profit (H1), and the "gamification" of trading apps has
  drawn criticism from regulators (a question for the lawyer, `docs/legal.md`; not verified here).
- **Where it sits:** the large poses (hero, onboarding, empty states) sit on a white paper blob (a "sticker") in both
  themes and always use the light-theme colours, so the outline keeps its contrast on a dark page. The small mark in the
  header and footer is drawn bare, with the theme's own colours from the table above.
- **Size (the user, 2026-10-22, "almost twice what it is now"):** about 1.8 times the size of the first drawings, on every
  page of the site. The mark in the header is 44 px wide (it was 24); the one that peeks over a card is 288 px wide on its
  blob (it was 160), with 202 px above the card (it was 112); on a narrow screen (under 480 px) 240 px and 168 px, so the
  card is not pushed out of the first screen. The pages drawn before this decision (sign-in, legal, system) show the old size
  in their private artifacts and are built at the new one in stage 4; the pages that carry a peeking character start about
  90 px lower because of it (56 px on a narrow screen). Drawn first in `docs/design/home.md`.

### Colours

Light and dark, each measured (WCAG ratios; text needs 4.5:1, the edge of a field 3:1).

| Token                           | Light                           | Dark                            | Use                                                                                                                                |
| ------------------------------- | ------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `bg`                            | `#EEF1E7`                       | `#121A15`                       | The page: a pale sage in light, a deep green-black in dark.                                                                        |
| `surface`                       | `#FFFFFF`                       | `#1B241E`                       | Cards and fields.                                                                                                                  |
| `surface-2`                     | `#F3F4EE`                       | `#232E26`                       | Hover fills, badges, secondary panels.                                                                                             |
| `ink`                           | `#16271D`                       | `#ECEFE8`                       | Text. 13.7:1 on `bg` (light), 15.3:1 (dark).                                                                                       |
| `muted`                         | `#55615A`                       | `#A9B3A8`                       | Secondary text. 5.7:1 on `bg` (light), 8.2:1 (dark).                                                                               |
| `line`                          | `#DCE0D3`                       | `#2C3830`                       | Separators and card borders (decorative).                                                                                          |
| `line-strong`                   | `#7B8579`                       | `#74827A`                       | The border of a field. 3.4:1 on `bg`, 3.8:1 on `surface` (light); 4.4 (dark).                                                      |
| `brand`                         | `#1F6B45`                       | `#6CCB94`                       | Forest green: the brand, the switch, the sparkline. 5.7:1 (light).                                                                 |
| `link`                          | `#1F6B45`                       | `#7FD6A3`                       | Links. 6.5:1 on `surface` (light), 9.1:1 (dark).                                                                                   |
| `cta` / `on-cta`                | `#F06A2A` / `#16271D`           | `#FF8549` / `#1A0C04`           | The primary action only. Label on fill: 5.1:1 (light), 7.9:1 (dark).                                                               |
| `cta-press`                     | `#B9481A`                       | `#A8461C`                       | The button's lower edge (a 3 px "shelf" that it presses into).                                                                     |
| `butter` / `sky`                | `#F7D774` / `#A9D3EE`           | `#E8C65A` / `#7FB8DE`           | Sticker and tape fills. Text on them is always the fixed dark `#16271D`: 11.1 and 9.4 on butter, 9.9 and 7.3 on sky (light, dark). |
| `up` / `down`                   | `#17804A` / `#C2392E`           | `#5ECF8E` / `#FF7D70`           | Gains and losses, and nothing else.                                                                                                |
| `danger` / `on-danger`          | `#B3261E` / `#FFFFFF`           | `#CC3A2F` / `#FFFFFF`           | The red button's fill and its label: 6.54:1 (light), 4.98:1 (dark). For deleting only, never for data (`docs/design/account.md`).  |
| `danger-hover` / `danger-press` | `#9B2019` / `#7E1914`           | `#B5322A` / `#932820`           | The red button's hover, and its pressed fill and 3 px shelf. The label: 8.03 and 10.31 (light), 6.08 and 8.19 (dark).              |
| `danger-text`                   | `#B3261E`                       | `#FF8F83`                       | The small red words in a row ("מחיקה", "ניתוק"): 6.54:1 and 7.22:1 on a card.                                                      |
| `character` (the candle)        | `#1E9E63`, `#F06A2A`, `#16271D` | `#23A66B`, `#FF8549`, `#ECEFE8` | Its fill, its shadow and its outline. Never used for data.                                                                         |

Placement rules the measurement forced:

- **Continue with Google follows Google's own branding guidelines** (read again 2026-11-15): the fill, the 1 px edge and the text of its light and dark themes are tokens of their own (`gsi-fill`, `gsi-line`, `gsi-text`: `#FFFFFF`, `#747775`, `#1F1F1F` and `#131314`, `#8E918F`, `#E3E3E3`; the text reads at 4.5:1 and the edge at 3:1 on the page and on a card in both themes), the G is Google's and unchanged, the spacing is Google's (12 px before the G, 10 after it, 12 after the text) and the wording is one they recommend. The one deviation: the label is in Rubik, because Google's face is not ours to host (iron rule C1).

- **`up` text sits on `surface` in light** (4.97:1); on the page `bg` it is 4.35:1, under AA. In dark it passes everywhere.
- **The orange fill is not a 3:1 edge on `bg` in light (2.7:1).** A button is identified by its label (5.1:1), and its
  `cta-press` shelf gives the edge (4.6:1); a control with no label would not be allowed this colour.
- **Text on `butter` or `sky` is the fixed dark ink**, never `ink` (in dark, `ink` on `sky` is 1.8:1).
- **Brand green and the `up` green are different**: a green mascot and a green brand must never read as "price up". Every
  number that carries a gain or a loss also carries a sign and an arrow; colour is never the only signal.

### Type

- **Suez One** for large headings only (display, a sticker's line, the hero). One weight.
- **Rubik** for everything else: interface, body text, labels and numbers (weights 400 to 700).
- Both are under the SIL Open Font License; the user's rule C1 applies: **self-hosted, with the licence file kept beside
  them, never from a font CDN**. The mock-up loaded them from Google Fonts for preview only. Each font's own licence
  file was read when it was downloaded (2026-11-11) and is kept beside it, with the size and the SHA-256 of every file
  (`apps/web/src/dna/fonts/SOURCE.md`; `docs/compliance.md`, row C1).
- **Numbers** are always left-to-right and isolated in the Hebrew text (`direction: ltr; unicode-bidi: isolate`), with
  tabular figures where they line up.
- **The type scale is approved (2026-10-18), option A, "צפוף"** (based on 15 px, ratio 1.2): Suez One for the display at 31 px, a page title at 26 px, a section heading at 21.6 px; the lead at 18 px; running text at 15 px with a line height of 1.55 (and 1.7, `--lh-read`, for the text of a document: the user left it to my judgment on 2026-10-19, `docs/design/legal.md`); a label at 14 px; small text at 13.5 px; a caption at 12.5 px. Text in a field is 16 px, so a phone does not zoom in on it. The decision was made in the sign-in branch, `feature/design-auth` (`docs/design/auth.md`); the user chose A over the recommended B.

### Shape, cards and motion

The approved values (2026-10-18, each one approved on its own in the sign-in branch, `feature/design-auth`, `docs/design/auth.md`): spacing B (steps of 4 px, a field 50 px high), corner radius A (fields 8 px, cards 14 px), shadow B (soft), motion C (lively: the character hops once when a form opens). They replace the starting values this section had before.

- **Buttons and badges are pills.** Fields are rounded rectangles (8 px, the approved radius), cards 14 px.
- **Two kinds of card.** _Clean_ (white, thin border, a soft shadow, always straight): forms, data, money. _Sticker_
  (borderless, tilted about 1 to 1.5 degrees, a strip of butter or sky tape on top, straightening when the pointer is over
  it): marketing, onboarding, guides and empty states. Inside a sticker the ink, the link and the muted text are the fixed dark ink, because its fill is
  the same in both themes (the theme's own ink or link measured 1.05:1 on butter in dark).
- **The primary button is orange with a dark label and a 3 px shelf**; pressed, it sinks into the shelf. The secondary
  button is an outline (1.5 px in `line-strong`; the thick one, for a confirmation that turns something off, is 2 px in `ink`). The focus ring is 2.5 px in `ink`, offset 3 px, and never removed.
- **Motion** (approved C, lively): springy easing, the character's sway and blink, one hop of the character when a form opens (where it peeks over a card, the card never fades on its own and the two enter
  together, only when a page arrives, so the character is never seen whole), a sticker straightening, a button pressing. All of it
  stops under `prefers-reduced-motion`, and a test pins that in stage 4. Nothing moves without a reason, and no motion
  carries information that is not also in text.
- **Paper grain** (a very faint noise) sits on the page background; it is decoration, hidden from assistive technology.

### Icons

- **Tabler Icons, the outline set** (approved 2026-10-18 in the sign-in branch, `docs/design/auth.md`): version 3.48.0,
  MIT, about 5,200 icons, among them the ones a trading site needs (a candle chart, Bitcoin, a bank, a wallet). It was
  chosen over Lucide (very close in look, but a very common default of interfaces built with AI tools, the generic look the user asked to avoid; an impression,
  not measured) and Phosphor (the
  roundest, but the fewest icons and no release since March 2024).
- **One set for the whole site.** Icons are 2 px lines on a 24 px grid by default; the stroke may be tuned once, for the
  whole site, to sit with Rubik. An icon takes the colour of its text.
- **In Hebrew an icon that points a way is mirrored:** back, sign out, and a link that leaves the site.
- **Built as our own SVG components** (2026-11-12, `apps/web/src/dna/icons/`: 35 icons, the originals and Tabler's `LICENSE` kept
  unchanged beside them with their SHA-256, iron rule C2); nothing is loaded from another host. They replace the eight icons drawn in
  `components/ui/icons.tsx` as the pages move; an icon is added only with the user's yes to the download.
- An icon is decoration next to a word (`aria-hidden`); a button with an icon and no word has an accessible name (A4).
- Not decided: a two-tone icon (a line with a butter or sky fill) on stickers, from the runner-up Phosphor; decided when a
  page with stickers is designed.

### Rules for using it

1. **Stickers and tape only in marketing, onboarding, guides and empty states.** A form, a table and anything with money in
   it is always a clean, straight card.
2. **The character lives at the edges** (see its rules above) and never near risk, money, law or the operator - but for the card of a page
   that did not load, where she is sad on every page (2026-11-22, see "The serious zone").
3. **Suez One for large headings only.** Everything else is Rubik.
4. **Orange is for the primary action only.** Gains and losses use `up` and `down`, with a sign and an arrow.
5. **Hebrew first, right to left.** Layout uses logical properties (`start` and `end`), not left and right.
6. **Both themes, always.** Light is the default; the dark values above apply under `.dark`, and a page is checked in both
   (axe on light, and the measured pairs in `contrast.test.ts` once stage 4 adopts the tokens: iron rule A1).
7. **Every `ul` and `ol` carries `role="list"`** (decided with the help and contact pages, `docs/design/help-contact.md`). The reset takes
   the markers off a list, and Safari's screen reader then stops announcing it as one; the role gives it back. It is code already
   (all the lists of `apps/web`), and `src/test/lists.test.ts` fails, with the file and the line, for a list written without it.
8. **A link inside a sentence has a 44 px target** like every other control: an invisible area around it (about 14 px above and
   below), so no line moves and the focus ring stays around the words.
9. **One filled button per screen** (decided with the account pages, `docs/design/account.md`): orange for a guided flow that is open or
   for an ending, the red `danger` button (filled, with its shelf, a verb that names the act and a trash icon) for a deletion, an outline
   for everything else. Red is for deleting, never for turning something off.
10. **One component confirms every act the person cannot undo** (a dialog: the title names the thing, "ביטול" has the focus first, the
    consequence about money is in the serious zone's mark, the confirming button names the act). Ending a device, renaming and sending a
    link are not asked. The dialog as the shape is the recommendation the user agreed to with a general "approved" (2026-10-26); the user then
    saw it in use on the "my bots" page, for turning a bot off and for deleting it, and approved that page (2026-10-27), which confirms it.
    It is also the dialog of switching a strategy off, rotating a secret, deleting a draft and leaving the guide editor with unsaved
    changes (`docs/design/trading.md`). A confirmation that turns something off is a thick outline, and only a deletion is red.
11. **A page of settings with many cards is tabs by what a person came to do, and an index of the tab's cards inside each tab.**
12. **A flow is a timeline of dots** (decided with the trading pages, `docs/design/trading.md`): a dot per step, a check on what is done,
    `aria-current="step"`, every dot a jump (but see rule 28); on a phone "שלב N מתוך M · name"; a flow of more than eight steps is a bar that opens into a list.
13. **A row in a list has an outline button, and the orange is on the page of the item.**
14. **The operator's screens are a clean straight card** with no character and no sticker (the card of one that did not load has sad Or: rule 2). A form with many fields that can fail ends its
    errors in a list of links to the fields, and the focus goes to the list.
15. **A short fixed list that the operator keeps is a select with its editor under it, inline.** The editor has its own save button; the value
    of a record that is no longer on the list is kept and marked "לא ברשימה".
16. **A busy form is `aria-disabled` and read-only, never `disabled`** (rule 5 of `docs/design/account.md`). A select cannot be read-only, so it
    says `aria-disabled` and two listeners keep it shut. The one exception: a move button at the end of a list may be `disabled`, because the
    focus has already moved to the item.
17. **A number is `<bdi class="num">`**, left to right with tabular figures inside the right-to-left text. A page with no real data shows no
    amount and no result (H1).
18. **A list of people or messages has a panel beside it on a wide screen** (decided with the operator's screens, `docs/design/admin.md`): the rows
    are buttons, the selected one says `aria-current="true"` and `aria-controls` the panel, and the panel shows only what the row already has,
    so opening it is not a recorded look; on a phone a row is a link to the page, or a whole card where there is no page. The panel's text says
    what the full page adds and that looking at it is recorded.
19. **A log is rows in one card**, three columns on a wide screen (when, what, who) and a stack on a phone; it has no panel when its row
    already holds everything.
20. **A flag is words, an icon and an edge**, in four kinds: in order (a green edge and a check), to notice (a dark edge and an alert icon),
    a problem (a red edge and a cross), and a quiet fact (a thin edge); the weight of the edge is the urgency, and a problem is never lighter than a notice. Colour never carries it alone, and the orange never marks a state (rule 4).
21. **An act that only moves a record between two lists and loses nothing is not asked** (marking a message handled; nothing is deleted, and it
    stays readable). The focus goes to the next record, or the one before it, or the title when the list is empty, and a screen reader is told.
22. **A conversation is a list and a reader, the same on both sides** (decided with the conversation with the client, `docs/design/support-thread.md`): the
    messages are an ordered list with the writer named in words (the support's has the brand edge as a second sign), the box is under the thread, and **a
    panel that holds a form is never sticky**, because a thread taller than the screen would hide the box. On a phone the list and the thread are two pages.
23. **A count on a link of the bar is an icon, a number and words**: the number is `aria-hidden` and the words are for a screen reader, so it is not read twice;
    on a phone it is also a badge on the menu button. It is read when a page loads and is never announced live (the conversation is asynchronous).
24. **A text box never cuts what is pasted:** no `maxlength`; the error under the field says the limit.
25. **A card of money says how its number was made** (decided with the pages of data, `docs/design/data-pages.md`): a label, a value with its unit, and a note (when it was read, how it was
    computed, what it leaves out). A number that has not happened yet is "אין עדיין", never 0; a page with no real data shows no money (rule 17, H1). The rounding is for display only and the page says so.
    A gain or a loss follows rule 4: the number and its arrow in `up` or `down`, always with the sign and the word, on a card (`surface`).
26. **Nothing about past results stands between the risk and the orange button.** A strategy's history is below the button, as facts: no percentage, and the sentence that a past result says nothing about a future one.
27. **A thing that waits for a decision and expires is shown where the person already is, in absolute time:** a note on the page and the sign of rule 23 on the link of the bar. The card shows the time it expires,
    never a countdown (a count that is not live turns false on a page left open, and a live one is a chat the design does not make).
28. **A decision about money is made on a screen of its own and is never preselected:** radio cards in a fieldset, an error tied to the group. A dot of a path (rule 12) after a required decision that is still open is
    locked (`aria-disabled`, the reason in its name) and unlocks when the decision is made.
29. **A mail follows the page it belongs to, and so does Or** (decided with the emails, `docs/design/emails.md`): the letter's letterhead has Or peeking over its rule when the page the mail leads to has the character (sign-in, address,
    password, two-factor), and has none when that page is about data, deletion, law, money or the operator (rule 7 of the account pages). Its face is happy for a welcome and calm for a request or a change that may not be the
    owner's doing; never sad (a mail is not an error of Or) and never about money. The picture carries its own white arch (white paper in both themes) and has `alt=""`.
30. **Nothing in a mail loads from outside:** no remote image, tracking pixel or web font (the system stack), the picture is embedded, every link goes straight to the site, and a provider's click and open tracking stays off (it would
    send a single-use link through another host: L6, L7).
31. **One orange button, only in a mail that asks for a step.** A remedy ("זו לא הייתי אני"), an irreversible step (the deletion confirm: the red button is on its page) and a decision about money (rule 28) are outline buttons. The label is
    a verb that names the act, the button is 44 px high at least, and the link is also written in full under it.
32. **A mail says when in absolute time, in Israel time with the label** (until when a link works, or when the thing happened), in `ink`, 14 px, bold; never a countdown (rule 27).
33. **Every mail has one heading, in the words of the act, and the same footer:** why you got it, that we never ask for a password, a code or an exchange key by email, the privacy policy and contact, and the operator (in brackets until
    real, L11).

### The serious zone

The risk disclosure and anything legal or about money is a plain bordered note in `ink` on `surface`, with a warning icon
and no character, no sticker, no tilt and no tape. Its words are the real text (`apps/web/src/legal/`), shown whole. The legal documents themselves are laid out as `docs/design/legal.md` says (an index beside the text; the risk disclosure's summary is the note). A system page in the operator's area (two-factor required) is the sign-in card without the character; an error inside an admin screen is the card of a page that did not load, with sad Or over it (decided 2026-11-22: what the page would have shown did not arrive, so nothing of the operator's data is beside her). Inside the help page the same mark follows the answers: the one about stopping everything stands first in a note with a 2 px `ink` edge, and the one about risk wears a warning icon and a thicker edge wherever it appears (`docs/design/help-contact.md`). The sentence about open positions on the account page and on the pages of its deletion wears the same mark, and those pages have no character (`docs/design/account.md`).

### Not decided yet

- The site's **name and logo** (the character is named, Or; the site's name may still be tied to it).
- How each page uses the DNA: that is the page-by-page work of stage 3 (five layouts for the first page of each kind, within this DNA; the other pages of that kind
  are drawn in its chosen layout and approved one by one).

---

# Tokens in code today (until stage 4)

Apple.com-style minimalist UI. Locked palette — do not invent new colors; extend this file (and
the `@theme` block in `apps/web/src/styles/globals.css`) instead of hardcoding hex values or
falling back to generic Tailwind colors (`neutral-*`, `blue-*`, `red-*`, ...) in components.

## Semantic tokens

Defined once in `apps/web/src/styles/globals.css`, generating `bg-*`/`text-*`/`border-*`/
`outline-*` utilities. Each has a light and a dark value; the dark value applies automatically
under `.dark` (set on `<html>` by `ThemeContext`) — components never write `dark:` for these.

| Token               | Light     | Dark      | Use                                          |
| ------------------- | --------- | --------- | -------------------------------------------- |
| `surface`           | `#FFFFFF` | `#000000` | Page background.                             |
| `surface-secondary` | `#F5F5F7` | `#1C1C1E` | Cards, hover fills, secondary surfaces.      |
| `ink`               | `#1D1D1F` | `#F5F5F7` | Primary text.                                |
| `ink-muted`         | `#6E6E73` | `#98989D` | Secondary text, hints, placeholders.         |
| `line`              | `#D2D2D7` | `#38383A` | Borders, separators.                         |
| `line-strong`       | `#8A8A8E` | `#68686C` | The border of a field (`Input`, `Textarea`). |
| `accent`            | `#0071E3` | `#0A84FF` | Links, primary actions, focus rings, info.   |
| `accent-hover`      | `#0066CC` | `#2997FF` | The primary button's fill while hovered.     |
| `accent-active`     | `#005BB5` | `#52A6FF` | The primary button's fill while pressed.     |
| `up`                | `#248A3D` | `#30D158` | Gains, success.                              |
| `down`              | `#D70015` | `#FF453A` | Losses, destructive actions, form errors.    |
| `google`            | `#FFFFFF` | `#FFFFFF` | Fill of the Google sign-in button.           |
| `on-google`         | `#1F1F1F` | `#1F1F1F` | Its label.                                   |
| `google-line`       | `#747775` | `#747775` | Its stroke.                                  |

Tinted backgrounds (alert panels, badges) use the opacity modifier on the same token for the
fill and border — `bg-down/10 border-down/30` — instead of a separate `-50`/`-950` pair per
tone, and keep the text `ink`: a tone's own color on its 10% tint measures 3.9–4.5:1 in the
light theme, under WCAG AA (4.5:1) for small text. The tone is carried by the tint, the
border, and the label itself.

The three `google*` tokens are not part of the Apple palette: they exist for one control, the
Google sign-in button, and follow Google's branding guidelines, which allow a light, a dark or a
neutral button and never a colour of our own. It is Google's **light** theme (the user's choice,
2026-10-08, after trying the dark one): a white pill with a grey stroke, the same in both of our themes.
The login and registration pages offer two ways in - Google first, and a `secondary` "המשך עם אימייל"
that opens the form in its place (`components/form/EmailOption.tsx`); the form's own submit is `secondary`
too.

The primary button's label is `text-surface` on `bg-accent` — white on the light accent
(4.7:1), black on the brighter dark accent (5.8:1). A literal `text-white` is 3.7:1 in dark.

Hovered and pressed, the fill becomes `accent-hover` / `accent-active` (light 5.6:1 / 6.6:1, dark 7.0:1 /
8.3:1). Each moves away from the label — darker under the white one, lighter under the black one — so the
contrast only grows from rest to hover to pressed. The button is **never dimmed with opacity** for these
states: that blends the fill toward the page and the label with it, which measured 4.0:1 hovered and 3.4:1
pressed in the light theme (axe `color-contrast`, serious) and 3.9:1 pressed in the dark one. Opacity stays
for the unavailable look (`aria-disabled`, exempt from the contrast rule as an inactive control) and for the
secondary button's pressed look, which is ink on the page and measures 5.9:1 in light and 8.1:1 in dark even
at 70%. `aria-disabled:hover:` / `aria-disabled:active:` compound variants keep the unavailable look on top
of both.

`apps/web/src/styles/contrast.test.ts` pins these pairs in both themes; a new pairing that
drops below 4.5:1 should be added there and fail, not ship. A field is bordered by `line-strong`, not
the quiet `line` of cards and separators: WCAG 1.4.11 asks 3:1 for the edge of a control that its label
alone does not identify, and the test holds it above that on `surface` and on `surface-secondary` (the
replace-key form puts fields on a secondary panel).

Accent text (a link) sits on `surface` only. On `surface-secondary` it measures 4.31:1 in the light theme, under AA, so a
card that holds a link is **bordered** (`border-line` or `border-line-strong`), not filled; `ink` and `ink-muted` text are
fine on either surface. Found by axe in the real-browser walk of the home page (2026-10-15); there is no unit test for it
(a test that asserts a pair stays below AA fails the day a token improves, and enforces nothing), so every walk of a UI
feature must keep running axe on the light theme.

## Shape & type

- **Buttons are pills** (`rounded-full`), never `rounded-lg`/`rounded-xl`.
- Headings and buttons carry a slight negative letter-spacing (`tracking-tight`); body text does
  not.
- Generous whitespace over dense layouts. Both themes; **light is the default**.

## Why

Locked with the user early in the rebuild (see project memory) to avoid a generic "AI-looking"
gradient/indigo UI. Any new component should reach for these tokens first; a PR introducing a raw
`blue-600` or `red-500` in `apps/web` is a design regression, not a style choice.
