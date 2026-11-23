# The conversation with the client (stage 3, `feature/design-support-thread`)

The user's idea of 2026-11-01: a kind of chat with the client in the inbox, in addition to email, with a screen for each side. Designed in its own
branch after the operator's screens (`docs/design/admin.md`). **Docs only**: nothing in `apps/api` or `apps/web` changes, and stage 4 builds it.
Method as everywhere in stage 3: sketches in private artifacts, my pick with reasons, the user decides, and only then the document.

- The client's side, five layouts (the user chose layout 1): https://claude.ai/artifact/K9TD73AUSZkPF8E99czCba
- The operator's side, in the chosen layout: https://claude.ai/artifact/AzUQmj6syar7hrYNyDVcr5

## The plan the user approved (2026-11-02, "מאשר")

Ten decisions, all my recommendations, and one decision about H6:

1. **Only for a signed-in account.** A visitor has no session and stays with email: nothing of the conversation reaches an address nobody proved.
2. **An asynchronous thread, not a live chat.** No "typing...", no "online", no promised time of reply (H1). A waiting thread says so.
3. **Text only, both ways.** No files and no links; a sent message is neither edited nor deleted.
4. **A fixed line in every conversation:** the support gives no investment advice and never asks for a password, a code or a key. A text shaped
   like a key is refused on the operator's side too (the contact form's rule, `looksLikeSecret`).
5. **The client sees "התמיכה"**, never the operator's name. The API returns no name of who answered, in either direction.
6. **A client's message in a handled thread opens it again.** The operator cannot write into a closed thread, so the list "שטופלו" stays an archive.
7. **The personal-data map first** (L8, L9): the replies and the time they were read are classified in the same change that adds them.
8. **A limit of replies a day per account** (S3), beside the five new messages a day. The number is set when it is built; "the limit is reached" is
   designed now.
9. **The email notice of a reply waits for a real mail provider** (stage 7). Until then the sign in the bar is an icon, a number and words.
10. **Nothing of the conversation stays on the device** after a sign-out (S9).

**H6 (decided with the plan): no word filter and no report button for this feature.** One person's text reaches only the operator, and the
operator's reply reaches only that person; no third person ever reads it, and every reply is recorded in the security log before it is sent. So H6
stays "Not yet": it applies to the first feature that shows a person's text to **another person** (`docs/compliance.md`).

## Round 1: the client's side, five layouts (decided 2026-11-02)

One artifact, a tab per layout, 12 states each (a new reply, everything read, waiting, a closed thread, a long conversation, nothing yet, sending, a
failed send, a key-shaped text, the daily limit, loading, an error), light and dark, full width and phone. Each layout with its cost:

1. **A list and a reader** (the user's choice, my pick). A page "הפניות שלי": the threads on one side (the topic, when, the last line, the state in
   words) and the open conversation beside them with its box. On a phone the list is a page and a row opens the thread's page, with a link back.
2. **A chat:** one conversation in bubbles, a row of buttons to change thread. The cost: bubbles on two sides look like a live conversation while an
   answer may take days, and the state of the other threads hides in the buttons.
3. **Letters:** a card per thread, opened in place, each message its own letter. The cost: several open cards make a long page, each with a box.
4. **A tab of the account page,** the thread on its own page as a timeline of dots. The cost: it is hidden under "החשבון שלי", two steps to the thread.
5. **A drawer** over any page (a dialog). The cost: the dearest for accessibility (a focus trap, the page behind made inert, Escape and the focus
   back), it covers the pages of bots and money, and it has no address of its own.

**Why layout 1 (my three reasons, accepted):** the same component on both sides (a list with a panel and a reader are already approved for the
operator, rule 18, and are built once in stage 4); the conversation is slow, and a list shows at once what waits, what was answered and what is
closed; and there is no sign of a live chat, so the design promises nothing the service does not. Its cost, said at the time: it looks less like a
chat than the user's idea. Bubbles inside the reader were offered as a mix and not asked for.

### The page of the client (layout 1)

- **The title "הפניות שלי"** and an outline "פנייה חדשה" that leads to the contact page (where a first message is still written). The orange is
  "שליחה" in the box, the only one on the screen; in the empty state "פנייה חדשה" is the orange, because it is then the only act.
- **A row:** the topic, the time of the last message, "אתם:" or "התמיכה:" and the whole text on one line (cut by the width; the first line alone was
  only a greeting), and a flag in words: "תשובה חדשה" (to notice), "ממתינה לתשובה" (quiet), "נענתה" (quiet), "נסגרה" (in order).
- **The reader:** the topic and its flag, "נפתחה ... · N הודעות", the messages as an ordered list in time order, each with who wrote it **in words**
  ("אתם", "התמיכה") and when, the support's with a green edge on the start side (a second sign, never the only one), a note while the thread waits, and the
  box. A waiting thread says: sent, not answered yet, no promised time, and a running bot can be paused on the bots page without waiting.
