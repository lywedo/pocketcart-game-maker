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
| `src/runtime.s` | Start-up, the once-a-frame picture update, controller reading, the cheat switches, the sprite list, PocketCart Link detection |
| `src/pcart.h`, `src/pcart.c` | What game code calls: screen, text, sprites, sound, Link |
| `game.json` | The game's package: title, text in English and Chinese, authors, cartridge look, controls, cheats, haptic patterns, panel effects |
| `assets/cover.png` | The cover, 960 by 512 pixels. The build does not turn it into tiles |
| `src/main.c` | The game |
| `src/chr.s` | Pulls the two tile tables into the ROM |
| `src/stack.s`, `src/stack.h` | Draws stacked objects, which look 3D. Only in the ROM when the game calls it |
| `cfg/nrom256.cfg` | The memory map for the linker: program at `$8000` to `$FFFF` |
| `assets/bg.png`, `assets/sprites.png` | Tile sheets: 128 pixels wide, palette PNG, colours 0 to 3. Background tiles, then sprite tiles |
| `tools/build.mjs` | The build: tile sheets, C, assembly, then the link into one `.nes` file |
| `tools/png2chr.mjs`, `tools/pngio.mjs` | Turn a tile sheet into the console's tile format during the build |
| `tools/make-art.mjs` | Redraws the template's own two sheets and its cover (`node tools/make-art.mjs`); a real game brings its own art |
| `tools/stack-shapes.mjs`, `tools/stack-draw.mjs`, `tools/stack-bake.mjs` | Turn the slices in a game's `art/stacks.mjs` into tiles and sprite lists during the build |
| `tools/solid-pack.mjs` | Packs the live solids of `art/stacks.mjs` behind the tile graphics |
| `tools/stack-preview.mjs` | Draws every view of the stacked objects into `build/stacks/` |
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
- Say what the player should feel with one line where it happens: `pc_haptic(HAPTIC_HURT)`. `pcart.h` lists the standard cues; `0x10` to `0x7F` are your own, and each of those needs a pattern under `haptics` in `game.json`.
- For a flash, a shake or a glow around the screen, call `pc_fx(FX_SHAKE)` at the few moments that matter. `pcart.h` lists the standard effects; `0x10` to `0x7F` are your own, and each of those needs an entry under `effects` in `game.json`. The placeholder sends `FX_PARTY` on a win, `FX_SHAKE` on a loss and its own soft glow for each star.
- `pc_link` is 0 away from PocketCart. `pc_event()`, `pc_haptic()`, `pc_fx()` and `pc_rumble()` already check it. New games use haptic cues, not rumble.

### Objects that look 3D

One or two small objects can turn and lean. Describe each as slices in `art/stacks.mjs`, say there which of the 256 sprite tiles are free, and draw it with `stk_draw()` from `stack.h`. A game without that file is not changed by it. On PocketCart an object can also be live, turning to any angle: a live channel writes into empty tiles of the two sheets. In pocketcart-game-maker, `docs/SPRITE-STACKING.md` has a whole example of both.

### Cheats

A cheat is a switch the player sets on PocketCart's game page. The runtime gives a game eight of them, `pc_switch[0]` to `pc_switch[7]`:

```c
if (!pc_switch[0]) {
    --time_left;
}
```

`pc_switch[n]` is non-zero while the cheat code `03F8:01` (for switch 0; `03F9:01` for switch 1, up to `03FF:01`) is on, and goes back to 0 within a frame of it being switched off. Test it where its effect belongs, on every frame, so that it can be switched during play. The addresses are fixed in `cfg/nrom256.cfg`; do not move them.

The placeholder has one cheat, "Endless time" on switch 0. It is described under `cheats` in `game.json` and proven by the run `cheat-endless-time` in `test/gates.json`, which waits past the time limit and expects no lose event. Every cheat you add needs both.

In pocketcart-game-maker, `docs/NES-PITFALLS.md` lists the hardware rules, `docs/POCKETCART-LINK.md` describes the port and `docs/PACKAGE.md` lists every field of `game.json`.

## Licence

GNU General Public License, version 3 only; see [LICENSE](LICENSE). The font in the background sheet comes from font8x8 (public domain); see [assets/PROVENANCE.md](assets/PROVENANCE.md). Built ROMs include small parts of the cc65 runtime library (zlib licence).

Made with AI assistance.
