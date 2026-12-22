#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Prepares a game's release in its pocketcart-games clone: the ROM in release/ and its entry in games.json.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "./lib/args.mjs";
import { shown } from "./lib/gates.mjs";
import { ModError } from "./lib/project.mjs";
import {
  LIST,
  ReleaseError,
  RomError,
  buildGame,
  entryProblems,
  listText,
  missingFiles,
  placeGame,
  readList,
  releaseFile,
  reportProblems,
  romFacts,
} from "./lib/release.mjs";

const USAGE = `usage: release-game.mjs <game folder> [--title <name>] [--title-zh <name>] [--author <name>] [--year <yyyy>] [--color <#RRGGBB>]
  A first release needs --title and --author. Later releases keep the listed details unless you give new ones.`;

function fail(message, code = 1) {
  console.error(`release-game: ${message}`);
  process.exit(code);
}

let args;
try {
  args = parseArgs(process.argv.slice(2), { values: ["--title", "--title-zh", "--author", "--year", "--color"] });
} catch (e) {
  if (e instanceof ModError) fail(`${e.message}\n${USAGE}`, 2);
  throw e;
}
if (args._.length !== 1) fail(USAGE, 2);

try {
  const { id, folder, repo } = placeGame(args._[0]);
  const missing = missingFiles(folder);
  if (missing.length) fail(`${shown(folder)} is not ready for release; missing: ${missing.join(", ")}`);

  const { list, problems: listProblems } = readList(repo);
  if (!list || listProblems.length) fail(`fix ${LIST} first:\n  ${listProblems.join("\n  ")}`);

  console.log(`Building ${id}...`);
  const { rom, bytes } = buildGame(folder);
  const facts = romFacts(bytes);
  console.log(`Built ${rom}: ${facts.size} bytes, sha256 ${facts.sha256}`);
  const unproven = reportProblems(folder, facts.sha256);
  if (unproven.length) fail(`the ROM is not cleared for release:\n  ${unproven.join("\n  ")}`);

  const old = list.games.find((g) => g.id === id);
  const pick = (flag, key) => (args[flag] !== undefined ? args[flag] : old?.[key]);
  const colour = pick("color", "shellColor");
  const entry = {
    id,
    title: pick("title", "title"),
    ...(pick("title-zh", "titleZh") !== undefined ? { titleZh: pick("title-zh", "titleZh") } : {}),
    author: pick("author", "author"),
    ...(pick("year", "year") !== undefined ? { year: pick("year", "year") } : {}),
    file: releaseFile(id),
    ...facts,
    ...(colour !== undefined ? { shellColor: colour.toUpperCase() } : {}),
  };
  if (!old && (entry.title === undefined || entry.author === undefined)) fail(`${id} is not in ${LIST} yet, so give --title and --author\n${USAGE}`, 2);
  const wrong = entryProblems(entry);
  if (wrong.length) fail(`the entry for ${id} would not be read by PocketCart:\n  ${wrong.join("\n  ")}`);

  const target = join(repo, releaseFile(id));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  const games = old ? list.games.map((g) => (g.id === id ? entry : g)) : [...list.games, entry];
  writeFileSync(join(repo, LIST), listText({ format: list.format, games }));

  console.log(`${old ? "Updated" : "Added"} ${id} in ${shown(join(repo, LIST))} and wrote ${shown(target)}.`);
  if (old?.sha256 === facts.sha256) console.log("The ROM is the same as the one already listed.");
  console.log("Next:");
  console.log(`  1. ./pcart node tools/verify-games.mjs ${shown(repo)}`);
  console.log(`  2. Commit ${LIST}, ${releaseFile(id)} and test/out/ together, on a person's word (stage 8).`);
  console.log("  3. Once that commit is on main, PocketCart lists the game within a few minutes; no site deploy is needed.");
} catch (e) {
  if (e instanceof ReleaseError || e instanceof RomError) fail(e.message);
  throw e;
}
