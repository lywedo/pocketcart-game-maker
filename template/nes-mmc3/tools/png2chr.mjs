// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Turns a 128 pixel wide, four colour palette PNG into NES tiles, 16 to a row; every 32 lines are one 1 KB bank.

import { PngError, readIndexed } from "./pngio.mjs";

const SHEET_WIDTH = 128;
const BANK_HEIGHT = 32;
const TILE = 8;

export const BANK_BYTES = 1024;

export function pngToChr(path) {
  const { width, height, rows } = readIndexed(path);
  if (width !== SHEET_WIDTH || height <= 0 || height % BANK_HEIGHT) {
    throw new PngError(`${path} is ${width}x${height}; it must be ${SHEET_WIDTH} wide and a multiple of ${BANK_HEIGHT} high`);
  }
  const out = Buffer.alloc((height / BANK_HEIGHT) * BANK_BYTES);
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
