/* Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE. */

#include <string.h>
#include "pcart.h"

#define PPU_ADDR      (*(unsigned char *)0x2006)
#define PPU_DATA      (*(unsigned char *)0x2007)
#define PULSE1_VOLUME (*(unsigned char *)0x4000)
#define PULSE1_SWEEP  (*(unsigned char *)0x4001)
#define PULSE1_LOW    (*(unsigned char *)0x4002)
#define PULSE1_HIGH   (*(unsigned char *)0x4003)
#define LINK_EVENT    (*(unsigned char *)0x4100)
#define LINK_RUMBLE   (*(unsigned char *)0x4101)
#define LINK_HAPTIC   (*(unsigned char *)0x4102)
#define LINK_FX       (*(unsigned char *)0x4103)

#define NAMETABLE 0x2000
#define SHOW_ALL  0x1e

void pc_screen_off(void) {
    pc_ppu_mask = 0;
    pc_frame();
}

void pc_screen_on(void) {
    pc_ppu_mask = SHOW_ALL;
    pc_frame();
}

void pc_palette(const unsigned char *colours) {
    memcpy(pc_pal, colours, 32);
    pc_pal_dirty = 1;
}

void __fastcall__ pc_fill(unsigned char tile) {
    unsigned int n;
    PPU_ADDR = NAMETABLE >> 8;
    PPU_ADDR = 0;
    for (n = 0; n < 960; ++n) {
        PPU_DATA = tile;
    }
    for (n = 0; n < 64; ++n) {
        PPU_DATA = 0;
    }
}

void __fastcall__ pc_text(unsigned char x, unsigned char y, const char *text) {
    unsigned int at = NAMETABLE + ((unsigned int)y << 5) + x;
    PPU_ADDR = at >> 8;
    PPU_ADDR = (unsigned char)at;
    while (*text) {
        PPU_DATA = *text;
        ++text;
    }
}

unsigned char __fastcall__ pc_tiles(unsigned char x, unsigned char y, const unsigned char *tiles, unsigned char count) {
    unsigned int at = NAMETABLE + ((unsigned int)y << 5) + x;
    unsigned char *entry = pc_vbuf + pc_vbuf_len;
    if (count == 0 || pc_vbuf_len + count + 4 > PC_VBUF_SIZE) {
        return 0;
    }
    entry[0] = at >> 8;
    entry[1] = (unsigned char)at;
    entry[2] = count;
    memcpy(entry + 3, tiles, count);
    entry[3 + count] = 0;
    pc_vbuf_len += 3 + count;
    return 1;
}

unsigned char __fastcall__ pc_put(unsigned char x, unsigned char y, const char *text) {
    return pc_tiles(x, y, (const unsigned char *)text, strlen(text));
}

void __fastcall__ pc_beep(unsigned int period, unsigned char length) {
    PULSE1_VOLUME = 0x9f;
    PULSE1_SWEEP = 0x08;
    PULSE1_LOW = (unsigned char)period;
    PULSE1_HIGH = (length << 3) | ((period >> 8) & 0x07);
}

void __fastcall__ pc_event(unsigned char code) {
    if (pc_link) {
        LINK_EVENT = code;
    }
}

void __fastcall__ pc_haptic(unsigned char cue) {
    if (pc_link >= 2) {
        LINK_HAPTIC = cue;
    }
}

void __fastcall__ pc_fx(unsigned char code) {
    if (pc_link >= 3) {
        LINK_FX = code;
    }
}

void __fastcall__ pc_rumble(unsigned char frames) {
    if (pc_link) {
        LINK_RUMBLE = frames;
    }
}
