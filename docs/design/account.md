# The account pages (stage 3, `feature/design-account`)

The design of the account page (`/account`), of the red button of a destructive act and its confirmation, and of the five pages
the account area sends a person to (add a password, confirm an address change, download one's data, confirm the deletion, "the
account was deleted"). It is built on the approved DNA (`docs/design.md`) and on the rules of the sign-in, legal, system, home,
help and contact pages (`docs/design/auth.md`, `legal.md`, `system-pages.md`, `home.md`, `help-contact.md`); nothing here is in
the code until stage 4.

## Round 1: the layout of the account page (decided 2026-10-26)

Five layouts were shown in one private artifact (https://claude.ai/artifact/KxDTMfNQGEvPDupZMBSxbS) with the real texts of the
six cards (details, password, two-factor, devices, my data, deletion), for four kinds of account (a password and no two-factor,
two-factor on with an address waiting for its link, Google only, an admin), in both themes, full width and on a phone:

1. **עמודה אחת**: the six cards one under the other, as today in the new look.
2. **אינדקס**: the same cards with an index beside them that follows the reader (a bar on a phone).
3. **לשוניות**: three tabs by what a person came to do ("פרטים וסיסמה", "אבטחה", "מידע ומחיקה"), two cards in each.
4. **רשימת הגדרות** (my pick): six rows with their present state ("אימות דו-שלבי · פעיל · נשארו 7 קודי גיבוי"), a row opens in place.
5. **סקירה ואזור מחיקה**: a strip of four facts, the cards in two columns, the deletion in a zone of its own.

The user chose **tabs** (3), and then asked for **an index inside each tab**, because each tab will hold many cards later. I first
advised against it (two cards need no index) and agreed once the reason was growth: two levels of navigation keep the page's shape
when settings are added. The sixth tab of the artifact, "לשוניות + אינדקס", is the decision.

### The layout

- **The head:** the title "החשבון שלי" (Suez One, display size), then the tab strip, then the tab's panel. No character on the page.
- **The tabs:** a real tablist of three, a card of its own with the chosen tab marked three ways (tint, bold, a green bar under it).
  Arrows move between them (in right-to-left the left arrow is the next one, and it wraps), Home and End go to the ends. The strip
  is not sticky: on a phone only the index bar sticks, because only it helps deep inside a tab.
- **The index of a tab:** 220 px beside the cards from 900 px, a bar on a phone that says "קטע 1 מתוך 2" and the card's name and sticks
  to the top. It lists the cards of the tab in view, follows the reader (`aria-current`, bold, tint with a green bar), starts again
  from the first card when the tab changes, and is not drawn for a tab with a single card (a link that leads nowhere).
- **The cards:** clean, straight cards, an icon and the card's heading above the content. Forms are open, as today. Fields are 420 px
  wide, not the whole card. Buttons are an outline, left to the start of the line (full width under 520 px).
- **The deletion** stays in the farthest tab, with "המידע שלי", away from the password: it is hard to press by mistake. The sentence
  about open positions wears the serious zone's mark (a warning icon, a thicker edge). The button only sends a link to the
  account's address, so it is an outline, not red.

## Round 2: the red button and its confirmation (decided 2026-10-26)

One private artifact (https://claude.ai/artifact/MdTEGavTRDomwGZyCY2uCr), two decisions shown apart.

### The button

Three treatments of one red, with every state (rest, hover, pressed, keyboard focus, sending): **א** filled with the shelf the orange
button has (it sinks into it), **ב** an outline in the red that fills while pressed, **ג** filled and flat. The user chose **א**. It
is the same shape and motion as the orange button, only the colour differs; in a dialog it is the one filled button, next to an
outline "ביטול". Its label is a verb that names the act, with a trash icon ("מחיקת הבוט", "מחיקת החשבון לצמיתות"), never "אישור"
or "כן", so colour is not the only sign (rule A4).

The red has tokens of its own, because `down` stays for gains and losses (`docs/design.md`):

| Token          | Light     | Dark      | Use                                                                           |
| -------------- | --------- | --------- | ----------------------------------------------------------------------------- |
| `danger`       | `#B3261E` | `#CC3A2F` | The fill. White label: 6.54:1 (light), 4.98:1 (dark). On a card: 6.54, 3.20.  |
| `danger-hover` | `#9B2019` | `#B5322A` | Hover. Label 8.03:1 and 6.08:1.                                               |
| `danger-press` | `#7E1914` | `#932820` | Pressed, and the shelf. Label 10.31:1 and 8.19:1.                             |
| `danger-text`  | `#B3261E` | `#FF8F83` | The small red words in a row ("מחיקה", "ניתוק"): 6.54:1 and 7.22:1 on a card. |

In the dark theme the red is deeper, not brighter: a bright red reads as the bright orange (2:1 against the orange button in both
themes now). The label stays white. The pressed shelf is decoration; the button is identified by its label and its fill.

### The confirmation

The same case, deleting a bot with the site's own words (`MyBotsPage.tsx`), in two shapes: **in place** (the row of buttons turns
into the question, as today) and **a dialog**. The recommendation was one dialog for every confirmation of the site, and the user
approved the round with "מאשר" without naming a shape; I read that as agreeing to the recommendation (2026-10-26) - **the user is
asked to confirm it in the hand-off**.

- One component for every confirmation (today three hand-written copies: delete a bot, turn a bot off, delete a draft): a title that
  names the thing ("למחוק את הבוט ETH סווינג?"), the site's sentence, the consequence about positions in the serious zone's mark, and
  two buttons, "ביטול" first and the red one named for the act.
- The page behind is inert, the focus starts on "ביטול", Tab stays inside, Escape closes, and the focus returns to the button that
  opened it. The native `<dialog>` with `showModal()` gives all of it; the sketch simulates it.
- On a phone the buttons stack, "ביטול" above the red one (the order of the page, so the tab order is the visual order).
- **When to ask:** only for what the person cannot undo (a bot, a draft, a paragraph of a guide). Ending a device, renaming and
  sending a link are not asked. Deleting the account has its own page after an emailed link. Turning a bot off is left to the
  trading branch, which decides whether stopping in an emergency should wait for an answer at all.

## Round 3: the account page in every state (approved 2026-10-26)

https://claude.ai/artifact/NShvpQnL4kZAaxKjBdH3DN: the page in the chosen layout in 35 states, picked in a list: the four kinds of
account, loading and "could not load", changing the name (rest, error, saving), changing the address (the form, errors, sending, the
link sent), changing the password (errors, sending, done), two-factor (off; the steps: confirm the password, scan with a QR and type
a code, the backup codes shown once; on; no codes left; turning off; a new set; turned off), devices (loading, error, one being
ended, ended, none other, all ended), my data (link sent, a wrong code), deletion (link sent, too fast). Every text, error and
message is the site's.

- **One filled button per screen.** An idle card and an ordinary form are an outline. The orange belongs to a guided flow that is
  open (turning two-factor on, a new set of backup codes, "שמרתי אותם"), as today. Turning two-factor off is an outline, never red:
  it removes a protection, it deletes nothing, and red is kept for deleting.
- **A field's error** is an icon and words under the field, a thick red edge on it, and the field points at it (`aria-invalid`,
  `aria-describedby`); an error of the whole form is an alert above it; a success is an alert with a check, and no character.
- **Sending:** the button stays where it is, with a turning icon and `aria-disabled` (never `disabled`), and the fields become
  read-only.
- **The QR code** stays black on white in both themes, in a white frame: a scanner needs that contrast, not the page's tokens.
- **Backup codes** are a monospace grid, left to right, with copy and download, shown once, and the only way on is "שמרתי אותם".
- The small red words ("ניתוק", "מחיקה") use `danger-text`.

## Round 4: the five pages (approved 2026-10-26)

https://claude.ai/artifact/JejjYxQC5p9pw7RyKqP2sb, one tab each, 34 states, in the sign-in card (`auth.md`, rule 1).

- **הוספת סיסמה** (Or peeks): the form (also after a registration with Google), errors, the server's rule (the address inside the
  password), saving, "Google has to be shown again" (a quiet note when the person only stepped back, a red alert when Google refused),
  "already has a password", done (a cheer), loading and "could not load" (no character). Or shuts its eyes while the focus is in a
  password field, shown or hidden (rule 2 of `auth.md`), is happy on success and sad on an error.
