# Where the template's assets come from

| File | Kind | Made by | How | Source and licence |
|---|---|---|---|---|
| `assets/chr/bg-common.png` | Tile sheet (font, clouds, hills, rail) | Script, by Claude (Anthropic), 2026-12-23 | `tools/make-art.mjs` draws characters `$20` to `$5F` from `tools/font8x8_basic.h` and the rest from formulas | Font: font8x8 by Daniel Hepper, public domain, <https://github.com/dhepper/font8x8>, fetched 2026-12-22. The rest: original |
| `assets/chr/bg-ground.png`, `assets/chr/bg-water.png` | Tile sheets (grass; water in four steps) | Script, by Claude (Anthropic), 2026-12-23 | Drawn in `tools/make-art.mjs` | Original |
| `assets/chr/spr-main.png` | Tile sheet (player, star) | Claude (Anthropic), 2026-12-22 | Drawn as text in `tools/make-art.mjs` | Original |
| `src/screens.s` | Packed scene | Script, by Claude (Anthropic), 2026-12-23 | Laid out in `tools/make-art.mjs` | Original |
| `assets/cover.png` | Cover, 960 by 512 | Script, by Claude (Anthropic), 2026-12-23 | `tools/make-art.mjs` draws the title from `tools/font8x8_basic.h`, the two sprites and a plain sky | Original; font as above |
| `tools/font8x8_basic.h` | Font data | Daniel Hepper | Copied unchanged | Public domain, same source |
| `src/`, `cfg/`, `tools/*.mjs`, `test/`, `game.json` | Code and text | Claude (Anthropic), directed by lywedo, 2026-12-22 and 2026-12-23 | Written as text | Original |
| `src/stack.s`, `src/stack.h`, `tools/stack-*.mjs` | Code | Claude (Anthropic), directed by lywedo, 2026-12-25 | Written as text | Original. The idea of drawing a pile of slices was studied in ply2d by Daniel White (MIT licence), <https://github.com/danielwh2/ply2d>; no code or art was taken from it |
| `examples/stack/art/` | Slices and scenery of the demo | Claude (Anthropic), 2026-12-25 | Drawn as text and formulas | Original; font as above |
| `examples/stack/assets/chr/bg-demo.png`, `examples/stack/src/scene.s` | Tile sheet and packed scene | Script, by Claude (Anthropic), 2026-12-25 | Drawn in `examples/stack/art/make-scene.mjs` | Original; font as above |
| `examples/stack/src/main.c`, `examples/stack/test/` | Code and text | Claude (Anthropic), directed by lywedo, 2026-12-25 | Written as text | Original |
| `tools/solid-pack.mjs` | Code | Claude (Anthropic), directed by lywedo, 2026-12-26 | Written as text | Original |
| `examples/solids/art/` | Slices and scenery of the demo | Claude (Anthropic), 2026-12-26 | Drawn as text and formulas | Original; font as above |
| `examples/solids/assets/chr/bg-yard.png`, `examples/solids/src/scene.s` | Tile sheet and packed scene | Script, by Claude (Anthropic), 2026-12-26 | Drawn in `examples/solids/art/make-scene.mjs` | Original; font as above |
| `examples/solids/src/main.c`, `examples/solids/test/` | Code and text | Claude (Anthropic), directed by lywedo, 2026-12-26 | Written as text | Original |

A game started from this template replaces the tile sheets, the scene, the cover and this table with its own.
