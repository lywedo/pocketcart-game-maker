/* Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE. */

#ifndef PCART_H
#define PCART_H

#ifndef __CC65__
#define __fastcall__
#endif

#define PAD_A      0x80
#define PAD_B      0x40
#define PAD_SELECT 0x20
#define PAD_START  0x10
#define PAD_UP     0x08
#define PAD_DOWN   0x04
#define PAD_LEFT   0x02
#define PAD_RIGHT  0x01

#define SPR_FLIP_H 0x40
#define SPR_FLIP_V 0x80
#define SPR_BEHIND 0x20

/* Event codes every game reports. 0x10 to 0xEF are the game's own; 0xF0 and up belong to the runtime. */
#define EV_TITLE 0x01
#define EV_START 0x02
#define EV_WIN   0x03
#define EV_LOSE  0x04

/* Haptic cues. 0x10 to 0x7F are the game's own; each of those needs a pattern in game.json. */
#define HAPTIC_LIGHT  1
#define HAPTIC_HEAVY  2
#define HAPTIC_SLAM   3
#define HAPTIC_KO     4
#define HAPTIC_BOSS   5
#define HAPTIC_PICKUP 6
#define HAPTIC_HURT   7
#define HAPTIC_WIN    8

/* Panel effects, around the screen on PocketCart. 0x10 to 0x7F are the game's own; each needs an entry in game.json. */
#define FX_FLASH  1
#define FX_SHAKE  2
#define FX_QUAKE  3
#define FX_DANGER 4
#define FX_POWER  5
#define FX_PARTY  6
#define FX_DIM    7
#define FX_CLEAR  8

#define PC_VBUF_SIZE 72
#define PC_SWITCHES  8

/* Buttons held this frame, and buttons that went down this frame. */
extern unsigned char pc_pad, pc_pad_new, pc_pad2, pc_pad2_new;
#pragma zpsym("pc_pad")
#pragma zpsym("pc_pad_new")
#pragma zpsym("pc_pad2")
#pragma zpsym("pc_pad2_new")

extern unsigned int pc_frames;
extern unsigned char pc_lag;
#pragma zpsym("pc_frames")
#pragma zpsym("pc_lag")

/* 0 on any other emulator or a real console; the Link version on PocketCart. */
extern unsigned char pc_link;
#pragma zpsym("pc_link")

/* Applied at the next pc_frame(). Keep bit 7 of pc_ppu_ctrl set. */
extern unsigned char pc_ppu_ctrl, pc_ppu_mask, pc_scroll_x, pc_scroll_y;
#pragma zpsym("pc_ppu_ctrl")
#pragma zpsym("pc_ppu_mask")
#pragma zpsym("pc_scroll_x")
#pragma zpsym("pc_scroll_y")

extern unsigned char pc_pal_dirty, pc_vbuf_len, pc_oam_first;
#pragma zpsym("pc_pal_dirty")
#pragma zpsym("pc_vbuf_len")
#pragma zpsym("pc_oam_first")

extern unsigned char pc_oam[256];
extern unsigned char pc_pal[32];
extern unsigned char pc_vbuf[PC_VBUF_SIZE];

/* Non-zero while a cheat writes $03F8 + n; pc_frame() refreshes them. Test one where its effect belongs. */
extern unsigned char pc_switch[PC_SWITCHES];

/* Shows the frame the game just built, waits for the next one and reads the switches and controllers. */
void pc_frame(void);

void pc_screen_off(void);
void pc_screen_on(void);
void pc_palette(const unsigned char *colours);

/* Tile banks, in 1 KB numbers; build/chr.h names them. Slots 0 and 1 are background tiles $00-$7F and $80-$FF
   and need an even number; slots 2 to 5 are the quarters of the sprite table. Applied at the next pc_frame(). */
#define PC_CHR_SLOTS 6
extern unsigned char pc_chr_slot[PC_CHR_SLOTS];
#define pc_chr(slot, bank) (pc_chr_slot[slot] = (bank))

/* Splits. The band from line 0 uses pc_scroll_x and slot 1, so set those first. The list goes on screen with the
   next pc_frame() and stays until a new one is begun; begin with nothing after it removes every split. */
#define PC_SPLITS 10
#define PC_KEEP   0xff
void pc_split_begin(void);

/* line: the band's first scanline, 2 to 239, in rising order, at least 2 below the one before.
   x: scroll, 0 to 511 across both screens. bank: slot 1 in this band, or PC_KEEP for the bank of the band above. */
void __fastcall__ pc_split(unsigned char line, unsigned int x, unsigned char bank);

/* Data banks, linked by the segments FAR0 to FAR3. Only code in the FIXED segment can read them. */
#define PC_FAR0 0
#define PC_FAR1 1
#define PC_FAR2 2
#define PC_FAR3 3

/* Screen off only. Draws a packed screen from a data bank: ppu_hi is 0x20 for the first screen, 0x24 for the second. */
void __fastcall__ pc_far_screen(const unsigned char *data, unsigned char bank, unsigned char ppu_hi);

/* Copies count bytes from a data bank to memory. Safe with the picture on; about 17 cycles a byte. */
void __fastcall__ pc_far_copy(void *to, const void *from, unsigned int count, unsigned char bank);

/* The cartridge's own memory, 8 KB at $6000, zero at the start. Variables go in the segment XBSS (bss-name), and
   tables in XDATA (rodata-name or data-name): those wait in data bank 3 and are in memory before main(). */

/* Below, x 32 to 63 is the second screen, to the right of the first; pc_fill fills both. */

/* Screen off only: these write straight to the picture. */
void __fastcall__ pc_fill(unsigned char tile);
void __fastcall__ pc_text(unsigned char x, unsigned char y, const char *text);

/* Screen on: queued for the next frame. Returns 0 when the frame's queue is full. */
unsigned char __fastcall__ pc_tiles(unsigned char x, unsigned char y, const unsigned char *tiles, unsigned char count);
unsigned char __fastcall__ pc_put(unsigned char x, unsigned char y, const char *text);

/* Build the sprite list every frame: begin, then one pc_spr per sprite, at most 64. */
void pc_oam_begin(void);
void __fastcall__ pc_spr(unsigned char x, unsigned char y, unsigned char tile, unsigned char attr);

/* period is the pulse timer (253 is the A above middle C); length picks from the console's length table. */
void __fastcall__ pc_beep(unsigned int period, unsigned char length);

/* PocketCart Link. All do nothing when the host cannot take them. New games send haptics, not rumble. */
void __fastcall__ pc_event(unsigned char code);
void __fastcall__ pc_haptic(unsigned char cue);
void __fastcall__ pc_fx(unsigned char code);
void __fastcall__ pc_rumble(unsigned char frames);

#endif
