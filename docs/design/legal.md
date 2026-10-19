# The legal pages (stage 3, `feature/design-legal`)

The design of the pages that say what the law and the site's own rules ask of a person: the terms of use, the privacy
policy, the risk disclosure, the page that asks for a new acceptance, and the accessibility statement. It is built on the
approved DNA (`docs/design.md`) and on the rules the sign-in pages set (`docs/design/auth.md`); nothing here is in the code
until stage 4.

**One rule decides what is different here:** these pages are law, so the character (Or, אור) is not in them, and there is
no sticker, tilt or tape (the user, 2026-10-19; `docs/design.md`, "The serious zone"). They are still drawn in the site's own
colours, type and shapes. The small mark in the site header is the same on every page, these included (the user left it to
my judgment, 2026-10-19).

## Round 1: the layout of a document (decided 2026-10-19)

Five layouts of the terms page were shown in one private artifact
(https://claude.ai/artifact/8LjWmX4oRYi7mHoWt62ipN), all with the real text of the site (`apps/web/src/legal/terms.ts`,
whole), in both themes, on a desktop and on a phone:

1. **גליל**: one column in a card, a big numeral in the margin, a folded table of contents at the top.
2. **אינדקס**: a table of contents fixed beside the text that shows where the reader is; on a phone, a fixed bar.
3. **בקצרה**: six short points taken from sentences of the text, then sections that open on a click.
4. **מסמך**: numbered clauses and sub-clauses (1, 1.1, 1.2), lettered lists, the draft's blanks marked.
5. **שורות**: a ledger, the heading in a rail and the text beside it.

The user chose **אינדקס**, which was my pick, for three reasons: a reader of a long text comes to find a clause and the
index shows where they are (on a phone, one bar); every word stays visible, where layout 3 hides text behind a click and
every point of its summary would be one more text for the lawyer to approve; and one layout serves all the documents (13
and 9 sections, and the accessibility statement) with plain links and anchors, the follow-the-reader marking being an
addition and not a need. From the runner-up (4) the marking of a draft's blanks was taken. Layout 3's summary was not.

### The layout

- **The page:** the site's header and footer, then a head and a grid. The head is the title (Suez One, the display size), the
  date of the text ("נוסח מיום ..."), the draft notice, and the summary of the document.
- **The grid, from a 900px frame:** an index of 280px beside the text, fixed while the text scrolls (`position: sticky`, so
  the frame must not be a scroll container). Below 900px the index is a bar that stays at the top of the screen.
- **The index:** a number and the heading of each section; the section being read is marked in three ways (`aria-current`,
  bold, a surface tint and a green bar at the start), and the marking follows the reader (a scroll listener, an addition: the
  links work without it). On a phone the bar says "סעיף 5 מתוך 16" and the heading, opens to the same list and closes
  after a choice.
- **The text:** one card; a section is a number and a heading (Rubik 600, the section size, a green number), then its
  paragraphs and a bulleted list when it has one; a hairline between sections. Choosing a section in the index moves focus
  to its heading (it is focusable with `tabindex="-1"`), so a keyboard or a screen reader lands there.
- **Both themes:** every text of the three documents passes 4.5:1 in light and in dark (measured, 5.66:1 the lowest in light,
  7.36:1 in dark), and the page does not scroll sideways at 1360px or 375px.

### Decisions the user left to me (2026-10-19)

- **A long-reading line:** the documents use the body size (15px, type A) with a line of 1.7 (`--lh-read`) instead of the
  1.55 of the body token. A new non-colour token; it joins the type scale in `docs/design.md` when the pages are built.
- **The blanks of a draft** (`[...]`: the operator's name, the address, a limit of liability) are marked in butter, the only
  colour on these pages, until the text a lawyer approved replaces them. A line explains the mark, and it is shown only
  where the document has a blank. The draft notice above each document stays (`DRAFT_NOTICE`).
- **The header mark stays** on these pages, the same as on every page.
