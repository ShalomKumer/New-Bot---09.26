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
  in the map). Whether a strategy's `timeframe` must then be a value of the list, or stays a format check, is decided in stage 4.

### The guide editor

The editor of the exchange guide: each step is a card with a title and items (a paragraph, or a picture with a description for a screen
reader) that can be moved, edited and removed; nothing is saved until "שמירת המדריך" (the only filled button). Texts are the code's.

- Steps as cards and items as boxes inside them; every action is text with a full name for a reader ("הזזת פריט 2 בשלב 1 למעלה").
  Deleting a step or an item is not asked: nothing is saved until the save, and leaving brings everything back; a visible, announced
  note takes its place, and the focus goes to the step that took its place.
- **Leaving with unsaved changes opens the shared dialog:** "להמשיך לערוך" first and focused (the safe act), "ביטול השינויים" a thick
  outline, not red (it does not delete what is saved).
- **Errors before saving:** each bad field is marked in place (icon, words, thick edge); a list of links at the bottom jumps to the field and
  takes the focus. A full step (20 items) locks its adding and the reason is written beside the button, tied to it. A new picture comes
  in with no description, announced, and the focus goes to its description field.
- Leaving through the header or the browser leaves without asking (as today); a router blocker is stage 4 work.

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
  yet; the design assumes the removal.
- **Postponed by the user:** the identifier's type, the secret and the alert message (above).
- **Carried over:** Or's idle sway loops for ever on the pages that show it (WCAG 2.2.2), the site's name and logo.
