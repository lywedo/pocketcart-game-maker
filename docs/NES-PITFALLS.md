# NES pitfalls

Go through this list before you call a build done. "Template" means `runtime.s` and `pcart.c` already take care of it, as long as you do not work around them.

## Things the template does for you

1. **Header.** 16 bytes: `NES` and `$1A`, two 16 KB program banks (32 KB, NROM-256), one 8 KB tile bank, mapper 0, no battery. Do not use cc65's stock NES header; it switches the battery bit on.
2. **Reset.** Interrupts off, sound-chip frame interrupt off, two waits for the picture chip to warm up, all RAM cleared, every sprite hidden, sound registers set to quiet. Nothing may read RAM before that clear.
3. **One picture update per frame.** `pc_frame()` hands your finished frame to the next vertical blank, where the runtime copies the sprite list, the palette if it changed and the queued tile writes, then resets the scroll. Call `pc_frame()` exactly once per frame of game logic.
4. **Late frames.** If your logic is not finished when the blank arrives, the runtime leaves the picture alone and, while the picture is switched on, counts the frame in `pc_lag` and reports event `$F0` over Link. Loading with the screen off does not count. The gate is zero late frames.
5. **Controllers.** Read once per frame into `pc_pad` (held) and `pc_pad_new` (went down this frame). Use `pc_pad_new` for actions and menus.
6. **Sprite Y.** `pc_spr()` takes the line you want the sprite's top drawn on, 1 to 239; the console's off-by-one is handled. A sprite at y 0 is hidden, because the console cannot draw sprites on the top line.

## Things you must respect

7. **Writing to the screen.** While the picture is on, change tiles only with `pc_put()` or `pc_tiles()`. They queue at most about 60 tiles a frame and return 0 when the queue is full; draw big changes over several frames, or switch the screen off first. `pc_fill()` and `pc_text()` write directly and are only for when the screen is off (`pc_screen_off()` … `pc_screen_on()`). A direct write with the picture on corrupts the display.
8. **Sprites.** 64 in total and no more than 8 on any one screen line; a 9th simply vanishes. Design for 8 or fewer. If a design truly needs more, change `pc_oam_first` every frame so that the missing sprite rotates and shows as flicker, and raise `spritesPerLine` in the gates with a reason. An object 16 pixels wide that turns and looks 3D takes 3 of the 8; [SPRITE-STACKING.md](SPRITE-STACKING.md) has their budgets, and a way to put them in the background for no sprites at all.
9. **Palettes.** Four background and four sprite palettes of three colours each, plus one shared backdrop colour. Entries 0, 4, 8 and 12 of each half are that backdrop: keep all eight equal. Never use colour `$0D`; it can upset televisions. `$0F` is the safe black.
10. **Colour areas.** The background picks its palette per 16 by 16 pixel block, not per tile. Lay out art on a 16-pixel grid. `pc_fill()` sets every block to palette 0.
11. **Tiles.** 256 background tiles and 256 sprite tiles, 8 by 8 pixels, four colours (index 0 is the backdrop, or see-through on sprites). The converter refuses a PNG that is not a 128 pixel wide palette image using only indexes 0 to 3.
12. **Text.** The template's font covers space to underscore (`$20` to `$5F`): capitals, digits and common punctuation. No lower-case letters unless you draw them.
13. **Safe area.** Old televisions hide the picture's edges. Keep text and anything the player must see inside columns 2 to 29 and rows 2 to 27.
14. **Program size.** 32 KB. Read `build/<name>.map` and keep a tenth free. C is roomy but slow: keep per-frame loops short, prefer `unsigned char`, avoid multiplication, division and `int` in hot paths, and never use floating point.
15. **RAM.** 2 KB in all. `$0000` zero page (the runtime and cc65 use about 46 bytes), `$0100` the processor stack, `$0200` the sprite list, `$0300` the palette copy and tile queue, `$03F8` to `$03FF` the cheat switches (released cheats name these addresses, so never move them), `$0400` to `$06FF` your variables (768 bytes; the linker stops the build if they do not fit), `$0700` to `$07FF` the C stack. Nothing checks the stack while the game runs: deep recursion or big local arrays will run down into your variables.
16. **Reserved words.** cc65 treats `near` and `far` as keywords; do not use them as names.
17. **Randomness.** Seed a small generator from `pc_frames` at the moment the player presses Start. Scripted runs press at fixed frames, so they repeat exactly; a generator seeded from anything else will fail the `repeatable` gate.
18. **Sound.** `pc_beep()` plays one tone on the first pulse channel and stops by itself. For more, write the sound chip's registers from one place, once per frame. Do not use sampled sound (DMC): it disturbs controller reads.
19. **Region.** NTSC timing, 60 frames a second. PocketCart does not emulate PAL.
20. **Link.** Call `pc_event()` for title, start, win and lose. Never branch gameplay on `pc_link`; use it only for extras (haptic cues, panel effects, a "LINK ON" badge). A `tint` or a `dim` stays until something ends it: send `FX_CLEAR` when you return to the title.

