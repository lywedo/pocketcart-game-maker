# NES game template (MMC3)

A starting point for an NES game written in C whose screen is cut into bands that scroll on their own and swap their own tiles. It builds a standard `.nes` file for mapper 4 (MMC3): 64 KB of program, 8 to 256 KB of tiles, 8 KB of extra memory, no battery.

It offers everything the plain template (`nes-nrom`) does, with the same names and meanings. This page covers what it adds, then how to build. Use the plain template for a game that needs none of it.

The game in `src/main.c` is a placeholder: walk to three stars, press A on each. The clouds, the hills and the water behind it move at their own speeds. It exists to prove the build and the tests, and is meant to be replaced.

## Build

```sh
node tools/build.mjs                  # build/pocketcart-template.nes
node tools/build.mjs clean            # removes build/
node tools/build.mjs example stack    # examples/stack/build/stack.nes, in the template only
node tools/build.mjs example solids   # examples/solids/build/solids.nes, the same
```

Needs Node.js 22 or newer and cc65 2.19. The container in [pocketcart-game-maker](https://github.com/lywedo/pocketcart-game-maker) has both: put its `pcart` script in front of each command. The ROM's file name is `GAME` at the top of `tools/build.mjs`.

## Files

| Path | What |
|---|---|
| `src/runtime.s` | Start-up, the once-a-frame picture update, the splits, controller reading, the cheat switches, the sprite list, PocketCart Link detection |
| `src/far.s` | Draws a packed screen from a data bank, copies bytes from one to memory |
| `src/pcart.h`, `src/pcart.c` | What game code calls |
| `src/main.c` | The game |
| `src/screens.s` | The placeholder's scene, packed, in data bank 0. Written by `tools/make-art.mjs` |
| `src/chr.s` | Pulls the tiles into the ROM |
| `src/stack.s`, `src/stack.h` | Draws stacked objects, which look 3D. Only in the ROM when the game calls it |
| `cfg/mmc3.cfg` | The memory map for the linker |
| `assets/chr/*.png` | The tile sheets |
| `assets/cover.png` | The cover, 960 by 512 pixels. The build does not turn it into tiles |
| `game.json` | The game's package: title, text in English and Chinese, authors, cartridge look, controls, cheats, haptic patterns, panel effects |
| `tools/build.mjs` | The build |
| `tools/png2chr.mjs`, `tools/pngio.mjs` | Turn a tile sheet into the console's tile format during the build |
| `tools/pack-screen.mjs` | Packs a screen for `pc_far_screen()`; its first lines describe the format |
| `tools/make-art.mjs` | Redraws the template's own art; a real game brings its own |
| `tools/stack-shapes.mjs`, `tools/stack-draw.mjs`, `tools/stack-bake.mjs` | Turn the slices in a game's `art/stacks.mjs` into tiles and sprite lists during the build |
| `tools/solid-pack.mjs` | Packs the live solids of `art/stacks.mjs` behind the tile graphics |
| `tools/stack-preview.mjs` | Draws every view of the stacked objects into `build/stacks/` |
| `test/gates.json` | The scripted runs `pcart-check` plays on PocketCart |
| `examples/stack/` | A street with lanterns that turn, posts that lean and a town that turns behind them. A new game does not get it |
| `examples/solids/` | A yard where a cart, a robot, a crate and a beast turn to any angle on PocketCart. A new game does not get it |

## Objects that look 3D

Describe an object as slices in `art/stacks.mjs` and the build draws it from every side, as sprites or as background tiles. A game without that file is not changed by it.

```c
#include "stack.h"
#include "stacks.h"

stk_x = 128;
stk_y = 170;
stk_attr = 0;
stk_lean = 0;
stk_view = STK_LANTERN_VIEW(angle);
stk_draw(stk_lantern);
```

On PocketCart an object can also be live, drawn from any side while the game runs: add `live` to the same file and draw it with `solid_draw()` when `solid_ready()`.

In pocketcart-game-maker, `docs/SPRITE-STACKING.md` has the shapes, the options, the costs and a whole example.

## Tile sheets and banks

Put tile sheets in `assets/chr/<name>.png`: palette PNG, 128 pixels wide, colours 0 to 3, height a multiple of 32. Every 32 pixels are one 1 KB bank of 64 tiles. The build joins the sheets in name order and fills up to the next power of two, from 8 to 256 KB. For each sheet it writes the number of its first bank into `build/chr.h` (for C) and `build/chr.inc` (for assembly): `bg-water.png` becomes `CHR_BG_WATER`.

The picture chip sees six slots:

| Slot | Holds | Bank number |
|---|---|---|
| 0 | Background tiles `$00` to `$7F` | Even; two banks |
| 1 | Background tiles `$80` to `$FF` | Even; two banks. Every band can have its own |
| 2, 3, 4, 5 | Sprite tiles `$00`, `$40`, `$80` and `$C0` up | Any; one bank each |

```c
#include "chr.h"

pc_chr(0, CHR_BG_COMMON);       /* shown from the next pc_frame() */
```

Sheets for slots 0 and 1 must be a multiple of 64 pixels high, and must start at an even bank. Background sheets that come first in name order (`bg-…` before `spr-…`) always do.

## Bands

Two screens lie side by side and make a picture 512 pixels wide. `pc_text()`, `pc_tiles()` and `pc_put()` take x 32 to 63 for the second one, and `pc_fill()` fills both.

Fill the list of splits from top to bottom, then call `pc_frame()`:

```c
pc_scroll_x = 0;                                     /* the band from line 0 */
pc_split_begin();
pc_split(40, clouds, PC_KEEP);                       /* line, scroll 0 to 511, slot 1's bank */
pc_split(124, water, CHR_BG_WATER + 2 * frame);
pc_split(172, 0, CHR_BG_GROUND);
pc_frame();
```

- At most ten splits. `line` is the first scanline of the band, from 2 to 239, and each is at least 2 below the one before. A split that breaks this is dropped.
- The list stays on screen until you begin a new one. `pc_split_begin()` with nothing after it removes every split. Change the scroll of a band by filling the whole list again.
- Set `pc_ppu_ctrl` and slot 1 before `pc_split_begin()`.
- `pc_scroll_y` moves the whole picture but not the splits. If you use it, move the lines by the same amount.

**From assembly.** `pc_split_add` is `pc_split()` without the C call: put the line in A and the rest in `pc_split_xlo`, `pc_split_xhi` and `pc_split_bank`. When the lines never change, there is a faster way than filling the list again:

1. With the screen off, fill the list once and call `pc_split_copy`.
2. On a frame where a scroll or a bank changes, call `pc_split_reuse`. It returns X. Write the scroll of split n (the first is 1) to `pc_band_x + n,x` and its bank to `pc_band_bank + n,x`. Write every split, not only the ones that changed. Scrolls stay in the half of the picture where the list first put them.

**Drawing for a split.** A split disturbs one scanline, the one just above the band's first line L. Everything from L down is the new band. So:

- **Only the scroll changes:** line L-1 must look the same in every column. The easy way is to start the band on a row of tiles and leave the last line of the row above empty. The placeholder also leaves the first line of the band empty; that is a spare.
- **The bank changes too:** line L-1 must be inside a row of slot 0 tiles that look the same in every column, with one palette along the whole row. Such a row that starts at line R allows L from R+1 to R+8. Use the middle, R+4.

"Every column" means all that can scroll into view, on both screens.

## Program and data banks

| Banks | Where | What |
|---|---|---|
| 4 to 7 | `$8000` to `$FFFF`, always | All code and constants, 32 KB. C needs no bank switching |
| 0 to 3 | `$8000` to `$9FFF`, on request | Data: segments `FAR0` to `FAR3`, 8 KB each |

A data bank hides the first quarter of the program while it is mapped. So only code in the segment `FIXED` (`$F800` up) may map one:

```asm
.import pc_far_map, pc_far_home
.segment "FIXED"
    lda #0                      ; bank 0
    jsr pc_far_map
    ...                         ; read $8000-$9FFF; call nothing outside FIXED
    jsr pc_far_home
```

Both calls keep X and Y. They may run while the picture is on and splits are working. Never write `$8000` to `$FFFF` yourself: the split code relies on the state these two leave behind.

`pc_far_screen(data, PC_FAR0, 0x20)` draws a packed screen from a data bank, with the screen off. `0x24` draws on the second screen.

`pc_far_copy(to, from, count, PC_FAR1)` copies bytes from a data bank to memory. It works with the picture on. From assembly, call `pc_far_move` with the bank in A, `ptr1` from, `ptr2` to and `ptr3` the count.

## Memory

| Where | Size | Segment | For |
|---|---|---|---|
| `$0000` | 256 bytes, shared with the runtime and cc65 | `ZEROPAGE` | What the busiest code uses |
| `$0400` | 768 bytes | `BSS`, `DATA` | Variables, as cc65 places them |
| `$6000` | 8 KB, in the cartridge | `XBSS` | More variables: maps, buffers, copies of far data |
| `$6000` | the same 8 KB | `XDATA` | Tables, copied there at start-up |

Everything in `XBSS` is zero when the game starts. Give a variable no starting value there. A table in `XDATA` waits in data bank 3, shares that bank's 8 KB with `FAR3`, and is in memory before `main()`. It is used like any other table, so moving one there frees that many bytes of the 32 KB program.

```c
#pragma bss-name (push, "XBSS")
static unsigned char map[960];
#pragma bss-name (pop)

#pragma rodata-name (push, "XDATA")
static const unsigned char speeds[] = { 1, 2, 3, 5 };
#pragma rodata-name (pop)

#pragma rodata-name (push, "FAR1")
static const unsigned char levels[4][960] = { ... };    /* read only through pc_far_copy() */
#pragma rodata-name (pop)

pc_far_copy(map, levels[n], sizeof(map), PC_FAR1);
```

Code can move too. Functions between `#pragma code-name (push, "XDATA")` and `#pragma code-name (pop)` are copied with the tables and run from `$6000` at full speed. Menus and other code that is seldom busy is a good choice when the 32 KB program is full.

In assembly, write `.segment "XBSS"` with `.res`, or `.segment "XDATA"` with `.byte`. Text in quotes does not follow `rodata-name`; to move a text, store it in a `char` array.

The memory at `$6000` costs nothing in an emulator. A real cartridge needs a board that has it.

## What it costs

Measured in Mesen, in processor cycles; a frame has 29,780:

| What | Cycles |
|---|---|
| One split | 79, and 67 for the last |
| Ten splits | 778 |
| `pc_split_begin()` | 55 |
| `pc_split()` from C | about 165, plus the call |
| `pc_split_add` from assembly | about 80, plus the call |
| The vertical blank work at its fullest: sprites, palette, 68 queued tiles, six slots | 2,154 |
| `stk_draw()` for a stacked object | 195, and 20 for each 8 lines of height, and 63 for each sprite; about 150 more when it leans |
| `pc_far_copy()` | about 17 a byte |
| `pc_far_screen()` for one screen of the placeholder | about 30,000, so one frame |

## Everything else

- Call `pc_frame()` once per frame. Everything you changed appears together at the next vertical blank.
- With the screen on, change tiles with `pc_put()` or `pc_tiles()` only. With it off, use `pc_fill()`, `pc_text()` and `pc_far_screen()`.
- Report `EV_TITLE`, `EV_START`, `EV_WIN` and `EV_LOSE` with `pc_event()`; use `0x10` to `0xEF` for your own events.
- Say what the player should feel with `pc_haptic(HAPTIC_HURT)`. Your own cues, `0x10` to `0x7F`, need a pattern under `haptics` in `game.json`.
- For a flash, a shake or a glow around the screen, call `pc_fx(FX_SHAKE)` at the few moments that matter. Your own effects, `0x10` to `0x7F`, need an entry under `effects` in `game.json`.
- A cheat is a switch: `pc_switch[n]` is non-zero while the cheat code `03F8:01` (for switch 0, up to `03FF:01` for switch 7) is on. Test it where its effect belongs, on every frame. The addresses are fixed in `cfg/mmc3.cfg`; do not move them. Each cheat needs an entry in `game.json` and a run in `test/gates.json`, as the placeholder's "Endless time" has.
- If a frame is late, the runtime shows the last one again, bands included, and counts it in `pc_lag`.

In pocketcart-game-maker, `docs/NES-PITFALLS.md` lists the hardware rules, `docs/POCKETCART-LINK.md` describes the port and `docs/PACKAGE.md` lists every field of `game.json`.

## Licence

GNU General Public License, version 3 only; see [LICENSE](LICENSE). The font in the background sheet comes from font8x8 (public domain); see [assets/PROVENANCE.md](assets/PROVENANCE.md). Built ROMs include small parts of the cc65 runtime library (zlib licence).

Made with AI assistance.
