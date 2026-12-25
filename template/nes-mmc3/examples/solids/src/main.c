/* Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE. */

/* Live solids: on PocketCart the cart, the robot, the crate and the beast turn to any angle. Elsewhere the first three
   have ready-made views and the beast stands still. A makes the cart hop, B breaks it up and puts it together. */

#include "stack.h"
#include "stacks.h"
#include "chr.h"

#define LEFT_EDGE  24
#define RIGHT_EDGE 232
#define TOP_EDGE   132
#define LOW_EDGE   224

#define WAY_DOWN  0
#define WAY_LEFT  64
#define WAY_UP    128
#define WAY_RIGHT 192
#define TURN_STEP 6

#define HOP_TIME 24

extern const unsigned char scene[];

static const unsigned char palette[32] = {
    0x0f, 0x00, 0x10, 0x30,
    0x0f, 0x0b, 0x1a, 0x39,
    0x0f, 0x08, 0x18, 0x28,
    0x0f, 0x00, 0x10, 0x30,
    0x0f, 0x06, 0x16, 0x37,
    0x0f, 0x0c, 0x21, 0x30,
    0x0f, 0x07, 0x17, 0x27,
    0x0f, 0x00, 0x10, 0x30,
};

static const unsigned char hop_height[HOP_TIME] = {
    3, 6, 9, 12, 14, 16, 17, 18, 19, 20, 20, 20, 20, 20, 19, 18, 17, 16, 14, 12, 9, 6, 3, 0
};
static const unsigned char steps[4] = { 0, 1, 0, 2 };

static unsigned char live, ticks, cart_x, cart_y, way, wanted, hop, broken, breaking, driven;
static unsigned char robot_turn, robot_x, robot_y;

static void turn_to(void) {
    unsigned char apart = wanted - way;
    if (apart < TURN_STEP || apart > 256 - TURN_STEP) {
        way = wanted;
    } else if (apart < 128) {
        way += TURN_STEP;
    } else {
        way -= TURN_STEP;
    }
}

static void drive(void) {
    unsigned char held = pc_pad;
    if (held && !driven) {
        driven = 1;
        pc_event(EV_START);
    }
    if (!driven) {
        ++way;
        return;
    }
    if (held & PAD_LEFT) {
        wanted = WAY_LEFT;
        if (cart_x > LEFT_EDGE) {
            --cart_x;
        }
    } else if (held & PAD_RIGHT) {
        wanted = WAY_RIGHT;
        if (cart_x < RIGHT_EDGE) {
            ++cart_x;
        }
    } else if (held & PAD_UP) {
        wanted = WAY_UP;
        if (cart_y > TOP_EDGE) {
            --cart_y;
        }
    } else if (held & PAD_DOWN) {
        wanted = WAY_DOWN;
        if (cart_y < LOW_EDGE) {
            ++cart_y;
        }
    }
    turn_to();
    if ((pc_pad_new & PAD_A) && hop == 0) {
        hop = HOP_TIME;
    }
    if (pc_pad_new & PAD_B) {
        breaking = !breaking;
    }
}

static void draw_cart(void) {
    unsigned char up = 0;
    if (hop) {
        --hop;
        up = hop_height[hop];
    }
    if (breaking && broken < 252) {
        broken += 4;
    } else if (!breaking && broken) {
        broken -= 4;
    }
    stk_x = cart_x;
    stk_y = cart_y - up;
    stk_attr = 0;
    if (live) {
        SOLID_CHANNEL = LIVE_CART;
        SOLID_MODEL = SOLID_CART;
        SOLID_YAW = way;
        SOLID_CRUMBLE = broken;
        if (hop) {
            SOLID_TALL = 128 + up;
        }
        solid_draw(solid_cart);
    } else if (!broken) {
        stk_view = (unsigned char)(way + 16) >> 5;
        stk_draw(stk_cart);
    }
}

static void draw_robot(void) {
    if (ticks & 1) {
        ++robot_turn;
    }
    if (robot_turn < 64) {
        robot_x -= ticks & 1;
    } else if (robot_turn < 128) {
        robot_y -= ticks & 1;
    } else if (robot_turn < 192) {
        robot_x += ticks & 1;
    } else {
        robot_y += ticks & 1;
    }
    stk_x = robot_x;
    stk_y = robot_y;
    stk_attr = 1;
    if (live) {
        SOLID_CHANNEL = LIVE_ROBOT;
        SOLID_MODEL = SOLID_ROBOT;
        SOLID_POSE = steps[(ticks >> 3) & 3];
        SOLID_YAW = robot_turn + 32;
        solid_draw(solid_robot);
    } else {
        stk_view = (unsigned char)(robot_turn + 48) >> 5;
        stk_draw(stk_robot);
    }
}

static void draw_crate(void) {
    stk_x = 208;
    stk_y = 84;
    stk_attr = 2;
    if (live) {
        SOLID_CHANNEL = LIVE_CRATE;
        SOLID_MODEL = SOLID_CRATE;
        SOLID_YAW = ticks;
        SOLID_TIP = ticks << 1;
        SOLID_ROLL = ticks + 40;
        solid_draw(solid_crate);
    } else {
        stk_view = STK_CRATE_VIEW(ticks);
        stk_draw(stk_crate);
    }
}

static void draw_all(void) {
    pc_oam_begin();
    if (cart_y > robot_y) {
        draw_cart();
        draw_robot();
    } else {
        draw_robot();
        draw_cart();
    }
    draw_crate();
    if (live) {
        SOLID_CHANNEL = LIVE_BEAST;
        SOLID_MODEL = SOLID_BEAST;
        SOLID_YAW = ticks;
    }
}

void main(void) {
    live = solid_ready();
    pc_palette(palette);
    pc_chr(0, CHR_BG_YARD);
    pc_chr(1, CHR_BG_YARD + 2);
    pc_screen_off();
    pc_far_screen(scene, PC_FAR0, 0x20);
    pc_text(10, 1, "LIVE SOLIDS");
    cart_x = 88;
    cart_y = 190;
    robot_x = 184;
    robot_y = 200;
    stk_lean = 0;
    draw_all();
    pc_screen_on();
    pc_event(EV_TITLE);
    for (;;) {
        ++ticks;
        drive();
        draw_all();
        pc_frame();
    }
}
