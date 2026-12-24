#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Makes a plain cover for a game from one of its own pcart-check screenshots.

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "./lib/args.mjs";
import { shown } from "./lib/gates.mjs";
import { COLOUR, COVER, COVER_RULE, MANIFEST, SHOT_RULE, shellColourOf } from "./lib/package.mjs";
import { PngError, pngInfo, readPixels, writeIndexed } from "./lib/png.mjs";
import { ModError } from "./lib/project.mjs";

const USAGE = `usage: make-cover.mjs <game folder> --shot <name> [--color <#RRGGBB>] [--force]
  --shot     a picture in test/out/, without .png, such as win-play
  --color    the background; without it, the shell colour in game.json
  --force    replace the cover the game already has`;
const DEFAULT_COLOUR = "#2B4C7E";
const SCALE = 2;
const FRAME = 8;
const EDGE = 3;

function fail(message, code = 1) {
  console.error(`make-cover: ${message}`);
  process.exit(code);
}

function shellColour(folder) {
  try {
    return shellColourOf(JSON.parse(readFileSync(join(folder, MANIFEST), "utf8"))) ?? DEFAULT_COLOUR;
  } catch {
    return DEFAULT_COLOUR;
  }
}

let args;
try {
  args = parseArgs(process.argv.slice(2), { values: ["--shot", "--color"], flags: ["--force"] });
} catch (e) {
  if (e instanceof ModError) fail(`${e.message}\n${USAGE}`, 2);
  throw e;
}
if (args._.length !== 1 || args.shot === undefined) fail(USAGE, 2);
if (!/^[a-z0-9-]+$/.test(args.shot))
  fail(`"${args.shot}" is not a picture name; write it without .png, like win-play`, 2);

const folder = resolve(args._[0]);
const colour = String(args.color ?? shellColour(folder)).toUpperCase();
if (!COLOUR.test(colour)) fail(`the colour ${colour} must look like #1A2B3C`, 2);
const source = join(folder, "test", "out", `${args.shot}.png`);
if (!existsSync(source)) fail(`${shown(source)} is missing; run pcart-check, or name another picture from test/out/`);
const target = join(folder, COVER);
if (existsSync(target) && !args.force) fail(`${shown(target)} already exists; add --force to replace it`);

let picture;
try {
  const bytes = readFileSync(source);
  const { width, height } = pngInfo(bytes);
  if (width !== SHOT_RULE.width || height !== SHOT_RULE.height) {
    fail(
      `${shown(source)} is ${width} by ${height}; a pcart-check picture is ${SHOT_RULE.width} by ${SHOT_RULE.height}`,
    );
  }
  picture = readPixels(bytes);
} catch (e) {
  if (e instanceof PngError) fail(`${shown(source)} ${e.message}`);
  throw e;
}

const shell = parseInt(colour.slice(1), 16);
const mix = (to, share) =>
  [16, 8, 0].reduce((sum, at) => {
    const from = (shell >> at) & 0xff;
    return sum | (Math.round(from + (to - from) * share) << at);
  }, 0);
const light = mix(255, 0.6);
const dark = mix(0, 0.7);
const wide = SHOT_RULE.width * SCALE;
const high = SHOT_RULE.height * SCALE;
const left = (COVER_RULE.width - wide) / 2;
const top = (COVER_RULE.height - high) / 2;

function pixel(x, y) {
  const outside = Math.max(left - x, x - (left + wide - 1), top - y, y - (top + high - 1));
  if (outside <= 0) return picture[Math.floor((y - top) / SCALE)][Math.floor((x - left) / SCALE)];
  if (outside > FRAME) return shell;
  return outside > FRAME - EDGE ? light : dark;
}

const indexes = new Map();
const rows = Array.from({ length: COVER_RULE.height }, (_, y) =>
  Array.from({ length: COVER_RULE.width }, (_, x) => {
    const rgb = pixel(x, y);
    if (!indexes.has(rgb)) indexes.set(rgb, indexes.size);
    return indexes.get(rgb);
  }),
);
if (indexes.size > 256) fail(`${shown(source)} has too many colours for an NES picture`);
mkdirSync(dirname(target), { recursive: true });
writeIndexed(
  target,
  rows,
  [...indexes.keys()].map((rgb) => [rgb >> 16, (rgb >> 8) & 0xff, rgb & 0xff]),
);
console.log(`Wrote ${shown(target)}, ${COVER_RULE.width} by ${COVER_RULE.height}, from ${shown(source)}.`);
console.log("It is a plain cover; a drawn one is better. Look at it before you release.");
