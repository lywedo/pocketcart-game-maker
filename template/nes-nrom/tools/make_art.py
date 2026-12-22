#!/usr/bin/env python3
# Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
"""Draws the template's two tile sheets: a font from font8x8 and two sprites.

Run from the game folder: python3 tools/make_art.py. A real game replaces
assets/*.png with its own art and no longer needs this script.
"""

import os
import re

from pngio import write_indexed

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "..", "assets")
SHEET = 128
GREYS = [(0, 0, 0), (85, 85, 85), (170, 170, 170), (255, 255, 255)]
FIRST_GLYPH = 0x20
LAST_GLYPH = 0x5F

SPRITES = {
    1: [
        ".111111.",
        "12222221",
        "12333321",
        "12333321",
        "12222221",
        "12211221",
        "12211221",
        "11111111",
    ],
    2: [
        "...33...",
        "...33...",
        ".223322.",
        "33333333",
        ".333333.",
        "..3333..",
        ".33..33.",
        "33....33",
    ],
}


def blank():
    return [[0] * SHEET for _ in range(SHEET)]


def font_rows():
    with open(os.path.join(HERE, "font8x8_basic.h"), encoding="utf-8") as f:
        text = f.read()
    glyphs = re.findall(r"\{\s*((?:0x[0-9A-Fa-f]{2},?\s*){8})\}", text)
    return [[int(v, 16) for v in re.findall(r"0x[0-9A-Fa-f]{2}", g)] for g in glyphs]


def draw_font(sheet):
    glyphs = font_rows()
    for code in range(FIRST_GLYPH, LAST_GLYPH + 1):
        left = (code % 16) * 8
        top = (code // 16) * 8
        for y, bits in enumerate(glyphs[code]):
            for x in range(8):
                if bits >> x & 1:
                    sheet[top + y][left + x] = 3


def draw_sprites(sheet):
    for tile, art in SPRITES.items():
        left = (tile % 16) * 8
        top = (tile // 16) * 8
        for y, line in enumerate(art):
            for x, ch in enumerate(line):
                sheet[top + y][left + x] = 0 if ch == "." else int(ch)


def main():
    os.makedirs(ASSETS, exist_ok=True)
    bg = blank()
    draw_font(bg)
    write_indexed(os.path.join(ASSETS, "bg.png"), bg, GREYS)
    sprites = blank()
    draw_sprites(sprites)
    write_indexed(os.path.join(ASSETS, "sprites.png"), sprites, GREYS)


if __name__ == "__main__":
    main()
