# The home page (stage 3, `feature/design-home`)

The design of the page at `/`: what a visitor sees, what a signed-in person sees, and the signed-in header with its phone
menu. It is built on the approved DNA (`docs/design.md`) and on the rules of the sign-in, legal and system pages
(`docs/design/auth.md`, `legal.md`, `system-pages.md`); nothing here is in the code until stage 4.

## Round 1: the layout of the visitor's page (decided 2026-10-22)

Five layouts of the visitor's page were shown in one private artifact (https://claude.ai/artifact/LRzyZFMU46xwY9VjkHEGjj),
all with the site's real texts (`home/content.ts`, `notice.ts`, the risk disclosure's summary), in both themes, full width and
on a phone:

1. **שער**: one card with the character peeking over it, the risk in a straight box right under the card, the rest in clean cards.
2. **פוסטר**: a big sky block, the sentence as the headline, the character whole on a sticker at the far end, the risk inside the block.
3. **שולחן**: a collage, the sentence on a taped note, the steps on tilted cards, the risk and the facts straight.
4. **מלווה**: two columns, a card that stays in view with the name, the sentence, the buttons and the risk.
5. **מסך אחד**: everything a visitor must see on one screen, the other three subjects open on request, no character in the body.

The user left the choice to me ("I trust you with the choices"). **שער** was chosen, with the three taped step cards of
**שולחן**, for three reasons: it is the same family as the nine pages already approved (one card, one orange button, the
character peeking over it), so the site looks drawn by one hand; the risk sits under the way in and the character is on the
other side of the title, the sentence and the buttons, so the two are never one group; and it is the simplest to build and keep
accessible (no sticky card, no accordion, no tilt on anything that speaks of money or loss) and keeps the page's title as the
site's name, so no text changes.

What was taken from the others: only the three step cards of **שולחן**, tilted at most 1.2 degrees and taped, straightening
when the pointer is over them or focus is inside (the one place where the DNA allows a sticker on this page: marketing and
onboarding). The four facts and the risk stay straight, because they speak of money and loss (`docs/design.md`, rule 1).
Not taken: the sentence as the page's title (2, 3: a change to the `h1`), the whole character (2: the rule "it only peeks" was
set for the sign-in cards), a card that stays in place (4: about one screen of scrolling because the second column is short, and
it is the same as 1 on a phone) and the facts behind a click (5: whoever does not open them does not read "no advice" and "no
promise of a result").

Found while measuring the five layouts (all fixed in the sketch, to build in stage 4):

- A link inside the risk note and the footer's short links were under 44 px: the risk link is `min-height: 44px`, the footer's
  links `min-width: 44px`. The footer is shared, so every page has it.
- The word "בתת-החשבון" broke at its hyphen in the large headline: keep it whole (`white-space: nowrap` on a span).
- Tape strips are placed with physical offsets (`left`), not `inset-inline-start`: a translation to centre a strip is not mirrored
  in right-to-left.

## The signed-in home (decided 2026-10-22)

The user was torn between a greeting and "several dashboards and data about the account" and left the decision to me. **A
control panel**, built only from the data that exists today:

- _What needs attention_: documents waiting to be accepted, a strategy an admin switched off, a bot that lost its link to the
  sub-account, a strategy that came back (the bot stays off until its owner turns it on).
- _My bots_: the strategy's name, its symbol and timeframe, the exchange and the sub-account's label, and a state that is an icon
  and a word (never colour alone): running, not running, needs attention.
- _Mini statistics_ (the user, 2026-10-22, "cards of mini statistics about the bots"): one row of small clean cards between the
  notes and the list, counts of the person's own bots from their real state: how many bots, how many running, how many not,
  how many need attention (that card gets the red border and the warning icon only when its count is above zero). A person with
  no bots sees the empty state instead of four zeros.
- _No shortcut buttons_ (the user, 2026-10-22, "they are in the navigation bar"): the strategies and the bots are the header's
  two links, so the page repeats neither. The only buttons are the one that accepts documents (the header has no place for it;
  it sits inside the documents note) and the first-step button of a person with no bots yet.

There is no card of the account's details on this page (the user, 2026-10-22, "take it off"): the address, two-factor and the
documents belong to the account page, "the address is verified" is always true here (an unverified person is sent to verify),
and a document waiting is already a note above the bots. The "data about the account" the user meant is most likely the money
data of rule 1.

Rules decided with it:

1. **No numbers about money yet.** Balance, results and trades need a real exchange connection and the worker (stage 5); "0" in a
   results card of a site that does not trade yet would mislead (H1). Their cards are designed in `feature/design-data-pages`
   and join the row of mini statistics when there is real data.
2. **No switch on the home page.** Turning a bot off leaves an open position unmanaged, so the bot's own page says so first
   (`MyBotsPage`); the home page links to the bot, it does not repeat the act without its note.
3. **A page of bots is a page of money:** clean straight cards, no sticker and no character in its body; the character stays as
   the small mark in the header.
4. **A count of the person's own bots is not a result**: "2 of 3 bots are running" is allowed; any figure of gain or loss waits for
   rule 1.
5. **Loading and failing** use the system pages' pieces (`system-pages.md`): the icon and the word, and the card with the words
   chosen by the error's code, a retry only where it can succeed.

(Round 2, the five layouts of the control panel and the header, is added when it is decided.)
