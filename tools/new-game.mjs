#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Starts a new game as a copy of the NES template.

import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { shown } from "./lib/gates.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATE = resolve(HERE, "..", "template", "nes-nrom");
const DEFAULT_SHELF = resolve(HERE, "..", "..", "pocketcart-games", "games");
const PLACEHOLDER = "pocketcart-template";
const LEFT_BEHIND = new Set(["build", "out"]);
const RENAMED_IN = [join("tools", "build.mjs"), join("test", "gates.json"), "game.json"];

function fail(message) {
  console.error(`new-game: ${message}`);
  process.exit(2);
}

const args = process.argv.slice(2);
let slug = null;
let shelf = DEFAULT_SHELF;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--to") shelf = resolve(args[++i] ?? fail("--to needs a folder"));
  else if (slug) fail("give one game name");
  else slug = args[i];
}
if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
  fail("usage: new-game.mjs <name> [--to <folder>]  (name: lower-case letters, digits and dashes, e.g. star-walk)");
}
if (!existsSync(shelf)) fail(`${shown(shelf)} does not exist; clone pocketcart-games next to this repo or pass --to`);
const target = join(shelf, slug);
if (existsSync(target)) fail(`${shown(target)} already exists`);

cpSync(TEMPLATE, target, {
  recursive: true,
  filter: (from) => !from.slice(TEMPLATE.length).split(sep).some((part) => LEFT_BEHIND.has(part)),
});
for (const file of RENAMED_IN) {
  const path = join(target, file);
  writeFileSync(path, readFileSync(path, "utf8").replaceAll(PLACEHOLDER, slug));
}
console.log(`Created ${shown(target)}`);
console.log(`Next: write ${basename(target)}/IDEA.md, then follow docs/WORKFLOW.md.`);
console.log("Its game.json and assets/cover.png are still the template's; replace both before stage 8.");
