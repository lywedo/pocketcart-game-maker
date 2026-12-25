/* Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE. */

#ifndef STACK_H
#define STACK_H

#include "pcart.h"

/* Set these, then call stk_draw(). x and y are the object's ground point on the screen, or the hook of one that hangs.
   They may lie outside the picture. */
extern int stk_x, stk_y;
#pragma zpsym("stk_x")
#pragma zpsym("stk_y")

/* Which view to draw. build/stacks.h has a macro for each object that turns an angle (256 is a full turn) into it. */
extern unsigned char stk_view;
#pragma zpsym("stk_view")

/* How far the free end leans to the right, in sixteenths of a pixel for every 8 lines; 0 is upright and cheapest.
   Keep it within the object's own lean in art/stacks.mjs, or a sprite may wrap round the screen. */
extern signed char stk_lean;
#pragma zpsym("stk_lean")

/* The sprite palette, 0 to 3, plus SPR_BEHIND. */
extern unsigned char stk_attr;
#pragma zpsym("stk_attr")

/* Call after pc_oam_begin(), nearest object first. An object that no longer fits the 64 sprites is left out whole. */
void __fastcall__ stk_draw(const unsigned char *object);

/* Live solids: `live` in art/stacks.mjs, drawn by the host from any side. Non-zero when the host can. Ask once. */
unsigned char solid_ready(void);

/* For each one, every frame: choose its channel, then its model, then whatever is not neutral. Setting the model
   makes all the rest neutral again. Angles count 256 to a full turn; 128 is the size and height it was made. */
#define SOLID_CHANNEL (*(unsigned char *)0x4110)
#define SOLID_MODEL   (*(unsigned char *)0x4111)
#define SOLID_POSE    (*(unsigned char *)0x4112)
#define SOLID_YAW     (*(unsigned char *)0x4113)
#define SOLID_TIP     (*(unsigned char *)0x4114)
#define SOLID_ROLL    (*(unsigned char *)0x4115)
#define SOLID_SIZE    (*(unsigned char *)0x4116)
#define SOLID_TALL    (*(unsigned char *)0x4117)
/* Where round the solid the light stands, 1 to 255 on the same circle as the yaw; 0 is the model's own light. */
#define SOLID_LIGHT   (*(unsigned char *)0x4118)
#define SOLID_SHADE   (*(unsigned char *)0x4119)
/* How much of it has fallen away: 0 is whole, 255 almost gone. */
#define SOLID_CRUMBLE (*(unsigned char *)0x411a)
/* For six colours: draw it twice, in two channels, with LAYER_FIRST in one palette and LAYER_SECOND in another. */
#define SOLID_LAYER   (*(unsigned char *)0x411b)
#define SHADE_LIGHTER 1
#define SHADE_DARKER  2
#define LAYER_FIRST   1
#define LAYER_SECOND  2
/* The sprite list that solid_draw() reads. Reading its first byte makes it, so set everything before that. */
#define SOLID_LIST ((const unsigned char *)0x4200)

/* Then draw it as stk_draw() would, at stk_x and stk_y in the colours of stk_attr. Only when solid_ready().
   A channel in the background needs no call: it shows with the next pc_frame(). */
void __fastcall__ solid_draw(const unsigned char *solid);

/* The lean that an object at screen x needs to point away from the middle of the picture: -16 to 16. */
signed char __fastcall__ stk_lean_at(int x);

/* A swing: -16 to 16 and back while phase counts through 256. */
signed char __fastcall__ stk_sway(unsigned char phase);

#endif
