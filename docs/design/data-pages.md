# The pages of data (stage 3, `feature/design-data-pages`)

The pages that show what a bot did: the bot's own page (`/bots/:id`, new), the history of a strategy's signals, the money cards of the signed-in home, and the
decision about manual or automatic trading that the roadmap held for stage 5 ("Reminder for stage 5", 2026-10-10). **Docs only**: nothing in `apps/api` or
`apps/web` changes, and stages 4 to 6 build it. Method as everywhere in stage 3: sketches in private artifacts, my pick with reasons, the user decides, and
only then the document. Every figure in the sketches is an example (H1): the site shows no amount before real data exists.

- Round 1, the bot's page in five layouts (the user chose layout 1): https://claude.ai/artifact/B9Uezzu7RRKvzFKCCk17Ub (kept as it was shown: a result with no colour and a countdown on the proposal, both corrected in round 2 and by the reviews below)
- Round 2, the chosen layout in 33 states, with the dialog that changes the trading mode: https://claude.ai/artifact/BAXbKHPAqijn7xyATzirvy
- The strategy's page with the history of its signals (9 states): https://claude.ai/artifact/AyM6xwzmPBm8aNBimBCgDo
- The signed-in home with the money row and the sign of a waiting proposal (9 states): https://claude.ai/artifact/MYZxc3GkAGDXkEBqkEg6qi
- The new step "trading mode" of the start-trading path (4 states): https://claude.ai/artifact/LGefPbJSnWxG6Heb6QA49N

## The plan the user approved (2026-11-02, "מאשר")

1. **Manual or automatic: both, per bot, chosen explicitly.** Each bot is its own strategy and its own sub-account, so one choice for the whole account is too coarse.
   The choice is a step of the start-trading path and nothing is preselected. In manual mode every signal becomes a proposal that the person approves or skips
   before a deadline; an unapproved proposal expires and nothing is sent (_amended 2026-12-04, `docs/engine.md` ADR-11: there is no deadline - it waits until it is decided, or a signal or a change of the bot closes it, and nothing is sent_). Going from manual to automatic asks for the password (or the two-factor code), the
   release condition "recent re-authentication" of `docs/roadmap.md`; going back to manual is one press. The window's length is stage 5 (drawn as provisional).
   The lawyer may narrow it to one mode (an automatic order and a proposal the person approves may differ for licensing): the design then loses that one step and
   nothing else moves. This is not legal advice.
2. **A strategy's history is facts only:** when a signal was sent, what it was, at what price. No profit percentage until the lawyer says what may be shown and
   how (H1, past performance). The page is drawn so that adding a figure later moves nothing.

## Round 1: the bot's page, five layouts (decided 2026-11-02)

Five layouts in one artifact: **cards and a list**, **a strip and a table**, **a timeline**, **two columns** (a ledger beside the trades) and **tabs**. The user
chose **cards and a list** (my pick), for three reasons: the number card is the card the home's money row uses, so it is designed and built once; one row of one
shape per trade works from three trades to three hundred and is the same page on a phone; and a failed order explains itself in its own row. Taken from the
others: from the timeline, a second line under a row that needs one (a partial fill, a skipped or an expired proposal); the tab "settings" was not taken, because the
mode and the link to manage the bot fit the top of the page.

**The four numbers, and what each one means** (mine; stage 6 builds the computation):

- **Balance:** the USDT in the bot's sub-account, read from the exchange, with the time it was read. A balance that cannot be read shows the last value and when
  it was read; one never read says so ("אין עדיין").
- **Closed result:** the sum over positions that were opened and closed, in USDT, after commission. An open position is not included, because valuing it needs a live
  price. It does not depend on deposits or transfers, so it can be computed from the orders alone.
- **Trades:** the executed orders, with "N filled in full, N partial, N failed" under the number.
- **Open position:** the quantity held, and since when.

A number that has not happened yet is "אין עדיין", never 0. Amounts are exact strings in the database and rounded for display only, and the page says so.

## Round 2: the pages in every state (approved 2026-11-02, "מושלם")

### The bot page (33 states)

