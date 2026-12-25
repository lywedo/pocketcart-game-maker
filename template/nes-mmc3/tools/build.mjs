#!/usr/bin/env node
// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Builds the game with cc65. "clean" removes build/; "example <name>" builds the one in examples/ instead of the game.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BANK_BYTES, pngToChr } from "./png2chr.mjs";
import { PngError } from "./pngio.mjs";
import { liveSection, liveSummary } from "./solid-pack.mjs";
import { bakeStacks, stackHeader, stackSheets, stackSource, stackSummary } from "./stack-bake.mjs";
import { StackError } from "./stack-shapes.mjs";

const GAME = "pocketcart-template";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXAMPLES = "examples";
// An example brings its own main and scene; these come from the game's src/.
const SHARED = ["chr", "far", "pcart", "runtime", "stack"];
// Linked from a library, so a game that never calls one does not carry it.
const ON_DEMAND = ["stack"];
const TARGET = ["-t", "nes"];
const CHR_STEP = 8192;
const CHR_MOST = 262144;
const SHEET_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function fail(message) {
  console.error(`build: ${message}`);
  process.exit(1);
}

function run(program, args) {
  const done = spawnSync(program, args, { cwd: ROOT, stdio: "inherit" });
  if (done.error?.code === "ENOENT") fail(`${program} was not found. Install cc65 2.19 and put its programs on your PATH.`);
  if (done.error) fail(`${program} could not start: ${done.error.message}`);
  if (done.status !== 0) fail(`${program} stopped with an error (see above)`);
}

// Sorted so the link order, and so the ROM, never depends on the file system.
function named(folder, ending) {
  return readdirSync(join(ROOT, folder))
    .filter((file) => file.endsWith(ending))
    .map((file) => file.slice(0, -ending.length))
    .sort();
}

const bankName = (sheet) => `CHR_${sheet.toUpperCase().replaceAll("-", "_")}`;

/** Joins the tile sheets and writes the names of their banks. */
function buildTiles(home, out, stacks) {
  const folder = join(home, "assets", "chr");
  const sheets = named(folder, ".png").map((name) => ({ name, bytes: null }));
  if (sheets.length === 0) fail(`${folder} has no tile sheets`);
  const baked = stacks ? stackSheets(stacks) : [];
  const taken = baked.find(({ name }) => sheets.some((sheet) => sheet.name === name));
  if (taken) fail(`${folder}/${taken.name}.png has the name of a baked stack; rename it`);
  const banks = [];
  const tiles = [];
  let bank = 0;
  for (const { name, bytes } of [...sheets, ...baked].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (!SHEET_NAME.test(name)) fail(`${folder}/${name}.png: a sheet's name uses lower-case letters, digits and dashes`);
    const sheet = bytes ?? pngToChr(join(ROOT, folder, `${name}.png`));
    if (name.startsWith("bg-stack-") && bank % 2) {
      fail(`the sheets before ${name} fill an odd number of banks, but it must start at an even one`);
    }
    banks.push([bankName(name), bank]);
    tiles.push(sheet);
    bank += sheet.length / BANK_BYTES;
  }
  const used = bank * BANK_BYTES;
  if (used > CHR_MOST) fail(`the tile sheets need ${used / 1024} KB; MMC3 takes at most ${CHR_MOST / 1024}`);
  // The board ignores the bank number's bits above the chip's size, so only a power of two maps every bank once.
  let size = CHR_STEP;
  while (size < used) size *= 2;
  banks.push(["CHR_8K_BANKS", size / CHR_STEP]);
  const all = Buffer.concat(tiles, size);
  writeFileSync(join(ROOT, out, "tiles.chr"), all);
  writeFileSync(join(ROOT, out, "chr.inc"), banks.map(([name, value]) => `${name} = ${value}\n`).join(""));
  const defines = banks.map(([name, value]) => `#define ${name} ${value}\n`).join("");
  writeFileSync(join(ROOT, out, "chr.h"), `#ifndef CHR_H\n#define CHR_H\n${defines}#endif\n`);
  console.log(`Tiles: ${used / 1024} KB used of ${size / 1024} KB`);
  return { tiles: all, bankOf: (sheet) => new Map(banks).get(bankName(sheet)) };
}

