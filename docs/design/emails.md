# The emails (stage 3, `feature/design-emails`)

Every email the site sends: the nineteen that exist in `apps/api` today (twelve files), designed as one letter. **Docs only**: nothing in `apps/api` or `apps/web`
changes, and stage 4 builds it. Method as everywhere in stage 3: sketches in private artifacts, my pick with reasons, the user decides, and only then the
document. Every name, address, date and time in the sketches is an example.

- Round 1, five frames, each with two real mails (the verification mail and "the password was changed"): https://claude.ai/artifact/WUB217pJGDPAW6tFhn4fav (kept as it was shown: Or only in one frame)
- Round 2, the chosen frame, "the letter", with Or, on all nineteen mails in HTML and plain text, light and dark, desktop and phone, with the edge cases: https://claude.ai/artifact/XWwWSbHhnCpoLDi9suBgjt

## The plan the user approved (2026-11-02, "מאשר")

1. **Nothing in a mail loads from outside:** no remote image, no tracking pixel, no web font (Gmail and Outlook ignore web fonts anyway; the mail uses the system stack). Every link goes straight to the site.
   When a mail provider is chosen (stage 7) its click and open tracking is switched off: it would send a single-use link through a foreign server.
2. **Or** - first proposed in one mail only, then **widened by the user in round 1** (see below).
3. **Time is a duration plus an absolute time** ("valid for an hour, until 15:32, Israel time"), never a countdown (rule 27). The account has no stored time zone, so the label says Israel time.
4. **One orange button, only in a mail that carries a link,** and the link is also written in full under it. A notice has no orange button.
5. **A fixed footer in every mail:** why you got it; that we never ask for a password, a code or an exchange key by email; the privacy policy; contact; the operator's details, in brackets until they are real (L11).

A correction to the roadmap's old line: **the backup codes themselves are never emailed**, only two notices about them ("a code was used", "a new set was made"), and a notice never holds a code.

## Round 1: five frames (decided 2026-11-02)

| Frame             | The idea                                                                                            | Where it is weak                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Letter** (מכתב) | A white sheet, a thin green rule, the site's name as text. No box.                                  | Looks like any system mail unless something marks it (Or does).                       |
| Card (כרטיס)      | The site's clean card on the pale page. My pick.                                                    | Without its background the card loses its edge in a client that strips styles.        |
| Band (סרט צבע)    | A green band for an ordinary mail, a charcoal band for a security notice.                           | The band depends on a background; "which mails are security" is one more decision.    |
| Sticker (מדבקה)   | Butter tape, Or above the card in the first mail, a plain card in a security mail.                  | Two structures to keep; the SVG must become a PNG (Gmail and Outlook do not show it). |
| Facts (קבלה)      | A small table first: what happened, when, which account, what was ended. Best for security notices. | Heavy in a mail that has nothing to tell (verification).                              |