Top to bottom: the crumb "הבוטים שלי"; the name, the pair, the time frame, the exchange and the sub-account; the flags (the state, and the mode) and the link
"שינוי מצב המסחר"; the notes (a strategy switched off, a connection lost, both in the site's own words; a bot that is off); in manual mode the proposal card; the
four number cards; the trades as rows of one card; the serious zone's note and the rounding note.

- **A trade row:** the side (an icon and a word), the time, the quantity and the average price, the total, and the state as a flag. A failed order says why in words by
  the failure code (`transient`, `insufficient_balance`, `invalid_credentials`, `permission_denied`, `symbol_unsupported`, `duplicate_order`, `unknown`), never the
  exchange's text (S4). A partial fill, a skipped proposal and an expired one carry a second line that says what it means.
- **The proposal card (manual mode):** the act, its size and its moments, in absolute time and never as a countdown (until 2026-12-04 one of them was the time it expires; ADR-11 removed the deadline, and a line says there is none). The page's one filled button is "אישור
  הפקודה", beside the outline "דילוג על ההצעה". States: waiting, sending (both buttons `aria-disabled`), the approval failed (`role="alert"`, the proposal still
  waits), approved (a status line, and the order in the list as "נשלחה לבורסה"), approved too late, expired, skipped, and none waiting. A buy proposal says it will use
  all the balance, as the site's sentence about 100% does.
