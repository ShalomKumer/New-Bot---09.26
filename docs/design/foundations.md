# Foundations: two looks side by side while stage 4 is built

Branch `feature/web-design-foundations` (stage 4, branch 1). This file records the one decision that shapes the whole of
stage 4 (an architecture decision record), and then what the branch builds and where it stops. The look itself is
`docs/design.md`; this file is only about how it gets into the code.

## ADR-1: the DNA is a scoped layer, not a replacement of the tokens

**Status:** Accepted (2026-11-10: the user approved the plan of this branch with "מאשר"). **Deciders:** the user.

### Context

Stage 4 rebuilds the pages one branch at a time, and a page is all old or all new (`docs/design.md`, first lines). So for the
whole length of the stage, `apps/web` holds two looks at once: the Apple-style tokens the code uses today (locked, tested by
`contrast.test.ts`) and the approved DNA (`docs/design.md`, "The approved DNA"). Both call their colours by the same words,
and **six names collide with a different value, and sometimes a different job**:

| Name          | Today (old)           | The DNA (light / dark) | What differs                                                    |
| ------------- | --------------------- | ---------------------- | --------------------------------------------------------------- |
| `surface`     | `#FFFFFF` / `#000000` | `#FFFFFF` / `#1B241E`  | Old: the page. DNA: a card or a field (the page is `bg`).       |
| `ink`         | `#1D1D1F` / `#F5F5F7` | `#16271D` / `#ECEFE8`  | Same job, a green-black instead of a neutral one.               |
| `line`        | `#D2D2D7` / `#38383A` | `#DCE0D3` / `#2C3830`  | Same job, a sage tint.                                          |
| `line-strong` | `#8A8A8E` / `#68686C` | `#7B8579` / `#74827A`  | Same job, the border of a field.                                |
| `up`          | `#248A3D` / `#30D158` | `#17804A` / `#5ECF8E`  | A gain; the DNA's is measured on `surface` and nowhere else.    |
| `down`        | `#D70015` / `#FF453A` | `#C2392E` / `#FF7D70`  | A loss; the old one is also the form-error and destructive red. |

The other names do not collide (`accent` and `ink-muted` are old only; `bg`, `surface-2`, `muted`, `brand`, `link`, `cta`,
`on-cta`, `cta-press`, `butter`, `sky`, `danger*` and `character` are DNA only). The user's constraints on any answer: a page
is never half of each; iron rule A1 keeps every pair measured in both themes; no raw hex or generic Tailwind colour in a
component (`CLAUDE.md`).

### Decision

**Status: this was the state from branch 1 to branch 12. Branch 13 (2026-11-22) deleted the old layer and the scope, and moved the values to `@theme`, `:root` and `.dark` under the same names (below, "Done in branch 13").**

**The DNA is a layer of its own, in `apps/web/src/dna/`, and its colours apply only inside an element that carries
`data-look="dna"`.** The names that are DNA only are ordinary tokens in `@theme`; the six that collide are redefined inside the
scope (`[data-look="dna"]` for light, `.dark [data-look="dna"]` for dark, the same mechanism `.dark` already uses on `<html>`),
so a utility such as `bg-surface` paints the old value outside the scope and the DNA's inside it, with no `dark:` variant. The
non-colour tokens are new names that collide with nothing: those that make a Tailwind utility (the two font stacks, the type scale,
the radii, the two easing curves) are `@theme` tokens, inert until a component uses them, and the rest (spacing, shadow, motion
durations, the field and button heights) are properties of the scope. What the scope sets for everything in it (its background, its
font and the focus ring) is in `@layer base`, below Tailwind's utilities, so a component or a page can still say otherwise. A page that has been rebuilt is
wrapped in `DnaRoot` (the layout of the new pages does it from branch 2). **A test reads the source files and fails for a mix**:
a file outside `src/dna/` that uses a name of the DNA only, and a file inside it that uses a name of the old look only.

At the end of stage 4 (branch 13) the old layer is deleted, the scope attribute goes, and the DNA values move to `@theme`
under the names `docs/design.md` already uses: **no rename across the code**, because the DNA's names were the ones in the
code since the first page.

