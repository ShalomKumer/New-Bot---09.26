# Design tokens

Apple.com-style minimalist UI. Locked palette — do not invent new colors; extend this file (and
the `@theme` block in `apps/web/src/styles/globals.css`) instead of hardcoding hex values or
falling back to generic Tailwind colors (`neutral-*`, `blue-*`, `red-*`, ...) in components.

## Semantic tokens

Defined once in `apps/web/src/styles/globals.css`, generating `bg-*`/`text-*`/`border-*`/
`outline-*` utilities. Each has a light and a dark value; the dark value applies automatically
under `.dark` (set on `<html>` by `ThemeContext`) — components never write `dark:` for these.

| Token               | Light     | Dark      | Use                                          |
| ------------------- | --------- | --------- | -------------------------------------------- |
| `surface`           | `#FFFFFF` | `#000000` | Page background.                             |
| `surface-secondary` | `#F5F5F7` | `#1C1C1E` | Cards, hover fills, secondary surfaces.      |
| `ink`               | `#1D1D1F` | `#F5F5F7` | Primary text.                                |
| `ink-muted`         | `#6E6E73` | `#98989D` | Secondary text, hints, placeholders.         |
| `line`              | `#D2D2D7` | `#38383A` | Borders, separators.                         |
| `line-strong`       | `#8A8A8E` | `#68686C` | The border of a field (`Input`, `Textarea`). |
| `accent`            | `#0071E3` | `#0A84FF` | Links, primary actions, focus rings, info.   |
| `accent-hover`      | `#0066CC` | `#2997FF` | The primary button's fill while hovered.     |
| `accent-active`     | `#005BB5` | `#52A6FF` | The primary button's fill while pressed.     |
| `up`                | `#248A3D` | `#30D158` | Gains, success.                              |
| `down`              | `#D70015` | `#FF453A` | Losses, destructive actions, form errors.    |
| `google`            | `#FFFFFF` | `#FFFFFF` | Fill of the Google sign-in button.           |
| `on-google`         | `#1F1F1F` | `#1F1F1F` | Its label.                                   |
| `google-line`       | `#747775` | `#747775` | Its stroke.                                  |

Tinted backgrounds (alert panels, badges) use the opacity modifier on the same token for the
fill and border — `bg-down/10 border-down/30` — instead of a separate `-50`/`-950` pair per
tone, and keep the text `ink`: a tone's own color on its 10% tint measures 3.9–4.5:1 in the
light theme, under WCAG AA (4.5:1) for small text. The tone is carried by the tint, the
border, and the label itself.

The three `google*` tokens are not part of the Apple palette: they exist for one control, the
Google sign-in button, and follow Google's branding guidelines, which allow a light, a dark or a
neutral button and never a colour of our own. It is Google's **light** theme (the user's choice,
2026-10-08, after trying the dark one): a white pill with a grey stroke, the same in both of our themes.
The login and registration pages offer two ways in - Google first, and a `secondary` "המשך עם אימייל"
that opens the form in its place (`components/EmailOption.tsx`); the form's own submit is `secondary`
too.

The primary button's label is `text-surface` on `bg-accent` — white on the light accent
(4.7:1), black on the brighter dark accent (5.8:1). A literal `text-white` is 3.7:1 in dark.

Hovered and pressed, the fill becomes `accent-hover` / `accent-active` (light 5.6:1 / 6.6:1, dark 7.0:1 /
8.3:1). Each moves away from the label — darker under the white one, lighter under the black one — so the
contrast only grows from rest to hover to pressed. The button is **never dimmed with opacity** for these
states: that blends the fill toward the page and the label with it, which measured 4.0:1 hovered and 3.4:1
pressed in the light theme (axe `color-contrast`, serious) and 3.9:1 pressed in the dark one. Opacity stays
for the unavailable look (`aria-disabled`, exempt from the contrast rule as an inactive control) and for the
secondary button's pressed look, which is ink on the page and measures 5.9:1 in light and 8.1:1 in dark even
at 70%. `aria-disabled:hover:` / `aria-disabled:active:` compound variants keep the unavailable look on top
of both.

`apps/web/src/styles/contrast.test.ts` pins these pairs in both themes; a new pairing that
drops below 4.5:1 should be added there and fail, not ship. A field is bordered by `line-strong`, not
the quiet `line` of cards and separators: WCAG 1.4.11 asks 3:1 for the edge of a control that its label
alone does not identify, and the test holds it above that on `surface` and on `surface-secondary` (the
replace-key form puts fields on a secondary panel).

Accent text (a link) sits on `surface` only. On `surface-secondary` it measures 4.31:1 in the light theme, under AA, so a
card that holds a link is **bordered** (`border-line` or `border-line-strong`), not filled; `ink` and `ink-muted` text are
fine on either surface. Found by axe in the real-browser walk of the home page (2026-10-15); there is no unit test for it
(a test that asserts a pair stays below AA fails the day a token improves, and enforces nothing), so every walk of a UI
feature must keep running axe on the light theme.

## Shape & type

- **Buttons are pills** (`rounded-full`), never `rounded-lg`/`rounded-xl`.
- Headings and buttons carry a slight negative letter-spacing (`tracking-tight`); body text does
  not.
- Generous whitespace over dense layouts. Both themes; **light is the default**.

## Why

Locked with the user early in the rebuild (see project memory) to avoid a generic "AI-looking"
gradient/indigo UI. Any new component should reach for these tokens first; a PR introducing a raw
`blue-600` or `red-500` in `apps/web` is a design regression, not a style choice.
