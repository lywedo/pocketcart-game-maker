/* Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE. */

/* Stacked objects: turning lanterns, lamp posts that lean as the camera passes, a crate and a robot made of sprites;
   a town and a sign made of background tiles. The robot walks by itself until a direction is pressed. */

#include "stack.h"
#include "stacks.h"
#include "chr.h"

#define WORLD      512
#define CAMERA_MAX (WORLD - 256)

#define LINE_TOWN   36
#define LINE_STREET 108
#define LINE_FLOOR  156

#define Y_ROPE    38
#define Y_POST    170
#define Y_CRATE   196
#define ROBOT_TOP 208
#define ROBOT_LOW 224

#define SIGN_RATE 6

#define LANTERNS 3
#define POSTS    5
#define CRATES   2

#define WAY_DOWN  0
#define WAY_LEFT  2
#define WAY_UP    4
#define WAY_RIGHT 6
#define WAYS      8

extern const unsigned char scene_left[], scene_right[];

static const unsigned char palette[32] = {
    0x0f, 0x00, 0x10, 0x30,
    0x0f, 0x0c, 0x1c, 0x38,
    0x0f, 0x06, 0x16, 0x38,
    0x0f, 0x00, 0x2d, 0x10,
    0x0f, 0x06, 0x16, 0x38,
    0x0f, 0x07, 0x17, 0x38,
    0x0f, 0x0c, 0x2c, 0x30,
    0x0f, 0x00, 0x10, 0x30,
};

static const int lantern_x[LANTERNS] = { 90, 250, 410 };
static const int post_x[POSTS] = { 40, 146, 252, 358, 464 };
static const int crate_x[CRATES] = { 110, 390 };

static int camera, robot_x;
static unsigned char robot_y, way, walking, by_itself;
static unsigned char ticks, spin, sign_left, sign_frame;

static void put_stack(unsigned char x, unsigned char y, const unsigned char *map, unsigned char columns, unsigned char rows) {
    while (rows) {
        pc_tiles(x, y, map, columns);
        pc_frame();
        map += columns;
        ++y;
        --rows;
    }
}

static void draw_scene(void) {
    pc_screen_off();
    pc_far_screen(scene_left, PC_FAR0, 0x20);
    pc_far_screen(scene_right, PC_FAR0, 0x24);
    put_stack(2, 5, stk_town_bank, STK_TOWN_BANK_COLUMNS, STK_TOWN_BANK_ROWS);
    put_stack(11, 7, stk_town_flats, STK_TOWN_FLATS_COLUMNS, STK_TOWN_FLATS_ROWS);
    put_stack(20, 6, stk_town_hotel, STK_TOWN_HOTEL_COLUMNS, STK_TOWN_HOTEL_ROWS);
    put_stack(27, 5, stk_town_tower, STK_TOWN_TOWER_COLUMNS, STK_TOWN_TOWER_ROWS);
    put_stack(34, 6, stk_town_depot, STK_TOWN_DEPOT_COLUMNS, STK_TOWN_DEPOT_ROWS);
    put_stack(6, 14, stk_shop_sign, STK_SHOP_SIGN_COLUMNS, STK_SHOP_SIGN_ROWS);
    put_stack(24, 14, stk_shop_sign, STK_SHOP_SIGN_COLUMNS, STK_SHOP_SIGN_ROWS);
    put_stack(42, 14, stk_shop_sign, STK_SHOP_SIGN_COLUMNS, STK_SHOP_SIGN_ROWS);
    pc_text(9, 2, "SPRITE STACKS");
}

static void draw_bands(void) {
    unsigned char step = camera >> 4;
    if (step >= STK_TOWN_FRAMES) {
        step = STK_TOWN_FRAMES - 1;
    }
    if (--sign_left == 0) {
        sign_left = SIGN_RATE;
        sign_frame = (sign_frame + 1) & (STK_SHOP_FRAMES - 1);
    }
    pc_split_begin();
    pc_split(LINE_TOWN, camera >> 2, CHR_BG_STACK_TOWN + 2 * step);
    pc_split(LINE_STREET, camera >> 1, CHR_BG_STACK_SHOP + 2 * sign_frame);
    pc_split(LINE_FLOOR, camera, CHR_BG_DEMO + 2);
}

static void draw_objects(void) {
    unsigned char i;
    pc_oam_begin();

    stk_x = robot_x - camera;
    stk_y = robot_y;
    stk_lean = 0;
    stk_attr = 2;
    stk_view = way;
    if (walking && (ticks & 8)) {
        stk_view += WAYS;
    }
    stk_draw(stk_robot);

    stk_y = Y_CRATE;
    stk_attr = 1;
    for (i = 0; i < CRATES; ++i) {
        stk_x = crate_x[i] - camera;
        stk_view = STK_CRATE_VIEW(((unsigned char)stk_x - 128) >> 1);
        stk_draw(stk_crate);
    }

    stk_y = Y_POST;
    stk_view = 0;
    for (i = 0; i < POSTS; ++i) {
        stk_x = post_x[i] - camera;
        stk_lean = stk_lean_at(stk_x);
        stk_draw(stk_post);
    }

    stk_y = Y_ROPE;
    stk_attr = 0;
    for (i = 0; i < LANTERNS; ++i) {
        stk_x = lantern_x[i] - camera;
        stk_view = STK_LANTERN_VIEW(spin);
        stk_lean = stk_sway((ticks << 1) + (i << 6));
        stk_draw(stk_lantern);
    }
}

static void turn_to(unsigned char wanted) {
    unsigned char apart = (wanted - way) & (WAYS - 1);
    if (apart == 0 || (ticks & 3)) {
        return;
    }
    way = (way + (apart <= WAYS / 2 ? 1 : WAYS - 1)) & (WAYS - 1);
}

static void walk(void) {
    unsigned char held = pc_pad & (PAD_LEFT | PAD_RIGHT | PAD_UP | PAD_DOWN);
    if (held && by_itself) {
        by_itself = 0;
        pc_event(EV_START);
    }
    if (by_itself) {
        if (robot_x >= WORLD - 24) {
            walking = PAD_LEFT;
        } else if (robot_x <= 24) {
            walking = PAD_RIGHT;
        }
    } else {
        walking = held;
    }
    if (walking & PAD_LEFT) {
        turn_to(WAY_LEFT);
        if (robot_x > 16) {
            --robot_x;
        }
    } else if (walking & PAD_RIGHT) {
        turn_to(WAY_RIGHT);
        if (robot_x < WORLD - 16) {
            ++robot_x;
        }
    } else if (walking & PAD_UP) {
        turn_to(WAY_UP);
        if (robot_y > ROBOT_TOP) {
            --robot_y;
        }
    } else if (walking & PAD_DOWN) {
        turn_to(WAY_DOWN);
        if (robot_y < ROBOT_LOW) {
            ++robot_y;
        }
    }
    camera = robot_x - 128;
    if (camera < 0) {
        camera = 0;
    } else if (camera > CAMERA_MAX) {
        camera = CAMERA_MAX;
    }
}

void main(void) {
    pc_palette(palette);
    pc_chr(0, CHR_BG_DEMO);
    robot_x = 60;
    robot_y = 216;
    walking = PAD_RIGHT;
    by_itself = 1;
    sign_left = SIGN_RATE;
    draw_scene();
    draw_bands();
    draw_objects();
    pc_screen_on();
    pc_event(EV_TITLE);
    for (;;) {
        ++ticks;
        ++spin;
        walk();
        draw_bands();
        draw_objects();
        pc_frame();
    }
}
