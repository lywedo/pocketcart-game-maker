#!/usr/bin/env node
// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Builds the game with cc65. Run it with no argument to build, or with "clean" to remove build/.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pngToChr } from "./png2chr.mjs";
import { PngError } from "./pngio.mjs";
import { liveSection, liveSummary } from "./solid-pack.mjs";
import { bakeStacks, placeTiles, stackHeader, stackSource, stackSummary } from "./stack-bake.mjs";
import { StackError } from "./stack-shapes.mjs";

const GAME = "pocketcart-template";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = "build";
const TARGET = ["-t", "nes"];
const NOT_TILES = ["cover"];
const SPRITE_SHEET = "sprites";
// The two tile tables, in the order src/chr.s puts them in the ROM, four 1 KB banks each.
const TABLES = ["bg", SPRITE_SHEET];
const TABLE_BANKS = 4;
// Linked from a library, so a game that never calls one does not carry it.
const ON_DEMAND = ["stack"];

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
    .sort()
    .map((file) => file.slice(0, -ending.length));
}

async function buildStacks() {
  const stacks = await bakeStacks(ROOT);
  if (!stacks) return null;
  for (const line of stackSummary(stacks)) console.log(line);
  if (stacks.problems.length) fail(`the stacks are over budget:\n  ${stacks.problems.join("\n  ")}`);
  writeFileSync(join(ROOT, BUILD, "stacks.h"), stackHeader(stacks));
  writeFileSync(join(ROOT, BUILD, "stacks.s"), stackSource(stacks));
  return stacks;
}

const bankOf = (sheet) => (TABLES.includes(sheet) ? TABLES.indexOf(sheet) * TABLE_BANKS : undefined);

// No bank switching: sprite slot s always shows 1 KB page s - 2 of the sprite table, so a channel writes there.
function fixedChannel(channel) {
  const { name, kind, slot, sheets, pages, own } = channel;
  const sprite = kind === 0;
  if (own) {
    if (pages[0]) fail(`live channel ${name}: page goes with sheet; leave it out`);
    return { ...channel, sheets: [SPRITE_SHEET], pages: [slot - 2] };
  }
  if (sheets.some((sheet) => bankOf(sheet) === undefined)) return channel;
  if (sprite && (sheets[0] !== SPRITE_SHEET || pages.some((page) => page !== slot - 2))) {
    fail(`live channel ${name}: slot ${slot} always shows page ${slot - 2} of assets/${SPRITE_SHEET}.png here; leave out sheet and page`);
  }
  if (!sprite && (sheets.some((sheet) => sheet !== TABLES[0]) || pages.some((page) => page !== 0 && page !== 2))) {
    fail(`live channel ${name}: a background channel writes into assets/${TABLES[0]}.png, page 0 or 2`);
  }
  return channel;
}

function packSolids(live) {
  const tiles = Buffer.concat(TABLES.map((name) => readFileSync(join(ROOT, BUILD, `${name}.chr`))));
  return liveSection({ ...live, channels: live.channels.map(fixedChannel) }, bankOf, tiles);
}

async function build() {
  const sheets = named("assets", ".png").filter((name) => !NOT_TILES.includes(name));
  const assembly = named("src", ".s").map((name) => ({ name, folder: "src" }));
  const c = named("src", ".c");

  rmSync(join(ROOT, BUILD), { recursive: true, force: true });
  mkdirSync(join(ROOT, BUILD));
  const stacks = await buildStacks();
  if (stacks) assembly.push({ name: "stacks", folder: BUILD });
  const names = [...c, ...assembly.map(({ name }) => name)];
  const twice = names.find((name, i) => names.indexOf(name) !== i);
  if (twice) fail(`two sources would both become ${BUILD}/${twice}.o; rename one`);

  for (const name of sheets) {
    const tiles = pngToChr(join(ROOT, "assets", `${name}.png`));
    if (stacks && name === SPRITE_SHEET) placeTiles(stacks, tiles, `assets/${name}.png`);
    writeFileSync(join(ROOT, BUILD, `${name}.chr`), tiles);
  }
  const section = stacks?.live ? packSolids(stacks.live) : null;
  for (const name of c) {
    run("cc65", [...TARGET, "-Oirs", "-I", BUILD, "-o", `${BUILD}/${name}.c.s`, `src/${name}.c`]);
    run("ca65", [...TARGET, "-o", `${BUILD}/${name}.o`, `${BUILD}/${name}.c.s`]);
  }
  for (const { name, folder } of assembly) {
    run("ca65", [...TARGET, ...(section ? ["-D", "STK_LIVE"] : []), "--bin-include-dir", BUILD, "-o", `${BUILD}/${name}.o`, `${folder}/${name}.s`]);
  }
  const objects = (onDemand) => [...assembly.map(({ name }) => name), ...c].filter((name) => ON_DEMAND.includes(name) === onDemand).map((name) => `${BUILD}/${name}.o`);
  const libraries = ["nes.lib"];
  if (objects(true).length) {
    libraries.unshift(`${BUILD}/on-demand.lib`);
    run("ar65", ["r", libraries[0], ...objects(true)]);
  }
  const rom = `${BUILD}/${GAME}.nes`;
  run("ld65", ["-C", "cfg/nrom256.cfg", "-m", `${BUILD}/${GAME}.map`, "-Ln", `${BUILD}/${GAME}.lbl`, "-o", rom, ...objects(false), ...libraries]);

  if (section) {
    appendFileSync(join(ROOT, rom), section);
    for (const line of liveSummary(stacks.live, section.length)) console.log(line);
  }
  const bytes = readFileSync(join(ROOT, rom));
  console.log(`Built ${relative(process.cwd(), join(ROOT, rom))}: ${bytes.length} bytes, sha256 ${createHash("sha256").update(bytes).digest("hex")}`);
}

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "clean") {
  rmSync(join(ROOT, BUILD), { recursive: true, force: true });
} else if (args.length) {
  fail("usage: build.mjs [clean]");
} else {
  try {
    await build();
  } catch (e) {
    if (e instanceof PngError || e instanceof StackError) fail(e.message);
    throw e;
  }
}
