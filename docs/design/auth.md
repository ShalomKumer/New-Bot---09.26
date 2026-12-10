# The sign-in pages (stage 3, `feature/design-auth`)

The design of the pages a person meets before they are inside: registration, sign-in, the two-factor code at sign-in,
forgot password, a new password, verifying the address, claiming an address, and "this was not me". It is built on the
approved DNA (`docs/design.md`). It was built in stage 4, branch 2 (`feature/web-design-auth`): see "What stage 4 built" at the end.

## Round 1: the layout (decided 2026-10-18)

Five working layouts of sign-in and registration were shown in one private artifact
(https://claude.ai/artifact/X7USXpHd1CAZfc4Sr62R6x): **הצצה** (one card, the character peeking over it), **שאלה אחת**
(one question per screen), **קיר מדבקות** (the form beside a wall of the three steps on stickers), **פס שמיים** (a sky
band with a huge title, the card hanging from it) and **שתי דלתות** (both forms side by side). The user chose
**הצצה**, as it was shown; the runner-up's wall of steps was not taken.

### The layout

- **One clean, straight card** in the middle of the page (about 448 px wide at most), on the page background. Inside it,
  in this order: the page title (Suez One), an error from the server if there is one, **Continue with Google**, an "או"
  divider, then the email form. **On sign-in the form is open from the start**; on registration **Continue with email**
  opens it in its place, as the site does today (decided after the design review, 2026-10-18: someone who signs in with
  a password should not press once more every time, and some password managers fill only the fields there at load). Under the form, the
  links to the other page ("אין לך חשבון? להרשמה" / "כבר יש לך חשבון? להתחברות") and, on sign-in, "לא מצליחים
  להיכנס? מה אפשר לעשות".
- **The character peeks over the card's top edge**, at the end side: its head and eyes above the card, the rest hidden
  behind it, on a white paper blob (light-theme colours in both themes, as the DNA says).
  - Its eyes look at the field in focus and move along as the person types.
  - They close while a password field has focus (the password and its confirmation), and open again when it leaves.
  - On the documents checkbox and anywhere else, they look straight ahead. (It did not react to an error or a success
    at first; the user changed that on 2026-10-18: see rule 9 below.)
  - Under `prefers-reduced-motion` the eyes do not move; closing them is a change of state, not motion, and stays.
  - It is decoration: hidden from assistive technology, and nothing it does carries information that is not in text.
- **The primary button is the submit** (orange, with its shelf). Google's button follows Google's own rules for its
  logo, colours and wording (light: white fill, `#747775` edge, `#1F1F1F` text; dark: `#131314`, `#8E918F`,
  `#E3E3E3`), to be checked against Google's current guidelines when it is built.
- **A place for the bot check** (Cloudflare Turnstile, iron rule S7, stage 7) above the submit of every public form,
  about 300 × 65 px. Until then the space is not drawn.
- **The header for someone not signed in:** the character's small mark (bare, in the theme's colours), the site's name
  in Suez One, and the theme button. The header of a signed-in person (its links and the phone menu) is designed with
  the home page, the first page that person sees (done: `docs/design/home.md`).
- **The footer:** two rows of links, centred (help and contact; terms, privacy, the risk disclosure and the
  **accessibility statement**, iron rule A6), and the year with the site's name.

### The states it was checked in

Sign-in: Google first, the email form open, errors in the fields, sending, a wrong email or password, the lock after
failed attempts, no connection. Registration: the same, plus a suggested fix of a mistyped address ("התכוונתם ל-…?"),
an address already taken, and the link sent to an address that an account never verified (with the 60-second wait
before another link). Every error is the site's own Hebrew text (`api/messages.ts`, `lib/validation/*.ts`), and
focus moves to the first field in error.

Checked in a browser: desktop and phone (390 px), light and dark, no sideways scroll in any state, and every text at
4.5:1 or more (3:1 for large text) in both themes.

## Round 2: the non-colour tokens (all approved, 2026-10-18)

