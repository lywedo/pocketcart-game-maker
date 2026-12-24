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

/* The lean that an object at screen x needs to point away from the middle of the picture: -16 to 16. */
signed char __fastcall__ stk_lean_at(int x);

/* A swing: -16 to 16 and back while phase counts through 256. */
signed char __fastcall__ stk_sway(unsigned char phase);

#endif
