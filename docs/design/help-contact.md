# The help and contact pages (stage 3, `feature/design-help-contact`)

The design of the page that answers people's questions (`/help`) and of the page where they write to the operator
(`/contact`), plus the one rule for the lists of the whole site. It is built on the approved DNA (`docs/design.md`) and on the
rules of the sign-in, legal, system and home pages (`docs/design/auth.md`, `legal.md`, `system-pages.md`, `home.md`); nothing
here is in the code until stage 4, except the lists rule, which is code and test in this branch.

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
