# The operator's screens (stage 3, `feature/design-admin`)

The design of the five screens the operator works in - the list of people, one person's page, the security log, the consents report and
the inbox of messages - which exist in the code today (`apps/web/src/pages/admin/`, described in `docs/admin.md`). It is built on the
approved DNA (`docs/design.md`) and on the rules of the pages before it (`auth.md`, `legal.md`, `system-pages.md`, `home.md`,
`help-contact.md`, `account.md`, `trading.md`); nothing here is in the code until stage 4. Every page is a private artifact, drawn with the
site's own texts (`apps/web/src/**`, `api/messages.ts`) and all its states, in both themes, full width and on a phone, with invented
people (`example.com`, the documentation ranges of IP addresses). A text that is mine and not the site's is listed in each artifact, under
"כתבתי אני". The screens draw only the fields the API returns: no password, no hash, no browser of a consent click, no `handledBy`, no free
`metadata` (only the short `reason`). The operator's screens are a clean straight card with no character and no sticker (`docs/design.md`,
rules 2 and 14).

## Round 1: the list of people (decided 2026-10-31)

https://claude.ai/artifact/BEqrdCLhY2e6L9iVnLhCVF - five layouts in one artifact, each in 8 states (a page with more, the last page, a
filter from the consents report, suspended accounts, a search, nothing found, loading, an error).

1. cards (as in the code today), 2. a table, 3. rows in one card with an outline button, 4. a filter column with the active filters as
   chips, 5. a list with a panel beside it. My pick was 3 (rule 13 of `docs/design.md`, the same language as the strategies list); **the user
   liked 5** ("אני אהבתי את אופציה 5", 2026-10-31; read as the choice and confirmed by the approvals after it), and the choice is applied to this page and, with the adjustments below, to the inbox.

**The chosen layout.** A search card on top (the search, the account's state, the documents' state, "חיפוש" - the one filled button), the
note that every look is recorded and that what was typed is not, then the count ("מוצגים N משתמשים · יש עוד") and the list. On a wide
screen (from 900 px) the list is rows of buttons - the address, the name and only the flags that are out of the ordinary - and beside it a
panel for the selected person: the address, the name, the flags, then the facts the list already holds (the account's state, whether the
address is verified, two-factor, the documents, when they registered, when they last signed in, how many bots) and an outline button "לדף
המלא". **The panel shows only what the list already has**, so opening it is not a look at the person and is not recorded; it says so, and
that the full page adds the consents, the bots and the security events and is recorded. On a phone there is no panel: the row is a link to
the page. The selected row has a thick edge and `aria-current="true"`; the first row is selected when the page opens.

**The filters** are the ones of the code, in the same order: they live in the address, the search does not (what was typed is somebody's
address and goes only to the history entry of this browser, `docs/admin.md`). Taken from the runner-up (layout 4) and **not** adopted: the
removable chips of the active filters; the page tells the same thing in the count and in the fields' values. Left for the user to ask for.

**Flags** are words, an icon and an edge (rule 20): suspended (red edge, a cross), closing and unverified address and "לא אישר את המסמכים
בתוקף" (dark edge, an alert icon), "מנהל" and "אימות דו-שלבי" (a thin edge). An active, verified account that accepted the documents has
no flag and says nothing.

## Round 2: one person's page (approved 2026-11-01)

https://claude.ai/artifact/GWawwRe5kCBBaNLZ6ebNUy - 10 states: a full account, one that has not accepted the documents, a suspended one
with a bot that lost its connection, a new one with an unverified address, an operator who signs in with a password and Google, an account
with no consents, bots or events, one with more than the page shows (every list cut), loading, "המשתמש לא נמצא. ייתכן שהחשבון נמחק", and no
connection.

The page opens with "לכל המשתמשים", the title, and - only once the data arrived - "הצפייה בדף הזה נרשמה ביומן האבטחה." (the look is recorded
before the answer, so a page that did not load was not looked at). On a wide screen the account card is on the end side, in the same order as
the panel of the list, and three cards of lists on the start side; on a phone one column with the account first. There is **no filled
button**: the page only reads. The two links of the log ("כל היומן של החשבון", "מי צפה בחשבון הזה") are text links with a 44 px target.

**Mine, and put to the user (approved):**

- **The bots come before the consents.** The code has the consents first. What the operator is asked most is "why does my bot not work", and
  the consents are evidence that is looked for rarely. `docs/admin.md` follows it when stage 4 builds it (it describes the code, which still has the consents first).
- **"המוצר סגור בפניו עד שיאשר" is a bordered note across the whole row** of the documents, with an alert icon, and the two versions on
  their own lines under it ("תנאים: ...", "פרטיות: ..."). It is the first fact support asks about, so it does not sit in a narrow value column.

