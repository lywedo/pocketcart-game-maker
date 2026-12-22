#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Starts a new game as a copy of one of the NES templates.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { shown } from "./lib/gates.mjs";
import { DEFAULT_TEMPLATE, PLACEHOLDER, TEMPLATES, copyTemplate } from "./lib/template.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_SHELF = resolve(HERE, "..", "..", "pocketcart-games", "games");
const RENAMED_IN = [join("tools", "build.mjs"), join("test", "gates.json"), "game.json"];
const USAGE = `usage: new-game.mjs <name> [--template <template>] [--to <folder>]
  <name>        lower-case letters, digits and dashes, e.g. star-walk
  --template    ${TEMPLATES.join(" or ")}; without it, ${DEFAULT_TEMPLATE}
  --to          the folder to make the game in; without it, games/ in the pocketcart-games clone next to this repo`;

function fail(message) {
  console.error(`new-game: ${message}`);
  process.exit(2);
}

const args = process.argv.slice(2);
let slug = null;
let shelf = DEFAULT_SHELF;
let template = DEFAULT_TEMPLATE;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--to") shelf = resolve(args[++i] ?? fail("--to needs a folder"));
  else if (args[i] === "--template") template = args[++i] ?? fail(`--template needs a name: ${TEMPLATES.join(", ")}`);
  else if (slug) fail("give one game name");
  else slug = args[i];
}
if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(USAGE);
if (!TEMPLATES.includes(template)) {
  fail(`there is no template named ${template}; the templates are ${TEMPLATES.join(", ")}`);
}
if (!existsSync(shelf)) fail(`${shown(shelf)} does not exist; clone pocketcart-games next to this repo or pass --to`);
const target = join(shelf, slug);
if (existsSync(target)) fail(`${shown(target)} already exists`);

copyTemplate(template, target);
for (const file of RENAMED_IN) {
  const path = join(target, file);
  writeFileSync(path, readFileSync(path, "utf8").replaceAll(PLACEHOLDER, slug));
}
console.log(`Created ${shown(target)} from ${template}`);
console.log(`Next: write ${basename(target)}/IDEA.md, then follow docs/WORKFLOW.md.`);
console.log("Its game.json and assets/cover.png are still the template's; replace both before stage 8.");
