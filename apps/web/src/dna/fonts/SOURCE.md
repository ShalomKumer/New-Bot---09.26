# Fonts of the DNA: where each file comes from

Iron rule C1 (`docs/compliance.md`): a font only under an open licence, **hosted by us**, with its licence text kept beside it. Both
fonts are published under the SIL Open Font License 1.1, which allows using, bundling and embedding them with software, on the one
condition that every copy carries the copyright notice and the licence (each `OFL.txt` below). Neither declares a Reserved Font
Name, and the files were not modified here.

Downloaded on 2026-11-11 with the user's permission, from the npm packages of Fontsource (which publishes the Google Fonts files,
already split by script), through jsDelivr, and only into this folder: nothing is installed with npm and nothing is loaded from
another host when the site runs. `fonts.css` is the only place that names the files; `fonts.test.ts` fails for a file that is not
listed here, a file whose SHA-256 differs from this table, a font with no licence beside it, and any font host in the sources.

| File                                        | Package and version                | Bytes  | SHA-256                                                            |
| ------------------------------------------- | ---------------------------------- | ------ | ------------------------------------------------------------------ |
| `rubik/rubik-hebrew-wght-normal.woff2`      | `@fontsource-variable/rubik@5.3.0` | 9,348  | `197b6dbe5c6bec7276c59b02d70a16ee6acd44322fc2f8d0226c07f8d57976c2` |
| `rubik/rubik-latin-wght-normal.woff2`       | `@fontsource-variable/rubik@5.3.0` | 35,348 | `691cd1d9b4c0cdf31a1dcf04259c86f92c85e69f6622abab7964d81e36890691` |
| `rubik/OFL.txt`                             | `@fontsource-variable/rubik@5.3.0` | 4,486  | `46a250495a963b0b84f2736c0185d0e3af8df9d23427bd425b92a8ece020283c` |
| `suez-one/suez-one-hebrew-400-normal.woff2` | `@fontsource/suez-one@5.3.0`       | 6,760  | `b133f829d7c6994f834b4bce1a66fe3cb46892ec1a5c0b403c750dcec268eae1` |
| `suez-one/suez-one-latin-400-normal.woff2`  | `@fontsource/suez-one@5.3.0`       | 15,060 | `da1b72c4590adb947902382730786dc31d20a5197df015f56257ff73be1e898b` |
| `suez-one/OFL.txt`                          | `@fontsource/suez-one@5.3.0`       | 4,352  | `95c884fe57ee918783c44c17fc0d7417e88fe2d768f59642cbd33c5c1482c655` |

Source of each file: `https://cdn.jsdelivr.net/npm/<package>@<version>/files/<file>` and, for the licences,
`https://cdn.jsdelivr.net/npm/<package>@<version>/LICENSE`.

- **Rubik** (variable, weights 300 to 900 in one file per script; the site uses 400 to 700): "Copyright 2015 The Rubik Project
  Authors (https://github.com/googlefonts/rubik)", SIL OFL 1.1.
- **Suez One** (one weight, 400, for large headings only): "Copyright 2016 Michal Sahar", SIL OFL 1.1.
- **Scripts:** Hebrew and Latin only. Latin covers the digits, the punctuation and the names written in English (an exchange's
  name, a currency pair). Latin Extended, Cyrillic and Arabic were not downloaded: a character outside the two files is drawn in
  the next font of the stack, the system's.
- **The licence texts** were read after the download (2026-11-11): each is the SIL OFL 1.1 in full with its copyright line, and the
  test checks that it stays so.