My pick was the card, with three reasons (the site's own card language, it breaks in order, one frame in two tones). **The user chose the letter, with Or:**
"אני רוצה מכתב עם אור", and then, asked in which mails: "אני רוצה שאור ילווה את האתר באופן כללי, הוא חלק מהזהות של האתר - כמובן שהוא משתנה בתגובה שלו בכל דף או בכל סיטואציה.
לגבי הגודל אני סומך עליך." The size and the exceptions below are my decisions; rule 29 records them.

## Round 2: the letter with Or on the nineteen mails (approved 2026-11-02, "מהמם")

### The letter, from the top

1. **A hidden preheader** (the sentence an inbox shows beside the subject; written for each mail, never "view in browser").
2. **The letterhead:** the site's name on the start side (the working name "מסחר אוטומטי" until the site is named), and **Or on the end side** with its feet behind the rule: 96 px wide (80 on a phone),
   cropped to the head and the upper body, standing on a white arch that is **part of the picture** (the DNA's "large poses sit on white paper in both themes"), so it works in a dark client and an image that is
   blocked leaves a clean letterhead. The image has `alt=""`: it is decoration.
3. **A 4 px green rule** across the whole 600 px column (`brand`; `#6CCB94` in dark).
4. **The heading** (`h1`, 24 px bold, 22 on a phone), in the words of the act ("אימות כתובת האימייל"), then **the greeting** ("שלום דנה," - or "שלום," where the mail names no one),
   then the text at 16 px with a line height of 1.6.
5. **A note** (a bar on the start side, `surface-2`) where the mail says something about money or positions, in its real words: the serious zone's mark without its icon (an icon is an image, and an image can be blocked;
   the word "חשוב:" stands in for it).
6. **The button** in its own full-width row (a floated button made the text wrap beside it), and under it the link in full, left to right, that can break anywhere: "אם הכפתור לא נפתח, אפשר להעתיק את הקישור לדפדפן".
7. **The lines after the button** (13 px, `muted`), then **the time lines** (14 px, bold, `ink`: they decide whether the link still works).
8. **The footer** after a thin line: why you got the mail, "לעולם לא נבקש ממך במייל סיסמה, קוד אימות או מפתח של הבורסה.", the privacy policy and contact (each link 44 px high), and the operator.

Every style is inline and every layout table has `role="presentation"`, as a mail is built; the classes only carry the dark colours and the phone rules (in a real mail a `prefers-color-scheme` media query and a width
query). The mail is `lang="he" dir="rtl"`; a hostile name is escaped; a number is isolated (`<bdi>`), so a date never flips inside Hebrew; an address inside the text is isolated and may break at any character.

### The nineteen

| #   | Mail (file)                                                                     | Goes to                            | Or    | Button                                  | The link lasts |
| --- | ------------------------------------------------------------------------------- | ---------------------------------- | ----- | --------------------------------------- | -------------- |
| 1   | Verify the address (`email-verification-email.ts`)                              | the registered address             | happy | orange "אימות הכתובת"                   | 24 hours       |
| 2   | Reset the password (`password-reset-emails.ts`)                                 | the account's address              | calm  | orange "איפוס הסיסמה"                   | 60 minutes     |
| 3   | "Sign in" (a reset asked on a Google-only account; same file)                   | the account's address              | calm  | orange "לדף הכניסה"                     | no secret      |
| 4   | Open an account at this address (`address-claim-email.ts`)                      | an address held by an unverified   | calm  | orange "פתיחת חשבון"                    | 60 minutes     |
| 5   | Confirm the new address (`email-change-emails.ts`)                              | the NEW address                    | calm  | orange "אישור החלפת הכתובת"             | 60 minutes     |
| 6   | The address was changed, and the way back (same file)                           | the OLD address                    | calm  | outline "זו לא הייתי אני: החזרת הכתובת" | 7 days         |
| 7   | The change was undone (same file)                                               | the address that was taken off     | calm  | none                                    | -              |
| 8   | The password was changed (`password-changed-email.ts`)                          | the account's address              | calm  | outline "איפוס הסיסמה"                  | -              |
| 9   | A password was added (`password-added-email.ts`)                                | the account's address              | calm  | outline "איפוס הסיסמה"                  | -              |
| 10  | Two-factor: setup started (`two-factor-changed-email.ts`)                       | the account's address              | calm  | none                                    | -              |
| 11  | Two-factor: turned on (same file)                                               | the account's address              | calm  | none                                    | -              |
| 12  | Two-factor: turned off (same file)                                              | the account's address              | calm  | outline "איפוס הסיסמה"                  | -              |
| 13  | A backup code was used (`backup-codes-email.ts`)                                | the account's address              | calm  | none                                    | -              |
| 14  | A new set of backup codes (same file)                                           | the account's address              | calm  | none                                    | -              |
| 15  | A copy of one's data (`data-export-email.ts`)                                   | the account's address              | none  | orange "הורדת המידע שלי"                | 60 minutes     |
| 16  | Confirm the deletion (`delete-account-email.ts`)                                | the account's address              | none  | outline "המשך למחיקת החשבון"            | 60 minutes     |
| 17  | The account was deleted (same file)                                             | the address of the deleted account | none  | none                                    | -              |
| 18  | A strategy was switched off by the operator (`bot-notifier.ts`)                 | the owners of a bot on it          | none  | outline "לצפייה בבוטים שלי"             | -              |
| 19  | A strategy is back (same file)                                                  | the owners of a bot on it          | none  | outline "להפעלת הבוט מחדש"              | -              |
| 20  | An alert for a strategy was refused (`webhooks/alert-refused-email.ts`)         | every active admin                 | none  | outline "לצפייה ביומן האבטחה"           | -              |
| 21  | A bot was stopped for its key (`engine/account-monitor/key-rejected-letter.ts`) | the owner of the bot               | none  | outline "לצפייה בבוטים שלי"             | -              |
| 22  | A buy failed for lack of dollars (`mail-outbox/order-letters.ts`)               | the owner of the bot               | none  | outline "לצפייה בבוט"                   | -              |
| 23  | An order waits for its owner (same file)                                        | the owner of the bot               | none  | outline "לצפייה בבוט"                   | -              |
| 24  | An order may have traded and is not sent again (same file)                      | the owner of the bot               | none  | outline "לצפייה בבוט"                   | -              |
| 25  | The monitoring found a problem (`ops/notify/problem-letters.ts`)                | every active admin                 | none  | none                                    | -              |
| 26  | The problem is over (same file)                                                 | every active admin                 | none  | none                                    | -              |
| 27  | Something waits in the inbox (`contact/notify/contact-waiting-letter.ts`)       | every active admin                 | none  | primary "לתיבת הפניות"                  | -              |

**Row 20 was added in stage 5 (`feature/engine-intake`); the words were shown to the user and approved on 2026-11-22.** It goes to every active admin when an alert for a strategy that exists is refused, at most once an hour per strategy. Subject: "התראה מ-TradingView נדחתה: "<strategy>"". Heading "התראה נדחתה". Lines: the alert of the strategy reached the site and was refused, and the signal was not recorded; then the reason in words (one of six: the secret is not the strategy's, the strategy is not active, the pair is not the strategy's, the alert is more than five minutes late, its time is ahead of the site's clock, or the message is not what the site asked for - a field missing or a placeholder TradingView did not fill in). In the money bar: no bot received the signal and no order was sent. An outline button to the security log, since the alert may be a stranger's and the mail asks for no step; after it: if it is a real alert, fix the message in TradingView, otherwise nothing to do, and no further mail about the strategy for an hour. No Or, like the operator's other mails; the footer says the person got it as an admin. A refusal for an unknown key, for a body that is not JSON, or for an address that is not TradingView's says nothing about a strategy and is in the security log only. Since `feature/engine-durable-mail` it goes through the outbox (ADR-8 of `docs/engine.md`): one row per admin, sent by the worker with retries, and the letter prints the moment of the refusal, not the moment it was sent.

**Row 21 was added in stage 5 (`feature/engine-account-monitor`); its words are shown to the user and wait for the user's yes** (the rule of row 20 above: no mail goes out in words the user has not seen). It goes to the owner of a bot the system stopped because the exchange refused its key - the account monitor's daily check, or an order the exchange turned down for its key - once for each stop. Subject: "הבוט על "<strategy>" הופסק בגלל המפתח של תת-החשבון". Heading "הבוט הופסק". Lines: the check of the key of the sub-account "<label>" failed - the exchange does not accept it, or its permissions or its account no longer fit what the site requires - so the bot on the strategy "<strategy>" was stopped automatically; the key may have been deleted or its permissions changed at the exchange (the mail never says which of these it was: the exchange may have accepted the key while the site's own rule refused it, and the words must not claim more than the site knows). The note under it is the one of the other bot mails (from now on the site does not manage entries and exits, and the sub-account, with every open position, is the owner's). An outline button to "הבוטים שלי", since the step is the owner's: after it - press "החלפת מפתח" on the bot's card, enter a new key of the same sub-account, then turn the bot on yourself; the bot does not start by itself. No Or (a decision about money), the time in the money bar of the mails ("הופסק"), the footer says the person got it because they have a bot on the site. Since `feature/engine-durable-mail` it goes through the outbox (ADR-8 of `docs/engine.md`), sent by the worker with retries; the time in the money bar is the moment of the stop, however late the mail leaves.

**Rows 22 and 23 were added in stage 5 (`feature/engine-durable-mail`); their words are shown to the user and wait for the user's yes** (the rule of row 20: no mail goes out in words the user has not seen). Both go to the owner of a bot, through the outbox, and print the moment of the event in the money bar.

**Row 22, a buy failed for lack of dollars.** Once for each order whose BUY ended `failed` or `rejected` with the kind `insufficient_balance`; a sell never sends it, and the next alert of the strategy is judged on its own. Subject: "הקנייה של הבוט על "<strategy>" לא בוצעה: אין מספיק דולרים". Heading "הקנייה לא בוצעה". Lines: the bot on the strategy "<strategy>" tried to buy <pair> in the sub-account "<label>" and there were not enough dollars; nothing was bought, and the bot stays on. The note: this order is not sent again, and the next alert of the strategy is checked against the balance again. An outline button "לצפייה בבוט" to the bot's page (`/bots/<id>`). No Or (money). Money bar: "נכשלה". The footer says the person got it because they have a bot on the strategy.

**Row 23, an order waits for its owner.** Once each time an order is handed to its owner (`held`): the exchange did not answer within the day, the owner's own decision met an exchange that was down, ten failures against the exchange, or a worker that was not watching. Subject: "פקודה של הבוט על "<strategy>" מחכה להחלטה שלך". Heading "פקודה מחכה לך". Lines: the buy or sell order of <pair> of the bot, in the sub-account "<label>", was not sent to the exchange and waits for the owner's decision; then the reason in words of ours (never the exchange's): the alert is more than 24 hours old, the exchange did not answer the repeated tries, the decision to send was the owner's and the exchange did not answer, or the site did not watch the exchange for a while and the order is too old to be sent by itself. The note: this is a market order, and if sent it may fill at another price than the alert's. An outline button "לצפייה בבוט"; after it: on the bot's card the owner sends the order or gives it up, and a new alert of the strategy may close it, and then it is not offered any more. No Or (money). Money bar: "נעצרה". The footer is the same. A mail is not sent for an order that waits only because the exchange is slow: only for the hold itself, so the site's note ("אין קישוריות") stays the channel for the orders that are still trying.

**Row 23, a fifth reason (2026-12-04, `feature/engine-key-held-order`, ADR-10 of `docs/engine.md`): the exchange refused the bot's key.** Sent together with row 21, the mail that the bot was stopped for its key: the stop and the order are two things to know (the user's decision: two mails). The words are drafted in the plan the user approved and **shown to the user before `/ship`**. The first line ends "לא בוצעה, והיא מחכה להחלטה שלך" (not "לא נשלחה לבורסה": a refused key can be the answer to an order that was sent, so "not done" is the word that is always true). The reason line: "הבורסה דחתה את המפתח של הבוט, ולכן הבוט נעצר." The preheader no longer says that the order can be sent: "היא לא בוצעה, והבוט נעצר בגלל המפתח." The line after the button changes too: "כדי לשלוח אותה צריך להחליף את המפתח ולהפעיל את הבוט מחדש; לוותר עליה אפשר בכרטיס הבוט כבר עכשיו. התראה חדשה של האסטרטגיה עשויה לסגור אותה, ואז היא לא תוצע יותר." Everything else (the subject, the heading, the note about a market order, the outline button, no Or, the money bar "נעצרה", the footer) is the same. It is sent only when the refusal is what stopped the bot (otherwise the order ends rejected and nobody is told of a stop that did not happen), and is dropped if the order no longer waits when it is sent. Pinned in `order-letters.test.ts` and `send-due-mails.test.ts`: the key words never offer to send it now, and the four other reasons never mention a key.

**Row 24 was added in stage 7 (`feature/engine-unknown-outcome`, ADR-9 of `docs/engine.md`); its words were drafted in the plan the user approved on 2026-12-04, and the two reason lines that only the hour-timeout mails use are shown to the user before `/ship`.** It goes to the owner of a bot, through the outbox, once for each order that ends `unconfirmed` - a sent order the exchange cannot find while the sub-account holds a trade that may be it (`possible_trade`), an order the exchange could not be asked about for an hour (`could_not_ask`), or an order it still showed as open after an hour (`still_open`). The key of the row is the order, so the same order never sends two. Subject: "פקודה של הבוט על "<strategy>" אולי בוצעה: כדאי לבדוק בבורסה". Heading "כדאי לבדוק בבורסה". Lines: the buy or sell order of <pair> of the bot, in the sub-account "<label>", was sent, and we do not know whether it was done; then the reason in words of ours: the exchange did not find the order, but the sub-account has a trade of the same kind from the time it was sent, and it may be it (`possible_trade`); for an hour we could not find out what became of the order (`could_not_ask`); after an hour the exchange still showed the order as open, and we do not know what became of it (`still_open`). The note: so as not to buy or sell twice, it is not sent again. An outline button "לצפייה בבוט"; after it: if the bot is on, the strategy's next alert is handled as usual (an order that was in flight is resolved even for a bot its owner has paused, so the mail does not say that the bot is on). No Or (money and positions). Money bar: "נעצרה". The footer says the person got it because they have a bot on the strategy. The mail never says that nothing happened (a test pins it): a record of "no trade" is a claim the site cannot back. It is not sent for a sent order that ends `unconfirmed` because it can no longer be asked about (its bot moved to another account, or is gone, or its account is unusable): the owner made that change, or has the mail of the stop. A known limit, said in ADR-9.

**Rows 25 and 26 were added in stage 7 (`feature/ops-monitoring`, ADR-14 of `docs/deploy.md`); their words were shown to the user and approved on 2026-12-08.** Both go to every active admin, straight from the API and not through the outbox. Row 25: subject "תקלה באתר: <name>", heading "זוהתה תקלה", one sentence of what is wrong, then "מייל נוסף יישלח כשהתקלה תיגמר.". Row 26: subject "התקלה נגמרה: <name>", heading "התקלה נגמרה", "המצב חזר לתקינות.", then "אם התקלה נגעה בפקודות, כדאי לבדוק בבורסה מה קרה בזמן הזה.". The names and sentences, with the numbers of `ops/ops.constants.ts`: "הפקודות לא מתקדמות", "בדיקת המפתחות נעצרה", "קריאת היתרות נעצרה", "שליחת המיילים נעצרה", "איתותים מחכים לטיפול", "מיילים לא נשלחו", "בורסה לא עונה" (`ops/notify/problem-words.ts`). No button, counts and names of exchanges only. **Row 25 has no Or; row 26 has the calm Or since 2026-12-10 (the owner's decision, a change of this table only: the news is that things are back to normal, so the calm face and never the happy one, which is the welcome's).** **The fifth loop (2026-12-10, `chore/backup-second-copy`, ADR-15 of `docs/database.md`); its words were shown to the user and approved on 2026-12-10:** the name "עותק הגיבוי לא נוצר" (so the subjects are "תקלה באתר: עותק הגיבוי לא נוצר" and "התקלה נגמרה: עותק הגיבוי לא נוצר") and the sentence "לא נוצר עותק של מסד הנתונים כבר יותר מ-26 שעות.". The same frame (row 25 without Or, row 26 with the calm Or, as above), no button; the number of hours is the limit of `LOOP_SILENT_AFTER_MS.backup`. The mail says nothing of why (the log of the worker has the code of the refusal), and never names the bucket. **A sixth problem, a security alarm (2026-12-10, `feature/admin-look-limits`, `docs/admin.md`, "A stolen admin session"); its words were approved with the plan on 2026-12-10:** one admin account looked at people more than 60 times in an hour. Row 25: subject "התראת אבטחה: צפיות רבות בנתוני אנשים" (not "תקלה באתר"), the sentence "בשעה האחרונה חשבון מנהל אחד צפה בנתוני אנשים וביומן האבטחה N פעמים, יותר מ-60 הפעמים שהאתר מצפה להן." and, after it, "אם הצפיות האלה לא שלך, כדאי להחליף סיסמה ולסיים את כל החיבורים בעמוד החשבון. ביומן האבטחה רואים איזה חשבון צפה ובמה." (instead of "מייל נוסף יישלח כשהתקלה תיגמר."). Row 26: subject "ההתראה נגמרה: צפיות רבות בנתוני אנשים", the sentence "מספר הצפיות בשעה האחרונה חזר לרגיל.", and no line about orders. **Neither has Or** - this one is about the operator's data, next to which the character never stands, so row 26's calm Or is for the faults only. The headings stay "זוהתה תקלה" and "התקלה נגמרה" (no new heading was shown to the user; say so if a different one is wanted). N is the busiest account's count; the mail names no account, address or id.

**Row 27 was added in stage 7 (`feature/mail-production`); its words were drafted in the plan the user approved on 2026-12-09.** It goes to every active, verified admin, through the outbox, when something waits in the inbox: a new message (an account's or a visitor's), or the person's answer after the support's, or a handled conversation opened again; a second answer in a row, and the support's own, send nothing. It says THAT something waits and never WHAT: no text, no topic, no name and no address of the sender, so nothing a person wrote reaches an inbox the privacy policy does not yet name (iron rule L1). Subject "פנייה חדשה מחכה לתשובה", heading "פנייה חדשה בתיבת הפניות", one sentence ("מישהו כתב לאתר, והפנייה מחכה בתיבת הפניות."), the moment the message was written ("נכתבה", Israel time), and two quiet lines after the button: the text stays on the site, and further messages in the same hour are not mailed. **The button is the orange one (rule 31):** the mail asks for exactly one step, to read and answer; it has no Or, like the operator's other mails. **The limit is the clock's hour, per admin** (the unique key of the outbox row), not a sliding hour: a message at 10:59 and one at 11:01 are two mails, and a message in the same hour as an earlier one is not mailed at all - the inbox shows it. The letter is built when it is SENT: if nothing waits any more (answered, handled, or the sender's account went) the row is dropped and nothing is sent, and a message that comes later in the same hour is mailed then.

Subjects are the code's, unchanged. The words are the code's; the design adds the heading, the preheader, the time lines, the button label where a sentence said "the link below", and the footer.
**Three notices get an outline button that did not exist** (8, 9, 12: "איפוס הסיסמה", a link to `/forgot-password`, which carries no secret), because their text already says to reset the password at once.

### Or in the mails

- **One mail with a happy Or, 13 with a calm one, 12 without** (rows 15 to 26). Happy only in the verification mail (the first mail a person gets: a welcome). Calm in every mail that asks for a step or reports a change that may not be the owner's doing (a reset
  that someone asked for, an address that someone changed, a backup code that someone used): no celebration over something that may be a break-in, and no sadness either, because a mail is never an error of Or. The happy
  face in the address-claim mail was dropped by the review below: it says that another account will be deleted.
