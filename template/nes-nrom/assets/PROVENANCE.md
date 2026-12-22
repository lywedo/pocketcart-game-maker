# Where the template's assets come from

| File | Kind | Made by | How | Source and licence |
|---|---|---|---|---|
| `assets/bg.png` | Tile sheet (font) | Script | `tools/make-art.mjs` draws characters `$20` to `$5F` from `tools/font8x8_basic.h` | font8x8 by Daniel Hepper, public domain, <https://github.com/dhepper/font8x8>, fetched 2026-12-22 |
| `assets/sprites.png` | Tile sheet (player, star) | Claude (Anthropic), 2026-12-22 | Drawn as text in `tools/make-art.mjs` | Original |
| `tools/font8x8_basic.h` | Font data | Daniel Hepper | Copied unchanged | Public domain, same source |
| `src/`, `cfg/`, `tools/*.mjs`, `test/` | Code | Claude (Anthropic), directed by lywedo, 2026-12-22 | Written as text | Original |

A game started from this template replaces both tile sheets and this table with its own.