The user approved each token on its own, from the options in the artifact
(https://claude.ai/artifact/854kCn58crPaqLyJH3gwU7). They are built into the code in stage 4, not before.

- **Type: option A, "צפוף"** (based on 15 px, ratio 1.2). The sizes are in `docs/design.md`, "Type". The user chose A over the
  recommended B (a base of 16). Running text is 15 px; text in a field stays 16 px, so a phone does not zoom in on it.
  Captions at 12.5 px are the smallest text on the site, to be checked on a real phone in stage 4.
- **Spacing: option B, "מאוזן"** (steps of 4 px). A card has 28 px of padding, 18 px between its parts and between its
  fields, 6 px from a label to its field, and 40 px between the parts of a page. A field is 50 px high; a button is 2 px taller.
- **Corner radius: option A, "רך"**. Fields 8 px, cards 14 px, stickers 12 px, dialogs 18 px, alerts 10 px, checkboxes 5 px.
  Buttons and badges stay pills in every option. The DNA's values (about 12 px and 20 px) were a starting point, and these replace them.
- **Shadow: option B, "רך"**. A low, soft shadow on clean cards and stickers, a wider one under a dialog. A clean card keeps its thin border.
- **Motion: option C, "חי"**. Springy easing with a small overshoot; 160 ms, 260 ms and 420 ms; a faster sway for the
  character (1.3 s); and one hop of the character when a form opens. Everything stops under reduced motion. The hop is never
  tied to money, a gain, a loss or an error.
- **Icons: Tabler** (the outline set, version 3.48.0, MIT), approved 2026-10-18 from three sets shown in an artifact
  (https://claude.ai/artifact/4ddABbLE3y3TiiJJpJoZ4a): Lucide, Tabler and Phosphor, each on this page with the approved
  tokens. The reasons and the rules are in `docs/design.md`, "Icons".

## Round 3: the other pages, one at a time

Each page is drawn in the chosen layout with the approved tokens and icons, shown with all its real states, and approved
on its own.

### 1. Verifying the address (`/verify-email`, approved 2026-10-18)

Shown in https://claude.ai/artifact/97U8Exq6EeNX7vkgV2jV4x, with its eleven states: the link sent, verifying the link, a
link that is not valid or has expired, a new link sent (and the 60-second wait), asked again too soon, fixing the address
(open, with errors, an address already taken, fixed), verified, and a sign-out that failed.

- **The address stands out**: bold, left to right, on a soft butter highlight, because the common problem here is a
  mistyped address and it must be seen at a glance. "הכתובת שגויה?" sits right under the resend button.
- **"שליחת קישור חדש" is the secondary button**, not orange: the main act happens in the inbox, not on the site. The orange
  button appears only in the fix form ("עדכון הכתובת ושליחת קישור") and after verifying ("המשך").
- **The fix opens inside the same card**, under a thin line: the character hops once, looks at the field and shuts its
  eyes for the password; Escape or "ביטול" closes it and focus goes back to "הכתובת שגויה?".
- **The header of someone signed in but not verified**: the name (plain text, not a link, hidden on a phone) and "התנתקות",
  with no links into the product. A sign-out that failed is shown as an alert under the header, never as done (S9). **Since 2026-12-10**
  the sign-out leaves the bar on a narrow screen and is the last row of the menu (`docs/design/home.md`, "The signed-in header").

### 2. The two-factor code at sign-in (`/login/2fa`, approved 2026-10-18)

Shown in https://claude.ai/artifact/XZVWvCJvtYbQqkPnHSZtmF, with its eight states: ready, a backup code, an error in the
field, a wrong or used code, verifying, the lock after failed attempts, no connection, and a sign-in that expired.

- **One wide field, not six boxes**: the phone fills the code in by itself, pasting works, and a screen reader reads it as
  usual. The digits are large and spaced (tabular, left to right), so it reads as a code.
- **The character never looks at a secret**: it shuts its eyes for a password, a code and a backup code. This is the rule
  for the whole site.
- **The backup code** is a text button under the field, with a key icon (and a phone icon on the way back); the label and
  the hint change and focus stays in the field.
- **An expired sign-in** shows one alert and one orange button back to sign-in, nothing else.

### 3. Forgot password (`/forgot-password`, approved 2026-10-18)

Shown in https://claude.ai/artifact/5uXAUzWsmme6Ria2tcDqTX, with its seven states: the form, an error in the field,
sending, sent (the same answer for every address), sent and ready to ask again, too many requests, and no connection.

- **The answer is neutral, not a success**: the site answers every address the same way and never says whether there is
  an account, so the message carries a letter icon, not a green tick. "Sent" here holds only if there is an account, and
  a tick would promise more than the site can say.
- **The address stands out** on the butter highlight, as on the verify page, so a typo is seen at once.
- **A new link, approved as a change for stage 4**: "הכתובת שגויה? חזרה לטופס" after sending, which puts the address back
  in the field to be fixed. Today there is no way to fix it without leaving the page; registration already has the same
  link.
- **"שליחת קישור חדש" is the secondary button**, with the 60-second wait; the only orange button is "שליחת קישור" in the
  form. After sending, focus moves to the page heading, as it does today.

### 4. Choosing a new password (`/reset-password`, approved 2026-10-18)

Shown in https://claude.ai/artifact/7qeqBTfQ4ZXE9sv5cwxTwM, with its nine states: the form, errors in the fields, saving,
an account that asks for its two-factor code, a wrong code, a password that holds the email, no connection, the password
changed, and a link that is not valid, has expired or was used.

- **The length rule ticks as it is met**: "לפחות 10 תווים" gains a green tick while typing; its words stay the same, and
  colour is not the only sign.
- **An account with two-factor**: the server says so and the code field appears. The message is shown as information (a
  shield icon), not as an error, because the person did nothing wrong. The field is the same large code field as on the
  two-factor page, with the same switch to a backup code.
- **The endings are plain**: "הסיסמה שונתה. כל ההתחברויות הקודמות לחשבון נותקו." with one orange button to sign in; a
  dead link gets one alert and one orange button, "בקשת קישור חדש". The character shuts its eyes for both passwords and the
  code.
- **Deferred by the user (2026-10-18)**: a line saying which account the new password is for ("סיסמה חדשה לחשבון ...").
  It answers an open item in `docs/roadmap.md` (a link forwarded by a stranger looks the same as one's own) and needs a
  new API call that turns the link into its address; the user said not now, so the item stays open there.

### 5. Opening an account on one's own address (`/claim-address`, approved 2026-10-18)

Shown in https://claude.ai/artifact/NPH5Ev7Cy4M6eiME9RfjMc, with its nine states: the form, errors in the fields, opening
the account, a name or password the server refused, documents updated meanwhile, no connection, a link that is not valid,
has expired or was used, an address someone took meanwhile, and a missing link.

- **"The unverified account will be deleted" stands in its own note** with an icon: the same words, but a real consequence
  that must not hide inside a paragraph.
- **No address on the page**, as the user decided on page 4.
- **The documents checkbox is the one of registration**; the character stays at the top of the card, away from it, looks
  ahead while the box has focus, and shuts its eyes for the passwords.
- **The endings are plain, and this is now the rule for every sign-in page**: one alert and one orange button: "להרשמה"
  for a missing, expired or used link, "להתחברות" when someone opened an account on the address meanwhile.

### 6. "This was not me" (`/undo-email-change`, approved 2026-10-18)

Shown in https://claude.ai/artifact/GfppRAHJrNhXUp2e778V12, with its ten states: the form, errors in the fields, saving,
an account that asks for its two-factor code, a wrong code, a password that holds the email, an old address that now
belongs to another account, no connection, the address put back, and a dead link.

- **The character is here too, by the user's decision (2026-10-18).** It was first left out (whoever is here may have
  lost control of the account); the user brought it back. It peeks as on every sign-in page, shuts its eyes for the
  passwords and the code, and follows the event rule (rule 9).
- **"כל ההתחברויות לחשבון ינותקו." stands in its own note**, by the rule of page 5.
- **Every "פנו אלינו" has a "יצירת קשר" link beside it** (a dead link, an old address taken by another account): whoever is
  stuck here needs help now, not at the bottom of the page. It is a text link, not a second button.
- Everything else is page 4's: the length rule that ticks, the two-factor field shown as information, the plain endings.

## The rules these pages set

Each was decided on one page and holds for every sign-in page, and for any later page in the same situation:

1. **One clean card in the middle**, the character peeking over it, the submit as the only orange button.
2. **The character never looks at a secret**: it shuts its eyes for a password, its confirmation, a code and a backup
   code. It looks at the field in focus otherwise, and straight ahead at the documents checkbox.
3. **The character only ever peeks**: it is never seen whole. The card never fades on its own; a page's entrance moves
   the character and its card together, and only when the page arrives, never on a click inside it (the user's comment,
   2026-10-18).
4. **A real consequence gets its own note** (an account that will be deleted, every sign-in that will end), with an icon,
   in the site's own words.
5. **The address a page acts on is highlighted** (bold, left to right, on butter), so a typo is seen at once.
6. **An answer the site cannot confirm is neutral**: a letter icon, not a green tick (forgot password).
7. **The endings are plain**: one alert and one orange button; a "פנו אלינו" in it carries a contact link.
8. **Resend is the secondary button** with its 60-second wait; the main act happens in the inbox.
9. **The character responds to the event** (the user's rule of 2026-10-18, for the whole project): happy on a success (a smile and a small hop; a cheer, two hops with smiling eyes and orange sparks, on a full success such as a verified address or a changed password), sad on an error (brows raised in the middle, a downturned mouth, a small droop), calm otherwise. An answer the site cannot confirm keeps it calm (forgot password). Under reduced motion only the face changes, and the words on the page always say the same thing. Never money: a gain, a loss or a trade gets no reaction. On these pages: a cheer when the address is verified, the password changed or the account opened; a smile when a link is sent; sad on every error, a lock, an expired sign-in or a dead link; a cheer when "this was not me" puts the address back.

## The reviews that closed the branch (2026-10-18)

`design-critique` and `accessibility-review` on the eight pages, against `docs/design.md`.

- **Measured in a browser, every page and every state**: text contrast 4.5:1 (3:1 for large text) in both themes, no
  sideways scroll at 390 px and at **320 px** (WCAG 1.4.10), the site's own error texts with focus to the first field in
  error, `aria-invalid` and `aria-describedby` on fields, `aria-busy` and `aria-disabled` (never `disabled`) on a working
  button, focus to the heading when a form is replaced by its outcome, Escape and focus return on the email-fix form, icons
  `aria-hidden` beside words, the character hidden from assistive technology and still under reduced motion.
- **Fixed in this branch**: on the verify page the signed-in header did not fit at 320 px (the site's name, "התנתקות" and
  the theme button). Under 360 px the site's name is now hidden from the eye only (the link keeps its accessible name); the
  mark stays and the word "התנתקות" never goes. (Superseded on 2026-12-10: below the width where the links sit in the bar, the sign-out is the last row of the menu; `docs/design/home.md`, "The signed-in header".)
- **For stage 4, when the pages are built** (no design change):
  - One information alert for the whole site; on the drawings the verify page and the new-password page styled it
    differently.
  - Errors and alerts appear without the spring's overshoot; the spring (motion C) stays for the character, stickers and
    buttons, so an error never bounces.
  - Windows high-contrast mode (forced colours): the checkbox hides its tick by colour, and the orange button has no
    border, so in that mode the tick could show and the button's edge vanish. Hide the tick with `visibility`, give buttons
    a transparent border, and check the pages in that mode.
  - A real screen reader (NVDA, VoiceOver) walk of the built pages, which a drawing cannot replace.

## What this branch leaves for later

- **Stage 4 builds all of it**: the tokens, Tabler's icons with their licence, the fonts with theirs, and these eight pages.
- **Two changes of behaviour to build** (approved): "הכתובת שגויה? חזרה לטופס" after a reset request, and the sign-in
  page's email form open from the start (today it sits behind "המשך עם אימייל"; registration keeps that).
- **Deferred by the user**: naming the account on the new-password and claim pages (it needs a new API call;
  `docs/roadmap.md` keeps the item).
- **The header of a signed-in person** (its links and the phone menu) was designed with the home page (`docs/design/home.md`).

## What stage 4 built (branch 2, `feature/web-design-auth`, 2026-11-15)

The eight pages above, in the new look, on a shell of their own, with Or. Nothing else changed: no API, no new stored field, no cookie, no
third-party host.

| Part         | Where                                          | What                                                                                                                                  |
| ------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The shell    | `dna/shell/`                                   | `PageShell` (the scope, a skip link, the bar, one `main`, the foot), `SignInCard` (the card with Or), `SignInPage` (the two together) |
| The bar      | `dna/shell/header/`                            | The full bar of `docs/design/home.md`: a visitor, someone not verified, a verified person, an admin; the menu of a narrow screen      |
| The foot     | `dna/shell/footer/`                            | Two rows of links and the year                                                                                                        |
| Or           | `dna/character/`                               | The drawing, the gaze, the faces, the finite motion (`docs/design.md`, "The character")                                               |
| Form pieces  | `dna/form/`, `dna/auth/`, `dna/ui/Address.tsx` | The email field with its suggestion, the code field, the document box, the password rule, Continue with Google, the address           |
| The pages    | `pages/auth/`                                  | The eight, each a `SignInPage`; the logic in their hooks is unchanged                                                                 |
| Shared logic | `hooks/`, `lib/`                               | Sign-out, the menu, the title, the product links, the suggestion, the return path, the legal paths, the second-factor words           |

### Decisions of mine, for the user to look at

- **The full bar is built now**, not only a visitor's: three of the eight pages (the reset link, "this was not me", the claim) are open to people who are
  signed in, and they must not lose their links there. The home branch gets it ready.
- **The accessibility statement is not in the foot yet**: its page does not exist, and a link to it would lead to a 404 (iron rule A6 stays open; the legal branch adds both).
- **On sign-in the email field no longer takes the focus on load** (it did after the button was pressed, because the button was gone): a person who arrives by a
  link hears the heading, and Tab reaches the field after the Google link. On registration the first field still takes the focus once the form opens.
- **The head of Or is 202 px above the card** and the card arrives with it, once, with the spring and no fade (rule 3).
- **The two-factor code's digits are 18 px, spaced by 0.3 em**; a backup code is large and not spaced.
- **Where a consequence has a note of its own** (rule 4) it is the information alert with an icon: the deletion of the unverified account (the claim page) and the
  ending of every sign-in ("this was not me"). The request for a code on the reset pages is the same alert with a shield, a status and not an alert.
- **The test that keeps the looks apart now tells the files by their imports** (`docs/design/foundations.md`): a page that imports the DNA is a rebuilt page.

### What walking it in a browser, the QA agent and the two reviews found

- **Walked in Chrome**, both themes, at 1280, 390 and 320 px, on every state that can be reached without a signed-in session (ten of them): 0 contrast failures in
  any (the lowest 5.07:1, the orange button's label in light; 7.36:1 in dark), every target 44 px or more, no sideways scroll, the card 448 px (358 at 390, 288 at 320),
  Or 201 px above it (167 on a narrow screen), the four font faces loaded and nothing requested from another host, no animation that never ends, and the sway and the
  blinks over in 2.8 s.
- **Found by the tests, fixed in the branch:** the gaze was not clamped (a field far off and a long line took a pupil past the eye); a rebuilt page was called a "mix"
  by the old scan; Or did not shut its eyes at a field that took the focus before it listened (`autoFocus`, the code page), and the fix first looped until the state was kept
  as it was when nothing changed; the verification page's fix, in a first version of a review fix, rendered in a loop (the QA agent caught it before it was committed).
- **Found by the reviews:** Or's sink replayed by itself when the fix form opened again (a count that went down); the arrival blinks came back after every reaction.
- **Left, with a reason:** a layout read per keystroke to move the pupils; the grain of Or's body is filtered inside the group that sways (to look at on a real phone);
  the old components that no page imports now (`components/auth/GoogleSignInButton.tsx`, `components/form/EmailOption.tsx`, the old `google` tokens) went with the old look in branch 13.

### Not measured here, for a person to look at

The Browser pane was a background page, so **no screenshot was taken** and a focus ring cannot be seen: not verified are the focus ring on screen, Windows' forced-colours
mode, a real screen reader (NVDA, VoiceOver), a phone, the verification page and the signed-in bar in a browser (they need a session, which needs the database; they are
covered by tests only), and how Or's sway and its grain feel on a slow phone. To look: `pnpm dev`, then `/login`, `/register`, `/forgot-password` and the gallery at `/dev/dna`.
