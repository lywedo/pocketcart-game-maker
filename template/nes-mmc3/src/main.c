/* Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE. */

/* Placeholder game: walk to the three stars and press A on each. It exists to prove the build and the tests. */

#include "pcart.h"
#include "chr.h"

#define STARS      3
#define TIME_LIMIT 1200
#define STEP       2
#define FX_STAR    0x10

#define SWITCH_ENDLESS_TIME 0

#define SPR_PLAYER 0x01
#define SPR_STAR   0x02

/* Clouds and hills begin on a seam: a row of tiles whose first line is empty, below one whose last line is.
   Water and ground change the tile bank, so they begin in the middle of a row that is the same in every column. */
#define LINE_CLOUDS 40
#define LINE_HILLS  80
#define LINE_WATER  124
#define LINE_GROUND 172

#define WATER_FRAMES 4
#define WATER_RATE   8

enum { TITLE, PLAY, OVER };

extern const unsigned char scene_left[], scene_right[];

static const unsigned char palette[32] = {
    0x0f, 0x00, 0x10, 0x30,
    0x0f, 0x01, 0x11, 0x31,
    0x0f, 0x07, 0x19, 0x39,
    0x0f, 0x0b, 0x1b, 0x2a,
    0x0f, 0x11, 0x21, 0x30,
    0x0f, 0x17, 0x27, 0x38,
    0x0f, 0x00, 0x10, 0x30,
    0x0f, 0x00, 0x10, 0x30,
};

/* What happens at each star. It stays in a data bank; a star's note is copied to memory when it is needed. */
struct note {
    unsigned char event;
    unsigned int tone;
    char text[20];
};

#pragma rodata-name (push, "FAR1")
static const struct note notes[STARS] = {
    { 0x10, 253, "A GOOD START       " },
    { 0x11, 253, "ONE MORE TO GO     " },
    { 0x12, 126, "THAT IS ALL OF THEM" },
};
#pragma rodata-name (pop)

#pragma rodata-name (push, "XDATA")
static const unsigned char star_x[STARS] = { 64, 176, 120 };
static const unsigned char star_y[STARS] = { 64, 96, 168 };
#pragma rodata-name (pop)

#pragma bss-name (push, "XBSS")
static unsigned char taken[STARS];
static struct note note;
#pragma bss-name (pop)

static unsigned char state;
static unsigned char px, py;
static unsigned char score;
static unsigned int time_left;
static char digit[2];
static unsigned char clock;
static unsigned int clouds, hills, water;

static void move_scene(void) {
    ++clock;
    if (!(clock & 3)) {
        ++clouds;
    }
    if (!(clock & 1)) {
        ++hills;
    }
    --water;
    pc_split_begin();
    pc_split(LINE_CLOUDS, clouds, PC_KEEP);
    pc_split(LINE_HILLS, hills, PC_KEEP);
    pc_split(LINE_WATER, water, CHR_BG_WATER + 2 * ((clock / WATER_RATE) % WATER_FRAMES));
    pc_split(LINE_GROUND, 0, CHR_BG_GROUND);
}

static void draw_scene(void) {
    pc_screen_off();
    pc_far_screen(scene_left, PC_FAR0, 0x20);
    pc_far_screen(scene_right, PC_FAR0, 0x24);
    move_scene();
}

static void draw_sprites(void) {
    unsigned char i;
    pc_oam_begin();
    pc_spr(px, py, SPR_PLAYER, 0);
    for (i = 0; i < STARS; ++i) {
        if (!taken[i]) {
            pc_spr(star_x[i], star_y[i], SPR_STAR, 1);
        }
    }
}

static void show_title(void) {
    draw_scene();
    pc_text(4, 2, "POCKETCART MMC3 TEMPLATE");
    pc_text(12, 3, pc_link ? "LINK ON" : "LINK OFF");
    pc_text(10, 24, "PRESS START");
    pc_text(5, 26, "D-PAD MOVE   A COLLECT");
    pc_text(11, 27, "B GIVE UP");
    pc_oam_begin();
    pc_screen_on();
    pc_event(EV_TITLE);
    state = TITLE;
}

static void start_play(void) {
    unsigned char i;
    draw_scene();
    pc_text(3, 3, "STARS 0/3");
    px = 120;
    py = 120;
    score = 0;
    time_left = TIME_LIMIT;
    for (i = 0; i < STARS; ++i) {
        taken[i] = 0;
    }
    draw_sprites();
    pc_screen_on();
    pc_event(EV_START);
    state = PLAY;
}

static void show_over(unsigned char won) {
    draw_scene();
    pc_text(won ? 12 : 11, 3, won ? "YOU WIN" : "GAME OVER");
    pc_text(10, 25, "PRESS START");
    pc_oam_begin();
    pc_screen_on();
    pc_event(won ? EV_WIN : EV_LOSE);
    if (won) {
        pc_haptic(HAPTIC_WIN);
    }
    pc_fx(won ? FX_PARTY : FX_SHAKE);
    state = OVER;
}

static unsigned char touching(unsigned char a, unsigned char b) {
    return (unsigned char)(a - b + 7) < 15;
}

static void play(void) {
    unsigned char i;
    if ((pc_pad & PAD_LEFT) && px > 8) {
        px -= STEP;
    }
    if ((pc_pad & PAD_RIGHT) && px < 240) {
        px += STEP;
    }
    if ((pc_pad & PAD_UP) && py > 40) {
        py -= STEP;
    }
    if ((pc_pad & PAD_DOWN) && py < 216) {
        py += STEP;
    }
    if (pc_pad_new & PAD_A) {
        for (i = 0; i < STARS; ++i) {
            if (!taken[i] && touching(px, star_x[i]) && touching(py, star_y[i])) {
                taken[i] = 1;
                pc_far_copy(&note, &notes[score], sizeof(note), PC_FAR1);
                ++score;
                digit[0] = '0' + score;
                pc_put(9, 3, digit);
                pc_put(3, 2, note.text);
                pc_beep(note.tone, 4);
                pc_haptic(HAPTIC_PICKUP);
                pc_fx(FX_STAR);
                pc_event(note.event);
            }
        }
    }
    draw_sprites();
    if (score == STARS) {
        pc_frame();
        show_over(1);
        return;
    }
    if (!pc_switch[SWITCH_ENDLESS_TIME]) {
        --time_left;
    }
    if ((pc_pad_new & PAD_B) || time_left == 0) {
        show_over(0);
    }
}

void main(void) {
    pc_palette(palette);
    pc_chr(0, CHR_BG_COMMON);
    pc_chr(1, CHR_BG_WATER);
    pc_chr(2, CHR_SPR_MAIN);
    show_title();
    for (;;) {
        move_scene();
        pc_frame();
        if (state == PLAY) {
            play();
        } else if (pc_pad_new & PAD_START) {
            if (state == TITLE) {
                start_play();
            } else {
                show_title();
            }
        }
    }
}
