#!/usr/bin/env node
// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Redraws the template's two tile sheets: a font from font8x8 and two sprites. A real game brings its own art.

import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeIndexed } from "./pngio.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(HERE, "..", "assets");
const SHEET = 128;
const GREYS = [
  [0, 0, 0],
  [85, 85, 85],
  [170, 170, 170],
  [255, 255, 255],
];
const FIRST_GLYPH = 0x20;
const LAST_GLYPH = 0x5f;

const SPRITES = {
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
};

const blank = () => Array.from({ length: SHEET }, () => new Uint8Array(SHEET));

function fontRows() {
  const text = readFileSync(join(HERE, "font8x8_basic.h"), "utf8");
  const glyphs = text.match(/\{\s*(?:0x[0-9A-Fa-f]{2},?\s*){8}\}/g);
  return glyphs.map((glyph) => glyph.match(/0x[0-9A-Fa-f]{2}/g).map((value) => parseInt(value, 16)));
}

function drawFont(sheet) {
  const glyphs = fontRows();
  for (let code = FIRST_GLYPH; code <= LAST_GLYPH; code++) {
    const left = (code % 16) * 8;
    const top = (code >> 4) * 8;
    glyphs[code].forEach((bits, y) => {
      for (let x = 0; x < 8; x++) {
        if ((bits >> x) & 1) sheet[top + y][left + x] = 3;
      }
    });
  }
}

function drawSprites(sheet) {
  for (const [tile, art] of Object.entries(SPRITES)) {
    const left = (tile % 16) * 8;
    const top = (tile >> 4) * 8;
    art.forEach((line, y) => {
      [...line].forEach((ch, x) => {
        sheet[top + y][left + x] = ch === "." ? 0 : Number(ch);
      });
    });
  }
}

mkdirSync(ASSETS, { recursive: true });
const bg = blank();
drawFont(bg);
writeIndexed(join(ASSETS, "bg.png"), bg, GREYS);
const sprites = blank();
drawSprites(sprites);
writeIndexed(join(ASSETS, "sprites.png"), sprites, GREYS);
