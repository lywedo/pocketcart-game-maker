#!/usr/bin/env node
// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Draws a contact sheet of each stacked object: every view at 1x and 4x, as the console will show it.

import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PngError, writeIndexed } from "./pngio.mjs";
import { STACKS, bakeStacks, leanShift } from "./stack-bake.mjs";
import { FULL_TURN, drawSolid } from "./stack-draw.mjs";
import { StackError } from "./stack-shapes.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const USAGE = "usage: stack-preview.mjs [<name> ...] [--game <folder>] [--out <folder>] [--on <NES colour, such as 0f>]";
// Preview colours only; they match PocketCart's own palette, so a sheet looks like a test screenshot.
const NES_RGB = [
  [82, 82, 82], [0, 0, 180], [0, 0, 160], [61, 0, 177], [105, 0, 116], [91, 0, 0], [95, 0, 0], [64, 24, 0],
  [16, 47, 0], [8, 74, 8], [0, 103, 0], [0, 66, 18], [0, 40, 109], [0, 0, 0], [0, 0, 0], [0, 0, 0],
  [231, 213, 196], [0, 64, 255], [34, 14, 220], [107, 71, 255], [159, 0, 215], [215, 10, 104], [188, 25, 0],
  [177, 84, 0], [91, 106, 0], [3, 140, 0], [0, 171, 0], [0, 136, 44], [0, 114, 164], [0, 0, 0], [0, 0, 0],
  [0, 0, 0], [248, 248, 248], [60, 171, 255], [129, 121, 255], [197, 91, 255], [242, 72, 255], [255, 73, 223],
  [255, 109, 71], [247, 180, 0], [255, 224, 0], [117, 227, 0], [43, 244, 3], [46, 184, 120], [24, 226, 229],
  [120, 120, 120], [0, 0, 0], [0, 0, 0], [255, 255, 255], [190, 242, 255], [184, 184, 248], [216, 184, 248],
  [255, 182, 255], [255, 195, 255], [255, 209, 199], [255, 218, 154], [248, 237, 136], [221, 255, 131],
  [184, 248, 184], [172, 248, 245], [176, 255, 255], [248, 216, 248], [0, 0, 0], [0, 0, 0],
];
const PAPER = NES_RGB.length;
const PEN = PAPER + 1;
const COLOURS = [...NES_RGB, [44, 46, 58], [236, 236, 240]];
const LARGE = 4;
const PER_ROW = 8;
const GLYPH = 8;
const GAP = 8;
const LEANS = [-1, -0.5, 0, 0.5, 1];

function fail(message) {
  console.error(`stack-preview: ${message}`);
  process.exit(2);
}

function parseArgs(argv) {
  const out = { names: [], game: join(HERE, ".."), out: null, on: "0f" };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].slice(2);
    if (["--game", "--out", "--on"].includes(argv[i])) out[key] = argv[++i] ?? fail(`${argv[i - 1]} needs a value\n${USAGE}`);
    else if (argv[i].startsWith("--")) fail(`unknown option ${argv[i]}\n${USAGE}`);
    else out.names.push(argv[i]);
  }
  if (!/^[0-3]?[0-9a-f]$/i.test(out.on)) fail(`--on is a NES colour from 00 to 3f, not ${out.on}`);
  return out;
}

const GLYPHS = readFileSync(join(HERE, "font8x8_basic.h"), "utf8")
  .match(/\{\s*(?:0x[0-9A-Fa-f]{2},?\s*){8}\}/g)
  .map((glyph) => glyph.match(/0x[0-9A-Fa-f]{2}/g).map((value) => parseInt(value, 16)));

class Sheet {
  constructor(wide) {
    this.wide = wide;
    this.rows = [];
  }

  grow(high) {
    while (this.rows.length < high) this.rows.push(new Uint8Array(this.wide).fill(PAPER));
  }