- **The box:** the label "התשובה שלכם" (in a closed thread "הודעה חדשה", with the note that writing opens it again), "עד 2,000 תווים", the fixed line
  of the support, the notice of who reads it and how long it is kept with the link to the privacy policy (L5), and "שליחה". Busy is read-only and
  `aria-disabled`, never `disabled`; the text stays on every failure; a key-shaped text is an error under the field (the contact form's sentence);
  "the limit of today" is an info alert and the field is read-only. **No `maxlength`:** it would cut a pasted text without a word; the error says the limit.
- **The sign of a new reply** is on the "הפניות" link in the bar: a number (no bell: the user dropped it on 2026-11-23) and the words "תשובה חדשה אחת" for a screen reader. On a phone,
  where the links are in the menu, the same number is a badge on the menu button and the menu's row carries the sign too.

## Round 2: the operator's side (approved 2026-11-02)

The inbox of `docs/design/admin.md` with the conversation in its reader. One layout, 15 states: open (with more, and the last page), handled, nothing
open, nothing handled, a long thread, a visitor's message (no thread), a deleted account, sending, a failed send (no connection), a failed record in the log, a
key-shaped text, a failed "סימון כטופלה", loading, an error. The box and "סימון כטופלה" work in the sketch.

- **A message of an account is a thread:** the messages of the client and of the support in time order and the box under them. A visitor's message
  has no thread and keeps "השב במייל"; a deleted account's has neither.
- **One filled button, "שליחת תשובה"** (rule 9). "סימון כטופלה" stays an outline and is not asked (rule 21); it comes after the box: reply, then close.
- **Whose turn it is, in words and an icon:** "ממתינה לתשובה שלכם" (to notice), "ממתינה ללקוח" (quiet), "נפתחה מחדש" (to notice, when the client wrote
  into a closed thread). The "פניות" link in the bar carries the number of threads that wait for the operator, with the words.
- **A reply is recorded in the security log before it is sent,** like every look and the one write of the inbox. If the record fails, the reply is not
  sent and the text stays in the box: a state of its own ("התשובה לא נשלחה, כי אי אפשר היה לרשום אותה ביומן האבטחה").
- **Text only, a key-shaped text refused,** the fixed line, and "הלקוח יראה את התשובה כ"התמיכה", בלי שמכם".
- **A handled thread has no box:** a note says the client's next message opens it again.
- **The operator's rule stays** on the page: change nothing in an account because of a message from someone who did not sign in. A thread of an account is
  written by its owner, but the answer is always in the conversation and never a change in the account.
- **The phone** is a list page and a thread page with a link back, instead of the cards of the approved inbox: a conversation with a box is not a card.

## The rules these pages set

In `docs/design.md`, rules 22 to 24:

1. **A conversation is a list and a reader, the same on both sides.** The messages are an ordered list with the writer named in words; the support's
   message has the brand edge; the box is under the thread; **a panel that holds a form is never sticky** (a thread taller than the screen would hide the box);
   on a phone the list and the thread are two pages.
2. **A count on a link of the bar is an icon, a number and words,** the number `aria-hidden` and the words for a screen reader (so it is not read twice);
   on a phone it is also a badge on the menu button. It is read when a page loads and is never announced live: the conversation is asynchronous.
3. **A text box never cuts what is pasted.** No `maxlength`; the error under the field says the limit (as the contact form does).

## The reviews that closed the branch (2026-11-02)

`design-critique` and `accessibility-review` on both artifacts, measured in a real browser in every state in two themes, full width and 390 px: the
client's side in its five layouts (the layout chosen: 48 screens), the operator's 60, and a structure audit (landmarks, headings, ids and every `aria-*`
reference, names, lists, the two renderings of a list, the dialog of layout 5) on each: 60 and 30 screens, in both widths.

- **Held:** no sideways scroll; every target at least 44 px; the lowest text contrast 5.07:1 in the layout chosen and in the operator's (4.69:1 in the
  layouts that were not chosen); one `h1` and the headings in order; every `aria-controls`, `aria-describedby` and `aria-labelledby` points at something that
  exists; every list carries `role="list"`; the writer of a message is in words, never by side or colour; every flag has words and an icon; the reply field
  has its label, its hint and its error tied to it, and a busy box is read-only and `aria-disabled`.
- **Fixed in the sketches:**
  - The panel beside the list was sticky (rule 18 of the inbox): with a thread and a box taller than the screen, the bottom of the box could not be reached. A
    panel with a form is now never sticky.
  - The sign read its number twice ("הפניות 1 תשובה חדשה אחת"): the visible number is `aria-hidden`.
  - `maxlength` cut a pasted text silently: gone, and the error names the limit.
  - A row showed only the first line of the last message (a greeting): it shows the whole text on one line.
  - The client's reader had no edge on the support's messages and the operator's had: the same now. The operator's reader had no "נפתחה ... · N הודעות" line.
