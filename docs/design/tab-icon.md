# The tab icon

Or in the browser's tab and on a phone's home screen. Built in `feature/web-favicon`; before it the site had no icon and a tab
showed the browser's own globe.

## Decided by the user (2026-12-08)

- **Or as the whole figure, with no background** (version א of five: https://claude.ai/artifact/Wmfrzq1M87SJyUPUqDBEdw). The crop
  of the top bar (head and upper body) reads better at the size of a tab and was offered beside it; the user kept the whole figure.
- **The same icon on every page,** the legal pages, the trading pages and the operator's included. It is the site's sign, as the
  mark in the header is, and it never changes with anything that happens.
- The site's name, and a logo beside it, are still not decided.

## The files (`apps/web/public/`, served as they are, to everyone past the gate)

| File                   | What                                                                                       | Size      | SHA-256                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------ | --------- | ------------------------------------------------------------------ |
| `icon.svg`             | The tab of a browser that reads SVG: light, with the dark theme's colours in a dark one    | any       | - (text: the test reads it)                                        |
| `favicon.ico`          | One PNG inside an icon file, for a browser that does not read SVG; light only              | 32 x 32   | `9dab7d11d8b8d8de0d321874cd75b27f3a1e46c84f27b97c43049a3e5f699ae0` |
| `apple-touch-icon.png` | A phone's home screen: the figure on the page colour, filled to the edges, no transparency | 180 x 180 | `ec6df542b518089f9020cc732ca60079e85cc337fe0fd917cc9bf6d8112f4933` |

`index.html` links the three. The `.ico` link names its one size (`sizes="32x32"`), so that a browser that reads SVG takes the SVG.

## The drawing

- The body, the wicks, the calm face and the eyes are those of `apps/web/src/dna/character/` (and `docs/design/mascot.svg`,
  without its ground line and its grain). Our own drawing (iron rule C3); nothing is loaded from another host.
- The whole figure: `viewBox="3.5 21 200 200"`.
- The lines are heavier than on the site, so the figure holds at 16 px: 10 instead of 3.5, and eyes of radius 7 instead of 4.8. The
  phone's picture is large and has 7 and 6.
- Colours: `or-mark-fill`, `or-mark-shadow`, `ink` (the outline) and `fixed-ink` (the face) of `dna/tokens.css`. Light is written as
  attributes; the dark theme's values sit in one `prefers-color-scheme` query. A file cannot read a token, so these files are the third
  exception to the rule against a raw hex (`docs/design.md`), and `tabIcon.test.ts` fails when a token moves and the file does not.
- The icon follows the **browser's** theme, not the site's own switch: a tab is part of the browser.

## The security policy

The server's policy (`deploy/caddy/Caddyfile`) did not change: the files are the site's own (`img-src 'self'`).

Checked on 2026-12-08: with that policy's header on the SVG, the style for a dark browser still applies (headless Chrome, the icon as
a picture in a page, light and dark, no refusal in its log). **Not checked:** the strip of a real tab, Firefox, Safari, a phone's home
screen. A browser that refuses the style shows the light drawing.

## How the two pictures were drawn

Headless Chrome drew each from `icon.svg` without its style and comment, on a canvas of the exact size.

- `favicon.ico`: the canvas's own PNG at 32 px, behind a 6-byte icon header and one 16-byte entry.
- `apple-touch-icon.png`: a 180 px square of the page colour (`bg`, `#eef1e7`) with the figure at 12, 12, 156 wide, with the finer
  lines. The canvas's pixels were read back, every one checked opaque, and written as a PNG with no alpha channel (colour type 2),
  because a phone paints transparency black.

To change them: change `icon.svg`, draw both again the same way, and put the new hashes here (the test pins format, size and hash).