- **Without Or: the data, the deletion, the law, the money and the operator** (rows 15 to 19 of the table: the data copy, the two deletion mails, the two bot mails). A mail follows the page it leads to: those pages have no character
  (`docs/design/account.md` rule 7, `docs/design/trading.md`), and "the account was deleted" speaks of an open position and an exchange key. If the user wants Or in one of them, it is a change of this table only. (Row 26, the operator's mail that a problem is over, got the calm Or on 2026-12-10 that way; its second line mentions orders and the exchange, so the face is the quiet one and the mail still shows no figure. Row 25 and the rest of the operator's mails stay without.) After that change the 27 mails are one happy, fourteen calm and twelve without, pinned by `every-letter.test.ts`.
- **Or never reacts to money, a gain or a loss** (DNA), and no mail shows a figure.
- The two faces are the DNA's own (calm and happy; the sad face and the cheer with sparks wait for the site), drawn from `docs/design/mascot.svg`; stage 4 exports each as a PNG, embedded in the mail (CID), never fetched from the site.

### Buttons, time, footer

- **Orange** only where the mail asks for a step (1-5, 15). **Outline** for a remedy (6, 8, 9, 12), for an irreversible step (16: the page it opens has the red button) and for a decision about money (18, 19: rule 28).
  The label is a verb that names the act and the button is at least 44 px high; the outline is 2 px in `ink`.
