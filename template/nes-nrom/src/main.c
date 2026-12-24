/* Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE. */

/* Placeholder game: walk to the three stars and press A on each. It exists to prove the build and the tests. */

#include "pcart.h"

#define STARS      3
#define TIME_LIMIT 1200
#define STEP       2
#define EV_STAR    0x10
#define FX_STAR    0x10

#define SWITCH_ENDLESS_TIME 0

#define SPR_PLAYER 0x01
#define SPR_STAR   0x02

#define TONE_STAR  253
#define TONE_WIN   126

enum { TITLE, PLAY, OVER };

static const unsigned char palette[32] = {
    0x0f, 0x00, 0x10, 0x30,
    0x0f, 0x01, 0x21, 0x31,
    0x0f, 0x06, 0x16, 0x26,
    0x0f, 0x09, 0x19, 0x29,
    0x0f, 0x11, 0x21, 0x30,
    0x0f, 0x17, 0x27, 0x38,
    0x0f, 0x00, 0x10, 0x30,
    0x0f, 0x00, 0x10, 0x30,
};

static const unsigned char star_x[STARS] = { 64, 176, 120 };
static const unsigned char star_y[STARS] = { 64, 96, 168 };

static unsigned char state;
static unsigned char px, py;
static unsigned char taken[STARS];
static unsigned char score;
static unsigned int time_left;
static char digit[2];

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
    pc_screen_off();
    pc_fill(' ');
    pc_text(6, 8, "POCKETCART TEMPLATE");
    pc_text(10, 13, "PRESS START");
    pc_text(5, 19, "D-PAD MOVE   A COLLECT");
    pc_text(11, 21, "B GIVE UP");
    pc_text(12, 25, pc_link ? "LINK ON" : "LINK OFF");
    pc_oam_begin();
    pc_screen_on();
    pc_event(EV_TITLE);
    state = TITLE;
}

static void start_play(void) {
    unsigned char i;
    pc_screen_off();
    pc_fill(' ');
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
    pc_screen_off();
    pc_fill(' ');
    pc_text(won ? 12 : 11, 12, won ? "YOU WIN" : "GAME OVER");
    pc_text(10, 16, "PRESS START");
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
                ++score;
                digit[0] = '0' + score;
                pc_put(9, 3, digit);
                pc_beep(score == STARS ? TONE_WIN : TONE_STAR, 4);
                pc_haptic(HAPTIC_PICKUP);
                pc_fx(FX_STAR);
                pc_event(EV_STAR);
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
    show_title();
    for (;;) {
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