  text(left, top, words) {
    this.grow(top + GLYPH + 2);
    [...words].forEach((letter, i) => {
      GLYPHS[letter.charCodeAt(0)].forEach((bits, y) => {
        for (let x = 0; x < GLYPH; x++) {
          if ((bits >> x) & 1 && left + i * GLYPH + x < this.wide) this.rows[top + y][left + i * GLYPH + x] = PEN;
        }
      });
    });
  }

  picture(left, top, rows, colours, scale) {
    this.grow(top + rows.length * scale + GAP);
    rows.forEach((row, y) => {
      for (let i = 0; i < row.length * scale * scale; i++) {
        const x = i % (row.length * scale);
        this.rows[top + y * scale + Math.floor(i / (row.length * scale))][left + x] = colours[row[Math.floor(x / scale)]];
      }
    });
  }
}

function frameOf(cells) {
  const left = Math.min(...cells.flat().map(({ x }) => x));
  const top = Math.min(...cells.flat().map(({ y }) => y));
  const wide = Math.max(...cells.flat().map(({ x }) => x)) + GLYPH - left;
  const high = Math.max(...cells.flat().map(({ y }) => y)) + GLYPH - top;
  return cells.map((parts) => {
    const rows = Array.from({ length: high }, () => new Uint8Array(wide));
    for (const { x, y, key } of parts.toReversed()) {
      [...key].forEach((colour, i) => colour !== "0" && (rows[y - top + (i >> 3)][x - left + (i & 7)] = Number(colour)));
    }
    return rows;
  });
}

const parts = (bands, lean) => bands.flatMap(({ top, sprites }, band) => sprites.map(({ x, key }) => ({ x: x + leanShift(lean, band), y: top, key })));

function drawSheet(title, facts, groups, on) {
  const widest = Math.max(...groups.flatMap(({ cells }) => cells.map(({ rows }) => rows[0].length)));
  const step = Math.max(widest * LARGE, 9 * GLYPH) + GAP;
  const across = Math.min(PER_ROW, Math.max(...groups.map(({ cells }) => cells.length)));
  const lines = [title.toUpperCase(), ...facts];
  const sheet = new Sheet(Math.max(GAP + across * step, 2 * GAP + GLYPH * Math.max(...lines.map((line) => line.length))));
  let top = GAP;
  for (const line of lines) {
    sheet.text(GAP, top, line);
    top += GLYPH + 4;
  }
  for (const { cells, colours } of groups) {
    const shades = [on, ...colours];
    for (let from = 0; from < cells.length; from += PER_ROW) {
      const row = cells.slice(from, from + PER_ROW);
      const high = row[0].rows.length;
      top += GAP;
      row.forEach(({ rows, label }, i) => {
        sheet.picture(GAP + i * step, top, rows, shades, 1);
        sheet.picture(GAP + i * step, top + high + GAP, rows, shades, LARGE);
        sheet.text(GAP + i * step, top + high + GAP + high * LARGE + 4, label);
      });
      top += high + GAP + high * LARGE + 4 + GLYPH;
    }
  }
  sheet.grow(top + GAP);
  return sheet.rows;
}

function spriteSheet(sprite, on) {
  const { bands, look, facts, most, lean, views } = sprite;
  const count = (list) => list.reduce((sum, band) => sum + band.sprites.length, 0);
  const turned = frameOf(bands.map((list) => parts(list, 0)));
  const groups = [{ colours: look.colours, cells: turned.map((rows, view) => ({ rows, label: `${view}: ${count(bands[view])}S` })) }];
  if (lean) {
    const leans = LEANS.map((part) => Math.round(part * lean));
    const leaning = frameOf(leans.map((by) => parts(bands[0], by)));
    groups.push({ colours: look.colours, cells: leaning.map((rows, i) => ({ rows, label: `LEAN ${leans[i]}` })) });
  }
  const text = [
    `${views} VIEWS, ${facts.tiles} OF ${most.tiles} TILES`,
    `${facts.sprites} OF ${most.sprites} SPRITES (S), ${facts.line} OF ${most.line} ON A LINE`,
  ];
  return drawSheet(sprite.name, text, groups, on);
}

