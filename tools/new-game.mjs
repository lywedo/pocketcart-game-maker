#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Starts a new game as a copy of one of the NES templates.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { shown } from "./lib/gates.mjs";
import { PLACEHOLDER_AUTHOR, authorNameProblem, githubProblem } from "./lib/package.mjs";
import { DEFAULT_TEMPLATE, PLACEHOLDER, TEMPLATES, copyTemplate } from "./lib/template.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_SHELF = resolve(HERE, "..", "..", "pocketcart-games", "games");
const RENAMED_IN = [join("tools", "build.mjs"), join("test", "gates.json"), "game.json"];
const AUTHORS_LINE = `"authors": [{ "name": "${PLACEHOLDER_AUTHOR}" }]`;
const USAGE = `usage: new-game.mjs <name> [--author <name> [--github <user>]] [--template <template>] [--to <folder>]
  <name>        lower-case letters, digits and dashes, e.g. star-walk
  --author      who makes the game, in quotes if it has a space, e.g. "Mei Lin"
  --github      that person's GitHub user name; PocketCart links the credit to it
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
let author;
let github;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--to") shelf = resolve(args[++i] ?? fail("--to needs a folder"));
  else if (args[i] === "--template") template = args[++i] ?? fail(`--template needs a name: ${TEMPLATES.join(", ")}`);
  else if (args[i] === "--author") author = args[++i] ?? fail("--author needs a name");
  else if (args[i] === "--github") github = args[++i] ?? fail("--github needs a GitHub user name");
  else if (args[i].startsWith("--")) fail(`unknown option ${args[i]}\n${USAGE}`);
  else if (slug) fail("give one game name");
  else slug = args[i];
}
if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(USAGE);
const badAuthor = author === undefined ? null : authorNameProblem(author, "--author");
if (badAuthor) fail(badAuthor);
if (author !== undefined && author.trim().toLowerCase() === PLACEHOLDER_AUTHOR) {
  fail(`--author ${PLACEHOLDER_AUTHOR} is the template's placeholder; give the maker's own name`);
}
if (github !== undefined && author === undefined) fail("--github needs --author too");
if (github !== undefined && githubProblem(github)) fail(`--${githubProblem(github)}`);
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
if (author !== undefined) {
  const path = join(target, "game.json");
  const text = readFileSync(path, "utf8");
  const user = github === undefined ? "" : `, "github": ${JSON.stringify(github)}`;
  const line = `"authors": [{ "name": ${JSON.stringify(author)}${user} }]`;
  if (!text.includes(AUTHORS_LINE)) fail(`${shown(path)} has no ${AUTHORS_LINE} to put the author in`);
  writeFileSync(path, text.replace(AUTHORS_LINE, () => line));
}
console.log(`Created ${shown(target)} from ${template}`);
if (author === undefined) {
  console.log(`The author in its game.json is the placeholder "${PLACEHOLDER_AUTHOR}"; release-game refuses it.`);
  console.log("Ask whose name goes on the game and write it under authors.");
} else {
  console.log(`Its author is ${author}${github === undefined ? "" : ` (GitHub: ${github})`}.`);
}
console.log(`Next: write ${basename(target)}/IDEA.md, then follow docs/WORKFLOW.md.`);
console.log("The rest of its game.json, its shell look included, and assets/cover.png are the template's.");
console.log("Replace them before stage 8.");