## MMC3 (`template/nes-mmc3`)

The points above still hold, except the header, the program size, the memory (8 KB more) and the number of tiles. That template's README explains how to use its bands and banks; this is what lies behind them. The numbers were measured on PocketCart and in Mesen, not on a console.

21. **Power on.** Only `$E000` to `$FFFF` is certain to be mapped. The reset code lives there and sets every bank register, the mirroring and the interrupt before anything else. PocketCart happens to map the other banks too, so a mistake here shows only elsewhere.
22. **Tables.** Background tiles from `$0000`, sprite tiles from `$1000`, sprites 8 by 8. The board counts scanlines by watching the picture chip move from one table to the other; any other layout miscounts on a real board. Never change bits 3 to 5 of `pc_ppu_ctrl`.
23. **The counter.** On a real board `$C000` holds the reload value and `$C001` asks for a reload at the next count. PocketCart sets the counter at once from `$C000` and takes the reload value from `$C001`. Both give an interrupt after n+1 counts if you write n to `$C000` and then to `$C001`. Right after an interrupt `$C000` alone is enough, because the counter stands at 0. Do not use n = 0; real chips differ there.
24. **When it counts.** Once a line near dot 260, right of the picture, and only while the picture is on. The line before the picture counts too, so n is one more than you would expect. Arm the counter only after the last write to the picture chip in the vertical blank.
25. **Where a split lands.** For a band that starts on line L the interrupt comes at the end of line L-2, and the last write lands on line L-1 (dot 52 to 65 in the placeholder; dot 164 at worst, with data banks being mapped at the same time). The console copies the coarse scroll at dot 257 of line L-1. So line L is always right and line L-1 is a mix. Nothing else is touched. Line L-1 must therefore look the same in every column, and when the bank changes its whole row must use slot 0 tiles only.
26. **Check the lines in the art.** A bank split whose L is the first line of its separator row is one line too early: it spoils the last line of the row above. A row that starts at line R takes L from R+1 to R+8; use R+4.
27. **Bank writes.** A bank change takes two writes, to `$8000` and `$8001`. An interrupt between them would send the second to the wrong register. `pc_far_map` holds interrupts off for those few cycles and leaves `$8000` pointing at slot 1, which the split code relies on. Do not write these registers yourself, and do not keep interrupts off for more than about 50 cycles while splits are on.
28. **Bank numbers.** Slots 0 and 1 are 2 KB and take an even 1 KB bank number. A real board ignores the lowest bit; PocketCart does not.
29. **Late frames.** The splits leave the scroll and the bank of the last band behind. Every vertical blank must set the top band again and arm the counter, even when the game's frame is not ready. The runtime does.
30. **Vertical blank time.** The fullest case (sprites, palette, 68 queued tiles, six slots, the counter) takes 2,154 of about 2,273 cycles. There is no room for more work there.
31. **Work RAM.** The 8 KB at `$6000` answers only after `$80` is written to `$A001`, and holds rubbish at power on. PocketCart leaves it on whatever you write there, so a mistake shows only elsewhere. The runtime switches it on and clears it, which makes start-up three frames longer. A real cartridge needs a board that has this memory.
32. **Copies from a data bank.** `pc_far_copy` takes about 17 cycles a byte, so 1.5 KB fills most of a frame. With the picture on, copy a page of text; copy a level with the picture off.

## Before you say "done"

- The build is clean and the map file shows free space.
- `pcart-check` passes every gate, and you have looked at every screenshot.
- `pcart-portable` passes.
- A clean clone builds the same sha256.