**Done in branch 13 (2026-11-22).** The six colours the scope redefined (surface, ink, line, line-strong, up, down) joined `@theme` and `.dark`; the shadows,
the spacing, the heights and the durations became properties of `:root`, with `.dark` after it (the same element and weight, so the later block wins: a test
pins the order); the page's background, text colour, font and 15 px size are the body's, in `@layer base` - on `<html>` the 15 px would have made every rem a
sixteenth smaller and a field's 16 px, the size that keeps a phone from zooming in, 15 -; the focus ring is on every element; `DnaRoot` was deleted. Pictures of
six pages and the gallery, light and dark, at 1280 and 500 px, were identical before and after, pixel for pixel (24 of 24; two runs of the same code differed in 0
and in 345 pixels). The two changes the pictures cannot show: the page's scrollbar follows the site's theme (`color-scheme` is on `:root`), and the area beyond
the page takes the DNA's ground.

### Options considered

**A. A scoped layer (chosen).**

| Dimension       | Assessment                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------ |
| Complexity      | Medium: one attribute, one extra selector per theme, a test for the mix.                         |
| Risk            | Low: an old page cannot change by accident, because nothing outside the scope reads a DNA value. |
| Cost at the end | Low: delete the old values, drop the attribute.                                                  |

**Pros:** each branch is reviewable on its own (one page, or one kind of page); the tests of the old pages are untouched; the
DNA's names are the final names. **Cons:** for the length of the stage the primitives exist twice (`components/ui/Button`
and `dna/ui/buttons/Button`), and so does the shell (the header and the footer): the new one arrives in branch 2.