- **For stage 4, written here because a sketch cannot show it:** after a successful send the box is empty, the focus stays in it and the site's announcer says
  "התשובה נשלחה"; after a failed send the alert is `role="alert"` and the focus goes to the box (a key-shaped text: to the field, with its error); choosing a row
  changes the reader and says "הפנייה נפתחה: ..." through the announcer (as `docs/design/admin.md` writes for the inbox); on a phone the thread's page takes the
  focus on its title and "לכל הפניות" returns it to the row.
- **Left on purpose:**
  - **No live update.** A reply that arrives while the page is open does not appear and is not announced; the sign is read when a page loads. A live reply would
    be a promise of a chat that the design does not make.
  - A list of 50 rows is 50 stops with the Tab key, as in the inbox today.
  - The note that the reply is recorded before it is sent repeats, in the box, what the top note of the page says: it is where it matters.
  - The layouts that were not chosen were not corrected further.
- **Not measured:** a real screen reader (VoiceOver, NVDA, TalkBack), Windows high contrast mode, the system's own textarea resize handle in right-to-left in
  Safari and Firefox, an outside audit.

## What stage 4 builds

- **Data:** the replies in a collection of their own (the text, which side wrote it, when, the operator's account for the log only), and on the message the time of
  the last reply, who wrote it, when the person read it and when it was reopened. Every field is classified in `personal-data-map.ts` in the same change: the
  person's copy holds their messages, the support's replies and the time read, **never the operator's identity**; erasing the account erases them; a test fails for
  a field that is not in the map.
- **API (a proposal for the plan of the build):** the person's own threads and one thread (`no-store`, an allowlisted answer in two layers, as the operator's
  windows), a reply (strict body, `looksLikeSecret` refused, a limit a day per account, a reply to a handled thread reopens it), "read"; the operator's reply (an
  admin with two-factor, recorded through `recordStrict` BEFORE it is stored and awaited, so a failed record is a failed reply). Every index ends in `_id`.
- **Web:** the page of the client (`pages/messages/`, a list and a reader), the reader of the inbox extended with the thread and the box, a shared thread
  component for both sides, the sign on the link and on the menu button, the announcements above, and the privacy policy's new section (its version moves, so
  everyone is asked to accept it again).
- **Tests:** the writer of a message is always in words; the support's reply never carries the operator's identity; a visitor's message has no box; a handled
  thread has no operator's box and a client's message reopens it; a failed record is not a sent reply; the limit; a key-shaped text on both sides; the sign's
  words and its single reading; the focus after a send, after an error and after "back"; nothing of the conversation on the device after a sign-out.

## What stage 4 built (branch 10b, `feature/web-design-support-thread`, 2026-11-21)

The pages of the two sketches, on the API of `feature/support-thread-api` (`docs/admin.md`, "The conversation"). No QA agent: it is the pages only.

- **The person:** `/messages` ("הפניות שלי": the list and, from 900 px, the open conversation beside it; on a phone the rows are links) and `/messages/:id` (one
  conversation on a page of its own, with "לכל הפניות"). Both are under `RequireAuth` **alone**: any signed-in account, verified or not and with documents to
  accept or not, because the API asks for a session and nothing else (a test pins it). The ending of the contact form points a signed-in person to the page.
- **The operator:** the inbox's reader holds the conversation and the reply box; each row says whose turn it is; on a phone the cards are replaced by link
  rows and a page of its own, `/admin/messages/:id`, where "סימון כטופלה" keeps the operator on the page (the box goes, the note says the next message opens
  it again, the focus goes to the heading).
- **The bar:** the number and its words (the bell was dropped on the user's word, 2026-11-23: a pill with the digits alone), on "הפניות שלי" - or, for an admin with two-factor, on "פניות" (the number of conversations that wait for the
  support); a badge on the menu button on a phone. It is read on every navigation (the last request wins, an error hides it and says nothing) and never
  announced. The link is also in the bar of an account that has not verified its address (**decided by the user, 2026-11-21**: it often writes about the
  verification, and the answer stays on the site), with a menu that has no account row. An admin's bar keeps its six links: a seventh does not fit.
