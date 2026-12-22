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

#define PC_VBUF_SIZE 72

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

/* Shows the frame the game just built, waits for the next one and reads the controllers. */
void pc_frame(void);

void pc_screen_off(void);
void pc_screen_on(void);
void pc_palette(const unsigned char *colours);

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

/* PocketCart Link. Both do nothing when pc_link is 0. */
void __fastcall__ pc_event(unsigned char code);
void __fastcall__ pc_rumble(unsigned char frames);

#endif