**B. Replace the tokens in place and move every page in one branch.** Rejected: one diff over 70 pages and components that
nobody can review; the old pages would change their look without having been drawn, approved and walked one at a time (the
user's method of stage 3); and a single mistake in a token is on every page at once.

**C. Prefix the DNA tokens (`dna-surface`, `dna-ink`, ...).** No collision and no scope. Rejected: every class of every new
page carries the prefix, and at the end of the stage the prefix has to be removed from every file (a rename across the code
that `A` avoids), against the user's rule that `docs/design.md` is the source of truth for the names.

**D. A second stylesheet, loaded per page.** Rejected: Tailwind 4 builds one `@theme`, a second entry point means a second
build step and a flash of the old look while the sheet loads, for a problem an attribute solves.

### Consequences

- **Easier:** a branch moves one page and flips it by wrapping it in `DnaRoot`; the old pages and their tests do not move;
  a page is old or new by one attribute, which a test and a browser walk can read.
- **Harder:** two copies of each primitive and of the shell until branch 13; every new component must say which look it
  belongs to (the folder says it: `dna/` is the new one).
- **Fonts and icons cost nothing to the old pages:** Rubik and Suez One are `@font-face` rules the browser fetches only when
  text that uses them is on the page, so an old page downloads none (checked in Chrome on `/login`: no scope, the old white page and
  ink, the four faces `unloaded`, no font request).
- **Decided in branch 13 (the user, 2026-11-22):** `src/dna/` stays one folder under its name, the home of the look's components; the two files that drew nothing
  (the route guards and `RouteFocus`) went to `src/routing/` and `components/` is gone. The two tests of the mix (`looks.test.ts`, `imports.test.ts`) and
  their helper `test/looks.ts` were deleted with the old layer, and so was `contrast.test.ts`, which read only the old palette (every pair of the DNA is pinned in
  `dna/tokens.test.ts`); `dna/oldLook.test.ts` fails when a colour name of the old look comes back.

### Action items

1. [x] Tokens and the tests of the mix (`tokens.css`, `tokens.test.ts`, `looks.test.ts`, `imports.test.ts`).
2. [x] Fonts, with the licence file of each (`fonts.css`, `fonts/`, `fonts.test.ts`; downloaded 2026-11-11 with the user's yes).
3. [x] Tabler icons as our own components, with its licence (`icons/`; downloaded 2026-11-12 with the user's yes).
4. [x] The primitives: buttons, fields, feedback, surfaces (`ui/`).
5. [x] A gallery of every component in every state, for development only, and the browser walk (`gallery/`).
6. [x] Delete the old layer and the attribute (branch 13, 2026-11-22).

## ADR-2: the app runs on a data router, so that a page can ask before the person leaves it

**Status:** Accepted (2026-11-20: the user chose option A when the plan of branch 8b was shown). **Deciders:** the user.

### Context

The guide editor must ask before a person leaves it with changes that are not saved (`docs/design/trading.md`, "The guide editor"):
by a link, by the header, by Back. The one tool that covers all of them is React Router's `useBlocker`. In the installed React Router
(8.4.0) it calls `useDataRouterContext` and throws outside a data router - checked in the package, not assumed - while the app ran on
`<BrowserRouter>` and the test helper on `<MemoryRouter>`, which are component routers.

### Decision

**The root of the app is `createBrowserRouter` with one catch-all route (`path: '*'`) that holds `<App>`**, whose own `<Routes>` still
choose the page, so not one page and not one route moves. The route has an `errorElement`, the page "something went wrong" (`appRouter.tsx`):
without it React Router draws its own screen with the error's message in it, and no message may reach a visitor (iron rule S4). There is
no loader, no action and no `<Form>`: the router does what `<BrowserRouter>` did, and the blocker. The test helpers (`renderApp`,
`renderAppRoutes`) use `createMemoryRouter` with the same route table (`appRoutes`), so the tests meet the router a visitor meets.

### Options considered

- **A. A data router with one catch-all route (chosen).** Medium cost once (the root, the two test helpers, three test files that
  rendered `App` in a `MemoryRouter`), nothing for the pages. Every later page that holds a draft can ask before it is left.
- **B. No blocker; only the editor's own cancel button asks.** Rejected by the user: the header and Back would still throw away an hour of
  work without asking, which is what the design sets out to stop. It would have kept 8b at two points.
- **C. A hand-made guard (`beforeunload` and click handlers on links).** Rejected: it cannot see Back and forward inside the app, and it
  would copy what the router already knows.
- **D. Every route as a route object (a full data-router app).** Rejected: the whole tree rewritten for no gain; the catch-all route is the
  same router with no change to the pages.

### Consequences

- **Easier:** a page can hold a leaving with `useBlocker`, and the editor does (`hooks/useLeaveGuard.ts`).
- **Harder:** the `errorElement` must stay (a test pins that React Router's own screen is never drawn and no message is shown); a
  navigation is committed through the router's store, so a test waits for the next page with `findBy...` and not with a synchronous query.
- **Not covered, and said so:** `useBlocker` does not see a reload, a closed tab or a leaving to another site, and no `beforeunload` is
  added (the user did not ask for it). **Iron rule S9:** the guard must never hold a sign-out - from the header, from another tab, or the
  redirect after a 401 - tests pin all three in the editor's chunk.

### Action items

1. [x] The router, the error element and the two test helpers (`appRouter.tsx`, `test/render.tsx`, `test/renderAppRoutes.tsx`).
2. [ ] The guard and the editor that uses it (branch 8b, `hooks/useLeaveGuard.ts`).

## What this branch built

The layer above and nothing that a visitor can reach, in `apps/web/src/dna/` (the web suite went from 1532 to 1827 tests, all of them the
DNA's own, and no test of an existing page changed):

| Part                | Where                                 | What                                                                                                                         |
| ------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Tokens              | `tokens.css`                          | The colours of both themes, the type scale, radii, shadows, spacing and motion of the approved options; the page's base      |
| Fonts               | `fonts.css`, `fonts/`                 | Rubik (variable) and Suez One, Hebrew and Latin files, 74 KB, each with its `OFL.txt`; `fonts/SOURCE.md` records the SHA-256 |
| Icons               | `icons/`                              | Tabler's outline set 3.48.0 (MIT), 35 icons: the originals and the licence, and our own components drawn from them           |
| Conversation        | `conversation/`                       | The thread as an ordered list, its heading, the flags of both sides and the reply box (`docs/design/support-thread.md`)      |
| Buttons and actions | `ui/buttons/`                         | `Button` (primary, outline, thick outline, red), `TextButton`, and the class names a link can wear                           |
| Fields              | `ui/fields/`                          | `Input` (with the password reveal), `Textarea`, `Select`, `Checkbox`, `Switch`; one wiring of label, hint and error          |
| Feedback            | `ui/feedback/`                        | `Alert`, `Flag` (rule 20), `SeriousNote` (the serious zone)                                                                  |
| Surfaces            | `ui/surfaces/`, `ui/Num.tsx`          | `Card` (clean), `Sticker` (tilted, taped), `Num` (a number inside Hebrew text)                                               |
| Gallery             | `gallery/`, a lazy route in `App.tsx` | `/dev/dna`, development only: no route and no code in a production build                                                     |

What is not here and why: the shell (the header, the footer and Or's mark) arrives with the first page that needs it (branch 2); Or's poses
and the dialog that confirms an act that cannot be undone arrive with the first page that uses them (the sign-in pages and the account
page). To look at it: `pnpm dev`, then http://localhost:5173/dev/dna.

### Decisions of mine in this branch, for the user to look at

The approved documents left these without a number or a rule; each is one line to change.

- **The thick outline** (a confirmation that turns something off, rule 10) is 2 px in `ink`; the thin outline is 1.5 px in `line-strong`.
- **Flags** (rule 20): the weight of the edge is the urgency. In order: 1.5 px in the brand green with a check. To notice: 2 px in `ink` with
  an alert icon. A problem: 2 px in `down` with a cross (never lighter than a notice). A quiet fact: 1 px in `line-strong`, no icon unless the
  state has one (a pause, a power switch).
- **The hint stays beside an error** (the sign-in sketch shows both; the old `Input` hid the hint once there was an error). When an error
  repeats the hint, the page chooses not to pass the hint.
- **A sticker leans 1.2 degrees** either way (the limit the user set for the home page's cards); its tape is placed with a physical `left`.
- **The serious zone's note has one variant**, a 2 px edge in `ink`. The help page's "thicker edge in `line-strong`" is for that branch to add.
- **Three tokens the build needed** that the document's table did not list: `on-brand` (the tick and the switch's thumb on the brand fill),
  `fixed-ink` (`#16271D` in both themes) and `paper` (`#FFFFFF` in both).
- **A select can be `locked`** (rule 16: `aria-disabled` and two listeners), which the old one could not; **no text field takes a
  `maxLength`** (rule 24), enforced by the type.

### What walking it in a browser and the two reviews found

Chrome, the real gallery, light and dark, then the two reviews the project requires (`design:accessibility-review`, `design:design-critique`).
Measured: 161 text elements in each theme with no contrast failure; 320 px with no sideways scroll; every control named, no repeated id, every
list with `role="list"`, every icon hidden; the targets 44 px or more (an inline link's area comes from its `::after`). Fixed in the branch:

1. **The scope's base styles and focus ring beat every utility.** They were outside every cascade layer and Tailwind's utilities are in a
   layer, so a field's own ring offset could never win and a page root could not be given a background of its own. They are in `@layer base`,
   with a test.
2. **Inside a sticker the theme's ink and link were drawn on a fill that never changes.** A link measured 1.05:1 on butter in dark (4.08:1 on
   sky even in light) and the focus ring 1.2 to 1.8:1. A sticker now sets the ink and the link to the fixed ink (9.4, 7.3 and 15.7:1 in dark;
   a link is told from the text by its underline). Muted text there is the fixed ink too (the hierarchy is size and weight).
3. **The switch's thumb vanished in forced-colours mode** (it is a fill and nothing else): it has a transparent border.
4. **Buttons are `min-height`**, not `height`, so a wrapped label or wider text spacing (WCAG 1.4.12) does not overflow the pill.
5. **The password reveal named its act and also set `aria-pressed`**, which contradicts it; only the name stays (as in the sketch).
6. **`color-scheme`** follows the theme, so a dark page on a light system does not get light scrollbars and a light select list.
7. **`docs/design.md` said the fixed ink on butter and sky is "9.4:1 and above on both"**: it is 11.1 and 9.4 on butter and 9.9 and 7.3 on
   sky (light, dark). It still passes AA; the document is corrected.

### Not measured here, for a person to look at

The Browser pane was a background page, so **no screenshot was taken** and `:focus-visible` could not match (`document.hasFocus()` was
false). Not verified: the focus ring on screen, Windows' forced-colours mode (the fixes above are the known technique, not seen), reduced
motion on screen (the rule is checked as parsed CSS and as text), a real screen reader (NVDA, VoiceOver), a phone, and `Select` with
`locked` on a touch device (the pointer listener may not stop the native list there; the value stays, as it is controlled). One fact to
see with an eye: Chrome snaps a border to whole device pixels, so a 1.5 px edge (a field, an "in order" flag) is one device pixel on an
ordinary screen (measured 0.8 px at 125%), finer than the number suggests; a 2 px edge is two.

## The map of stage 4

Each branch is planned on its own and approved by the user before it starts; sizes count 1 / 2 / 3 for the stage percent.

| #   | Branch                                        | Holds                                                                                                                                                                                                                              | Size |
| --- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 1   | `feature/web-design-foundations`              | This file: tokens, fonts, icons, primitives, the gallery                                                                                                                                                                           | 3    |
| 2   | `feature/web-design-auth` (the sign-in pages) | The eight pages of `docs/design/auth.md`, the header and footer, the character                                                                                                                                                     | 3    |
| 3   | `feature/web-design-legal`                    | `docs/design/legal.md`: the three documents, the statement (with its blanks, L11), the acceptance page                                                                                                                             | 2    |
| 4   | `feature/web-design-system-pages`             | `docs/design/system-pages.md`: 404, two-factor needed, something went wrong, the loading screens, the load errors                                                                                                                  | 1    |
| 5   | `feature/web-design-home`                     | `docs/design/home.md`: the visitor's page and the control panel                                                                                                                                                                    | 2    |
| 6   | `feature/web-design-help-contact`             | `docs/design/help-contact.md`: the help page, the contact page, the topic "accessibility"                                                                                                                                          | 2    |
| 7   | `feature/web-design-account`                  | `docs/design/account.md`: the account page in tabs, the confirming dialog, the five pages                                                                                                                                          | 3    |
| 8a  | `feature/web-design-trading`                  | `docs/design/trading.md`: the user's path, the operator's panel; `PATCH /api/connections/:id/account` and `imageUrl` go                                                                                                            | 3    |
| 8b  | `feature/web-design-trading-tools`            | `docs/design/trading.md`: the create page, the time-frame select and its server list, the guide editor                                                                                                                             | 3    |
| 9   | `feature/web-design-admin`                    | `docs/design/admin.md`: the five screens of the operator (people with a panel, one person, the log, the report, the inbox)                                                                                                         | 3    |
| 10a | `feature/support-thread-api`                  | `docs/design/support-thread.md`: the data, the API, the personal-data map, the privacy policy's new section                                                                                                                        | 2    |
| 10b | `feature/web-design-support-thread`           | `docs/design/support-thread.md`: "הפניות שלי", the inbox's thread and box, the sign in the bar, the announcements                                                                                                                  | 2    |
| 11  | `feature/web-design-emails`                   | `docs/design/emails.md`: the letter with Or for the nineteen mails, each one content only, and their tests                                                                                                                         | 2    |
| 12  | `feature/web-design-closing-decisions`        | `docs/design/system-pages.md`, `home.md`, `emails.md`: the five decisions of 2026-11-22 (sad Or and a centred card on every load error, the sticker paper in dark, one note for many strategies switched off, the mail's happy Or) | 2    |
| 13  | `refactor/web-design-cleanup`                 | The old layer and the attribute are deleted; the duplicates the restructure left                                                                                                                                                   | 2    |

That is 35 points (the closing decisions, branch 12, were added on 2026-11-22: the user decided five things before the stage closes; the conversation with the client was split in two on 2026-11-20, 2 + 2: the data, the API and the privacy policy first, then the pages; branch 8 was split in two the same day: it held the user's trading path and the operator's tools, twice the size of branch 7; the plan of 8b, the same day, measured it as 3 and not 2, because the guard against leaving the guide editor with unsaved changes moves the root of the app to a data router). The pages of data (`docs/design/data-pages.md`) belong to stages 5 and 6, where real data exists; the money
row of the home and the choice between manual and automatic trading come with them.

### What branch 2 changed in the rules above

- **A rebuilt page is a file in `pages/` that imports the DNA, and it may use the DNA's colour names** (`looks.test.ts`): the old test knew only "outside `src/dna` is the
  old look". A file of the old look is now one in `components/` and any file that imports one; it may use none of the DNA's colour names, and a file that imports the DNA
  may use none of the old look's. The same idea tells a page that wraps an old component (and whatever imports that page) from a hook that draws nothing
  (`imports.test.ts`); both read `src/test/looks.ts`.
- **The scope is put on by `PageShell`**, not by each page: a page of the new look is a `PageShell` (or a `SignInPage`).
- **Shared logic leaves `components/`** for `hooks/` and `lib/` when a page of the new look needs it (the menu, the sign-out, the title, the return path, the legal paths):
  the old components import it from there, and nothing about them changed. The DNA's own copies of the markup (`LegalLink`, `EmailInput`, `EmailOption`, the code field)
  go with the old ones in branch 13.