function backSheet(set, on) {
  const groups = set.objects.map(({ name, boxes, look }) => ({
    colours: look.colours,
    cells: boxes.map(({ rows }, frame) => ({ rows, label: frame ? String(frame) : name.toUpperCase().slice(0, 9) })),
  }));
  return drawSheet(set.name, [`${set.frames} BANKS, ${set.tiles} OF ${set.most.tiles} TILES IN EACH, NO SPRITES`], groups, on);
}

// Close to what PocketCart draws, not the same pixels. The second inks take three more colours.
function liveSheet(model, on) {
  const { colours = [0x00, 0x10, 0x30], colours2 = colours, second = "", round = "" } = model;
  const inks = new Map(
    Object.entries(model.inks).map(([ink, tones]) => {
      const list = Array.isArray(tones) ? tones : [tones, tones, tones];
      const shift = second.includes(ink) ? 3 : 0;
      return [ink.charCodeAt(0), { tones: list.map((tone) => tone && tone + shift), round: round.includes(ink) }];
    }),
  );
  const look = { tilt: 0.5, rise: 1, light: "left", outline: 0, seams: true, shadows: true, hang: false, ...model, inks };
  const groups = (model.poses ?? [model.solid]).map((solid, pose) => {
    const pictures = Array.from({ length: PER_ROW }, (_, i) => drawSolid(solid, look, { turn: (i * FULL_TURN) / PER_ROW }));
    const left = Math.min(...pictures.map((p) => p.left));
    const top = Math.min(...pictures.map((p) => p.top));
    const wide = Math.max(1, ...pictures.map((p) => p.left + p.wide - left));
    const high = Math.max(1, ...pictures.map((p) => p.top + p.high - top));
    const cells = pictures.map((picture, i) => {
      const rows = Array.from({ length: high }, () => new Uint8Array(wide));
      picture.rows.forEach((row, y) => rows[picture.top - top + y].set(row, picture.left - left));
      return { rows, label: i ? String(i) : `POSE ${pose}` };
    });
    return { colours: [...colours, ...colours2], cells };
  });
  return drawSheet(model.name, ["LIVE: EIGHT TURNS OF EACH POSE"], groups, on);
}

const args = parseArgs(process.argv.slice(2));
const root = resolve(args.game);
const out = args.out ? resolve(args.out) : join(root, "build", "stacks");
try {
  const baked = await bakeStacks(root);
  if (!baked) fail(`${relative(process.cwd(), join(root, STACKS))} does not exist`);
  const { default: source } = await import(pathToFileURL(join(root, STACKS)));
  const made = [
    ...[...baked.sprites, ...baked.backs].map((one) => ({ name: one.name, file: one.name, draw: one.bands ? spriteSheet : backSheet, one })),
    ...(source.live?.models ?? []).map((one) => ({ name: one.name, file: `live-${one.name}`, draw: liveSheet, one })),
  ];
  const names = made.map(({ name }) => name);
  const wrong = args.names.find((name) => !names.includes(name));
  if (wrong) fail(`there is no stack named ${wrong}; there are ${names.join(", ")}`);
  mkdirSync(out, { recursive: true });
  for (const { name, file, draw, one } of made) {
    if (args.names.length && !args.names.includes(name)) continue;
    const path = join(out, `${file}.png`);
    writeIndexed(path, draw(one, parseInt(args.on, 16)), COLOURS);
    console.log(`Drew ${relative(process.cwd(), path)}`);
  }
  for (const problem of baked.problems) console.log(`Over budget: ${problem}`);
  process.exitCode = baked.problems.length ? 1 : 0;
} catch (e) {
  if (e instanceof StackError || e instanceof PngError) fail(e.message);
  throw e;
}
