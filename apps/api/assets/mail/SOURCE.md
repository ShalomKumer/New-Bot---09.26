# Or's two stills for the mails

Our own drawing: Or (אור), the site's character, from `docs/design/mascot.svg`. Nothing here comes from another project
(iron rule C3). The mails embed these pictures (CID), never fetch them (`docs/design/emails.md`, rule 30).

| File           | What                                                                                    | Size      | SHA-256                                                            |
| -------------- | --------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------ |
| `or-calm.svg`  | The calm face, cropped to the head and the upper body, standing on a white arch         | 112 x 132 | -                                                                  |
| `or-happy.svg` | The happy face of the verification mail, the same crop and arch                         | 112 x 132 | -                                                                  |
| `or-calm.png`  | `or-calm.svg` drawn at twice the size it is shown in a mail (96 px wide, 80 on a phone) | 192 x 226 | `d7cc87eabe462a2c5107e7b2e44ffca67d514f8235bff805ad2863f7646b5e49` |
| `or-happy.png` | `or-happy.svg`, the same way                                                            | 192 x 226 | `60e7c1e04a07a02fd48fce5ca3b7a094bfcf209b8e193d29b961692a8ee65853` |

The two SVG files are the stills the user approved in the sketch of the mails (round 2 of `feature/design-emails`,
2026-11-02), taken out of it unchanged. The happy still is the sketch's, with smiling eyes and four short orange strokes;
the site's own happy face (`apps/web/src/dna/character/faces.ts`) has dot eyes and no strokes.

## How the PNGs were made (2026-11-21)

Each SVG was shown at 96 x 113.14 CSS pixels on a transparent page and photographed by headless Chrome at a device scale of
2, which wrote the file directly:

```
chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=96,113
       --default-background-color=00000000 --screenshot=or-calm.png <a page with <img src="or-calm.svg" width 96>>
```

Then every chunk's CRC was checked and the image data inflated. To change a still: change its SVG, draw it again the same
way, and put the new SHA-256 here (a test pins the size, the format and the hash).