async function buildStacks(home, out) {
  const stacks = await bakeStacks(join(ROOT, home));
  if (!stacks) return null;
  for (const line of stackSummary(stacks)) console.log(line);
  if (stacks.problems.length) fail(`the stacks are over budget:\n  ${stacks.problems.join("\n  ")}`);
  writeFileSync(join(ROOT, out, "stacks.h"), stackHeader(stacks));
  writeFileSync(join(ROOT, out, "stacks.s"), stackSource(stacks));
  return stacks;
}

function sources(home, ending) {
  const own = named(join(home, "src"), ending);
  const lent = home ? named("src", ending).filter((name) => SHARED.includes(name) && !own.includes(name)) : [];
  const found = [...own.map((name) => ({ name, folder: join(home, "src") })), ...lent.map((name) => ({ name, folder: "src" }))];
  return found.sort((a, b) => (a.name < b.name ? -1 : 1));
}

async function build(home, game) {
  const out = join(home, "build");
  const assembly = sources(home, ".s");
  const c = sources(home, ".c");

  rmSync(join(ROOT, out), { recursive: true, force: true });
  mkdirSync(join(ROOT, out));
  const stacks = await buildStacks(home, out);
  if (stacks) assembly.push({ name: "stacks", folder: out });
  const names = [...c, ...assembly].map(({ name }) => name);
  const twice = names.find((name, i) => names.indexOf(name) !== i);
  if (twice) fail(`two sources would both become ${out}/${twice}.o; rename one`);
  const { tiles, bankOf } = buildTiles(home, out, stacks);
  const section = stacks?.live ? liveSection(stacks.live, bankOf, tiles) : null;
  for (const { name, folder } of c) {
    run("cc65", [...TARGET, "-Oirs", "-I", "src", "-I", out, "-o", `${out}/${name}.c.s`, `${folder}/${name}.c`]);
    run("ca65", [...TARGET, "-o", `${out}/${name}.o`, `${out}/${name}.c.s`]);
  }
  for (const { name, folder } of assembly) {
    run("ca65", [...TARGET, "-D", "STK_BANKED", ...(section ? ["-D", "STK_LIVE"] : []), "-I", out, "--bin-include-dir", out, "-o", `${out}/${name}.o`, `${folder}/${name}.s`]);
  }
  const objects = (onDemand) => [...assembly, ...c].filter(({ name }) => ON_DEMAND.includes(name) === onDemand).map(({ name }) => `${out}/${name}.o`);
  const libraries = ["nes.lib"];
  if (objects(true).length) {
    libraries.unshift(`${out}/on-demand.lib`);
    run("ar65", ["r", libraries[0], ...objects(true)]);
  }
  const rom = `${out}/${game}.nes`;
  const layout = ["-C", "cfg/mmc3.cfg", "-D", `__CHRSIZE__=${tiles.length}`];
  run("ld65", [...layout, "-m", `${out}/${game}.map`, "-Ln", `${out}/${game}.lbl`, "-o", rom, ...objects(false), ...libraries]);

  if (section) {
    appendFileSync(join(ROOT, rom), section);
    for (const line of liveSummary(stacks.live, section.length)) console.log(line);
  }
  const bytes = readFileSync(join(ROOT, rom));
  console.log(`Built ${relative(process.cwd(), join(ROOT, rom))}: ${bytes.length} bytes, sha256 ${createHash("sha256").update(bytes).digest("hex")}`);
}

const args = process.argv.slice(2);
const clean = args.length === 1 && args[0] === "clean";
const example = args.length === 2 && args[0] === "example" ? join(EXAMPLES, args[1]) : "";
if (args.length && !clean && !example) fail("usage: build.mjs [clean | example <name>]");
if (example && !existsSync(join(ROOT, example, "src"))) {
  fail(`there is no ${example} here; a game made from the template has no examples`);
}
if (clean) {
  rmSync(join(ROOT, "build"), { recursive: true, force: true });
} else {
  try {
    await build(example, example ? args[1] : GAME);
  } catch (e) {
    if (e instanceof PngError || e instanceof StackError) fail(e.message);
    throw e;
  }
}
