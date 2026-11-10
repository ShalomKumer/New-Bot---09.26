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

**The DNA is a layer of its own, in `apps/web/src/dna/`, and its colours apply only inside an element that carries
`data-look="dna"`.** The names that are DNA only are ordinary tokens in `@theme`; the six that collide are redefined inside the
scope (`[data-look="dna"]` for light, `.dark [data-look="dna"]` for dark, the same mechanism `.dark` already uses on `<html>`),
so a utility such as `bg-surface` paints the old value outside the scope and the DNA's inside it, with no `dark:` variant. The
non-colour tokens (type scale, spacing, radius, shadow, motion) are new names and are global. A page that has been rebuilt is
wrapped in `DnaRoot` (the layout of the new pages does it from branch 2). **A test reads the source files and fails for a mix**:
a file outside `src/dna/` that uses a name of the DNA only, and a file inside it that uses a name of the old look only.

At the end of stage 4 (branch 12) the old layer is deleted, the scope attribute goes, and the DNA values move to `@theme`
under the names `docs/design.md` already uses: **no rename across the code**, because the DNA's names were the ones in the
code since the first page.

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
- **Harder:** two copies of each primitive and of the shell until branch 12; every new component must say which look it
  belongs to (the folder says it: `dna/` is the new one).
- **Fonts and icons cost nothing to the old pages:** Rubik and Suez One are `@font-face` rules the browser fetches only when
  text that uses them is on the page, so an old page downloads none (checked in the browser walk of the gallery).
- **To revisit in branch 12:** whether `src/dna/` stays one folder or its parts move to `components/ui` and the rest by kind;
  the test of the mix is deleted with the old layer, and `contrast.test.ts` reads the DNA only.

### Action items

1. [ ] Tokens and the tests of the mix (chunk 2).
2. [ ] Fonts, with the licence file of each (chunk 3: asks the user before the download).
3. [ ] Tabler icons as our own components, with its licence (chunk 4: asks the user before the download).
4. [ ] The primitives: buttons, fields, feedback, surfaces (chunks 5 to 7).
5. [ ] A gallery of every component in every state, for development only, and the browser walk (chunk 8).
6. [ ] Delete the old layer and the attribute (branch 12).

## What this branch builds

The layer above and nothing that a visitor can reach: the tokens, the two fonts, the icons, the primitives and a development
gallery at `/dev/dna` (lazy, development builds only). **No existing page changes**, and no test of an existing page changes
except `contrast.test.ts`, which gains the DNA's pairs. What is not here and why: the shell (the header, the footer and Or's
mark) arrives with the first page that needs it (branch 2); Or's poses and the dialog that confirms an act that cannot be
undone arrive with the first page that uses them (the sign-in pages and the account page).

## The map of stage 4

Each branch is planned on its own and approved by the user before it starts; sizes count 1 / 2 / 3 for the stage percent.

| #   | Branch                                          | Holds                                                                                       | Size |
| --- | ----------------------------------------------- | ------------------------------------------------------------------------------------------- | ---- |
| 1   | `feature/web-design-foundations`                | This file: tokens, fonts, icons, primitives, the gallery                                    | 3    |
| 2   | the sign-in pages (with the shell and Or)       | The eight pages of `docs/design/auth.md`, the header and footer, the character              | 3    |
| 3   | the legal pages and the accessibility statement | `docs/design/legal.md`; the statement waits for the operator's details (L11)                | 2    |
| 4   | the system pages                                | `docs/design/system-pages.md`                                                               | 1    |
| 5   | the home                                        | `docs/design/home.md`                                                                       | 2    |
| 6   | help and contact                                | `docs/design/help-contact.md`                                                               | 2    |
| 7   | the account, with the confirming dialog         | `docs/design/account.md`                                                                    | 3    |
| 8   | trading, with the removals                      | `docs/design/trading.md`; `PATCH /api/connections/:id/account` and `imageUrl` go            | 3    |
| 9   | the operator's pages                            | `docs/design/admin.md`                                                                      | 3    |
| 10  | the conversation with the client                | `docs/design/support-thread.md`: data, API, announcements, the privacy policy's new section | 3    |
| 11  | the frame of the emails                         | `docs/design/emails.md`                                                                     | 2    |
| 12  | the clean-up                                    | The old layer and the attribute are deleted; the duplicates the restructure left            | 2    |

That is 29 points. The pages of data (`docs/design/data-pages.md`) belong to stages 5 and 6, where real data exists; the money
row of the home and the choice between manual and automatic trading come with them.
