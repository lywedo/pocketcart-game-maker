#!/usr/bin/env node
// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Redraws the template's own art: the tile sheets, the packed scene and the cover. A real game brings its own.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { packScreen } from "./pack-screen.mjs";
import { writeIndexed } from "./pngio.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(HERE, "..", "assets");
const SHEETS = join(ASSETS, "chr");
const SCREENS = join(HERE, "..", "src", "screens.s");
const TILE = 8;
const SHEET = 128;
const BANK_LINES = 32;
const HALF_TABLE = 64;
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

const T_CLOUD = 0x01;
const T_DOT = 0x09;
const T_RAIL = 0x0a;
const T_HILL = 0x60;
const T_BLANK = 0x20;
const T_WATER = 0x80;
const T_GRASS = 0x80;
const T_TUFT = 0x82;
const CLOUD = { wide: 4, high: 2 };
const HILL = { wide: 8, high: 4 };
const WATER = { wide: 4, high: 2, frames: 4 };

const DOT = ["........", "........", "...3....", "..323...", "...3....", "........", "........", "........"];
const RAIL_LINES = [0, 3, 2, 2, 1, 1, 0, 0];
const TUFT = ["........", "........", ".....2..", ".2..2...", "..2.2.2.", "..222...", "........", "........"];
const GRASS = [
  ["3.2.3..2", "23232323", "22222222", "12122122", "11111111", "1.111.11", "..1...1.", "........"],
  ["..3.2.3.", "32322323", "22222222", "21221212", "11111111", "111.1111", ".1...1..", "........"],
];

const SCREEN = { columns: 32, rows: 30 };
const ROW = { clouds: 5, hills: 11, shore: 15, water: 16, bank: 21, ground: 22 };
const CLOUDS = [[1, 5], [11, 7], [20, 6], [27, 5], [37, 7], [45, 5], [54, 6]];
const DOTS = [[7, 5], [17, 9], [26, 8], [34, 6], [43, 9], [51, 7], [60, 8]];
const TUFTS = [[3, 23], [9, 24], [15, 23], [22, 24], [28, 23], [6, 28], [13, 29], [19, 28], [25, 29], [30, 28]];
const COLOUR_ROWS = [0, 0, 0, 0, 0, 3, 3, 3, 1, 1, 1, 2, 2, 2, 2, 2];

const COVER = { width: 120, height: 64, scale: 8 };
const SKY = 0;
const PLAYER_INK = 0;
const STAR_INK = 3;
const DUST = 7;
const SHADOW = 8;
const TITLE = 9;
const GROUND = 10;
const EDGE = 11;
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
  { text: "MMC3 TEMPLATE", left: 8, top: 25 },
];
const COVER_STARS = [
  { left: 26, top: 40 },
  { left: 56, top: 37 },
  { left: 86, top: 41 },
];
const COVER_PLAYER = { left: 41, top: 48 };
const COVER_DUST = [
  [9, 8], [22, 6], [37, 9], [51, 5], [68, 8], [83, 5], [97, 9], [110, 6],
  [11, 36], [14, 44], [107, 38], [109, 46], [47, 40], [74, 45], [18, 48], [101, 49],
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
    for (let x = 0; x < TILE; x++) {
      if ((bits >> x) & 1) rows[top + y][left + x] = colour;
    }
  });
}

function drawLines(rows, lines, left, top, ink = 0) {
  lines.forEach((line, y) => {
    [...line].forEach((ch, x) => {
      if (ch !== ".") rows[top + y][left + x] = Number(ch) + ink;
    });
  });
}

/** Where a tile of the half table that starts at `first` sits in a sheet. */
const place = (tile, first = 0) => [((tile - first) % 16) * TILE, ((tile - first) >> 4) * TILE];

/** Cuts a picture given as colour(x, y) into tiles that follow each other in the sheet. */
function drawBlock(rows, tile, size, colour, first = 0) {
  for (let y = 0; y < size.high * TILE; y++) {
    for (let x = 0; x < size.wide * TILE; x++) {
      const [left, top] = place(tile + (y >> 3) * size.wide + (x >> 3), first);
      rows[top + (y & 7)][left + (x & 7)] = colour(x, y);
    }
  }
}

function cloudColour(x, y) {
  const puffs = [[8, 9, 5], [15, 6, 5], [22, 8, 5]];
  const inside = puffs.some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r);
  if (y < 1 || y > 13) return 0;
  if (inside) return y < 8 ? 3 : 2;
  return y >= 11 && x > 2 && x < 29 ? 1 : 0;
}

function hillColour(x, y) {
  const top = 15 - Math.round(11 * Math.sin((2 * Math.PI * x) / (HILL.wide * TILE)));
  if (y < top) return 0;
  if (y === top) return 3;
  return y < top + 6 && (x + y) % 2 === 0 ? 2 : 1;
}

function waterColour(frame) {
  const width = WATER.wide * TILE;
  return (x, y) => {
    const shift = (frame * width) / WATER.frames;
    const crest = Math.round(2 * Math.sin((2 * Math.PI * (x + shift + (y >= TILE ? width / 2 : 0))) / width));
    const depth = (y % TILE) - 3 - crest;
    if (depth === 0) return 3;
    return depth === 1 || depth === 2 ? 2 : 1;
  };
}

