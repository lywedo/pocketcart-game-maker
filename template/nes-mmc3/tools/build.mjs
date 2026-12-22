#!/usr/bin/env node
// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Builds the game with cc65. Run it with no argument to build, or with "clean" to remove build/.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BANK_BYTES, pngToChr } from "./png2chr.mjs";
import { PngError } from "./pngio.mjs";

const GAME = "pocketcart-template";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = "build";
const SHEETS = join("assets", "chr");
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

/** Joins the tile sheets, writes the names of their banks and returns the size of the tile area. */
function buildTiles() {
  const names = named(SHEETS, ".png");
  if (names.length === 0) fail(`${SHEETS} has no tile sheets`);
  const banks = [];
  const tiles = [];
  let bank = 0;
  for (const name of names) {
    if (!SHEET_NAME.test(name)) fail(`${SHEETS}/${name}.png: a sheet's name uses lower-case letters, digits and dashes`);
    let sheet;
    try {
      sheet = pngToChr(join(ROOT, SHEETS, `${name}.png`));
    } catch (e) {
      if (e instanceof PngError) fail(e.message);
      throw e;
    }
    banks.push([`CHR_${name.toUpperCase().replaceAll("-", "_")}`, bank]);
    tiles.push(sheet);
    bank += sheet.length / BANK_BYTES;
  }
  const used = bank * BANK_BYTES;
  if (used > CHR_MOST) fail(`the tile sheets need ${used / 1024} KB; MMC3 takes at most ${CHR_MOST / 1024}`);
  // The board ignores the bank number's bits above the chip's size, so only a power of two maps every bank once.
  let size = CHR_STEP;
  while (size < used) size *= 2;
  banks.push(["CHR_8K_BANKS", size / CHR_STEP]);
  writeFileSync(join(ROOT, BUILD, "tiles.chr"), Buffer.concat(tiles, size));
  writeFileSync(join(ROOT, BUILD, "chr.inc"), banks.map(([name, value]) => `${name} = ${value}\n`).join(""));
  const defines = banks.map(([name, value]) => `#define ${name} ${value}\n`).join("");
  writeFileSync(join(ROOT, BUILD, "chr.h"), `#ifndef CHR_H\n#define CHR_H\n${defines}#endif\n`);
  console.log(`Tiles: ${used / 1024} KB used of ${size / 1024} KB`);
  return size;
}

function build() {
  const assembly = named("src", ".s");
  const c = named("src", ".c");
  const twice = c.find((name) => assembly.includes(name));
  if (twice) fail(`src/${twice}.c and src/${twice}.s would both become ${BUILD}/${twice}.o; rename one`);

  rmSync(join(ROOT, BUILD), { recursive: true, force: true });
  mkdirSync(join(ROOT, BUILD));
  const chrSize = buildTiles();
  for (const name of c) {
    run("cc65", [...TARGET, "-Oirs", "-I", BUILD, "-o", `${BUILD}/${name}.c.s`, `src/${name}.c`]);
    run("ca65", [...TARGET, "-o", `${BUILD}/${name}.o`, `${BUILD}/${name}.c.s`]);
  }
  for (const name of assembly) {
    run("ca65", [...TARGET, "-I", BUILD, "--bin-include-dir", BUILD, "-o", `${BUILD}/${name}.o`, `src/${name}.s`]);
  }
  const rom = `${BUILD}/${GAME}.nes`;
  const objects = [...assembly, ...c].map((name) => `${BUILD}/${name}.o`);
  const layout = ["-C", "cfg/mmc3.cfg", "-D", `__CHRSIZE__=${chrSize}`];
  run("ld65", [...layout, "-m", `${BUILD}/${GAME}.map`, "-Ln", `${BUILD}/${GAME}.lbl`, "-o", rom, ...objects, "nes.lib"]);

  const bytes = readFileSync(join(ROOT, rom));
  console.log(`Built ${relative(process.cwd(), join(ROOT, rom))}: ${bytes.length} bytes, sha256 ${createHash("sha256").update(bytes).digest("hex")}`);
}

const args = process.argv.slice(2);
if (args.length === 0) build();
else if (args.length === 1 && args[0] === "clean") rmSync(join(ROOT, BUILD), { recursive: true, force: true });
else fail("usage: build.mjs [clean]");
