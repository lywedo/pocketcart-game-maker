# Where the template's assets come from

| File | Kind | Made by | How | Source and licence |
|---|---|---|---|---|
| `assets/bg.png` | Tile sheet (font) | Script | `tools/make-art.mjs` draws characters `$20` to `$5F` from `tools/font8x8_basic.h` | font8x8 by Daniel Hepper, public domain, <https://github.com/dhepper/font8x8>, fetched 2026-12-22 |
| `assets/sprites.png` | Tile sheet (player, star) | Claude (Anthropic), 2026-12-22 | Drawn as text in `tools/make-art.mjs` | Original |
| `assets/cover.png` | Cover, 960 by 512 | Script, by Claude (Anthropic), 2026-12-23 | `tools/make-art.mjs` draws the title from `tools/font8x8_basic.h`, the two sprites and a plain sky | Original; font as above |
| `tools/font8x8_basic.h` | Font data | Daniel Hepper | Copied unchanged | Public domain, same source |
| `src/`, `cfg/`, `tools/*.mjs`, `test/`, `game.json` | Code and text | Claude (Anthropic), directed by lywedo, 2026-12-22 and 2026-12-23 | Written as text | Original |
| `src/stack.s`, `src/stack.h`, `tools/stack-*.mjs` | Code | Claude (Anthropic), directed by lywedo, 2026-12-25 | Written as text | Original. The idea of drawing a pile of slices was studied in ply2d by Daniel White (MIT licence), <https://github.com/danielwh2/ply2d>; no code or art was taken from it |
| `tools/solid-pack.mjs` | Code | Claude (Anthropic), directed by lywedo, 2026-12-26 | Written as text | Original |

A game started from this template replaces both tile sheets, the cover and this table with its own.
