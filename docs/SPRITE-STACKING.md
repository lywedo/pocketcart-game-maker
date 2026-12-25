# Sprite stacking: things that look 3D

Use this when someone wants a lantern that turns, posts that lean as you walk past, or a town with depth, on a console that draws flat 8 by 8 tiles.

You describe an object as a pile of thin slices, like a stack of cut paper. A tool in the build looks at the pile from the front and a little above, lights it from the left, and draws it from every side you ask for. The console never turns anything: it shows one ready picture after another. An NES could not draw the pile itself: every slice would need its own sprites on the same lines, and a line shows only 8. On PocketCart only, a game can also have the pile drawn [live](#live-solids), from any side.

The idea of stacking slices in a small, friendly 2D engine is shown well by [ply2d](https://github.com/danielwh2/ply2d) by Daniel White (MIT licence), which inspired this. The code, the shapes and the art here are our own.

## See it first

```sh
./pcart node template/nes-mmc3/tools/build.mjs example stack     # template/nes-mmc3/examples/stack/build/stack.nes
```

A robot walks along a street: lanterns turn and swing, posts lean, a crate shows its sides, and a town and its signs turn in the background. The D-pad takes over the robot. `new-game` leaves this demo out, so a new game starts clean.

## Which of the three

| Tool | What it does | Costs | Good for |
|---|---|---|---|
| Turning sprite | A new picture for each angle | Sprites, time, one tile bank for each 64 tiles | Pickups, lanterns, vehicles, a character with 8 ways to face |
| Live lean | Shifts each 8-line band of a tall sprite sideways. Same tiles, same sprites | A little more time | Posts, trees, signs beside the road, anything that swings |
| Turning background | A 2 KB tile bank for each angle, swapped by a split | No sprites, almost no time, tile space | Buildings, shop signs, big scenery that keeps its place |

- Small, and only a few on the screen? Use a turning sprite.
- Tall and thin? One view and a lean look better than eight views, and cost five tiles.
- Bigger than 24 by 40 pixels, or always there? Put it in the background. It needs the `nes-mmc3` template.
- `nes-nrom` can do the first two, with one or two small objects: its 256 sprite tiles are shared by the whole game.

## From grid to screen

This is a whole example for either template, checked as written in `nes-nrom`. Make `art/stacks.mjs` in the game's folder:

```js
import { solid } from "../tools/stack-shapes.mjs";

const mailbox = solid(12, 12, 20)          // 12 wide, 12 deep, 20 slices high
  .box(0, 11, 2, 2, "p")                   // from slice 0, 11 slices of a 2 by 2 pole
  .front(11, [                             // the box as you see it from the front, standing on slice 11
    "..rrrr..",
    ".rrrrrr.",
    "rrrrrrrr",
    "rkkkkkkr",
    "rrrrrrrr",
    "rrwwwwrr",
    "rrrrrrrr",
  ], 12)                                   // 12 cells deep
  .box(13, 6, 1, 2, "w", { x: 4.5, y: -2 });   // the flag, on its right side

export default {
  table: { first: 64, tiles: 64 },         // nes-nrom only: the free sprite tiles it may use
  sprites: [
    {
      name: "mailbox",
      solid: mailbox,
      views: 8,
      inks: { r: [1, 2, 3], p: [1, 2, 2], k: 1, w: 3 },   // each letter: in shade, lit, brightest
      round: "r",
      colours: [0x06, 0x16, 0x26],         // for the preview only
      most: { tiles: 40, sprites: 7, line: 3, box: [24, 32] },
    },
  ],
};
```

Look at it before you build:

```sh
./pcart node <game folder>/tools/stack-preview.mjs                # every object, or name one
```

It writes `build/stacks/mailbox.png`: every view at 1x and 4x, with the tiles and sprites it takes, here 33 tiles and at most 5 sprites, 2 on a line. Judge the small pictures; the large ones flatter. Change the grid, look again, then draw it in the game:

```c
#include "stack.h"
#include "stacks.h"                        /* written by the build: names, views, macros */

pc_oam_begin();
stk_x = 128;                               /* the ground point: its middle, where it stands */
stk_y = 120;
stk_attr = 0;                              /* sprite palette, plus SPR_BEHIND if you like */
stk_lean = 0;
stk_view = STK_MAILBOX_VIEW(angle);        /* angle: 0 to 255 is a full turn */
stk_draw(stk_mailbox);
pc_frame();
```

`build.mjs` does the rest. A game without `art/stacks.mjs` builds to the same bytes as before, and `stack.s` is in the ROM only when the game calls it.

## Shapes

`solid(wide, deep, high)` makes an empty pile, up to 128 cells each way. One cell is one pixel across; one slice is one line high (change that with `rise`). Every call returns the pile, so they chain. `z` is the lowest slice, `ink` one letter. Shapes are centred; `at` is `{ x, y }`, a move to the right and to the front.

| Call | Makes |
|---|---|
| `box(z, high, wide, deep, ink, at)` | A block |
| `ellipse(z, high, wide, deep, ink, at)` | A round column |
| `lathe(z, [widths], ink, at)` | A turned shape: one width for each slice, from the bottom up |
| `taper(z, high, [w, d], [w, d], ink, { x, y, round })` | A block that changes size from bottom to top: roofs, hats, cones |
| `extrude(z, high, grid, at)` | The grid as seen from above, its front at the bottom, repeated `high` times |
| `slices(z, [grids], at)` | One grid from above for each slice |
| `front(z, grid, thick, { x, y })` | The grid as seen from the front, standing on slice `z`. `y` is how far its face is in front of the middle; without it, the face is at the front edge |
| `mirror()` | Copies the left half to the right |
| `around()` | Copies the front to the other three sides |
| `hollow(z, high, wall)` | Removes the inside |
| `repaint(z, high, from, to)` | Changes one ink to another |

In a grid, `.` rubs out and `_` leaves what is there.

## Options

| For a sprite | Meaning | Unless you say |
|---|---|---|
| `inks` | A colour from 0 to 3 for each letter, or three: in shade, lit, brightest | needed |
| `most` | The budget: `tiles`, `sprites` in a view, sprites on a `line`, and the `box` in pixels no view may pass, lean included | needed |
| `views` | How many pictures | 1 |
| `sides` | How many times the object looks the same in a full turn. A square lantern has 4, so 8 views cover all 32 angles | 1 |
| `lean` | The most it will lean, in sixteenths of a pixel for each 8 lines | 0 |
| `hang` | It hangs: `stk_x`, `stk_y` are its hook and the bottom swings | false |
| `slot`, `bank` | The sprite slot, 2 to 5, and a name for a tile bank several objects share (`nes-mmc3`) | 5, its own bank |
| `pose` | `(view) => ({ solid, turn, lean })`, for views that are more than a turn, such as steps. `turn` is in 64ths | a plain turn |
| `tilt` | How far above it you look from: 0.2 from the side, 1 from the top | 0.5 |
| `light` | `"left"`, `"right"` or `"front"` | `"left"` |
| `round` | The letters to shade as curves, not as steps | none |
| `outline` | A colour for a one-pixel line around it | none |
| `seams`, `shadows` | Dark lines where a part stands in front of another; parts that shade each other | true |
| `colours` | Three NES colours for the preview. The game's own palette decides what the player sees | greys |

Tiles are shared between views, also mirrored left to right and upside down, and between the objects of one `bank`. The lists lie with the program's constants; `segment: "XDATA"`, beside `sprites`, moves them to the 8 KB of extra memory in `nes-mmc3`.

**Backgrounds** go in a second list and need `nes-mmc3`. Each frame is one 2 KB bank for slot 1:

```js
backs: [
  {
    name: "shop", frames: 8, most: { tiles: 32 },
    objects: [{ name: "sign", solid: sign, box: [4, 5], inks: { k: [2, 3, 3], r: [1, 2, 2], f: 3 }, pose: (frame) => ({ turn: frame * 4 }) }],
  },
],
```

`box` is its size in tiles. All objects of one back turn together. `behind: (x, y) => 1` paints the pixels the object leaves empty, for one that stands in front of a wall. To share the banks with other tiles, name their picture: `sheet: "art/street.png"`, 128 pixels wide and 64 high, or 64 for each frame if the band is animated already. `first` is the first free tile in it, counted from 0. Keep that picture in `art/`: anything in `assets/chr/` goes into the ROM a second time. Draw the map once with `pc_tiles()`, row by row, from `stk_shop_sign`, then name the frame in the band's split:

```c
pc_split(108, scroll, CHR_BG_STACK_SHOP + 2 * frame);
```

A band that is animated already is the cheapest place of all. A square lantern looks the same every quarter turn, so four pictures are one smooth loop: the demo's lantern then takes 13 empty tiles in each picture, and no new bank, no sprite and no time.

The split follows the drawing rules in [the template's README](../template/nes-mmc3/README.md). To make a street lean as the camera moves, bake one frame for each step of the camera and pick the frame from the scroll, as the demo's town does.

## Leaning

`stk_lean` shifts each band of 8 lines by that many sixteenths of a pixel more than the last. 0 is upright.

- `stk_lean_at(x)` gives the lean that points away from the middle of the picture, -16 to 16. Use it for posts beside a road.
- `stk_sway(phase)` swings from -16 to 16 and back while `phase` counts to 256. Use it for things that hang.

## What it costs

Measured in Mesen on `nes-mmc3`, in processor cycles, without the lines of C that set the variables. A frame has 29,780. `nes-nrom` takes 23 fewer for each object.

| What | Cycles |
|---|---|
| `stk_draw()`, upright | 195, and 20 for each band of 8 lines, and 63 for each sprite |
| The same with a lean | 75 more, and 18 more for each band |
| An object cut by an edge of the picture | Up to half as much again |
| An object well outside the picture | 81 to 176. Just outside, up to 900 |
| `stk_lean_at()`, `stk_sway()` | 31 to 42; 25 |
| A background that turns | Nothing beyond the split it needs anyway (79) |

| In the demo | Tiles | Sprites, on a line | Bytes of lists | Cycles |
|---|---|---|---|---|
| Lantern, 8 views, 4 sides | 64 | 9, 3 | 282 | 778 upright, 921 to 984 swinging |
| Post, 1 view, leaning | 5 | 7, 1 | 39 | 775 upright, 975 leaning |
| Crate, 4 views, 4 sides | 32 | 9, 3 | 137 | 821 |
| Robot, 8 ways, 2 steps | 63 | 10, 3 | 554 | 715 to 924 |
| Town, 5 buildings, 16 frames | 110 in each 2 KB bank | none | 172 | none |
| Sign, 8 frames | 17 in each 2 KB bank | none | 20 | none |

The routine takes 494 bytes of program and 7 of zero page. The busiest frame of the demo spends 7,806 cycles on eleven calls and has 6 sprites on its fullest line.

## Live solids

Everything above is baked: the build draws every view and the ROM holds the pictures. On PocketCart a game can also go **live**: the ROM carries the slices themselves, and PocketCart's helper chip draws the object from any side, while the game runs, into ordinary tiles. See [POCKETCART-LINK.md](POCKETCART-LINK.md) for the registers. Both templates can do it.

```sh
./pcart node template/nes-mmc3/tools/build.mjs example solids   # template/nes-mmc3/examples/solids/build/solids.nes
```

### Bake or go live

| | Baked | Live |
|---|---|---|
| Works | Everywhere, on a real console too | Only on PocketCart |
| Angles | The views you asked for | 256 each of yaw, tip and roll, plus size, squash, light and crumbling |
| ROM | Tiles for every view | The slices only, behind the tile graphics: 302 bytes for the mailbox below |
| Tiles | All views at once | Room for one view in each channel |

Other emulators do not have the chip, so a live object still needs art for them: baked views, or the flat art you have already. Gameplay must be the same with and without it.

### The `live` format

`live`, beside `sprites` in `art/stacks.mjs`, has `channels` (where the tiles go) and `models` (what can be drawn). A game may have `live` only.

A **channel** shows one solid at a time. Objects that look exactly alike can share one. A name per channel, up to 32:

| Channel option | Meaning | Unless you say |
|---|---|---|
| `slot` | A sprite channel: sprite slot 2 to 5 | needed for sprites |
| `first`, `tiles` | Its first tile in the slot and how many it has, within 64 | `first` 0; `tiles` needed |
| `box`, `stand` | A background channel: its size in tiles `[across, down]`, and the pixel of the box where the solid stands | `stand` is the middle of the bottom edge |
| `part` | A background box that shows only part of its solid on purpose. Then what it cuts off does not fail the `solids` gate | false |
| `sheet`, `page`, `pages` | The tile sheet it writes into, and which 1 KB of it. A background channel may have a list of sheets, and writes the same picture into each | see below; `page` 0 |
| `replaces` | It may write over tiles that are in use | false |

- A sprite channel may only take empty tiles, unless it says `replaces: true`. Then nothing on PocketCart may still show the art it writes over. The original tiles come back on reset.
- `nes-mmc3`: without `sheet`, a sprite channel gets a bank of its own, `spr-live-<slot>`.
- `nes-nrom`: a sprite channel writes into `assets/sprites.png`: slot 2 is its first 64 tiles, slot 5 its last. Leave `sheet` and `page` out. A background channel says `sheet: "bg"`, with `page` 0 or 2.
- A background channel writes `box` tiles from `first` (0 to 127), row by row. Colour 0 of the solid keeps the sheet's own pixels. In `nes-mmc3` the page must be an even bank of the whole tile area, and `pages: [0, 2]` writes the same picture into several banks, for an animated band.
- A solid that crosses a bank split takes one channel for each side of it, each with `part: true` and its own `stand`. Give them the same model and angles, and PocketCart draws the picture once.

A **model** is a solid with its look:

| Model option | Meaning | Unless you say |
|---|---|---|
| `name` | Gives `SOLID_<NAME>` and `solid_<name>` | needed |
| `solid` or `poses` | One solid, or a list of them: walk steps, open and closed, damage | needed |
| `inks`, `round`, `tilt`, `rise`, `light`, `outline`, `seams`, `shadows`, `hang` | As for a sprite, at most 14 inks. `outline` is a colour from 1 to 3 | as for a sprite |
| `second` | The letters that take a second palette | none |
| `pivot` | The height in slices that tip and roll turn about | half way up |
| `size` | `[smallest, largest]` you will ask for, 16 to 255, where 128 is as made | `[128, 128]` |
| `tumbles` | You will tip or roll it: the build measures it that way | false |
| `most` | A budget: `sprites`, sprites on a `line`, `box` `[across, down]` in pixels | none |
| `colours`, `colours2` | Three NES colours each, for the preview | greys |

A model cannot have the name of a register or a function in `stack.h`, such as `size`, `yaw`, `light`, `ready` or `draw`: the build stops, because the generated names would collide.

### A whole example

For `nes-nrom`: a mailbox that turns live, with eight baked views for other emulators. `art/stacks.mjs`:

```js
import { solid } from "../tools/stack-shapes.mjs";

const mailbox = solid(12, 12, 20)
  .box(0, 11, 2, 2, "p")
  .front(11, ["..rrrr..", ".rrrrrr.", "rrrrrrrr", "rkkkkkkr", "rrrrrrrr", "rrwwwwrr", "rrrrrrrr"], 12)
  .box(13, 6, 1, 2, "w", { x: 4.5, y: -2 });
const inks = { r: [1, 2, 3], p: [1, 2, 2], k: 1, w: 3 };

export default {
  table: { first: 64, tiles: 64 },                 // nes-nrom only: room for the ready-made views
  sprites: [{ name: "mailbox", solid: mailbox, views: 8, slot: 3, inks, round: "r", most: { tiles: 40, sprites: 7, line: 3, box: [24, 32] } }],
  live: {
    channels: { mailbox: { slot: 4, tiles: 24 } }, // 24 tiles of sprite slot 4
    models: [{ name: "mailbox", solid: mailbox, inks, round: "r", colours: [0x06, 0x16, 0x26], most: { sprites: 16, line: 4 } }],
  },
};
```

`src/main.c`:

```c
#include "stack.h"
#include "stacks.h"

static const unsigned char palette[32] = {
    0x0f, 0x00, 0x10, 0x30,  0x0f, 0x00, 0x10, 0x30,  0x0f, 0x00, 0x10, 0x30,  0x0f, 0x00, 0x10, 0x30,
    0x0f, 0x06, 0x16, 0x26,  0x0f, 0x00, 0x10, 0x30,  0x0f, 0x00, 0x10, 0x30,  0x0f, 0x00, 0x10, 0x30,
};

static unsigned char live, angle;

void main(void) {
    live = solid_ready();                  /* ask once */
    pc_palette(palette);
    stk_x = 128;
    stk_y = 120;
    stk_attr = 0;
    stk_lean = 0;
    pc_screen_on();
    for (;;) {
        ++angle;
        pc_oam_begin();
        if (live) {
            SOLID_CHANNEL = LIVE_MAILBOX;  /* the channel first */
            SOLID_MODEL = SOLID_MAILBOX;   /* then the model: everything else is neutral again */
            SOLID_YAW = angle;             /* then whatever is not neutral */
            solid_draw(solid_mailbox);
        } else {
            stk_view = STK_MAILBOX_VIEW(angle);
            stk_draw(stk_mailbox);
        }
        pc_frame();
    }
}
```

The other registers in `stack.h` are `SOLID_POSE`, `SOLID_TIP`, `SOLID_ROLL`, `SOLID_SIZE`, `SOLID_TALL`, `SOLID_LIGHT`, `SOLID_SHADE`, `SOLID_CRUMBLE` and `SOLID_LAYER`. For six colours, draw a model that has `second` twice, in two channels, with `LAYER_FIRST` in one palette and `LAYER_SECOND` in another.

A background channel needs no `solid_draw`: put its tiles on the screen once, then write the channel, the model and the pose on every frame.

`stack-preview.mjs` draws eight turns of every pose into `build/stacks/live-<name>.png`. It is close to what PocketCart draws, not the same pixel for pixel.

### Budgets and speed

- A channel's tiles are its limit while the game runs. Sprites or pixels that do not fit are left out, and the `solids` gate of [pcart-check](GATES.md) fails.
- The build prints what each model takes at most, over all poses, at its largest `size`, through a full turn (with `tumbles`, 96 ways of tipping and rolling). It does not measure `SOLID_TALL`, so leave room for a squash or stretch.
- The 8 sprites on a line still hold, for everything that stands side by side.
- Each new picture costs PocketCart 0.1 to 0.6 ms for a solid of up to about 32 pixels, and 3 to 4 ms for one of 80. A slow phone takes about four times as long, and a frame lasts 16.7 ms. The same model, pose and angles again are free.
- So for a crowd, round yaw to multiples of 4. Give a large solid a new angle at most every second frame, and let two large ones take turns.
- Turn a large solid in steady steps. PocketCart draws its next few angles ahead of time, but only while each step is like the last.
- Let one register change at a time on a large solid. Yaw alone repeats after a turn; yaw with a moving light, shade or roll never does. Make a glow with the palette. A solid that looks the same from both sides repeats after half a turn: use `yaw & 127`.
- On the console's side, `solid_draw` is the routine of `stk_draw` reading a list from the chip, and it obeys `stk_lean` too, so set it.

## Slices that read well when they are small

- **Three shades, three planes.** The trick works when the top, the lit side and the dark side differ. Give the main ink `[1, 2, 3]`. An ink with one colour goes flat: keep it for eyes, holes and lamps.
- **Mark one side.** A plain round pot looks the same from everywhere, so its views are wasted tiles. A door, a label, a handle or window bars show the turn.
- **Make parts at least 2 cells thick.** One cell flickers in and out as it turns.
- **Overhang.** A roof wider than its walls, a rim wider than its cup, a head wider than its neck. The dark line under it is what makes it solid.
- **About 16 cells wide is the sweet spot.** That is 3 sprites on a line at every angle. A square of 24 cells takes up to 5, because its corners reach further than its sides.
- **Eight views are enough** for things that turn on their own. Use four for a crate you walk past, sixteen only for something large and slow.
- **Keep the light still.** All objects of a scene use the same `light`.

## What stops the build

The build names the object and view, and stops, when there are more tiles than `most.tiles`, a colour that is not 0 to 3, more sprites in a view or on a line than its budget, a view wider or taller than its `box` at any lean, views that all look the same, a gap that a lean would tear, a shared bank with more than 64 tiles, a background over its tiles or its box, or a misspelt option. Set the budget from what the scene can afford, not from what the first drawing happens to take.

`sprites` in [pcart-check](GATES.md) counts the whole screen, so add up `line` for everything that can stand side by side: eight in all. `speed` catches a late frame.

To prove on PocketCart that an object really turns, add `views` to a step in `test/gates.json`:

```json
{ "frames": 256, "views": { "area": [104, 90, 48, 40], "least": 8 }, "shot": "mailbox" }
```

Here the angle grows by one a frame, so a full turn takes 256 frames. The gate looks at that area after every frame and counts the different pictures. Choose an area that holds only this object, on frames where neither it nor the camera moves; anything else that moves in there would pass the gate for it.

## In a busy game

Before you add an object to a game that already works hard:

1. Read the idle time of the busiest frame, not the usual one.
2. Try the background first. It costs tile space, not time.
3. Give the object its place in the sprite list: `stk_draw()` starts at `pc_oam_first` like `pc_spr()`, so draw the nearest first, and rotate `pc_oam_first` only if the game already flickers on purpose. A game that writes the sprite list itself must set aside a part of it.
4. Count sprites on the lines it covers, with every character standing there.
5. The object costs the same on every frame, turning or not, because the sprite list starts empty each time. Choosing a view less often saves nothing.
6. Decide what a full frame leaves out. Drawing upright (`stk_lean = 0`) saves about 150 cycles; skipping the object saves all of it but shows as a blink, so skip only what is far from the player.
7. Test the distance before you call `stk_draw()` for an object that may be far outside the picture.

## Common mistakes

- **`stk_lean` left over from the last object.** All five variables keep their values. Set each one, or draw the leaning ones together.
- **More lean than the object declares.** The build tested the width only up to `lean`. Beyond it a sprite can jump to the other edge of the picture.
- **Two objects, one slot, two banks.** The second changes the tiles of the first. Give them one `bank` or two slots.
- **An object is missing.** `stk_draw()` leaves out a whole object when fewer sprites are free than it needs.
- **Writing `build/stacks.s` by hand.** It is made again in each build. Change `art/stacks.mjs`.
- **Dates, random numbers or files read in `art/stacks.mjs`.** The same source must always give the same bytes.
- **The angle turns the wrong way.** A growing angle turns the object clockwise as seen from above. Use `-angle` for the other way.
