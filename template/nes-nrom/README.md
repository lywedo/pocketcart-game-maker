# NES game template (NROM)

A starting point for a one-screen NES game written in C, with a small assembly runtime. It builds a standard `.nes` file: 32 KB of program (NROM-256), 8 KB of tiles, mapper 0, no battery.

The game in `src/main.c` is a placeholder: walk to three stars, press A on each. It exists to prove the build and the tests, and is meant to be replaced.

## Build

```sh
node tools/build.mjs          # build/pocketcart-template.nes
node tools/build.mjs clean    # removes build/
```

Needs Node.js 22 or newer and cc65 2.19. The container in [pocketcart-game-maker](https://github.com/lywedo/pocketcart-game-maker) has both: put its `pcart` script in front of each command. The ROM's file name is `GAME` at the top of `tools/build.mjs`; `new-game.mjs` sets it to the game's name.

## Files

| Path | What |
|---|---|
| `src/runtime.s` | Start-up, the once-a-frame picture update, controller reading, the sprite list, PocketCart Link detection |
| `src/pcart.h`, `src/pcart.c` | What game code calls: screen, text, sprites, sound, Link |
| `src/main.c` | The game |
| `src/chr.s` | Pulls the two tile tables into the ROM |
| `cfg/nrom256.cfg` | The memory map for the linker: program at `$8000` to `$FFFF` |
| `assets/bg.png`, `assets/sprites.png` | Tile sheets: 128 pixels wide, palette PNG, colours 0 to 3. Background tiles, then sprite tiles |
| `tools/build.mjs` | The build: tile sheets, C, assembly, then the link into one `.nes` file |
| `tools/png2chr.mjs`, `tools/pngio.mjs` | Turn a tile sheet into the console's tile format during the build |
| `tools/make-art.mjs` | Redraws the template's own two sheets (`node tools/make-art.mjs`); a real game brings its own art |
| `test/gates.json` | The scripted runs `pcart-check` plays on PocketCart |

## Writing a game

```c
#include "pcart.h"

void main(void) {
    pc_palette(my_32_colours);
    pc_screen_off();
    pc_fill(' ');
    pc_text(10, 13, "PRESS START");
    pc_screen_on();
    pc_event(EV_TITLE);
    for (;;) {
        pc_frame();                     /* show the frame, wait, read the pads */
        if (pc_pad_new & PAD_START) { /* ... */ }
        pc_oam_begin();
        pc_spr(x, y, tile, attr);       /* up to 64 a frame, 8 on a line */
    }
}
```

- Call `pc_frame()` once per frame. Everything you changed (sprites, palette, queued tiles, scroll) appears together at the next vertical blank.
- A sprite's `attr` is its palette, 0 to 3, plus any of `SPR_FLIP_H`, `SPR_FLIP_V` and `SPR_BEHIND`. Its `y` is the line its top is drawn on; 0 hides it.
- With the screen on, change tiles with `pc_put()` or `pc_tiles()` only. With it off, use `pc_fill()` and `pc_text()`.
- Report `EV_TITLE`, `EV_START`, `EV_WIN` and `EV_LOSE` with `pc_event()`; use `0x10` to `0xEF` for your own events.
- `pc_link` is 0 away from PocketCart. `pc_event()` and `pc_rumble()` already check it.

In pocketcart-game-maker, `docs/NES-PITFALLS.md` lists the hardware rules and `docs/POCKETCART-LINK.md` describes the port.

## Licence

GNU General Public License, version 3 only; see [LICENSE](LICENSE). The font in the background sheet comes from font8x8 (public domain); see [assets/PROVENANCE.md](assets/PROVENANCE.md). Built ROMs include small parts of the cc65 runtime library (zlib licence).

Made with AI assistance.