function commonSheet() {
  const rows = blank(SHEET, HALF_TABLE);
  for (let code = FIRST_GLYPH; code <= LAST_GLYPH; code++) drawGlyph(rows, code, ...place(code), 3);
  drawBlock(rows, T_CLOUD, CLOUD, cloudColour);
  drawLines(rows, DOT, ...place(T_DOT));
  drawBlock(rows, T_RAIL, { wide: 1, high: 1 }, (x, y) => RAIL_LINES[y]);
  drawBlock(rows, T_HILL, HILL, hillColour);
  return rows;
}

function groundSheet() {
  const rows = blank(SHEET, HALF_TABLE);
  GRASS.forEach((lines, i) => drawLines(rows, lines, ...place(T_GRASS + i, T_GRASS)));
  drawLines(rows, TUFT, ...place(T_TUFT, T_GRASS));
  return rows;
}

function waterSheet() {
  return Array.from({ length: WATER.frames }, (_, frame) => {
    const rows = blank(SHEET, HALF_TABLE);
    drawBlock(rows, T_WATER, WATER, waterColour(frame), T_WATER);
    return rows;
  }).flat();
}

function spriteSheet() {
  const rows = blank(SHEET, BANK_LINES);
  for (const tile of [PLAYER, STAR]) drawLines(rows, SPRITES[tile], ...place(tile));
  return rows;
}

function scene() {
  const columns = 2 * SCREEN.columns;
  const tiles = Array.from({ length: SCREEN.rows }, () => new Array(columns).fill(T_BLANK));
  for (const [column, row] of CLOUDS) {
    for (let i = 0; i < CLOUD.wide * CLOUD.high; i++) {
      tiles[row + Math.floor(i / CLOUD.wide)][column + (i % CLOUD.wide)] = T_CLOUD + i;
    }
  }
  for (const [column, row] of DOTS) tiles[row][column] = T_DOT;
  for (let column = 0; column < columns; column++) {
    for (let y = 0; y < HILL.high; y++) tiles[ROW.hills + y][column] = T_HILL + y * HILL.wide + (column % HILL.wide);
    tiles[ROW.shore][column] = T_RAIL;
    for (let row = ROW.water; row < ROW.bank; row++) {
      tiles[row][column] = T_WATER + ((row - ROW.water) % WATER.high) * WATER.wide + (column % WATER.wide);
    }
    tiles[ROW.bank][column] = T_RAIL;
    tiles[ROW.ground][column] = T_GRASS + (column % 2);
  }
  for (const [column, row] of TUFTS) tiles[row][column] = T_TUFT;
  return tiles;
}

/** Each colour byte covers four rows of 16 pixel blocks as two pairs; here a pair of rows has one palette. */
function colourBytes() {
  return Array.from({ length: 64 }, (_, i) => {
    const row = (i >> 3) * 2;
    return COLOUR_ROWS[row] * 0x05 + COLOUR_ROWS[row + 1] * 0x50;
  });
}

function screenSource() {
  const tiles = scene();
  const half = (first) => packScreen([...tiles.flatMap((row) => row.slice(first, first + SCREEN.columns)), ...colourBytes()]);
  const data = (bytes) => {
    const lines = [];
    for (let at = 0; at < bytes.length; at += 16) {
      const line = bytes.slice(at, at + 16).map((byte) => `$${byte.toString(16).padStart(2, "0")}`);
      lines.push(`    .byte ${line.join(",")}`);
    }
    return lines.join("\n");
  };
  return `; Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
; Generated by tools/make-art.mjs.

.export _scene_left, _scene_right

.segment "FAR0"

_scene_left:
${data(half(0))}
_scene_right:
${data(half(SCREEN.columns))}
`;
}

function enlarge(rows, scale) {
  return rows.flatMap((row) => {
    const wide = Uint8Array.from({ length: row.length * scale }, (_, x) => row[Math.floor(x / scale)]);
    return Array.from({ length: scale }, () => wide);
  });
}

function cover() {
  const rows = blank(COVER.width, COVER.height);
  rows.forEach((row, y) => row.fill(y < GROUND_TOP ? SKY : y === GROUND_TOP ? EDGE : GROUND));
  for (const [x, y] of COVER_DUST) rows[y][x] = DUST;
  for (const { left, top } of COVER_STARS) drawLines(rows, SPRITES[STAR], left, top, STAR_INK);
  drawLines(rows, SPRITES[PLAYER], COVER_PLAYER.left, COVER_PLAYER.top, PLAYER_INK);
  for (const { text, left, top } of COVER_TITLE) {
    for (const [offset, colour] of [[1, SHADOW], [0, TITLE]]) {
      [...text].forEach((ch, i) => drawGlyph(rows, ch.charCodeAt(0), left + i * TILE + offset, top + offset, colour));
    }
  }
  return enlarge(rows, COVER.scale);
}

mkdirSync(SHEETS, { recursive: true });
writeIndexed(join(SHEETS, "bg-common.png"), commonSheet(), GREYS);
writeIndexed(join(SHEETS, "bg-ground.png"), groundSheet(), GREYS);
writeIndexed(join(SHEETS, "bg-water.png"), waterSheet(), GREYS);
writeIndexed(join(SHEETS, "spr-main.png"), spriteSheet(), GREYS);
writeIndexed(join(ASSETS, "cover.png"), cover(), COVER_COLOURS);
writeFileSync(SCREENS, screenSource());