A bot's flags: "פעיל" (green edge, a check), "מושהה" and "מנוטרל" (a thin edge, a pause or power icon), "האסטרטגיה כובתה" (dark edge) and
"אין קישוריות" (red edge). A failed event has "נכשל" in a red edge and its short reason in a monospace face; an action is shown in a
monospace face because it is a code.

## Round 3: the security log, the consents report and the inbox (approved 2026-11-01, "מאשר")

### The security log

https://claude.ai/artifact/KSMzRqQRnLEGAXbWuN4u2P - 11 states: a page with more, the last page, failed sign-ins (an action and a result), the
entries of one account, who looked at one account, a range of days that ends before it starts (an error under "עד תאריך (כולל)", with an
icon and words), nothing found, "load more" waiting and failing, loading, no connection.

A filter card (the action by area, the result, the range of days; "סינון" is the one filled button, "ניקוי כל הסינונים" a text button when
anything is set), the two filters that come from a person's page as rows above the list ("רק אירועים בחשבון ...", "רק אירועים על החשבון
..." with "הסרת הסינון"), the note, the count, and the entries as **rows in one card**: on a wide screen three columns (when and from where,
what happened, who and about whom), on a phone the three in a stack with what happened first. **No side panel, unlike the list of people:**
an entry has no page of its own and everything it has is in its row. An action the page has no words for (a newer API) is shown as it came,
as its code, without a second line of code.

### The consents report

https://claude.ai/artifact/WRY9PNcHo3tefJga4QyVxd - 9 states: a normal report, everyone accepted, the proof check failing for one account and
for three, many accounts with few closed ("<1%"), no accounts yet (dashes), loading, a refresh waiting, no connection.