- **The time is absolute and in Israel time:** "הקישור תקף עד 3 בנובמבר 2026, 14:32 (שעון ישראל)" for a link; "בוצע ב-2 בנובמבר 2026, 14:32 (שעון ישראל)" for a thing that happened (the time of the event is already in the security log: no new data).
- **The footer is the same in every mail** (rule 33), with a first line of its own: "קיבלת את המייל כי נרשמו לאתר עם הכתובת הזו.", "... כי זו כתובת החשבון שלך. הודעות אבטחה על החשבון נשלחות תמיד." and so on, true to why that mail is sent.

### The plain-text twin

Every mail has one, in the same order and the same words: the site's name, the heading, the greeting, the text, the note, the button's label and its link on its own line (a client makes it clickable), the lines after, the time lines, then `--` and the
footer with the two links written out. No markup, no line of signs (a screen reader reads each sign), no line above 400 characters. A text-only client and a screen reader get this one.

### Edge cases drawn

A very long display name; a name with `<b>"&` (shown as text, nothing becomes markup); a very long address with no spaces (it breaks, no sideways scroll at 360 px); a strategy name with a line break (a subject is one line, so the break is flattened);
images blocked (the letterhead stays, the space where Or stood is blank); a client that inverts colours by itself (a rough approximation, not Gmail); light and dark, 600 and 360 px.

