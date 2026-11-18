# The help and contact pages (stage 3, `feature/design-help-contact`)

The design of the page that answers people's questions (`/help`) and of the page where they write to the operator
(`/contact`), plus the one rule for the lists of the whole site. It is built on the approved DNA (`docs/design.md`) and on the
rules of the sign-in, legal, system and home pages (`docs/design/auth.md`, `legal.md`, `system-pages.md`, `home.md`); nothing
here is in the code until stage 4, except the lists rule, which is code and test in this branch. It was built in stage 4, branch 6
(`feature/web-design-help-contact`): see "What stage 4 built" at the end.

## Round 1: the layout of the help page (decided 2026-10-25)

Five layouts of the help page were shown in one private artifact (https://claude.ai/artifact/Vem4XU28KQSKKZGRvYKHKv), all with
the site's real texts (`apps/web/src/help/content.ts`, all fifteen questions and answers), in both themes, full width and on a
phone, for a visitor and for a signed-in person:

1. **אקורדיון**: the page as it is today in the new look. Four groups, every question opens in place, one column.
2. **אינדקס**: every answer visible, an index of the four groups beside the text that follows the reader (a bar on a phone).
   The family of the legal documents.
3. **נושאים**: four taped topic cards; choosing one shows that group only.
4. **דחוף קודם**: the answer to "how do I stop everything at once, even if the site is down?" first, in the serious zone's
   note; the groups below it in two columns, as an accordion.
5. **שאלה וחלון**: all questions in one list, the answer of the chosen one beside it (on a phone, in its place).

My first pick was 4. The user weighed 2 and 3 ("אני שוקל את אינדקס או את נושאים") and asked to see the mix before deciding. After
a comparison (a person with a problem rarely knows which group it belongs to, so a page that shows every title beats a page
that asks for a topic first; every answer on the page is found by the browser's own search and needs no script), I recommended
**אינדקס + תיבת העצירה** (2 and 4 together), and the user chose it (2026-10-25). A second mix, the index replaced by the topic
cards as links, was drawn and not taken: the cards leave the screen when the reader scrolls, and a reader in the middle of the
page cannot jump to another group without going back to the top.

### The layout

- **The head:** the title (Suez One, the display size), then the draft notice (`HELP_NOTICE`, the same text and switch as the
  home page's), as in the legal documents. A signed-in person gets the signed-in header, a visitor the visitor's.
- **The stop box:** the answer "איך עוצרים הכול מיד, גם אם האתר לא זמין?" (its own words, unchanged) in the serious zone's note:
  a 2 px edge in `ink` on the surface and a warning icon, no character. The answer **moves** out of the group "בוטים ומפתחות"
  (which keeps three), and the number beside that group in the index follows.
- **The index and the text** (from a 900 px frame): the index is 252 px, fixed while the text scrolls; below 900 px it is a bar
  that stays at the top of the screen and says "קבוצה 2 מתוך 4" and the group's name, opening to the same list. The group being
  read is marked three ways (`aria-current`, bold, a surface tint with a green bar at the start); the marking follows the
  reader (a scroll listener, an addition: the links work without it). Choosing a group moves focus to its heading
  (`tabindex="-1"`); Escape and a tap outside close the bar and return focus to it.
- **The text:** a card per group (an icon and the group's name above it), each question an `h3` and its answer open under it,
  with the links the answer carries. A hairline between questions. There is no search box of our own: with every answer on the
  page, the browser's search finds them, and 14 answers do not need another text and another script.
- **The answer about risk** ("האם אפשר להרוויח?") sits in its own box inside the card, with a warning icon and a thicker edge in
  `line-strong`, the serious zone's mark and no colour of its own.
- **The end:** the sign-in card ("לא מצאתם תשובה?", one sentence, the orange "יצירת קשר") with the character peeking over it, at
  the size of the whole site (288 px, 168 px under 480 px). It is the only place the character is on this page, away from
  every answer about money, risk and the law.

### The states it was checked in

A visitor, a signed-in person, without the draft notice, in the middle of reading (the third group marked), and on a phone
with the bar open.

## Round 2: the two pages (approved 2026-10-25)

Both in https://claude.ai/artifact/3RzUj77LcRAbx2smZqLdAK, one tab each, in both themes, full width and on a phone, every
state; the contact form can be typed in and sent (the checks are the site's own; nothing leaves the page).

### The help page

The layout above, drawn in full. Nothing on it is invented: the texts are `content.ts`, the notice and the end card of
`HelpPage.tsx`. What the design wrote: "קבוצה N מתוך 4" on the phone's bar, the count beside each group in the index (computed
from the content), and "נפתח בלשונית חדשה" for a screen reader on the one link that opens in another tab.

### The contact page

The sign-in card (`auth.md`, rule 1), not five layouts: a form already has its approved layout.

- **The card:** the title inside it, the sentence that points to the help page, the note of what not to write (an info alert:
  "אל תכתבו כאן סיסמה, קוד אימות או מפתח API"), then the fields, the notice of what happens to the message with its link to the
  privacy policy, and the orange "שליחה", the only orange on the page. The place for the bot check (Cloudflare Turnstile, iron
  rule S7, stage 7) above the button is kept and not drawn until then.
- **A visitor** types an address (with the sentence that nobody proves it is theirs) and chooses a topic and writes. **A
  signed-in person** has no address field: the line "התשובה, אם תהיה, תישלח אל ..." shows the account's address highlighted (bold,
  left to right, on butter: rule 5 of `auth.md`), and for an address never verified, the link to fix it. The notice differs: a
  message from an account is kept as long as the account is.
- **Errors:** a sentence with a warning icon under the field and a red edge on it (never colour alone), focus to the first field
  in error. The key shaped text is an error under the message and does not clear what was typed. "Too many messages" and "no
  connection" are an alert above the form. Every sentence is the site's (`validation.ts`, `api/messages.ts`).
- **The character** responds to the event: calm while writing (its eyes follow the field in focus and move as the person types),
  sad on an error, smiling and one small hop when the message is sent. It never reacts to money, and its eyes shut only for a
  password or a code, which this page has none of.
- **The ending:** a plain success alert, the address it will answer to highlighted, the sentence that says there is no promised
  time and what to do about a running bot, and one outline button, "לעמוד העזרה". No orange here: there is no other main act.
- **Loading** (the session check): the title stays and the card holds the icon and the word "טוען", no character (rule 5 of
  `system-pages.md`).

## The rules these pages set

For the pages after them (the same way as `auth.md`, `legal.md`, `system-pages.md` and `home.md`):

1. **Every `ul` and `ol` of the web app carries `role="list"`.** Tailwind's reset takes the markers off, and Safari's screen
   reader then stops announcing a list. One rule, no exceptions, pinned by `src/test/lists.test.ts` (it fails with the file and
   the line); `docs/design.md`, rule 7. Done in this branch for the 24 lists that lacked it.
2. **A link inside a sentence has a 44 px target:** an invisible area of 14 px above and below it, which moves no line and
   leaves the focus ring around the words (rule 8 of `docs/design.md`).
3. **A long text answered in pieces is an index and the text open**, never a topic chooser that hides the rest, when the people
   who read it come with a problem and do not know its name.
4. **The answer people need when everything goes wrong comes first and sits in the serious zone** (a 2 px `ink` edge and a
   warning icon), and moves out of its group instead of repeating.
5. **An answer about risk, money or the law wears the serious zone's mark wherever it appears** (a warning icon and a thicker
   edge); no sticker, no tilt, no tape, no character beside it.
6. **A form to the operator is the sign-in card**; the ending of a form that has no other main act has no orange button.
7. **A help page counts as a guide:** stickers and tape are allowed in its navigation, never on its answers (only layout 3 used
   them, and it was not taken).

## The reviews that closed the branch (2026-10-25)

`design-critique` and `accessibility-review` on the two pages, measured in a real browser in 68 states (the help page's five
and the contact page's twelve, light and dark, full width and 390 px) and again at 320 px (34 states):

- **Held:** no sideways scroll at 390 and 320 px; every target at least 44 px; text contrast 5.07:1 at the lowest (the orange
  button's label in light); one `h1` per page, then `h2` and `h3` in order (the help page: the stop box, the four groups with
  their questions, the end card); one `header`, `main` and `footer`, the groups' two navigations labelled the same and never both
  visible; every icon `aria-hidden` and the character `aria-hidden`; every field has its `label`, and in every state shown every `aria-describedby`,
  `aria-controls` and `aria-labelledby` points at something that exists, no id repeats, no positive `tabindex`, no `disabled`
  (a sending button is `aria-disabled` and `aria-busy`); every field error is an icon and words under the field with the field
  `aria-invalid` and pointing at it, a server error is `role="alert"`; the phone bar opens by keyboard, Escape closes it and gives
  the focus back to it; focus moves to the group's heading after a choice and to the title when the message is sent; the
  reduced-motion rule stops every animation and leaves the face as it is.
- **Fixed in the sketches:**
  - A link inside a sentence got its 44 px by vertical padding, and the focus ring then ran over the lines above and below it.
    It is now an invisible area around the link (`::after`, 14 px above and below), the ring stays around the words, and a
    point 20 px above and below the link still lands on it (checked with `elementFromPoint`).
  - The address that was never verified was a line of small grey text with a link in it. It is a note with a letter icon now
    (rule 4 of `auth.md`: a real consequence gets its own note): the reply may go to an address that is not theirs.
  - The names of the index links read "איך זה עובד4" and the phone bar "קבוצה 2 מתוך 4בוטים ומפתחות": a space was missing. They
    read "איך זה עובד (4 שאלות)" and "קבוצה 2 מתוך 4 בוטים ומפתחות" now (a count `aria-hidden`, its words for a screen reader).
- **Left on purpose:**
  - The first group is marked in the index at the top of the page, while the reader is still on the stop box: the phone's bar
    needs a name to show, and a bar that says nothing is worse.
  - The risk answer's box sits inside the group's card (a note in a card). It is the serious mark and it is meant to be seen.
  - The note of what not to write stays above the form, in the sign-in family's place for a note, though on a phone it is off
    the screen by the time the message is typed. The key shaped text is also caught as an error under the message field.
  - The topic list stays changeable while the message is being sent (a native `select` has no `readonly`); the request was
    built before, so it changes nothing. In stage 4 the select gets `aria-disabled` while sending.
  - A heading that took the focus from the index has no ring, as in the legal documents: it is a place, not a control.
- **Open for the user:** the character's idle sway (the approved _idle_ pose) loops for ever on the pages that show it, which
  WCAG 2.2.2 does not allow past five seconds; a finite sway is recommended, decided with the pages of stage 4 (see
  `home.md`). Not measured: a real screen reader (VoiceOver, NVDA, TalkBack), Windows high-contrast mode, an outside audit.

## What this branch leaves for later

- **Stage 4 (the character):** the contact page's mood and eyes (shared with the sign-in pages), and the invisible hit area as a
  class for every link inside a sentence.
- **Stage 4:** `HelpPage` rebuilt as the index with the stop box (the stop answer taken out of its group in `help/content.ts`,
  with a test that no answer is lost and none repeated), a component for the index and its bar, the serious mark on the answer
  about risk; `ContactPage` in the sign-in card with the character's moods and its eyes; `.k-link` with the padding; the
  character's mood and eyes in the component (shared with the sign-in pages).
- **Tests (stage 4):** the stop answer is first and absent from its group; the count of each group; `aria-current` follows the
  reader; the bar opens and closes by keyboard and Escape returns focus; focus moves to the group's heading; every contact
  state's text by its code; no `disabled`; the address of the answer highlighted; clearing a field's error removes its id from the field's `aria-describedby` (the artifact leaves it behind).
- **Other branches:** the retry and the load-error component on the pages of the account, trading and admin branches.

## What stage 4 built (branch 6, `feature/web-design-help-contact`, 2026-11-18)

The help page and the contact page, in code, on the DNA, as approved in the two rounds above. The plan was approved by the user on
2026-11-18; no QA agent (UI, and one value added to a closed list). The header and the footer are the ones branch 2 built.

**Where it lives**

| Piece            | File                                                            | What it is                                                                                                                                                                                                           |
| ---------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The help page    | `pages/help/`                                                   | `HelpPage` (the head, the grid), `StopBox`, `HelpIndex`, `HelpGroups`, `HelpAnswer`, `HelpEndCard`, `groupIcons`.                                                                                                    |
| Its words        | `help/content.ts`, `help/pageContent.ts`                        | The questions and answers (`HELP_STOP` is the stop answer, out of its group; `HELP_ITEMS` is all fifteen) and the title, the index's name, the end card.                                                             |
| The index        | `dna/document/DocumentIndex.tsx`                                | The index of the legal documents with four optional props: the word before the count (`unit`), the navigation's name (`label`), a picture and a count per row (`rows`) and the grid's class. Defaults are unchanged. |
| The contact page | `pages/contact/`                                                | `ContactPage` (loading, form or sent, in one `SignInPage`), `ContactForm`, `ReplyAddress`, `ContactSent`, `useContactPage` (adds `failed` and `failures` for Or).                                                    |
| Its words        | `contact/content.ts`                                            | The sentences around the fields, the notice, the reply address, the ending. The checks' words stay in `validation.ts` and `api/messages.ts`.                                                                         |
| The topic        | `packages/shared/src/domain/contact.ts`, `lib/contactTopics.ts` | `accessibility` before `other`; the form, the API and the operator's inbox read the one list.                                                                                                                        |
| The robot        | `dna/icons/tabler/robot.svg`, `RobotIcon`                       | Tabler's robot (the user said yes to the download), for the "בוטים" statistic of the control panel. 27 icons.                                                                                                        |

**What I decided, for the user to know**

1. **The stop answer left its group** (rule 4): `HELP_STOP`, words unchanged, first on the page in the serious zone's note. The groups keep
   4, 3, 6 and 1 questions, and a test pins that none of the fifteen is lost or said twice.
2. **The index is the index of the documents, not a new one.** Four optional props, defaults unchanged (the legal pages' tests pass without a
   line edited). The bar's name had no space between "מתוך 4" and the heading ("...מתוך 4בוטים", the bug stage 3's review fixed in the
   sketch); it has one now, for both kinds of page.
3. **The end card is a card of its own, not `SignInCard`.** `SignInCard` is a whole page (the page's `h1`, the spring of a page arriving);
   at the bottom of a long page its spring would play out of sight. It is `Card` + `OrPeek` + the room Or needs.
4. **Icons of the groups:** information circle, robot, user, shield. The sketch drew Tabler's "help" (a question mark) for the first
   group; it is not among the icons and no icon was downloaded for it.
5. **The contact page is one `SignInPage` for the form and for the ending**, so Or smiles inside the card that held the form and the card
   does not arrive again. The loading state is the card without Or (`CardPage`).
6. **A topic for accessibility**, as the user decided on 2026-11-15, and the statement sends people to it (a new version of the statement,
   2026-11-18, with its fingerprint added). **The security log keeps the topic like any other; the user decided that on 2026-11-18**, and the
   question - a disability named in a log that outlives the account - is on the lawyer's list (`docs/legal.md`, "Before launch"; L8).
7. **The select is held with `aria-disabled` while the message is sent** (the sketch left it for stage 4), with the `locked` prop the DNA
   already had; nothing on the page is `disabled`.

**The browser walk** (a temporary harness with stub clients, deleted after): both pages at 1280, 390 and 320 px, light and dark; the visitor
and the account (verified and not); every state of the form (empty, errors, sending, refused, sent, the session check that takes long). It
found three things, fixed with tests: a select that was grey all the time (`:read-only` matches every select, so the held look of a text
field was on it always - `controlClassName` now keeps that look for text fields only); the address on the "sent" page could leave its full
stop alone on a line and a long address pushed the page sideways at 320 px (the stop is joined to the address, a long one breaks inside
itself); and a link reached backwards could be focused behind the bars (below). Held: one `h1` per page, headings one level at a time, no
sideways scroll at 390 and 320 px, every target 44 px (an inline link has its invisible area), no duplicate id, every `aria-*` reference
points at something, text contrast 5.07:1 at the lowest in light and 7.36:1 in dark, a choice in the index puts the heading 89 px from the
top (130 px under the bar on a phone) and focus on it, the bar opens by keyboard and Escape closes it and gives the focus back.

**The reviews.** `accessibility-review`: the page set its scroll padding to 0 and let only a heading clear the bars that stay at the top,
so a link reached with Shift+Tab could be focused behind them. The page now keeps the band clear (65 px, 114 on a phone) and a heading adds
only its air (24 px, 16 on a phone); in Chrome a link reached backwards moved from behind the bar to its edge - the rest is the browser's own
(WCAG 2.2's 2.4.11 is beyond the 2.1 target). `design-critique`: nothing critical; the substituted icon and the width are written above.
`/code-review` (high effort) found five things, all small: one fixed (a block body around a single return), four left on purpose (below).
`/security-review` found nothing: no new route, field, host, script or dependency; every text is a React text child, no `innerHTML`; the
robot is paths only; the one value added to a closed list is validated by the same schema in the API.

**Left on purpose, and what was not measured**

- **The last group is marked only while the reader passes it.** The index follows the section that crosses the middle of the screen; the
  last group (one question) is followed by the end card, so a jump to the bottom (End, a reload there) leaves group 3 marked. Choosing the
  group, or scrolling to it, marks it.
- **The session-check card and the form are two `h1` elements**, so a focus put on the first is lost when the check ends; that happens only
  on a direct load, since a client-side navigation already knows the session.
- **The legal page's test keeps its own copy of the observer fake**, so that "the legal pages' tests pass unchanged" stays visible.
- **`ContactForm` is given the hook's state spread**, though its type names only what it reads.
- **Not measured:** axe (not installed), the motion (Or's spring and the hop; the pane draws late frames, and the smooth scroll to a group
  did not run in it at 1280 px - the landing was checked with an instant jump), a real screen reader (what it says for an index row and for
  the bar), Windows high-contrast mode, a phone.
