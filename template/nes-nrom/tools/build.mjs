#!/usr/bin/env node
// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Builds the game with cc65. Run it with no argument to build, or with "clean" to remove build/.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pngToChr } from "./png2chr.mjs";
import { PngError } from "./pngio.mjs";

const GAME = "pocketcart-template";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = "build";
const TARGET = ["-t", "nes"];
const NOT_TILES = ["cover"];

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

function build() {
  const sheets = named("assets", ".png").filter((name) => !NOT_TILES.includes(name));
  const assembly = named("src", ".s");
  const c = named("src", ".c");
  const twice = c.find((name) => assembly.includes(name));
  if (twice) fail(`src/${twice}.c and src/${twice}.s would both become ${BUILD}/${twice}.o; rename one`);

  rmSync(join(ROOT, BUILD), { recursive: true, force: true });
  mkdirSync(join(ROOT, BUILD));
  for (const name of sheets) {
    try {
      writeFileSync(join(ROOT, BUILD, `${name}.chr`), pngToChr(join(ROOT, "assets", `${name}.png`)));
    } catch (e) {
      if (e instanceof PngError) fail(e.message);
      throw e;
    }
  }
  for (const name of c) {
    run("cc65", [...TARGET, "-Oirs", "-o", `${BUILD}/${name}.c.s`, `src/${name}.c`]);
    run("ca65", [...TARGET, "-o", `${BUILD}/${name}.o`, `${BUILD}/${name}.c.s`]);
  }
  for (const name of assembly) {
    run("ca65", [...TARGET, "--bin-include-dir", BUILD, "-o", `${BUILD}/${name}.o`, `src/${name}.s`]);
  }
  const rom = `${BUILD}/${GAME}.nes`;
  const objects = [...assembly, ...c].map((name) => `${BUILD}/${name}.o`);
  run("ld65", ["-C", "cfg/nrom256.cfg", "-m", `${BUILD}/${GAME}.map`, "-Ln", `${BUILD}/${GAME}.lbl`, "-o", rom, ...objects, "nes.lib"]);

  const bytes = readFileSync(join(ROOT, rom));
  console.log(`Built ${relative(process.cwd(), join(ROOT, rom))}: ${bytes.length} bytes, sha256 ${createHash("sha256").update(bytes).digest("hex")}`);
}

const args = process.argv.slice(2);
if (args.length === 0) build();
else if (args.length === 1 && args[0] === "clean") rmSync(join(ROOT, BUILD), { recursive: true, force: true });
else fail("usage: build.mjs [clean]");