- **The balance, in three states:** read, not readable now (the last value and when it was read, with the card's edge dark), and never read. A new bot with an empty
  sub-account shows the site's sentence about moving USDT to it.
- **The dialog that changes the mode:** one dialog for both ways (rule 10: the title names the act, "ביטול" has the focus first, the consequence in the serious zone's
  mark). To manual: it says an unapproved proposal waits with no time limit (it expired until 2026-12-04, ADR-11) and that a sell that was not approved leaves the position open. To automatic: it says the bot trades the
  whole balance with no approval, and asks for the password (or the two-factor code, for an account that has it), with its states: wrong, too many tries (the login
  lock), sending, and failed. Both confirming buttons are a thick outline: the change is reversible and the dialog is not a guided flow (rule 9).
- **Not asked:** approving a proposal. The card is the confirmation: it names the act, the size and what closes it (_amended 2026-12-04, ADR-11: there is no deadline_), and a second dialog would take minutes out of a window
  that is minutes long. Skipping is not asked either.

### The strategy's page and its history (9 states)

The page as approved (`docs/design/trading.md`: the details, the description, the risk box and the orange "להתחיל לסחור"), and **below the button** the new section "האיתותים
של האסטרטגיה": four counters (signals since publishing, buys, sells, the last one) and a list of rows (side, time, price). The section says it holds facts only and that
a past result says nothing about a future one. States: a few, one, none yet, many (with "show more"), the user already has a bot on it (a note and a link to the bot's
page, no orange button), the strategy switched off (the history stays), a draft (the operator), loading and failed (inside the section, the page stays).

The price column is provisional: it is the price that arrives with the TradingView alert, and the alert's message is postponed to stage 5. If the alert carries no
price the column goes and nothing else moves.

### The home: the money row and the sign (9 states)

The control panel as approved (`docs/design/home.md`), with a row of three cards under the four counters: **the balance of all the bots, the closed result, and the trades**,
sums over the person's bots. No bots: no row (rule 17). Bots with no trade: "אין עדיין" instead of 0. A bot whose balance could not be read: the sum is partial and the card
says so. The counters stay small as approved; the money cards are the bot page's number card, because money must say how it was counted.

- A bot row's link "ניהול" became "פרטים" (its name is "פרטים על הבוט <name>") and leads to the bot's page; turning off and deleting stay on "הבוטים שלי".
- A bot in manual mode says "מסחר ידני" in its row, and one with a proposal waiting carries the flag "הצעה לאישור".
- **A proposal waiting** is a note on the home with the dark "to notice" edge, and a sign on the "בוטים" link: an icon, a number and words (rule 23), and a badge on the
  phone's menu button. It expires within minutes, so it is where the person already is. Until a real mail provider exists (stage 7) there is no email about it, and the
  mode step says so.

### The step "trading mode" of the start-trading path (4 states)

Step 2, after choosing the exchange and before the guide: two radio cards, "מסחר אוטומטי" and "מסחר ידני", each with what it does and what it costs, and nothing
preselected. The dots after the step are locked (`aria-disabled`, with the reason in their names) until a mode is chosen; "הבא" with no choice shows an error tied to the group and
moves the focus to the first card. It comes before the guide so that the jump "I already have a key" (the last dot) never skips a decision. A path that switches the
account (`docs/design/trading.md`) does not show it: the bot keeps its mode.

## The rules these pages set

25. **A card of money says how its number was made.** A label, a value with its unit, and a note: when it was read, how it was computed, what it leaves out. A number that
    has not happened yet is "אין עדיין", never 0; a page with no real data shows no money (rule 17, H1). The rounding is for display only, and the page says so. A gain or a loss
    follows rule 4: the number and its arrow in `up` or `down`, always with the sign and the word, on a card (`surface`).
26. **Nothing about past results stands between the risk and the orange button.** A strategy's history is below the button, as facts: no percentage, and the sentence that a past
    result says nothing about a future one.
27. **A thing that waits for a decision and expires is shown where the person already is, in absolute time.** A note on the page, and the sign of rule 23 on the link of the bar; the
    card shows the time it expires, never a countdown (a count that is not live turns false on a page that stays open, and a live one is a chat the design does not make).
    **Amended 2026-11-26 (`feature/web-connectivity`):** the sign on "בוטים" counts everything that waits for a decision - proposals, and
    orders held after an exchange did not work - with words that name neither and promise no expiry. A held order has no time limit, so its
    card and its note print since when it waits and never an expiry.
    **Amended 2026-12-04 (`feature/engine-proposal-no-expiry`, `docs/engine.md`, ADR-11):** a proposal has no time limit either, so the card of a proposal
    prints no deadline: its two moments (the alert, the hour the price may have changed from) and a line that says it waits for the decision and what closes it.
28. **A decision about money is made on a screen of its own and is never preselected.** Radio cards in a fieldset, an error tied to the group. A dot of a path (rule 12) after a required
    decision that is still open is locked (`aria-disabled`, with the reason in its name) and unlocks when it is made.

Applied from the rules before it: rule 9 (the one filled button of the bot page is the approval of a proposal, which ends a short flow; a reversible change of a setting is a thick
outline), rule 10 (the mode's dialog), rule 13 (a row has no orange), rule 20 (flags), rule 23 (the sign).

## The reviews that closed the branch (2026-11-02)

`design-critique` and `accessibility-review` on the four artifacts, measured in a real browser in every state in two themes, full width and a phone (504 px) and again at 622 px (200% zoom
of 1244): 220 checks, and a structure audit of 110 screens, and by script the behaviour of the dialog, the proposal card and the mode step.

- **Held:** no sideways scroll; every target at least 44 px; the lowest text contrast 4.97:1 (the `up` number on a card in light); one `h1` and the headings in order; every `aria-*` reference points
  at something that exists; every list carries `role="list"`; a state is words and an icon; no `disabled` attribute; the dialog takes the focus, traps Tab and Shift+Tab, closes on Escape unless it
  is sending, and returns the focus to the link that opened it; the page behind it is inert; a busy control is `aria-disabled` and a busy field is read-only; the radios are real, in one group, with a
  legend, and cover their card; a result always has its sign, its arrow (`aria-hidden`) and its word; the page of a manual bot has exactly one filled button.
- **Fixed in the sketches:**
  - **A contradiction with the approved DNA.** Rule 4 and the colour table give gains and losses `up` and `down`; the sketches drew a result with no colour, and I proposed that as a new rule
    without saying it contradicted rule 4. The user chose the DNA: the number and its arrow take `up` or `down`, with the sign and the word. The proposed "never coloured" is withdrawn.
  - The confirming button of "to automatic" was orange; it is a thick outline like "to manual" (rule 9: orange is for a guided flow or an ending, and the change is reversible).
  - The counters of the home were larger than the money cards: one number size (1.85 rem) for both.
  - A proposal's note on the home had the plain edge; it has the dark "to notice" edge.
  - "נותרו 11 דקות" turned false on a page left open: gone (rule 27). A state for approving after it expired was added, and the code variant of the password field (two-factor accounts).
- **For stage 4, written here because a sketch cannot show it:** after approving, the card becomes the status line, the focus goes to it, and the site's announcer says "האישור התקבל, הפקודה נשלחה";
  a failed approval is `role="alert"` and the focus goes to the button; after the dialog succeeds it closes, the focus goes to the mode flag, and the announcer says "מצב המסחר שונה לאוטומטי" (or "לידני");
  "show more" adds rows, keeps the focus on the button, and the count (`role="status"`) says "מוצגות N מתוך M"; the sign of a waiting proposal is read when a page loads, never announced live.
- **Left on purpose:** no live update (a proposal that arrives while a page is open is not announced and does not appear; the sign is read on load); the closed result leaves an open position out;
  the card of "my bots" was not redrawn (stage 4: the bot's name becomes a link to its page, and the card shows the mode); the layouts of round 1 that were not chosen were not corrected further.
- **Not measured:** a real screen reader (VoiceOver, NVDA, TalkBack), the direction of the arrow keys in a right-to-left radio group in every browser, Windows high contrast mode, widths below 500 px (the
  headless window does not go below it), an outside audit.

## What stages 4 to 6 build

**Stage 4, the web app** (the plan opens with the folder tree; the page asks for its data and holds none of the markup of its pieces):

- The route `/bots/:id` and its page; **one number card component** for the bot page and the home; the proposal card; the dialog of the mode; the history section of the strategy page; the mode step
  (step 2) of the start-trading path and its count; the money row of the home; the sign on the "בוטים" link and the badge on the menu button; the row link "פרטים"; the card of "my bots" (a link on the name, the mode).
- Money is a string end to end; `Intl` may format it, never `Number` arithmetic on a quantity.
- Tests: every state above; a gain, a loss and zero; no amount without data; a countdown never rendered; one filled button on the page; the dialog's focus; the mode step's locked dots; the sign read once.

**Stage 5, the engine:** the mode (`auto` | `manual`) of a bot, with no default (a bot is created with the choice made); a proposal for a signal of a manual bot instead of an order (the signal, the connection,
the side, the size, when it expires, what the person did and when); the expiry; the approval claims the proposal in one atomic update and then creates the order under the existing unique index (one order per
signal per connection), so an approval pressed twice trades once; skipping and expiry send nothing; **changing the mode to automatic asks the password or the code and claims its attempt on the lock before
looking at it**, and every change, approval and skip is written to the security log before it happens. The window's length is one constant, set with the user.

**Stage 6, the data:** read routes that answer from allowlists (no exchange response, no raw alert payload): the bot's numbers, its orders by cursor, a strategy's signals by cursor, and the home's totals; the balance
through `ExchangeAdapter`, with its read time; the closed result as defined above, tested on a replayed sequence of orders (a partial fill, a failed order, an open position, a buy with no sell).

**Personal data (L8, L9):** the mode and the proposals are classified in the personal-data map in the same change, are in the person's copy, and go with the bot and the account. The privacy policy's text and
version change in stage 4 for what is recorded (a decision, the time of it).

## Open for the user

- ~~The length of the window of a proposal (stage 5).~~ **Decided 2026-11-22 (revised by the user the same day):** 30 minutes without a warning; after
  that it can still be approved, with a clear warning that the price has changed, until the next signal closes it or a cap of 24 hours (_the cap ended 2026-12-04, ADR-11_). Two opposite
  signals on one bot cancel out; an approved proposal is a market order at the moment of approval; today's test bots are deleted, not carried over
  (`docs/engine.md`, "Manual mode"). **For `feature/web-manual-mode`:** the proposal card gets the state "the price has changed" after 30 minutes.
- The lawyer: the two sentences of consequence in the mode step and the dialog, whether an automatic order and an approved proposal differ for licensing, and what the history may show.
- ~~The source of the price in the history~~ **Decided 2026-11-22:** the alert's `price` (`{{close}}`), kept as a string; the identifier is readable and
  the secret is in the body (`docs/engine.md`, "The alert contract").
- An email for a waiting proposal waits for a real mail provider (stage 7); until then the site is the only place it shows.
- As before: the number of replies a day, the name of the link in the client's bar, Or's idle sway, the strategy's `imageUrl` field, the site's name and logo.

## What stage 5 built (`feature/web-manual-mode`, 2026-11-24)

The mode step, the bot's page with the proposal card, the dialog that changes the mode and the sign of the bar, the home and the bots page, as above (`docs/engine.md`, "What `feature/web-manual-mode` built", has the files, the rules and the limits). What the sketches could not show, decided while building:

- **The card prints the hour from which the price may have changed, always** (a card on a page left open does not update, so the warning of "the price has changed" alone would be missed): the three moments are the alert, that hour and the cap, each in absolute time. The warning itself still comes from the server's clock.
- **After an approval the words are "האישור התקבל, הפקודה ממתינה לשליחה לבורסה"**, and not "הפקודה נשלחה": the worker sends the order, and the page does not claim what has not happened (H1). The line of the last decision then says what became of the ORDER.
- **The menu button of a narrow screen carries ONE number**, the sum of the conversations with a new answer and the proposals that wait; its name says both.
- **The page of a bot is open while documents wait to be accepted**, like the bots page: seeing, deciding and stopping are never closed; only turning a bot to automatic is, and the dialog says so in words.
- **A bot with no mode** (made before the choice existed) says so, honestly, and its dialog offers manual first.
- **Not seen:** the start path, the bot's page and the dialog in a signed-in browser, a real screen reader, a phone. The radio cards were walked in the development gallery (light and dark, 375 px, keyboard).

## What stage 6 built (`feature/web-bot-numbers`, 2026-12-06)

The four numbers on the bot's page, the money row of the home and the operator's card (`docs/engine.md`, "What `feature/web-bot-numbers` built", has the files and the rules). What the sketches could not show, decided while building:

- **The numbers ask for themselves, apart from the page.** A bot's page keeps its decision and its proposal whether or not the numbers can be read; the section has its own heading in every state, and its error is the quiet card (no orange: the page has one filled button, and it is for what waits).
- **The home's row is for a person who has bots and has accepted the documents** - nobody else asks. It has no number of its own for the whole person: there is one block per network, because testnet and real money are never one sum, and the heading of each says which and how many bots.
- **A sum says how many bots it is made of, and when the oldest reading was.** Bots that were never read are counted aloud, and the card's edge is the dark "to notice" edge, with the words beside it.
- **The notice about an order of unknown outcome belongs to its block**: beside the bot's four cards, and in each network's block of the home, with an id of its own; the cards it qualifies (the result, and the open position on the bot's page) point at it.
- **A result smaller than the last digit is "of less than"**, with the sign in the words (a loss of less than 0.01 USDT), never 0 and never a figure with a sign it does not have.
- **A negative balance is not shown as a figure** (a balance is never negative; the card says it cannot show it, in words).
- **The operator's card asks only on a press.** Every look is recorded, so the page never looks on its own; the totals appear only when there is more than one bot, because one bot's totals would only repeat its cards.
- **Not built:** the list of trades (its own branch), a percent, a live value, a chart.
- **Not seen:** a signed-in browser against a real API, a real screen reader, a phone. The three places were walked through a temporary page with fake answers (desktop, 375 px, dark, loading, the card of the error, the operator's press); that page is not in the repository.

## What stage 6 built (`feature/web-strategy-history`, 2026-12-06)

The section "האיתותים של האסטרטגיה" below the orange button of a strategy's page (`docs/bots-connections.md`, "A strategy's history of signals", has the routes and the rules). What the sketches could not show, decided while building:

- **The time is the moment the site received the alert** (`receivedAt`), in Israel time, like every other moment of the site; the alert's own clock is not shown.
- **Every recorded signal counts**, and the four counters come from the first page only: what the page printed does not move while the person presses "show more". A line under the list says how many of how many are shown ("מוצגים 20 מתוך 45"), as a status a screen reader hears when it changes.
- **A side that sent none says "אין עדיין"**, never 0. A strategy that has sent nothing says so in words, with the heading and the sentence that a past result says nothing about a future one (rule 26) - that sentence stands in **every** state of the section: loading, empty, full, failed.
- **The price is printed as it was written**, the thousands grouped and nothing rounded, never through a number or the money formatter: a price under a cent reads as it came. One sentence under the list says what the price is and is not (the alert's, not the price of any order).
- **A row names its pair only when it differs from the strategy's now** (the operator can change a strategy's pair); the side is a quiet flag in words (no icon, no colour: a buy is not good news and a sell is not bad).
- **No percent and no word of gain or loss** anywhere in the section, pinned by a test that scans its text and by one that checks that the page's one filled control is still the orange button.
- **A person who already runs the strategy gets a note and a link to their bot in place of the button** ("כבר יש לך בוט על האסטרטגיה הזו." and "לדף הבוט"); while their bots are being read nothing is drawn (so a button never turns into a note), and if they cannot be read the button stays - the start path refuses a second bot itself. A strategy switched off keeps its history, a draft is the operator's only.
- **The failure is the plain alert with an outline "try again", with no character:** the page is one of risk, and Or never stands next to risk, money or law. A failed "show more" keeps the rows already read, says why in words chosen by the error's code, and the same button tries again with the focus where it was.
- **Focus:** when the last page removes the button, the focus goes to the first row that page added (a row is a stop of its own, `tabIndex={-1}`, and keeps the focus ring: WCAG 2.4.7); a retry of a first page that failed moves the focus to the heading, because the button that was pressed leaves.
- **Not built:** the list of trades (the next branch), a percent, a chart, a filter by side or by day.
- **Not seen:** a signed-in browser against a real API, a real screen reader, a phone. The section was walked through a temporary page with fake answers (desktop, 375 px, dark: counters, rows, "show more", the last page, a failed first page, a failed "show more"); that page is not in the repository. On a phone the four counters stand in one column (the shared `NumberCards` is one column on a narrow screen though its comment says two by two) - left as it is.

## What stage 6 built (`feature/web-bot-trades`, 2026-12-06)

The section "העסקאות של הבוט" on a bot's page, under the numbers (`docs/engine.md`, "What `feature/web-bot-trades` built", has the route and the rules). What the sketch could not show, decided while building:

- **Orders only (a departure from the approved sketch).** The sketch had rows for a skipped proposal too. A proposal is not an order, and what became of the last one is already said by "ההחלטה האחרונה" on the same page, so the user decided (2026-12-06) that skips stay there and the list is a row for each ORDER, in every state - including "not sent", with its reason.
- **One note in every state, on what a row is:** one order as the exchange reported it, and the bot's closed result is computed apart and is not the sum of the rows. A second note under the list says the figures are before commissions and rounded for display only, and the price as the exchange wrote it, with no rounding.
- **The end moment** ("הסתיימה") is printed only for an order that traded and only when it ended a minute or more after the alert (a manual bot's order waits for its owner); otherwise it would repeat the first moment. Each moment is a unit of its own in a wrapping line, so on a 375 px screen a date is never broken in the middle (found in the walk).
- **A row made elsewhere says so:** "הפקודה נעשתה בתת-חשבון אחר:" and the label, when the bot has moved to another sub-account, and "הפקודה נעשתה ברשת אחרת:" with the market's words ("כסף אמיתי" / "רשת ניסיון, כסף לא אמיתי", the numbers' own) when the order was made on the other market - found by the code review, since one list could otherwise hold play money and real money with nothing to tell them apart. A row of the present account and market says nothing.
- **An order of unknown outcome is "לא ידוע אם בוצעה"** and its sentence says it may have been sent; never "failed" and never "did not happen" (ADR-9). **A figure that was not recorded is words**, never a "0" (an order from before the coins were written says "הכמות והסכום של הפקודה לא נרשמו").
- **The flag of each state** is a quiet flag (pending, sent, not sent), a notice (waiting for a decision, part fill, unknown outcome), the green one for done and the problem one for a refusal or a failure; the side is always a quiet flag in words, never a colour. No percent and no word of gain or loss anywhere (a test scans every sentence of every state).
- **The failure is the card with sad Or, centred, with a quiet retry** (the decision of 2026-11-22, the same as the numbers' section), with no link to the home page; the words are chosen by the error's code and never the server's. A person who has not accepted the newest documents gets one sentence and the link to them. A failed "show more" keeps the rows already read, says why, and the same button tries again.
- **Focus:** when the last page removes the button, the focus goes to the first row that page added (a row is a stop of its own, `tabIndex={-1}`, with its ring drawn inside the card); a retry of a first page that failed moves the focus to the heading. The row count is a status line a screen reader hears change.
- **Not built:** a filter, a total, a percent, a chart, the skipped proposals as rows.
- **Not seen:** a signed-in browser against a real API, a real screen reader, a phone. Walked through a temporary page with fake answers (desktop, 375 px, dark; loading, empty, failed, closed until the documents are accepted, many rows, "show more", the focus; contrast of the text, the muted text and every flag measured at 4.5:1 or more); that page is not in the repository.

## What stage 7 built (`feature/web-mainnet`, 2026-12-09)

The real money, for every person, on the pages of the start path and of a bot's card (the server side is `docs/engine.md`, "Decided with the user (2026-12-09 ...)"). No new page, no new component family: the pieces are in `apps/web/src/trading/realMoney/`.

- **The question "which money" is on the screen of the mode, above the mode, and only where it can be answered.** `GET /api/real-money` says on which exchanges the real market is open (the switch of the server is on and the adapter exists); a failed read is "closed", never "open". Where it is closed there is no question and the bot is on the trial network, as before. Where it is open there are two cards in one group (`RadioCards`, rule 28): "רשת ניסיון, כסף לא אמיתי" first and "כסף אמיתי", each with what it does and what it costs, **nothing preselected**; "הבא" with the money missing says so under the group and puts the focus on its first card. The names are the ones the numbers already use. The answer is kept in the page's memory with the strategy and the exchange it was given for, **never in the address** (a refresh or a shared link lands back on the step), and the dots after the step wait for both answers.
- **The key's screen for the real money** opens with the serious zone's note (a dedicated sub-account, spot trading only, locked to the site's address, one sub-account once), then the same four fields, then the group "אישור זהות לחיבור בכסף אמיתי" - the password and the code, with the switch to a backup code - and then the risk box. They go in the same request as the key, once, and **are dropped from memory whatever the answer was** (a password does not stay for another try, a code is good once); a wrong password or a wrong code is said under its own field with the focus on it. For a person whose account has no two-factor the form is **replaced** by one sentence and a link to the security tab: the server is the one that refuses, the page only spares a form that ends in a refusal.
- **The same two fields** are under the new key of "החלפת מפתח" and on the confirmation of "החלפת חשבון מסחר" for a bot of the real exchange (and only then); the key check of a move asks nothing, because nothing is written by it. A bot's network never changes, so a move stays on the real exchange and says so.
- **The sign.** A bot of the real exchange wears the words "כסף אמיתי" in the notice flag, in the row of the list and at the top of its page; a bot on the trial network wears none (as every bot looked before). Money and risk: no character, no sticker, never a colour alone.
- **The refusals are said in words** (`api/messages.ts`): "המסחר בבורסה האמיתית סגור באתר כרגע" for a switch that is closed, and for a proposal of a real bot whose owner turned two-factor off, "האימות הדו-שלבי כבוי, והמסחר בכסף אמיתי דורש אותו" (`lib/bots/proposalWords.ts`).
- **The two lead sentences are told apart.** The old sentence of the mode ("a decision about money, no default, it can be changed at any time from the bot's page") would read as being about the money when it sits under the money's cards, and the money cannot be changed; so where the money is asked, the sentence of the money drops its "also", and the sentence of the mode says that, unlike the money, the mode can be changed at any time (found in the browser walk, pinned by a test).
- **Seen (2026-12-09):** the real app on the test fakes in a temporary page that was deleted (1024-ish and 375 px, light and dark): the two cards and their errors with the focus on the first card, an arrow key choosing a card, the key screen with its note and the proof fields, every missing field flagged with the focus on the first, two-factor off (a sentence and the link, no form), the list with the sign on the real bot only, and the replace-key form with its proof fields; no horizontal scroll. **Not seen:** a signed-in browser against a real API with the real market open, a real screen reader, a phone, the contrast of the new text by measurement (it uses the tokens measured for the other pages). The walk on the real exchange is the owner's.