- **Parts:** `conversation/` (the words, the checks of a reply, the mapping of a failure by its **code**, `useReplyBox`), `dna/conversation/` (`Thread`,
  `ThreadHeading`, `ThreadFlag`, `ReplyBox`, `ReplyNote`), `api/threadsClient.ts` and the operator's additions, `contexts/UnreadCountContext.tsx` (below the
  sign-in, so a change of person rebuilds it: S9), `pages/messages/`, `pages/admin/messages/` (`SupportReader`, `useAdminThread`, `AdminThreadPage`),
  `lib/focusHandoff.ts`, and `bell.svg` (Tabler 3.48.0, the user's yes of 2026-11-20, C2).

**Decisions of the build** (mine, in the plan the user approved on 2026-11-21, unless said otherwise):

- **A closed conversation's note has no date**: the API tells the person nothing of when it was closed.
- **The bell is on both sides**: one icon for "something waits for you", and no second download. Since 2026-11-23 it is only on the conversation's
  flag (`ThreadFlag`); the bar's number has no icon.
- **A reply uses the shared rules** (`contactReplySchema`: one character is enough, 2,000 at most, plain text) and not the first message's ten. A text that is
  too long is never cut: there is no `maxlength`, and the error names the limit.
- **A send cannot start twice**, even for two events of one tick: `aria-disabled` stops a press only after the next draw, and each duplicate would cost one of
  the 50 replies of the day and, on the operator's side, an entry of the log.
- **The page branches on the error code, never the status**: the daily limit (429, the field turns read-only) is not the limit per address (429, an alert);
  a reply that could not be recorded (503) is not the service being down (503); a conversation closed under a reply is loaded again.
- **"Read" is sent only once the conversation is on screen**, with the time of the last message **of the answer**, never the clock; then the row flips and the
  number is asked again. On a wide screen the first row is shown at once, so it counts as read, and for the operator **opening it is a recorded look**
  (`admin.message_view`) at once. A phone opens nothing it was not asked to. The operator's conversation is asked for **once for each message**: not again for a
  re-render or the window crossing 900 px.
- **"Back" hands the focus to the row** (`lib/focusHandoff.ts`: the router state names the conversation, and `RouteFocus` leaves the focus to the page, which puts it
  on the row once the list is there, or on the heading when the row is not).
- **The reader is neither sticky nor a scroll box** (rule 22): a 3,149 px conversation keeps its box reachable by the page's own scroll.
- **The list of the person has "load more"** for the API's cursor, so past fifty the older conversations are never lost in silence.

**The walk** (the Browser pane, the real app on a temporary harness that answered the API from memory and was deleted; 1100, 1024, 900, 899 and 390 px, light and
true dark, and the bar at 719/720, 899/900 and 1039/1040): no sideways scroll, no repeated id, no broken `aria-*` but the phone menu's (pre-existing), one `h1`,
headings in order, no `disabled`, every list with `role="list"`, the lowest contrast 5.07:1 light and 6.51:1 dark, the layout switches exactly at 900 and not at 899.
The send, offline, limit-of-the-day, not-recorded, closed and reopened flows were run with real events. **The walk found two things the tests could not, both fixed:**
a person's bar (three links, a bell with a number, the name, the way out) overflowed the window by up to 15 px at 720 px and needs 880 px at its widest, so its links
now sit in the bar from 900 px and in the menu below it; an admin's bar overflowed at 1040 px with a 27-character name and a two-digit number, so the name leaves the bar
below 1280 px (the link is its icon, and its name stays for a screen reader) and the number the eye reads is never wider than "99+". It also showed "שליחה" narrow on a
phone, where the sketch has it full width (fixed). The pane's screenshot of a 390 px window is cropped on the right; the phone was seen through the real app in an
iframe of that width.

**The reviews:** the accessibility review found no critical and no major thing and three minor ones, left on purpose: the "שולחים..." status arrives with its text (every
outcome is said anyway), a keyboard user passes every row of a long list to reach the box (as in the inbox), and what could not be measured; the design critique found nothing
to change and one state not walked (the person's empty state, covered by tests). **Not seen:** a real screen reader on the send and error flows, Windows high contrast, a
320 px window, an axe run, the empty state in a browser.

**Known, and done in branch 13 (2026-11-22):** the list, panel and row components of a wide list lived in `dna/admin/` and the person's page imported them from there; they
are now `dna/lists/` (`RowsCard`, `PickRow`, `SplitView`, `SidePanel`) and `dna/ui/PlainText.tsx`, a pure move.

## Decided at the build

- **The number of replies a day** per account: 50, and none for the operator (an admin with two-factor, every reply in the log). Decided by the user, 2026-11-20.
- **The name of the link** in the client's bar: "הפניות שלי". Decided by the user, 2026-11-20.
- **The privacy policy's text** for the conversation: written in `feature/support-thread-api` (version 2026-11-21); the lawyer's review is still open (L1, L5, L7).

## Open for the user

- **The notice by email** of a new reply: stage 7, with a real mail provider.
- **The lawyer's review** of the privacy policy's text for the conversation (L1, L5, L7).
- **Carried over:** `imageUrl` of a strategy, Or's idle sway (WCAG 2.2.2), the site's name and logo, and the identifier, the secret and the alert message (stage 5).