## The rules these mails set

Added to `docs/design.md` as rules 29 to 33:

29. **A mail follows the page it belongs to, and so does Or** (face: happy for a welcome, calm for a request or a change that may not be the owner's, never sad, never about money; its picture carries its white arch).
30. **Nothing in a mail loads from outside:** no remote image, pixel or web font; the picture is embedded; every link goes straight to the site; a provider's click and open tracking stays off.
31. **One orange button, only in a mail that asks for a step**; a remedy, an irreversible step and a decision about money are outline buttons; the link is also written in full under the button.
32. **A mail says when in absolute Israel time, never a countdown** (rule 27), in `ink`, 14 px, bold.
33. **Every mail has the same footer and one heading** in the words of the act.

## The reviews that closed the branch (2026-11-02)

`design-critique` and `accessibility-review`, on both artifacts.

**Held:** 7411 checks in headless Chrome at 1262 and 504 px (light and dark, desktop and phone, plain and long names, all nineteen mails), 0 issues: the lowest contrast is 5.07:1 (the orange button's label), every button and link is 44 px high or more,
no sideways scroll, `lang` and `dir`, one `h1`, every layout table `role="presentation"`, one image at most with an empty `alt`, no remote image, at most one orange button, the footer and the time line in every mail, no countdown, a hostile name escaped,
the plain-text twin without markup. The outline button's 2 px edge is `ink` on the page (over 13:1 in both themes).

**Fixed in the sketches:**

- the address-claim mail had a happy Or although it says that another account will be deleted, and the one who asked may be a stranger: calm now (so one happy mail, 13 calm);
- in the eight notices that say what to do "if it was not you", that opening clause is bold, so a skimmer who stops at the first line still meets it (the note block stays for money and positions only, so it keeps its meaning);
- the plain text no longer has a line of `=` signs under the name (a screen reader reads every sign);
- the dot between the two footer links is hidden from a screen reader;
- the time lines are `ink`, 14 px, bold (they decide whether the link works), not the muted note size.

**For stage 4 (the build):**

- the document of a real mail needs `<html lang="he" dir="rtl">` and a `<title>` (the sketch puts them on a wrapper); a focus style must never be removed from a link (a client shows its own);
- `apps/api/src/platform/mail/layout/`: `email-frame.ts` (the letter), `text-frame.ts` (its twin), `email-palette.ts` (the colours of both themes), and every `*-email.ts` becomes content only (subject, preheader, heading, lines, note, action, time, footer reason),
  the shared `escapeHtml` and one test per mail that pins the pair (HTML and text carry the same link and the same words);
- the times are made with `Intl` in `Asia/Jerusalem` and labelled; a test pins that no mail holds a countdown word;
- Or's two stills as PNG files, drawn from `mascot.svg`, with the white arch, embedded by CID (the mailer needs an attachment field); the sketch's SVG is for viewing only;
- the privacy policy's text names the mails the site sends and the footer's links are real ones (and the policy's version moves if its text does);
- a test fails for a mail with a remote `src`, a `<script>`, or an orange button where the table above says outline.

**For stage 7 (a real mail provider):** the provider's click and open tracking off; SPF, DKIM and DMARC for the sending domain; the sender's name and address; the mails tried in real clients (Gmail, Outlook, Apple Mail, a phone) - not measured here.

**Left on purpose:** the site's name and logo (the footer and the letterhead carry the working name); no unsubscribe link (every mail is transactional; a marketing mail would be its own decision with its own consent, L1, L2); no per-mail "view in browser".

**Not measured:** any real mail client. They ignore parts of the CSS, and several invert colours by themselves. "Inverted colours" in the sketch is a rough approximation.

## What stages 4 and 7 build

Stage 4: the frame and its twin as above, the nineteen mails as content, the two stills, and the tests. Stage 7: the provider, the sender, and the real-client check. A mail that tells a person about a waiting proposal (`docs/design/data-pages.md`)
waits for stage 7 as well; it would be a twentieth mail, with a happy or calm Or only if the user decides, and no figure in it.

## What stage 4 built (branch 11, `feature/web-design-emails`, 2026-11-21)

Plan approved by the user on 2026-11-21, planned on Opus, one advisor call before the first chunk, a QA agent once (the user's
yes: the branch touches twelve modules and the mails that carry the reset and the undo links). Nothing in `apps/web` changed.

**The way a mail goes out.** A service builds a `Letter` - what the mail says, and nothing else - and sends it through the letter
mailer; the letter mailer draws it and hands an `OutgoingEmail` (the HTML, its plain-text twin and Or's picture) to the provider
(`Mailer`: the console in development, a memory in the tests, a real one in stage 7). `app.ts` builds the letter mailer once, with
`WEB_APP_URL` for the footer's links, so no service needs the site's address for them.

`apps/api/src/platform/mail/letter/`, one job a file:

| File               | Its job                                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `letter.types.ts`  | `Letter`: subject, preheader, heading, the name it greets (or none), lines of typed runs, note, action, after, times, reason, Or |
| `runs.ts`          | `line`, `strong`, `ltr` (the runs of a paragraph), `plainOf`, `singleLine`                                                       |
| `letter-words.ts`  | the shared words: the site's name, the greeting, the line under a button, the footer, `durationWords`                            |
| `email-palette.ts` | the colours of both themes                                                                                                       |
| `israel-time.ts`   | "2 בנובמבר 2026, 14:32" from `Intl`'s parts in `Asia/Jerusalem`, and the two time lines                                          |
| `or-stills.ts`     | Or's two PNGs, read once from `apps/api/assets/mail/`, with their `cid`                                                          |
| `html-parts.ts`    | the HTML pieces: layout tables, paragraphs, the note, the button and its link in full, the footer's links                        |
| `email-frame.ts`   | the letter as a whole document: `lang="he" dir="rtl"`, its title, the dark and phone rules, the letterhead, the rule, the footer |
| `text-frame.ts`    | the plain-text twin                                                                                                              |
| `render-letter.ts` | a `Letter` and the site to an `OutgoingEmail`; refuses a button off the site                                                     |
| `letter-mailer.ts` | what the services send through                                                                                                   |

**The nineteen** are the twelve files of the table, each now content only (`bot-notifier.ts`'s two mails moved to
`bots/bot-notifier-emails.ts`). The words are the approved sketch's (round 2), which are the code's; a link's time is the same
`expiresAt` the token's row stores (one moment for both), and a notice's time is the moment of the act. The `OutgoingEmail` gained
`images` (an inline picture by `cid`); the provider of stage 7 must send it as an inline attachment.

**Or's stills** are `apps/api/assets/mail/or-calm.png` and `or-happy.png`, 192 by 226 pixels (shown at 96, 80 on a phone),
drawn by headless Chrome from the two SVGs that sit beside them (the calm one is the sketch's; the happy one is the calm one with the site's
happy brows and smile); `SOURCE.md` says how and pins their SHA-256.

**The tests.** `every-letter.test.ts` builds the nineteen with example data (`src/test/letters.ts`) and checks each against the
table and rules 29 to 33: the code's subject; a Hebrew right-to-left document with one heading and presentation tables; nothing
loaded from outside and no link off the site; Or's face of the table (one happy, thirteen calm, five without) with `alt=""`; the
button of the table with its label; an absolute Israel time, an "until" line exactly where a link dies, and no countdown; the
same footer; the same words in the same order in the plain-text twin, with the same link; no line over 400 characters; the five
mails that name no one; hostile and very long names. A source scan in it fails for any module that imports the raw mailer or
`escapeHtml`, so no mail can skip the letter. Beside it: `render-letter.test.ts` (escaping, the isolation of numbers that never
breaks an entity, the refused links, the one-line subject and name), `israel-time.test.ts` (summer time on both sides of each
change, midnight, no invisible mark), `email-palette.test.ts` (every pair in both themes), `or-stills.test.ts`,
`letter-mailer.test.ts` and `letter-words.test.ts`. Four planted bugs (an orange button where the table says outline, a module
with its own HTML, numbers isolated after escaping, a greeting in a mail that must name no one) were each caught.

**The browser walk** (the Browser pane, 2026-11-21): the nineteen mails, each with ordinary names and with long and hostile ones
(38 files, Or put in by a data URI for the browser only), at 360 and 660 px, in light and in dark. At 360 px none scrolls
sideways, every button and every footer link is 44 px high, Or is 80 px and the heading 22 px; at 660 px Or is 96 px and the
heading 24 px; in dark every coloured element takes the dark value of `email-palette.ts`. A hostile name is text, a long address
breaks, and the button fills the width of a phone. **It found two things the tests could not:** Or stood in the middle of the
letterhead (the cell of the picture took the rest of the row; the cell of the name takes it now), and both buttons had square
corners (a table with collapsed borders ignores a cell's rounded corners; the two button tables keep theirs separate). Both are
fixed.

**The design critique and the accessibility review** (2026-11-21, on the walked mails): nothing to change in the design. The
accessibility review found one small thing, fixed: the dot of the footer's last line ("מסחר אוטומטי · [...]") was read aloud,
unlike the one between the links; it is hidden from a screen reader now, and the operator's details are one constant
(`OPERATOR_DETAILS`). Left as they are: "Google" and "API" inside Hebrew carry no `lang="en"` (names and technical terms, which
WCAG 3.1.2 excepts); the plain text says "יש ללחוץ על הכפתור" where it shows the label and the link (the approved words);
Outlook on a desktop draws the buttons square and some Gmail views drop the dark rules (the light letter stays whole) - stage 7
tries the real clients.

**The QA agent** (once, on the finished diff): no blocker and no major. Two minors, both fixed: Or's stills were read at the first
mail that needed one, so a deploy without `apps/api/assets/mail/` would have failed the first verification - the letter mailer now
reads both when the app is built (a test plants the missing file); and the API's build left `src/test` in `dist` - it is excluded
now. **`/code-review`:** two nits (a comment for `LetterLinkError` and `PALETTE`, added; a bad `WEB_APP_URL` refusing every
button, no change: the environment requires a URL at boot). **`/security-review`:** nothing.

### Decided at the build

- **The privacy policy does not change, and its version does not move.** "For stage 4" above asked that the policy's text name
  the mails the site sends. It already does: what is collected includes the mails the site sends (a link to verify an address or
  to reset a password, for example), what it is used for includes sending messages about the account, "and no marketing", and the
  mail provider is a named recipient. The letter adds no data, no tracking and no third party, so nothing in the policy became
  untrue (iron rule L1).
- **The folder is `platform/mail/letter/`,** not the `layout/` this document first named: it holds the content type and the
  mailer as well as the layout. The three file names it gave are kept.
- **A button may link to a path of the site** (`/forgot-password` in the three notices of rows 8, 9 and 12); the letter puts it on
  the site's address and checks it like any other link, so those mails needed no new dependency.
- **The time lines** are "הקישור תקף עד <date>, <time> (שעון ישראל)" and "<verb> ב-<date>, <time> (שעון ישראל)", the verb in the
  words of the mail ("בוצע", "הוחלפה", "נמחק", ...). The address change carries both: when it was changed, and until when the undo
  link works.
- **A number is isolated only in the mail's own words,** after the text is split and before each piece is escaped; a person's
  text (a name, a strategy, an address) is never split. Isolating after escaping would have broken `&#39;` and the escaped
  markup of a hostile name.
- **The HTML breaks its lines at every table and row,** far under the 998 characters SMTP allows for a line.
- **The happy still was the sketch's** (smiling eyes and four short orange strokes), as approved in the sketch. **Changed on
  2026-11-22, the user's decision:** it is the site's own happy face now (`faces.ts`: dot eyes, higher brows, a smile, no strokes),
  the calm still with only its brows and mouth swapped, so the welcome mail's Or is the one the person meets on the site; one SVG
  and one PNG were drawn again, and `or-stills.test.ts` keeps the SVG tied to the calm one and to `faces.ts`.
- **The mail an undo sends to the address taken off** now carries the footer's two links, as every mail does; its test said "no
  link at all" and now says "the footer's two and no other" (still no token).

**For stage 7:** the deploy ships `apps/api/assets/` beside `dist/` (the boot fails without it, on purpose), and the provider sends
`images` as inline attachments with their `Content-ID`.

**Not measured:** any real mail client (Gmail, Outlook, Apple Mail, a phone), and a real provider's handling of the inline
picture - both stage 7. The console mailer of development logs the plain text only.

## Open for the user

- Or in one of the five mails that have none (the data copy, the deletion, the two bot mails) - a change of one row of the table.
- The site's name and logo (the footer and the letterhead say "מסחר אוטומטי" until then) and the operator's details (L11).
- Whether to try the mails in real clients before launch with a paid testing service (a third party: the user's decision), or only through the chosen provider's own preview.
