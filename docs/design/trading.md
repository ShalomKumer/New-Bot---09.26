# The trading pages (stage 3, `feature/design-trading`)

The design of the pages a person trades through - the strategies, one strategy, starting to trade, switching the trading account,
"my bots" - and of the operator's tools behind them: a new strategy, the management panel of a strategy, the list of time frames,
and the guide editor. It is built on the approved DNA (`docs/design.md`) and on the rules of the pages before it
(`docs/design/auth.md`, `legal.md`, `system-pages.md`, `home.md`, `help-contact.md`, `account.md`); nothing here is in the code
until stage 4. Every page is a private artifact, drawn with the site's own texts (`apps/web/src/**`, `api/messages.ts`) and all its
states, in both themes, full width and on a phone. A text that is mine and not the site's is listed in the artifact, under "כתבתי
אני".

## Round 1: the strategies pages (decided 2026-10-26)

Five layouts, in one artifact (https://claude.ai/artifact/XzEuEY26sWNFzSCH3Y31Co): **רשימה** (rows in one card; my pick),
**כרטיסים**, **טבלה**, **אב ובן** (the list beside the strategy), **מסנן** (a filter, small tiles, a column of steps). The user chose
**the list**, with the "what happens when you press" box from the filter layout on the page of one strategy.

- **The list:** one card of rows: a tile with a candle, the name, the short description, the pair, the time frame and the exchange,
  and an outline button at the end of the row. The risk box (the serious zone's mark) stands above the list and on the page of one
  strategy. For the operator each row also shows its status, and a filled "אסטרטגיה חדשה" opens the create page.
- **One strategy:** the details, the description, "מה קורה כשלוחצים" (three steps; the second is a sentence of the site's), the
  risk box and the orange "להתחיל לסחור". The orange is only here (rule 9 of `docs/design.md`); a row's button is an outline.
- **No picture.** A strategy has no image on the page: the field `imageUrl` of the code is not drawn (see "Open for the user").
- **No filter** is built. From about four strategies it can be added above the list without changing the rows.

## Round 2: starting to trade (decided 2026-10-27)

Six layouts of the flow (https://claude.ai/artifact/PEeqxc8yhfkVjhabWTdugc): **שלב אחר שלב**, **גלילה אחת**, **מדריך וטופס**,
**מפת שלבים**, **ציר שלבים** and **קולאז'**. The user chose **ציר שלבים** (a horizontal line of dots, one per step) after a note of
their own; it became my pick.

- **The timeline** sits above the card: a dot per step (choosing the exchange, each step of the guide, connecting the key), a check
  on what is done, the name under the dot on a wide screen. On a phone the dots stay and "שלב N מתוך M · name" is under them. A guide
  with more than eight steps (the code allows 30) turns the line into a bar that opens into a list. Every dot jumps, so "I already
  have a key, skip to the form" is a press on the last dot and the link is gone. The step the person is on is `aria-current="step"`.
- **The count includes the choice of the exchange as step 1** (mine; the code does not count it today).
- **Step 2 is "מצב המסחר" (added 2026-11-02, `docs/design/data-pages.md`):** automatic or manual per bot, two radio cards, nothing preselected, the dots after it locked until a choice is made (rule 28). It comes before the guide, so the jump "I already have a key" never skips it. The path that switches the account does not have it: the bot keeps its mode.
- **The key screen** has no character and no sticker (money and risk): the three sentences and the box that confirms them in one
  frame, an error under its field (icon, words, thick edge) and the focus on the first bad field. The orange is "הבא", and on the key
  screen "חיבור והתחלת מסחר".

## Round 3: the pages in every state (approved 2026-10-27)

The user: "אהבתי מאד איך שזה נראה". 18 + 39 + 29 states.

### My bots (https://claude.ai/artifact/LJmzrrMCgwcK3BLSvVttuj, 18 states)

A clean straight card for each bot, no character, no sticker (a page of money): the name and the status, the pair, the time frame, the
exchange and the sub-account, the notes it needs (the serious zone's mark for the one about positions), and at the bottom a switch
with the word "פעיל" or "לא פעיל" and three text actions.

- **Turning a bot off is a dialog** that says what follows, with the button "השבתת הבוט" (the user's decision). **Deleting a bot is the
  same dialog**: the title names the bot, the explanation, the sentence about positions in the serious zone's mark, "ביטול" first and
  focused, and the button that names the act. The turn-off button is a thick outline, not red (red is for deleting only, rule 9); the
  delete button is the red `danger` button with its shelf and a trash icon, as approved on the account page.
- **The switch blocks itself** in the three cases of today (the strategy was switched off, no connectivity, a form or a dialog is open)
  and says why in text tied to it. A blocked switch is a dashed outline and the word beside it says the state, so colour is not the only
  sign.
- **Replacing the key opens inside the card** (a grey area), not in a dialog: it is a form, not a confirmation. The switch is blocked
  while it is open.
- **"שינוי שם התת-חשבון" is removed from the card** (the user: "סומך על דעתך", 2026-10-27). The name is a label the person gives, it is
  not sent to the exchange, and it is set when the bot is made and when the account is switched. **Stage 4 drops the page's action and
  the route `PATCH /api/connections/:id/account`** (the user moved the route from the restructure to stage 4 on
  2026-11-03: a removal changes behaviour, and the restructure changes none; `docs/restructure.md`). The three actions left (replace key, switch account, delete)
  are text buttons with no menu hiding them: each is sometimes urgent (a key that was revoked); on a narrow screen they wrap.
  **Added with the pages of data (2026-11-02):** the bot's name is a link to its own page (`/bots/:id`, `docs/design/data-pages.md`), and the card says the mode in words ("מסחר אוטומטי" or "מסחר ידני"); the mode itself is changed on the bot's page, in its dialog. The card was not redrawn; stage 4 builds both.
- **No page-level banners** ("a strategy was switched off", "a strategy is back", "no connectivity") are drawn: every card says it
  itself, and the banner would repeat the same sentence three times on one screen. Easy to bring back.
- States: three bots, a bot that just started, none yet (a card with its sentence, a second line and an orange button to the
  strategies), problems (strategy switched off, no connectivity), a
  strategy that came back, a bot the system switched off, loading, a loading error, replacing a key (open, field errors, the exchange
  refused, done), the two dialogs (open, sending), an action that failed on a card, and a switch that is busy.

### One strategy and the list (https://claude.ai/artifact/NjgQMcLTPySPwjbANEPBki, 39 states)

For a user: three, one, eight or no strategies, loading, a loading error, a strategy with and without a description. For the operator:
a draft, a switched-off and a retired strategy in the list; an operator without two-factor sees the notice that closes the tools
(`requireRole('admin')` needs it). The management panel is on the page of one strategy and is drawn in round 4.

### Start trading and switch account (https://claude.ai/artifact/3jYRpniMhqNQNKQgfVmJai, 29 states)

One path for both, in the timeline. **Switching has two differences:** the key screen has no risk box and its button checks the key
("בדיקת המפתח והמשך"), and a last step, **"אישור ההחלפה"**, says what will change; only there is anything saved. The sentence "nothing is
saved until you confirm at the end" stays at the top of every step, with "ביטול וחזרה לבוטים".

- The three points about money and positions (the bot moves to the new account, the money does not move by itself, the old key is still
  valid) are in the serious zone's mark, in the site's own sentence; the current and the new account are two lines, one under the other.
- The orange is "אישור והחלפה"; "חזרה לעריכה" is an outline; "ביטול וחזרה לבוטים" is a text link that disappears while sending (leaving in
  the middle of a write hides the result). The bot's two answers at the confirmation: "the bot is in the middle of an action" (info,
  wait and press again) and "the account changed meanwhile" (an error). The last page: a success alert, the note about the old key and
  one orange button.
- States of the path: choosing the exchange; a step of the guide; the key screen (field errors, the exchange refused the key, sending,
  the sub-account is already connected); the guide loading, failing to load (carry on without it), not yet written, long (11 steps);
  the strategy is not active, a bot already runs on it; the operator's "עריכת המדריך".
- **The guide is one per exchange** and both paths show the same one; **only an operator with two-factor can edit it**, in both paths.
  The button "עריכת המדריך" is shown to that person only, and the server refuses a write or an upload from anyone else (already so in
  `guide.routes.ts`). Every signed-in user reads the guide, because it is part of their path.
- **A screenshot is shown no wider than a phone** (the user, 2026-12-08: at the column's full width the pictures of the Binance app were too
  big to look at): at most `max-w-sm` (24rem), centred, and as wide as the column where that is less (`dna/trading/GuideBlocks.tsx`). Every
  screenshot of today is of a phone app; a wide one from a computer would be shown small too, and would need this decided again.

## Round 4: the operator's tools (approved 2026-10-29)

The approval is read from the user's "ייאלה בא נמשיך" (2026-10-29) after the round was shown; the two questions under "Open for the user"
were not answered, and the design assumes my recommendations.

https://claude.ai/artifact/HzeJMTNW6o83Tozz3fLeou (33 states, two tabs) and the panel in the strategies artifact above. Drawn at my
judgment (the user: "סומך על שיקול דעתך"): the operator's screens are a clean straight card, no character, no sticker (rule 2 of
`docs/design.md`). The user then asked for the time-frame select, and postponed the identifier and the secret (below).

### A new strategy

One card: name, symbol, **time frame (a select)**, the identifier, a short and a full description (the last two are "לא חובה"). The
only filled button is "יצירת אסטרטגיה" (the same as "שליחה" in the contact form); after the creation the orange is "למעבר לדף האסטרטגיה".
Every field has a visible label, a hint and an error (an icon, words and a thick edge) tied to it; the focus goes to the first bad field;
while sending the fields are read-only and the button says "יוצרים…". An identifier that is taken is said at the top of the form, as today.

### The time frame: a select with an editable list (the user, 2026-10-27)

The select holds **יום, 4 שעות, שעה, 30 דקות** (`1D`, `4h`, `1h`, `30m`), each with its TradingView value beside the words. Under it a text
button, **"עריכת הרשימה"**, opens an editor inside the form (`aria-expanded`, `aria-controls`):

- The list is **one for the whole site**. A row is the words (made from the value: "4 שעות", "שעה", "יום"), the value and a red "הסרה"; a field
  adds a value in TradingView's format (`15m`, `4h`, `1D`, `1W`, `1M`) with the error texts of the code ("הפורמט חייב להיות כמו…") and
  "הטווח הזה כבר ברשימה". The list is kept **longest first** by itself, so there is nothing to order. The operator writes only the value.
- **Nothing changes until "שמירת הרשימה"** (an outline, the form's button stays the only filled one). "ביטול" closes and drops the draft
  without a dialog: it is a few rows (the guide editor, where an hour can be lost, asks). While saving the field is read-only and the
  buttons say "שומרים…"; a lost connection is an alert inside the editor.
- **At least one and at most twelve.** A button that cannot work is `aria-disabled` and the reason is written next to it ("חייב להישאר
  לפחות טווח אחד ברשימה", "ברשימה כבר 12 טווחים").
- **Removing a value that the form holds** clears the choice on the create page (and says so); on an existing strategy it **does not
  change the strategy**: the select keeps its value, marked "לא ברשימה", until another is chosen. The same select and editor are in the
  panel's "עריכת פרטים".
- Every change is announced in a polite line ("הטווח 4 שעות הוסר מהטיוטה. הרשימה תתעדכן רק אחרי השמירה."); the focus goes to the next
  row's button, or to the add field, and after saving to the select.
- **Stage 4:** a new list on the server, changed only by an operator with two-factor, each value checked by `botTimeframeSchema`
  (`packages/shared/src/domain/bot.ts`; the editor also writes `d` and `w` as `D` and `W` and takes up to three digits) with the limits
  above, and **classified in `personal-data-map.ts`** as the operator's setting, not personal data (a test fails for a model that is not
  in the map). **Decided in branch 8b (the user, 2026-11-20): a strategy's `timeframe` stays a format check**; the list is only the select's offer.

### The guide editor

The editor of the exchange guide, **one step at a time** (rebuilt in `feature/guide-step-editing`, the user's decisions of 2026-12-09, a sketch
approved the same day). Every step is a closed card: its title, what it holds ("2 פסקאות · תמונה אחת") and its actions. ONE step opens for
editing, with a draft of its own, its own **"שמירת השלב"** (the one filled button of the screen) and a text "ביטול"; the other steps wait and
the reason is written above them and tied to each locked button. Texts are the code's.

- **A closed step** holds its title and counts, "עריכת השלב" (an outline; its name for a reader adds the number, "עריכת השלב (שלב 2)", so it
  still starts with the visible words), move up and down, and delete. **An open step** has its title field at the top (kept, easier to
  edit), its items as boxes, "הוספת פסקה" and "הוספת תמונה לשלב" at its end.
- **Saving.** A step's save writes the saved guide with only that step replaced, against the version the last write left (`expectedVersion`),
  so the draft of a step never overwrites what is saved elsewhere. A new step is written only by its own save. **A move and a deletion of a
  step are written at once** (a deletion is asked about first, in the shared dialog: "ביטול" first and focused, "מחיקת השלב" red). One write
  at a time: a second press is dropped. Someone else saved first (`409`): the draft stays, the save is held, "טעינת הגרסה העדכנית" opens
  the guide as it is now.
- **Pictures.** Every item has **"הוספת תמונה"** beside "למעלה" and "למטה": the picture lands right after that item, and several can follow
  one another (each one after the one before). The step's end keeps one button too, so an empty new step can still get a picture. The
  button that was pressed says "מעלה תמונה..." while the picture is on its way. **A trash icon at the top corner of every picture**
  replaces the word button ("מחיקת התמונה (פריט 2 בשלב 1)"; the icon-only button has the full name for a reader and a 44 px target; red
  stays for deleting). A paragraph keeps the word button "מחיקת הפסקה". A new picture comes in with no description (a 2-row field), announced,
  and the focus goes to the description.
- **One step on a page of its own.** In the guide itself, an admin sees "עריכת השלב" beside "עריכת המדריך": it opens
  `/guides/:exchange/edit?return=…&step=<id>` with only that step, open; saved or cancelled, it goes back to the guide. A step that is not
  there (removed in the meantime) gets a note and a link to the whole editor, and opens nothing. The id is encoded, and the flow's own
  `step` stays inside the encoded `return=`.
- **Leaving with unsaved changes opens the shared dialog** (the cancel of a step that has changes, the header, Back): "להמשיך לערוך" first and
  focused (the safe act), "ביטול השינויים" a thick outline, not red (it does not delete what is saved). A step with no changes closes at once.
- **Errors before saving:** each bad field of the open step is marked in place (icon, words, thick edge); a list of links in the card jumps to
  the field and takes the focus; the numbers are the step's place in the guide (a new step: the place it will have). A full step (20 items)
  locks every button that adds, the ones beside the items too, and the reason is written beside them, tied to them.
- **Focus.** Open: the title. Saved or cancelled: the step's "עריכת השלב" button (a new step: "הוספת שלב"; the step's own page leaves). A
  move keeps the focus on the button that was pressed. A deleted step leaves a visible, announced note where it was, and the focus goes to the
  step that took its place.
- Leaving through the header or Back asks as well, through a router blocker (**built in branch 8b**, `docs/design/foundations.md`, ADR-2); a reload or a closed tab leaves without asking, because the router cannot see them. A `401` on a save, a move or a picture asks who is signed in (iron rule S9), so a session that ended takes the draft with it.
- **A copy button beside an address.** An IPv4 address in a paragraph of a guide (the one to put in Binance's list of allowed addresses) is
  followed by the shared copy button, named "העתקה: הכתובת 63.x.x.x"; it announces "הועתק ללוח" or that it failed. Only a whole line that is an
  address counts; the text is never changed.

### The management panel of a strategy

One clean card at the bottom of the page of one strategy, for the operator: **ניהול** and the identifier, four sections separated by a line -
**status**, **details** (an edit form), **the webhook secret**, **deleting a draft** (only on a draft).

- **No filled button in it:** publish, switch on, save and rotate are outlines, because the orange belongs to "להתחיל לסחור". Red appears
  only on deleting the draft.
- **Three confirmations, in the shared dialog:** switching a strategy off (everyone's bots stop and they get an email; the sentence
  about open positions - which stay open in their sub-accounts - in the serious zone's mark; the button is a thick outline, not red),
  rotating the secret (the old one stops working at once) and deleting a draft (red, filled, with a trash). Publishing and switching on
  are not asked, as today. "ביטול" is first and has the focus.
- The status line at the top of the page and the panel change together.

### The identifier, the secret and the alert message: provisional

The create page suggests the identifier from the name, the symbol and the time frame (`ichimoku-stratagty-ada-usdt-4h`; a name with no
Latin words gives `btc-usdt-1d`), it follows the three until the operator types their own, and "הצעה מחדש" brings the suggestion back.
After the creation - and after a rotation in the panel - the secret is shown **once**, in the serious zone's mark, with the message to
paste in TradingView's alert (key and secret inside) and a copy button for each, each announcing "הועתק ללוח" or that it failed.
**The user postponed all of this** ("נתעסק עם סוג המזהה והסוד אחר כך, כשהאתר יחסית מוכן לשימוש", 2026-10-27): it is drawn as it is and is
provisional. The webhook URL and the final alert contract belong to stage 5 (the intake); the secret the server makes is a base64url
token shown once, not the 64 hex characters of the old site's screenshot.
**Decided 2026-11-22 (`docs/engine.md`, "The alert contract"):** the identifier stays readable, as drawn; the secret goes in the body of
the alert and every strategy uses one webhook URL (`POST /api/webhooks/tradingview`); the message to paste is built from one schema in
`@app/shared`, and `feature/engine-intake` makes it final on the create page and after a rotation.
**Built (2026-11-22, `feature/engine-intake`):** both places show the message under the secret, in the serious zone's mark: the title "ההודעה להדבקה בהתראה ב-TradingView", a line saying where it goes (the alert's Message box, unchanged) and that the alert must be of a Pine _strategy_ (an indicator has no action, and the site refuses it), the message itself left to right and wrapped, and a second copy button. The two copy buttons are named for what they copy ("העתקה: הסוד", "העתקה: ההודעה"; the name still starts with the visible word). A last line says that the message holds the secret and whoever sees the alert in TradingView sees it, so the secret is replaced if it may have been exposed. The text is `buildAlertMessage` of `@app/shared`, the same schema the route accepts, and a test fills the placeholders and parses it with that schema. Nothing is stored: the message lives in the page's memory (iron rule S9). The webhook's address is not shown: the site has no public address before stage 7.

## The rules these pages set

For the pages after them (and in `docs/design.md`, rules 10 and 12 to 17):

1. **A flow is a timeline of dots**, a check on what is done, `aria-current="step"`, every dot a jump; a long flow is a bar that opens.
2. **A row in a list has an outline button; the orange is on the page of the item.**
3. **The shared dialog confirms** turning a bot off, deleting a bot, switching a strategy off, rotating a secret, deleting a draft and
   leaving with unsaved changes. A confirmation that turns something off is a thick outline; only a deletion is red; "ביטول" first.
4. **The operator's screens are a clean straight card**, with no character and no sticker. A form with many fields that can fail
   ends its errors in a list of links, and the focus goes there.
5. **A short fixed list the operator keeps is a select with an editor under it**, inline; its own button saves it; the value of a record that
   is no longer on the list is kept and marked.
6. **A busy form is `aria-disabled` and read-only, never `disabled`** (rule 5 of `account.md`). A select cannot be read-only: it says
   `aria-disabled` and two listeners keep it shut. **The one exception:** a move button at the end of a list may be `disabled`, because the
   focus has moved to the item before it locks.
7. **A number is `<bdi class="num">`**, left to right with tabular figures, inside the right-to-left text. These pages show no amount of
   money and no result (H1); money cards belong to `feature/design-data-pages`.
8. **An empty state is a card with its sentence and the way forward.** The strategies list, which has no money in it, shows Or peeking over
   the card; "my bots" (money) is a plain card with its sentence and an orange button to the strategies; the operator's is a dashed note,
   no character. A loading state is a spinner with a name; a loading error is an alert and a retry.

## The reviews that closed the branch (2026-10-29)

`design-critique` and `accessibility-review` on the four artifacts, measured in a real browser in every state in two themes, full width
and 390 px (bots 72 screens, strategies 156, the flow 260 with its walk, the operator's tools 132), and a structure audit (landmarks,
headings, ids and every `aria-*` reference, names, lists, dialog, one filled button) in 18 + 39 + 29 + 33 states.

- **Held:** no sideways scroll; every target at least 44 px; the lowest text contrast 4.85:1; one `h1` and the headings in order (the
  list editor is an `h2` on the create page and an `h4` inside the panel); no repeated id and every `aria-describedby`, `aria-labelledby`
  and `aria-controls` points at something that exists (the editor's container exists when closed, hidden); every field has a name and an
  invalid field points at its error; every list carries `role="list"`; every icon `aria-hidden`; no positive `tabindex`; no screen has
  more than one filled button; the dialog (focus on "ביטול", Tab wraps, Escape closes and returns
  the focus) tried by hand on both bot dialogs and the panel's; the list editor tried by hand (add, a bad value, a duplicate, remove,
  save, the cleared choice, the kept value); the reduced-motion rule stops every animation.
- **Fixed in the sketches:**
  - The panel's form had tighter fields (10 px) than the create form (18 px): the same spacing now.
  - The guide editor and the new select used `disabled` while saving, against rule 5 of `account.md`: fields are read-only and buttons
    `aria-disabled` (the select has the guard above). The audit now finds `disabled` only on the move buttons at the ends of a list.
  - The list editor's messages did not agree in gender ("שעה הוסר"): they name the thing, "הטווח שעה הוסר".
- **Left on purpose:**
  - The audit's `aria-current` check calls `step` a mistake; it is the right value for the timeline's dots.
  - "ביטול" in the list editor drops the draft without asking (a few rows).
  - The placeholder "בחרו טווח זמן" stays selectable: an empty choice is an error on sending, with the focus on the select.
  - The identifier follows the name, the symbol and the time frame without an announcement for each keystroke; the field comes after the
    three and its hint says it follows them (provisional, above).
  - The panel is long on a phone (four sections). It is a card at the end of a page, not a page of settings, so rule 11 does not apply.
  - The native select's popup is drawn by the system; only the closed select is styled.
- **Not measured:** a real screen reader (VoiceOver, NVDA, TalkBack) - in particular the announcements: the sketch redraws the whole page on
  every change, so only the built page can show whether a polite line is read - Windows high-contrast mode, the system popup of the select
  in right-to-left in Safari and Firefox, an outside audit.

## What this branch leaves for later

- **Stage 4, components:** `StepTimeline`; the strategies list and page; `MyBotsPage` with the cards and the shared `ConfirmDialog`
  (planned in `account.md`); `TimeframeSelect` and `TimeframeListEditor` with the new server list; the create page, the management
  panel and the guide editor in the operator's clean card; an error summary component with links; a router blocker for leaving the
  guide editor with unsaved changes; a busy state that is `aria-disabled` and read-only everywhere (the real guide editor uses
  `disabled` while saving today).
- **Removed:** the bot card's rename action, the route `PATCH /api/connections/:id/account` (in stage 4, the user's
  decision of 2026-11-03), and the page's `imageUrl` field (see below).
- **Stage 5:** the webhook URL and the final alert contract; then the identifier and the secret are decided again with the user.
- **Tests (stage 4):** the timeline by keyboard and the jump from a dot; a long guide's bar; one filled button per screen in every state;
  the dialog's focus, Tab, Escape and return in each of its six uses; the list editor (limits, a duplicate, a bad value, a kept value on an
  existing strategy, a cleared choice on a new one); the select's guard while sending; the identifier suggestion as a pure function.
- **Other branches:** the operator's other screens (users, the security log, consents, messages) are `feature/design-admin`; a bot's
  numbers and trades are `feature/design-data-pages` (done: `docs/design/data-pages.md`).

## Open for the user

- **The field `imageUrl` of a strategy** (the create form and the API): an image from another address sends the visitor's address to
  that host (rules L7 and C3). No page shows it, and the design draws no field. **Recommended:** remove it from the form and from the
  API together in stage 4 (the user moved the API's part from the restructure to stage 4 on 2026-11-03: a removal changes
  behaviour); the alternative is an upload of our own, like the guide's pictures. Removing or uploading is not answered
  yet; the design assumes the removal. **Done in branch 8a (2026-11-20): removed from the form and from the API together.**
- **Postponed by the user:** the identifier's type, the secret and the alert message (above).
- **Carried over:** Or's idle sway loops for ever on the pages that show it (WCAG 2.2.2), the site's name and logo.

## What stage 4 built (branch 8a, `feature/web-design-trading`, 2026-11-20)

The user's trading path, in code, on the DNA, as approved in the rounds above - and the two removals the user decided. The plan was
approved by the user on 2026-11-20, together with a **split of branch 8 in two** (this file holds both the user's path and the operator's
tools, about twice the size of branch 7): **8a** is this one (3 points); **8b**, `feature/web-design-trading-tools` (2 points), is the
create page, the time-frame select with its list kept on the server, and the guide editor on the DNA. The stage is now 31 points. The user
also said yes to five more Tabler icons and to one QA agent.

**Where it lives**

| Piece                 | File                                                                                    | What it is                                                                                                                                                                                      |
| --------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The strategies        | `pages/strategies/StrategiesPage.tsx`, `StrategyRow.tsx`, `useStrategiesPage.ts`        | The rows of one card: tile, name as a link that covers the row, chips, an outline button. The risk in the serious zone above; Or over the empty card for a user, a dashed note for an operator. |
| One strategy          | `StrategyDetailPage.tsx`, `WhatHappens.tsx`, `useStrategyPage.ts`                       | The chips, for an operator the state, the description, the three steps, the risk with what the bot trades with, the one orange button. The heading is one element in every state.               |
| The operator's panel  | `StrategyAdminPanel.tsx`, `useStrategyAdminPanel.ts`, `panelContent.ts`                 | One clean card, four sections, no filled button; switching off and replacing the secret ask in the dialog (the careful weight), deleting a draft is the red one.                                |
| The line of dots      | `dna/flow/StepTimeline.tsx`                                                             | A dot for each step (a check on what is done, `aria-current="step"`, 44 x 44 px, every dot a jump); a bar that opens above eight steps, and on a phone from six.                                |
| The path              | `trading/GuideFlow.tsx`, `ExchangeChoice.tsx`, `AccountKeyForm.tsx`, `useGuide.ts`      | The exchange, the guide, the key (and on the path that moves a bot, the confirmation as the last dot, locked until a key was checked). The URL is the place: `?exchange=&step=`.                |
| The two paths         | `pages/strategies/StartTradingPage.tsx`, `pages/my-bots/SwitchAccountPage.tsx`          | The page of each: starting a bot, and moving one to another account (two lines, one under the other, and the three points in the serious zone).                                                 |
| My bots               | `pages/my-bots/MyBotsPage.tsx`, `BotRow.tsx`, `useBotRow.ts`, `ReplaceKeyForm.tsx`      | A clean card for each bot; the switch holds itself; turning off and deleting in the dialog; the new key in a grey area inside the card.                                                         |
| The guide editor      | `pages/guides/GuideEditPage.tsx`, `trading/guideEdit.ts`                                | The old editor on a page of its own (`/guides/:exchange/edit`, behind the admin guard); 8b rebuilds it. `?return=` brings the operator back to the very screen they left.                       |
| The dialog's weights  | `dna/ui/dialog/ConfirmDialog.tsx`                                                       | `tone`: `danger` (the red button with the trash, for deleting) or `careful` (the thick outline, for turning off and replacing).                                                                 |
| The strategy's pieces | `dna/trading/` (`StrategyTile`, `PairChips`, `GuideBlocks`), `trading/BotStatePill.tsx` | The tile, the chips of the pair, the time frame and the exchange, the guide's paragraphs and screenshots, the state of a bot as a flag.                                                         |
| The words             | `trading/content.ts`, `pages/strategies/panelContent.ts`, `pages/my-bots/botNotes.ts`   | One place to read them; the risk sentence is pinned to the disclosure's own by a test.                                                                                                          |

**The two removals** (the user's decisions, 2026-10-27 and 2026-11-03, `docs/restructure.md`): `PATCH /api/connections/:id/account` and the
card's "שינוי שם התת-חשבון" are gone from the API, the web client and the page (a call to the old address is a 404 and writes nothing, pinned
by a test; the audit action `connection.account_rename` stays so old entries of the security log keep their words). A strategy's
`imageUrl` is gone from the model, the schemas, the answers, the types and both forms in one commit (a body that names it is a 400, because
the schemas are `.strict()`; stored values stay in the database unused, no real user had one). Iron rule L7 says so.

**What I decided, for the user to know**

1. **Branch 8 was split** (above): the stage went from 29 to 31 points, 16 of them finished.
2. **The guide editor is a page of its own**, `/guides/:exchange/edit`: ADR-1 does not let a page of the new look import the editor of the old
   one, and a link is not an import. It is still the old look until 8b. The way back is `?return=`, and only the two flow screens of the app
   (`/strategies/:id/start`, `/bots/:id/switch-account`, with a query of plain characters) are ever followed.
3. **The time frame stays a text field** in the panel; the select with its list on the server is 8b.
4. **The panel's switching off and replacing the secret are the careful weight** (the thick outline); only deleting a draft is red (rule 3 of
   "The rules these pages set").
5. **The line of dots counts the choice of the exchange as step 1**, so a guide of two steps is a line of four; the URL's `?step=` keeps its
   meaning (a guide step by its number, or `connect`).
6. **No banner over the bots** ("a strategy was switched off", "a strategy is back", "no connectivity"): each card says it, as the design has it.
   The control panel of the home page keeps its own notes.
7. **A phone gets a bar from six steps**, not nine: five dots of 44 px fit the card, six do not.
8. **"מצב המסחר" and `/bots/:id`** (the mode and a bot's own page) are not here: they belong to the pages of data, stages 5 and 6.

A text of mine, not the site's: the sentence about open positions in the question that switches a strategy off ("פוזיציות פתוחות של
המשתמשים נשארות פתוחות..."), the body of the question that turns a bot off ("הבוט יפסיק לבצע עבורכם עסקאות..."), the question's titles, and "המתג
נעול עד שתסגרו את הטופס".

**The browser walk** (real `App`, a fake client, a temporary page that was deleted; 1024 and 375 px, light and dark): the strategies, the
page of one strategy, the panel and its three questions (focus starts on "ביטול", Escape closes and the focus goes back to the button; after a
status change the focus goes to the heading "סטטוס"), the path at step 3 of 5, the key screen, a guide of eleven steps as a bar, the bots page
and its two questions, the grey area, a held switch and the key step of the switch path. No sideways scroll, no id repeated, no `aria-*`
pointing at nothing (but the phone menu's, branch 2's), one `h1`, every list with `role="list"`, no `disabled`, one filled button per screen,
every target 44 px (a stretched link and an inline link through the invisible area). The first screenshot of a page can catch an alert in
the middle of its entrance (`error-in`), which looks like a hole: the second one shows it.

**The reviews that closed the branch**

- **Accessibility review:** the dialog read the sentence about money and positions only on the page, not when it opened (fixed: it is part of
  the dialog's description; a test pins it); the dots of the line were 32 px wide (fixed: the button is 44 x 44 px, and a phone gets the bar from six
  steps); switching account was a link that preventDefault-ed its own navigation (fixed: a plain link); the strategy in a sentence had a target of 18 px
  (fixed: the inline link).
- **QA agent (once, on the finished diff):** no blocker. Three major, all fixed: the line of dots stayed live while a request was in flight (a
  refusal would have been lost with the form that was unmounted: now every dot and the way back wait for the answer, on both paths, with
  tests); a stale error (a refused switch-on) was read out inside the delete question (now a question opens clean and not while a request is
  in flight); and the test that a key replaced on a bot with no link brings it back without turning it on had been lost (restored). Minor, fixed: an
  admin saw "כתיבת המדריך" when the guide failed to load (the link is for a guide that loaded); no guard test for the editor's route (four added);
  a picture address stored before the field was removed was still answered in the admin's JSON (the model strips it now, and a test seeds one);
  the editor's page had no retry and no way back on a failed load, and left with a push (now a retry, a way back and a replace); two old tests
  of focus and of the switch-account link were restored; `CLAUDE.md` still named the deleted folder.
- **Design critique:** no critical finding. Fixed: the orange button of a strategy's page stretched across 770 px on a wide screen. Left, as the
  design has it: the state of a bot is a flag at the top and a word beside the switch, and the sentence about positions is in every stopped
  bot's card.

**Left on purpose, and what was not measured**

- **The editor of the guide is the old look** until 8b; an operator moves from the new look to it and back.
- **The three weights of one thing:** "החלפת הסוד" is the opener and the confirming button of its question (the same words), and so is
  "מחיקת הטיוטה"; the dialog's own buttons are inside it.
- **Not measured:** axe (not installed), a real screen reader (what it says for the line of dots, the held switch and the two questions), Windows
  high-contrast mode, 320 px, the native dialog in Safari, the confirmation screen of the switch path in the browser (covered by tests), an
  outside audit.

## What stage 4 built (branch 8b, `feature/web-design-trading-tools`, 2026-11-20)

The operator's tools, in code, on the DNA, as approved in round 4: the page that creates a strategy, the time-frame select with its list kept on
the server, and the guide editor - and, under the last, the router of the app. The plan was approved by the user on 2026-11-20 after four questions,
all answered with my recommendation: the app moves to a **data router** (so the guard against leaving the editor with unsaved changes can exist),
a strategy's time frame **stays a format check**, the identifier is **a plain field** (its type is still postponed), and **one QA agent**. The router
made the branch **3 points and not 2**, so the stage is now 32 points.

**Where it lives**

| Piece                   | File                                                                                                                                                                             | What it is                                                                                                                                                                                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The router              | `appRouter.tsx`, `main.tsx`, `test/render.tsx`, `test/renderAppRoutes.tsx`                                                                                                       | One catch-all route that holds `App`, with an error element that is the page "something went wrong" (ADR-2 in `foundations.md`); the tests use the same table in memory.                                                                                                      |
| The list, on the server | `packages/shared/src/domain/timeframes.ts`, `apps/api/src/modules/timeframes/`                                                                                                   | One document with a fixed `_id`; `GET` and `PUT /api/admin/timeframes` for an admin with two-factor; 1 to 12 values, `d` and `w` written `D` and `W`, three digits, the same length refused, longest first; audited as `bot.timeframes_saved` with the list before and after. |
| The field               | `trading/timeframes/` (`TimeframeField`, `useTimeframeList`, `useTimeframeListEditor`, the words, the draft logic), `dna/trading/TimeframeSelect.tsx`, `TimeframeListEditor.tsx` | A select of the list in words with the value beside them; "עריכת הרשימה" opens the editor inside the form on a draft that nothing saves until "שמירת הרשימה".                                                                                                                 |
| The create page         | `pages/strategies/StrategyCreatePage.tsx`, `StrategyCreated.tsx`, `createContent.ts`, `dna/trading/SecretBox.tsx`                                                                | One clean card in the design's order; after the creation, the secret once in the serious zone's mark with a copy button, and the one orange button to the strategy.                                                                                                           |
| The panel               | `StrategyAdminPanel.tsx`, `useStrategyAdminPanel.ts`                                                                                                                             | The same field in "עריכת פרטים" (the editor is an `h4`); a value the list does not offer stays, marked "לא ברשימה".                                                                                                                                                           |
| The guide editor        | `pages/guides/` (`GuideEditPage`, `GuideEditor`, `GuideStepCard`, `GuideBlockCard`, `useGuideDraft`, `useGuideEditor`, `guideProblems`, `guideContent`)                          | A card for each step, a box for each item, every action a word with its full name; what is missing is marked field by field and listed as links.                                                                                                                              |
| The guard and the list  | `hooks/useLeaveGuard.ts`, `dna/form/ErrorSummary.tsx`                                                                                                                            | The question of leaving with unsaved changes (the shared dialog); the summary of links that ends a long form.                                                                                                                                                                 |
| The gallery             | `dna/gallery/sections/ToolsSection.tsx`                                                                                                                                          | "כלי המפעיל": the select, the editor, the summary and the secret box.                                                                                                                                                                                                         |

**What I decided, for the user to know**

1. **A strategy's time frame is a format check, and the list is the select's offer** (the user's answer). Removing a value from the list changes no
   strategy: on a strategy that exists the value stays in the select, marked "לא ברשימה"; on the create page, where nothing exists yet, the choice is
   cleared and the page says so. An old lower-case `1d` is read as the list's `1D`.
2. **Two values of the same length are refused whatever they are called** (`1h` and `60m`, `1D` and `24h`): the select never offers a range twice, and the
   list has a total order to keep (longest first; the same length keeps the alphabetical order).
3. **The list is last-write-wins**, not versioned like the guide: it is a few short values, there are one or two operators, and the log entry holds the
   list before and after, so a lost value can be put back. A version and a conflict screen would have been more than the list is worth.
4. **No message for TradingView's alert on the creation page** (superseded 2026-11-22: `feature/engine-intake` built it, below the secret). The design draws it, but its contract (the webhook URL and the body) is stage 5's and the
   user postponed the identifier and the secret; showing it now would invent a contract the site does not keep. The secret is shown once, with a copy button.
5. **Taking a step or an item out is not asked, and a dashed note stands where it was** (as the design has it), said once to a screen reader; the focus goes to
   the thing that took its place (the next step's heading, the next item's field, or the button that adds when none is left).
6. **Every move button is `aria-disabled` at the end of its list, never `disabled`**: the one exception rule 6 allows is not needed, because the
   focus follows the moved button to its new place (a node that is moved loses it) and stays on it even at the end.
7. **A text that is too long is a problem and not a cut** (the DNA's fields never cut what is pasted): a title over 120, a paragraph over 2000 and a
   description over 200 characters are marked, and listed in the summary, before the API is asked.
8. **The page's own "ביטול" asks only when the draft changed**; a draft changed and changed back is not a change. A saved draft leaves without being
   asked, and a person who is no longer signed in is never held (iron rule S9).
9. **A reload and a closed tab are not covered** and the site adds no `beforeunload`: the router cannot see them, and the user did not ask for it.
10. **The identifier is a plain field**; the suggestion from the name, the pair and the time frame waits for the decision on its type.

A text of mine, not the site's (the user can change any): the intro of the list editor ("הרשימה אחת לכל האתר. שינוי בה לא משנה אסטרטגיות שכבר
קיימות."), the hint under the box that adds, the sentences that say a value was added, removed, or that the choice was cleared, the sentences of a move
and a removal in the guide editor, "לא חובה" under the two descriptions, "טוענים את רשימת הטווחים…", and the question of leaving ("לבטל את השינויים?").

**The browser walk** (real `App`, in-memory clients and a signed-in operator, a temporary page that was deleted; 1024 and 375 px, and dark on the
panel): the create page, the editor of the list opened (a bad value, the hint, the focus in the box), the creation and the page that shows the secret
(the focus on its heading), the panel with the select and the editor as an `h4`, and the guide editor on a phone: a step removed (the note, the focus on
the next step's heading), a save refused (the focus on the summary, the field marked and described by its message), the question of leaving (the focus on
"להמשיך לערוך"; Escape closes it and the focus goes back to the link that was pressed). No sideways scroll, no id repeated, no `aria-*` pointing at nothing
(but the phone menu's), one `h1`, headings in order (`h2`, `h3`, `h4`), no `disabled`, every target 44 px; the text on the editor's fill is 4.85:1 at the
lowest (red on `surface-2`, light) and 5.65:1 in dark.

**The reviews that closed the branch**

- **Walk:** the commas between the Latin examples in the hint moved to the wrong side inside the Hebrew sentence ("15m ,4h"): each example is now in a
  left-to-right isolate (fixed, with the two error sentences that have examples).
- **Accessibility review:** three things, all fixed. The remove buttons ("הסרה") and the step's delete ("מחיקת השלב") had names that did not contain the word
  seen on them (WCAG 2.5.3; a test now pins it for every button of both editors); the error of the box that adds was not said aloud while the focus was
  already in the box (now announced), and the cleared choice is said in the same announcement as "saved" (the page has one polite region, and a second
  announcement replaces the first: the test that pinned it found the bug); a step was a landmark, thirty of them in a long guide (now a group).
- **Design critique:** no critical finding. Fixed: an empty row above the editor's buttons (the polite line is out of the flow while it has nothing to say)
  and a list editor as wide as the page, which put "הסרה" far from the words it removes (it is at most 512 px). Left, as the design has it: the red delete
  of a step and of an item beside the two quiet move words, and a dashed note in place of what was taken out.
  - **QA agent (once, on the finished diff):** no blocker. It checked the API (the gate, the schema fuzzed with thirty odd inputs, the model's second door
    run through Mongoose's update validators, the race of two first saves, what the audit holds), the router (the error element covers the providers), the
    money and exchange modules (not touched) and compared every test of the old guide editor with the new one. Two major, both fixed: a **401 on the editor's own
    save or upload** left the draft held (the editor now asks who is signed in, so a session that ended takes the draft with it; two tests), and the leave guard
    reads who is signed in from the render before it - **real, but harmless**: behind the route guard the page is gone before it matters, and without one the app
    is built again below the sign-in, which drops the held navigation, the question and the draft together (a test says so). Minor, fixed: a save in flight
    when the person left pulled them back (now it does not), a step or a picture added after a refused save was scolded before it was written (only the fields a
    save named are marked), a test of focus had lost strength (restored), a list that cannot be read stopped a strategy from being made (the usual four are offered,
    as the free text field of before allowed anything), a failed save of the list was worded as a lost connection for every failure (worded by its code), and the
    reason ids of the list editor were fixed names (its own now). Left: digits in Hebrew text outside `<Num>` in "שלב N" and the words of the list's rows.

**Left on purpose, and what was not measured**

- **Not covered by the guard:** a reload, a closed tab and a navigation to another site (the router cannot see them).
- **Not measured:** axe (not installed), a real screen reader (what it says for the select's options, the dashed notes and the summary), Windows
  high-contrast mode, 320 px, the native select's popup in right-to-left in Safari and Firefox, the native dialog in Safari, the Back button with the guard
  in a real browser (covered by tests; the link and the header were tried by hand), a real picture through the file picker, an outside audit.