- **החלפת כתובת** (Or peeks): working, done (a cheer; the new address highlighted: bold, left to right, on butter), and every failure by
  its code. Where a retry can work, "נסו שוב" is the orange button and "לחשבון שלי" a text link; where it cannot (a dead link, a taken
  address), "לחשבון שלי" is the orange.
- **הורדת המידע** (no character): the paragraph, then the sentence "the link works once" in a note of its own (the words are the
  site's, only split), the orange "הורדת הקובץ", and every outcome. The file saved on the device is the person's and out of the site's
  reach (S9); nothing on the page says otherwise.
- **אישור המחיקה** (no character): what is deleted and what stays, the sentence about open positions in the serious zone's mark, the
  box "הבנתי...", and the red button, the only filled one. A text link "ביטול" under it (mine: the code has no way back before the
  press). An unticked box is an error under it and the focus moves to it; sending locks the box.
- **החשבון נמחק** (no character, the visitor's header: the account is gone): a success alert, the note about positions, one orange
  button.

## The rules these pages set

For the pages after them (the same way as the other `docs/design/*.md`):

1. **A page of settings with many cards is tabs by what a person came to do, and inside each tab an index of its cards** (the user's
   decision, for growth). The tab strip is a real tablist; only the selected tab names the panel it controls, or all panels exist.
2. **The destructive act's button is the red `danger` button, filled with its shelf**, labelled with a verb that names the act and a
   trash icon; the small red words in a row use `danger-text`. Red is for deleting, never for turning something off.
3. **One component confirms every act that cannot be undone** (a dialog; the user is asked to confirm the shape). The title names
   the thing, "ביטול" has the focus first and is read first, the consequence about money is in the serious zone's mark, and the
   confirming button names the act.
4. **One filled button per screen:** orange for a guided flow or an ending, red for a deletion, an outline for everything else.
5. **An error is an icon and words, a thick edge and a pointer from the field; sending is `aria-disabled`, never `disabled`.**
6. **A second action under the main one is a text link** (a cancel, "אחר כך", the way back when a retry is the main act).
7. **A page about the person's data, their deletion or their law has no character:** the sign-in card without it. The character is
   on the pages of a password and of an address, where it shuts its eyes for a secret and cheers for a success.
8. **A secret that is shown once** (backup codes) is a monospace grid with copy and download, and one button that says it was kept.

## The reviews that closed the branch (2026-10-26)

`design-critique` and `accessibility-review` on the four artifacts: measured in a real browser in 404 states of the account page
(two themes, full width and 390 px, every state and the other two tabs of each), 240 of the layouts, 136 of the sub-pages and 28
of the button and its confirmation, and a structure audit (landmarks, headings, ids and every `aria-*` reference, names, lists,
tabs, dialog, one filled button) in 268 + 80 + 68 + 12 states.

- **Held:** no sideways scroll; every target at least 44 px; the lowest text contrast 4.98:1 (the white label on the red in dark),
  the lowest of the orange 5.07:1; one `h1` and headings in order; one `header`, `main` and `footer`; no repeated id and every
  `aria-describedby`, `aria-labelledby` and `aria-controls` points at something that exists; every field has a name and an invalid
  field points at its error; every list carries `role="list"`; every icon `aria-hidden`; no `disabled`, no positive `tabindex`;
  no screen has more than one filled button; the tabs by keyboard (left is next, it wraps, Home, End); the dialog (focus starts on
  "ביטול", Tab wraps inside, Escape closes and gives the focus back); the reduced-motion rule stops every animation.
- **Fixed in the sketches:**
  - Every tab named a panel that is not in the page (`aria-controls` to a missing id). Only the selected tab names its panel now.
  - The phone menu's list had no `role="list"` (rule 7 of `docs/design.md`).
  - In the dialog's "sending" state the sketch lost the focus when it redrew; the button keeps it now (the real dialog keeps it by
    itself).
- **Left on purpose:**
  - The index of a tab lists two cards; it looks thin until the tabs grow (the user's reason for it).
  - The tab strip is not sticky on a phone: switching tab from deep in a tab means going up.
  - The password card (three fields, always open) fills more than half of the first tab, as the page does today.
  - A hint ("לפחות 10 תווים") stays under a field that also shows its error.
  - The red shelf in the dark theme is a faint edge (1.95:1 on a card); it is decoration, and the fill is 3.20:1.
- **Decided after the branch (2026-10-27):**
  - The password card's heading was "שינוי סיסמה" while the index and the Google state said "סיסמה", and the button said "שינוי סיסמה" again.
    The user left it to my judgment: **the heading is "סיסמה" in both states, and the button "שינוי סיסמה"**. A text change for stage 4.
  - The confirmation's shape is confirmed: the user saw the dialog in use on the "my bots" page and approved it (`trading.md`).
- **Open for the user:**
  - Or's idle sway loops for ever on the two pages that show it (WCAG 2.2.2); a finite sway is recommended, decided with stage 4
    (`home.md`).
  - Not measured: a real screen reader (VoiceOver, NVDA, TalkBack), Windows high-contrast mode, the native dialog in Safari and in
    jsdom, an outside audit.

## What this branch leaves for later

- **Stage 4, components:** `Button variant="danger"` and `TextButton tone="danger"` on the new tokens; one `ConfirmDialog` on the
  native `<dialog>` (replacing the three hand-written confirmations); the tabs with their index as components (the index is shared
  with the help and legal pages); `AccountPage` as a page that asks each card for its state and holds none of its markup; the QR in
  its white frame; the backup codes panel; the sending state of the buttons.
- **Tests (stage 4):** the tabs by keyboard and the wrap; the index follows the reader and changes with the tab; no index for one
  card; only the selected tab has `aria-controls`; one filled button per screen in every state; the red button's states; the
  dialog's focus, Tab, Escape and return (check jsdom's support of `showModal`, add a small stand-in if it is missing); a failed
  retry keeps the text; `aria-disabled` while sending and fields read-only; the unticked box is an error and takes the focus;
  the character shuts its eyes on a password field and not on the others.
- **Other branches:** the confirmation of turning a bot off, and the empty and error states of the strategies and bots pages
  (`design-trading`); the same dialog in the guide editor.

## What stage 4 built (branch 7, `feature/web-design-account`, 2026-11-19)

The account page and the five pages the account area sends to, in code, on the DNA, as approved in the four rounds above. The plan was
approved by the user on 2026-11-19, with two more Tabler icons (a lock and a copy) and one QA agent on the finished diff. No API or
hook logic changed: the cards keep their hooks, and what moved is markup, words' places and tests.

**Where it lives**

| Piece               | File                                                                                                             | What it is                                                                                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The page            | `pages/account/AccountPage.tsx`, `useAccountPage.ts`                                                             | The shell: the title, then the tabs. It holds none of a card's markup; the hook loads the summary once (a retry loads it again) and reads the tab from the address.          |
| The tabs            | `dna/ui/tabs/`, `pages/account/AccountTabs.tsx`, `tabs/`                                                         | `Tabs` (a real tablist: arrows, Home and End, wrapping, only the chosen tab in the tab order and naming its panel), `TabPanel`, and one file per tab holding its two cards.  |
| The tabs' names     | `account/tabs.ts`                                                                                                | The three tabs, their address (`/account?tab=security`), `tabFromSearch` (anything else is the first) and `accountPath`, so another page can send a person to the right tab. |
| The cards           | `dna/ui/surfaces/SettingsCard.tsx`, `pages/account/*Section.tsx`                                                 | `SettingsCard` is the clean card with its picture and heading, a region named by the heading; each section is its card's content.                                            |
| The index           | `dna/document/IndexedSections.tsx`, `DocumentIndex.tsx`                                                          | The cards of a tab with an index beside them (a bar on a phone). `DocumentIndex` and `useSectionInView` got an optional id prefix, so three tabs share no id.                |
| The dialog          | `dna/ui/dialog/ConfirmDialog.tsx`, `test/dialogStandIn.ts`                                                       | The one confirmation of an act that cannot be undone, on the native `<dialog>`. No page uses it yet (the first is "my bots", branch 8); it is in the gallery.                |
| Two-factor's pieces | `dna/account/QrCode.tsx`, `CodesGrid.tsx`, `dna/ui/buttons/CopyButton.tsx`                                       | The QR code (black on white in both themes), the backup codes in a monospace grid, the copy button.                                                                          |
| The five pages      | `pages/account/{AddPasswordPage,ConfirmEmailChangePage,DataExportPage,DeleteAccountPage,AccountDeletedPage}.tsx` | The first two on the sign-in card with Or, the others on the card without a character.                                                                                       |
| The icons           | `dna/icons/tabler/lock.svg`, `copy.svg`                                                                          | The user said yes to the download; 29 icons now (`SOURCE.md`, C2).                                                                                                           |

**What I decided, for the user to know**

1. **All three panels stay in the page**, the ones not chosen `hidden` (rule 1 allows it): a flow open in one tab (the QR and the key, the
   backup codes, a half-typed form) survives a visit to another, and the server is asked nothing again. The cost: the secret of a setup
   that was left open stays in the page's memory until the page closes, as it did before when the person scrolled away.
2. **The tab is in the address** (`?tab=`), so the two-factor-needed page and notice lead to "אבטחה" and the help page's answer about one's
   data to "מידע ומחיקה". Choosing a tab replaces the history entry, never adds one. It is a query, not a hash: the index's links use the hash.
3. **A card keeps its own region and heading** (the tests of every card find it by its name), so `IndexedSections` only boxes each card
   with the id the index follows, and the index finds a heading by `data-section-heading`.
4. **The password card's heading is "סיסמה" in both states** and its button "שינוי סיסמה" (left to my judgment on 2026-10-27).
5. **The orange is for the steps of a guided flow that is open** (turning two-factor on, a new set, "שמרתי אותם"); turning it off, the
   deletion's request and every idle button are outlines. The red button is on the deletion's confirmation page, the one filled button of
   that screen, with the trash icon and the verb that names the act; its way back is a text link, shown only until the request is out.
6. **A page of data, deletion or law has no character** (rule 7): the account page, the export, the deletion's confirmation and "the account
   was deleted". Or is on the password page (eyes shut at a field by the card itself) and the address page (a cheer for the new address).
7. **jsdom has no modal dialog**, so `test/dialogStandIn.ts` stands in for the `open` attribute, Escape and the focus going back. The inert
   page behind and Tab staying inside are the browser's own and were walked in the gallery.

**The browser walk**

The real `App` with a fake client (a temporary page, deleted), at 1024 and 375 px, light and dark, every tab and every page: no sideways
scroll, no id repeated, no `aria-*` pointing at nothing (but the phone menu's, which is branch 2's), one `h1`, headings in order, every
list with `role="list"`, no `disabled`, one filled button per screen, every target 44 px (the checkbox through its 68 px label). A
Shift+Tab from the password form to "שינוי שם" landed 187 px from the top, clear of the bars (114 px of `scroll-padding`). In the gallery,
with the native dialog: focus starts on "ביטול", Tab stays inside, Escape closes and the focus returns to the button; while sending, Escape
and "ביטול" do nothing and the red button is `aria-disabled`, never `disabled`.

**The reviews that closed the branch**

- **QA agent (once, on the finished diff):** no blocker. One major: the deletion page's new "ביטול" link stayed visible while the request
  was out - a cancel that cannot cancel, on an irreversible act (fixed: it is gone then, and a test pins it). Minor: the dialog desynced if
  a browser closed it without asking (fixed with `onClose`), a page test had been weakened (fixed), a note still said "בכרטיס סיסמה" without
  the tab (fixed), and an index link opened with a modifier key (Ctrl-click) carries no `?tab=` (left, below).
- **Accessibility review:** if the person goes to another tab while the backup codes are made, the panel is hidden and cannot take the
  focus; it now announces that the codes are ready and in which tab (fixed, a test pins it).
- **Code review** (high): the add-password page's two shells dropped the focus when the answer came (fixed: the heading takes it); the copy
  button's timer started at the press (fixed); the tab id was cast (fixed: `Tabs` is typed by its ids). Left: the three tab files repeat
  two props.
- **Security review:** no API, package or storage change; the otpauth address and the backup codes live in component state only; `?tab=` is
  read through a list of three names; no `innerHTML`, no new host. Nothing found.

**Left on purpose, and what was not measured**

- **An index link opened in a new tab** (Ctrl-click, "copy link") goes to `/account#security-1`, which shows the first tab, not the second.
  A plain click is handled by the page.
- **A flow left open in a hidden tab keeps its secret in memory** until the page closes (decision 1).
- **The three tab files repeat the index's label and unit.**
- **Not measured:** axe (not installed), a real screen reader (what it says for the tabs, the index bar and the hidden panels), Windows
  high-contrast mode, 320 px, the motion of Or on the two pages that have it, the native dialog in Safari, and an outside audit.
