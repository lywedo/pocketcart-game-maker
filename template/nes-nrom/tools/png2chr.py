#!/usr/bin/env python3
# Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
"""Converts a 128 pixel wide, four colour palette PNG into one 4 KB NES tile table.

Tiles are numbered left to right, top to bottom, 16 to a row. Palette index 0 is
the backdrop for background tiles and see-through for sprites.
"""

import sys

from pngio import PngError, read_indexed

SHEET_WIDTH = 128
MAX_HEIGHT = 128
TILE = 8
TABLE_BYTES = 4096


def convert(path):
    width, height, rows = read_indexed(path)
    if width != SHEET_WIDTH or height % TILE or not 0 < height <= MAX_HEIGHT:
        raise PngError(f"{path} is {width}x{height}; it must be 128 wide and 8 to 128 high in steps of 8")
    out = bytearray()
    for ty in range(0, height, TILE):
        for tx in range(0, width, TILE):
            low = bytearray()
            high = bytearray()
            for y in range(ty, ty + TILE):
                a = b = 0
                for x in range(tx, tx + TILE):
                    colour = rows[y][x]
                    if colour > 3:
                        raise PngError(f"{path} uses palette index {colour} at {x},{y}; only 0 to 3 are allowed")
                    a = (a << 1) | (colour & 1)
                    b = (b << 1) | (colour >> 1)
                low.append(a)
                high.append(b)
            out += low + high
    return bytes(out.ljust(TABLE_BYTES, b"\x00"))


def main(argv):
    if len(argv) != 3:
        print("usage: png2chr.py sheet.png out.chr", file=sys.stderr)
        return 2
    try:
        data = convert(argv[1])
    except (PngError, OSError) as e:
        print(f"png2chr: {e}", file=sys.stderr)
        return 1
    with open(argv[2], "wb") as f:
        f.write(data)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