Clean cards of counts, no character: the accounts (a tile each for the total, the open and the closed ones), "מי לא אישר" as an outline
button (the card's one action, to `/admin/users?legal=pending`) or "כל החשבונות אישרו את המסמכים בתוקף."; the terms and the privacy
policy side by side on a wide screen, each with the version in force, a thin bar, three tiles (accepted the version in force, accepted
another, never) and the count per version with "בתוקף" on the one in force; the risk disclosure with two groups of four tiles (all the bots,
and those running now); the proof check ("תקין" with a green edge, or an alert in a thick red edge with the text of the code); and "רענון".
A tile is the words on top, a **number in `<bdi class="num">`** and its share; a share is rounded down ("100%" means everyone), "<1%" for
someone who is there, a dash when there is nobody to take a share of. **The bar is decoration only** (`aria-hidden`): all it says is written
in the tiles beside it, and it never carries a meaning by colour. On a phone a tile is one line (the words at the start, the number and the
share at the end). While a refresh runs the content is a spinner and the button stays, `aria-disabled`, so the focus is not taken from
under the keyboard.

The numbers in the artifact are invented and are marked so; the page shows only counts the API returns (H1).

### The inbox

https://claude.ai/artifact/8m7t8XHWqUfqC7fBGKjBeW - 11 states: open ones (with more, and the last page), the handled ones, nothing open,
nothing handled, marking in progress, marking failed (an alert inside the message), "load more" waiting and failing, loading, no connection.

The chosen layout of the list of people, as a reader: a list of messages on the start side (the topic, when, who wrote, the first line,
the flags) and the open message in a panel beside it (the sender, the whole text, when, "השב במייל", "סימון כטופלה"). On a phone there is no
panel: each message is a whole card, as in the code today. The two tabs "פתוחות" and "שטופלו" are a group of buttons (in the code they are
the same two links). The operator's rule stays on the page in a note with an icon: do not change anything in an account because of a message
from someone who did not sign in; reply to the address registered on the account and check that the writer is its owner.

- **"סימון כטופלה" is not asked** (the user: "סומך על דעתך"; rule 21). Nothing is deleted, the message stays readable under "שטופלו", and
  there is nothing to undo. After the press the focus goes to the next message (or the one before it, or the title when the list is empty)
  and a screen reader hears "הפנייה סומנה כטופלה"; the sketch does exactly this and can be tried in the "פתוחות" state. The cost: a press
  by mistake moves a message to the other list without asking, and every press writes a line in the log.
- **The text of a visitor is text only**: each line has its own direction and an address inside it (the first message has one) is not a
  link. A visitor's address has the flag "כתובת לא מאומתת"; an account whose address nobody verified has "הכתובת בחשבון לא אומתה"; a verified
  one has "חשבון מאומת". A message of a deleted account has "חשבון שנמחק" and its id, and **no reply link**, because there is no address.
- **Mine:** the first line of the text as a preview in each row (plain text, one line), the tabs as buttons, and the split layout.

## The rules these pages set

For the pages after them (and in `docs/design.md`, rules 18 to 21):

1. **A list of people or messages with a panel** (rule 18): rows of buttons on a wide screen, `aria-current="true"` on the selected one and
   `aria-controls` the panel; on a phone a link or a whole card. The panel shows only what the row already has.
2. **A log is rows in one card**, three columns on a wide screen, a stack on a phone; no panel where the row holds everything (rule 19).
3. **A flag is words, an icon and an edge**; the orange never marks a state (rule 20).
4. **An act that moves a record between two lists and loses nothing is not asked** (rule 21); the focus moves on and it is announced.
5. **A number is `<bdi class="num">`; a share rounds down**; "<1%" and a dash have their own wording; a bar is decoration.
6. **A page that reads one account says, after the data arrived, that the look was recorded.** A page that did not load says nothing of it.

## The reviews that closed the branch (2026-11-01)

`design-critique` and `accessibility-review` on the five artifacts, measured in a real browser in every state in two themes, full width and
390 px (the list of people 160 screens in its five layouts, the person's page 40, the log 44, the report 36, the inbox 44), and a structure
audit (landmarks, headings, ids and every `aria-*` reference, names, lists, the two renderings of a list) on each.

- **Held:** no sideways scroll; every target at least 44 px; the lowest text contrast 5.07:1; one `h1` and the headings in order (the
  report's tile groups are `h3` under their card's `h2`); no repeated id, and every `aria-controls`, `aria-describedby` and
  `aria-labelledby` points at something that exists; the duplicates of a list (the row of a phone and the row of a wide screen) are
  `display: none` and so are not in the tree; every field has a name (the range of days in a `fieldset` with a legend, and its error tied to
  its field); every list carries `role="list"`; every icon `aria-hidden`; `aria-current` is `page` on a tab and `true` on the selected row;
  each "סימון כטופלה" has its own name (the topic and who wrote); no screen has more than one filled button; the reduced-motion rule stops
  the spinner.
- **Fixed in the sketches:**
  - The log's wide screen left an empty strip between what happened and who did it: the third column now grows with the page.
  - The report's tiles on a phone were tall stacks of three lines each: one line a tile.
  - The note of the documents in a person's account sat in a narrow column and wrapped over four lines: a row of its own.
  - An address written in a block with its own direction stood at the wrong edge in right-to-left text: it is an isolated inline item.
- **For stage 4, written here because the sketch cannot show it:** choosing a row of the list (a person, a message) changes a panel and
  says nothing; the built page announces it with the site's announcer ("נבחר: ..." and "הפנייה נפתחה: ... מאת ..."), the way the
  list already announces its count and a marked message.
- **Left on purpose:**
  - A list of 50 buttons is 50 stops with the Tab key, as the list of links is in the code today; the filter comes before it and "load more"
    after it. A single stop with the arrows (a roving index) is not needed yet.
  - The preview line of a message is cut to one line and is plain text.
  - A row of the log takes the focus only from code (after "load more"), like the entries in the code today.
  - The date fields are the system's: only the closed field is styled.
- **Not measured:** a real screen reader (VoiceOver, NVDA, TalkBack) - in particular what is announced on a selection - Windows
  high-contrast mode, the system's date picker and select popups in right-to-left in Safari and Firefox, an outside audit.

## What this branch leaves for later

- **Stage 4, components:** a flag (`FlagPill`: four kinds, the icon by kind); a list with a panel, with the phone's fallback (the same
  data in both, one source); the filter card with its fields and errors; a row of the log; a tile of a number with its share; the reader of
  a message. The order of the person's cards changes to bots, consents, events, and `docs/admin.md` is updated in the same change.
- **Tests (stage 4):** a flag never lacks its words; the selected row has `aria-current` and the panel follows it; both renderings of a list
  show the same people; the focus after "load more" and after marking handled (the code tests them today); the announcements on a selection;
  the share's rounding ("100%", "<1%", a dash) and "חשבון אחד" (they are tested today); one filled button per screen.
- **Not removed, not renamed:** no route, no field and no text of the five screens changes; this branch changes how they look and the order
  of one page's cards.
- **A conversation with the client** (the user's idea, 2026-11-01): see below.

## Open for the user

- **A conversation with the client in the inbox, in addition to the email** (the user, 2026-11-01): decided to be designed **in its own
  branch after this one**, `feature/design-support-thread` (`docs/roadmap.md`). My recommendations for it, not decided yet: only for an account
  that is signed in (a visitor has no session and stays with email); an asynchronous thread, not a live chat; a reply box and "שליחה" in the
  reader of the inbox, and a page of the thread in the person's account with a sign of a new reply in the header; a mark on the thread that
  the operator gives no investment advice; and the law's side, which the branch must settle first - the new stored text and read time in
  the personal-data map (L8), the person's copy and erasure (L9), the privacy policy's text and version, a way to report and the filter
  question (H6), and a limit of rate. The notice by email of a new reply needs a real mail provider (stage 7).
- **Carried over:** the field `imageUrl` of a strategy (`trading.md`), Or's idle sway (WCAG 2.2.2), the site's name and logo, and the
  identifier, the secret and the alert message (stage 5).
