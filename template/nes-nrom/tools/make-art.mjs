#!/usr/bin/env node
// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Redraws the template's own art: a font sheet from font8x8, two sprites and the cover. A real game brings its own.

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

const PLAYER = 1;
const STAR = 2;
const SPRITES = {
  [PLAYER]: [
    ".111111.",
    "12222221",
    "12333321",
    "12333321",
    "12222221",
    "12211221",
    "12211221",
    "11111111",
  ],
  [STAR]: [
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

const COVER = { width: 120, height: 64, scale: 8 };
const SKY = 0;
const PLAYER_INK = 0;
const STAR_INK = 3;
const DUST = 7;
const SHADOW = 8;
const TITLE = 9;
const GROUND = 10;
const GRASS = 11;
const COVER_COLOURS = [
  [24, 32, 72],
  [40, 72, 152],
  [96, 160, 240],
  [240, 248, 255],
  [0, 0, 0],
  [232, 144, 40],
  [255, 224, 96],
  [96, 112, 168],
  [12, 16, 40],
  [255, 255, 255],
  [28, 72, 64],
  [72, 152, 96],
];
const COVER_TITLE = [
  { text: "POCKETCART", left: 20, top: 14 },
  { text: "TEMPLATE", left: 28, top: 25 },
];
const COVER_STARS = [
  { left: 26, top: 40 },
  { left: 56, top: 37 },
  { left: 86, top: 41 },
];
const COVER_PLAYER = { left: 41, top: 48 };
const COVER_DUST = [
  [9, 8], [22, 6], [37, 9], [51, 5], [68, 8], [83, 5], [97, 9], [110, 6],
  [11, 24], [14, 38], [107, 21], [109, 36], [47, 40], [74, 45], [18, 48], [101, 49],
];
const GROUND_TOP = 56;

const blank = (width, height) => Array.from({ length: height }, () => new Uint8Array(width));

function fontRows() {
  const text = readFileSync(join(HERE, "font8x8_basic.h"), "utf8");
  const glyphs = text.match(/\{\s*(?:0x[0-9A-Fa-f]{2},?\s*){8}\}/g);
  return glyphs.map((glyph) => glyph.match(/0x[0-9A-Fa-f]{2}/g).map((value) => parseInt(value, 16)));
}

const GLYPHS = fontRows();

function drawGlyph(rows, code, left, top, colour) {
  GLYPHS[code].forEach((bits, y) => {
    for (let x = 0; x < 8; x++) {
      if ((bits >> x) & 1) rows[top + y][left + x] = colour;
    }
  });
}

function drawSprite(rows, tile, left, top, ink = 0) {
  SPRITES[tile].forEach((line, y) => {
    [...line].forEach((ch, x) => {
      if (ch !== ".") rows[top + y][left + x] = Number(ch) + ink;
    });
  });
}

function fontSheet() {
  const rows = blank(SHEET, SHEET);
  for (let code = FIRST_GLYPH; code <= LAST_GLYPH; code++) drawGlyph(rows, code, (code % 16) * 8, (code >> 4) * 8, 3);
  return rows;
}

function spriteSheet() {
  const rows = blank(SHEET, SHEET);
  for (const tile of [PLAYER, STAR]) drawSprite(rows, tile, (tile % 16) * 8, (tile >> 4) * 8);
  return rows;
}

function enlarge(rows, scale) {
  return rows.flatMap((row) => {
    const wide = Uint8Array.from({ length: row.length * scale }, (_, x) => row[Math.floor(x / scale)]);
    return Array.from({ length: scale }, () => wide);
  });
}

function cover() {
  const rows = blank(COVER.width, COVER.height);
  rows.forEach((row, y) => row.fill(y < GROUND_TOP ? SKY : y === GROUND_TOP ? GRASS : GROUND));
  for (const [x, y] of COVER_DUST) rows[y][x] = DUST;
  for (const { left, top } of COVER_STARS) drawSprite(rows, STAR, left, top, STAR_INK);
  drawSprite(rows, PLAYER, COVER_PLAYER.left, COVER_PLAYER.top, PLAYER_INK);
  for (const { text, left, top } of COVER_TITLE) {
    for (const [offset, colour] of [[1, SHADOW], [0, TITLE]]) {
      [...text].forEach((ch, i) => drawGlyph(rows, ch.charCodeAt(0), left + i * 8 + offset, top + offset, colour));
    }
  }
  return enlarge(rows, COVER.scale);
}

mkdirSync(ASSETS, { recursive: true });
writeIndexed(join(ASSETS, "bg.png"), fontSheet(), GREYS);
writeIndexed(join(ASSETS, "sprites.png"), spriteSheet(), GREYS);
writeIndexed(join(ASSETS, "cover.png"), cover(), COVER_COLOURS);
