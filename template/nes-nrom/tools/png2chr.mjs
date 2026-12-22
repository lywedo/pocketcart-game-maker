// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Turns a 128 pixel wide, four colour palette PNG into one 4 KB NES tile table, 16 tiles to a row.

import { PngError, readIndexed } from "./pngio.mjs";

const SHEET_WIDTH = 128;
const MAX_HEIGHT = 128;
const TILE = 8;
const TABLE_BYTES = 4096;

export function pngToChr(path) {
  const { width, height, rows } = readIndexed(path);
  if (width !== SHEET_WIDTH || height % TILE || height <= 0 || height > MAX_HEIGHT) {
    throw new PngError(`${path} is ${width}x${height}; it must be 128 wide and 8 to 128 high in steps of 8`);
  }
  const out = Buffer.alloc(TABLE_BYTES);
  let at = 0;
  for (let ty = 0; ty < height; ty += TILE) {
    for (let tx = 0; tx < width; tx += TILE) {
      for (let y = 0; y < TILE; y++) {
        let low = 0;
        let high = 0;
        for (let x = 0; x < TILE; x++) {
          const colour = rows[ty + y][tx + x];
          if (colour > 3) {
            throw new PngError(`${path} uses palette index ${colour} at ${tx + x},${ty + y}; only 0 to 3 are allowed`);
          }
          low = (low << 1) | (colour & 1);
          high = (high << 1) | (colour >> 1);
        }
        out[at + y] = low;
        out[at + TILE + y] = high;
      }
      at += 2 * TILE;
    }
  }
  return out;
}
