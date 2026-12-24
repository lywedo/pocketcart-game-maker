#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Prepares a game's release in its pocketcart-games clone: the ROM and pictures in release/, and its games.json entry.

import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "./lib/args.mjs";
import { shown } from "./lib/gates.mjs";
import { loadPackage } from "./lib/package.mjs";
import { ModError } from "./lib/project.mjs";
import {
  LIST,
  ReleaseError,
  RomError,
  buildGame,
  entryProblems,
  gameEntry,
  listSizeProblems,
  listText,
  missingFiles,
  placeGame,
  readList,
  releaseFile,
  reportProblems,
  romFacts,
} from "./lib/release.mjs";

const USAGE = `usage: release-game.mjs <game folder>
  The title, author and everything else PocketCart shows come from the game's game.json; see docs/PACKAGE.md.`;
const MOVED = {
  "--title": '"title", under "en"',
  "--title-zh": '"title", under "zh"',
  "--author": '"authors"',
  "--year": '"year"',
  "--color": '"shell", under "color"',
};

function fail(message, code = 1) {
  console.error(`release-game: ${message}`);
  process.exit(code);
}

const argv = process.argv.slice(2);
const moved = argv.map((arg) => arg.split("=")[0]).filter((flag) => Object.hasOwn(MOVED, flag));
if (moved.length) {
  const lines = moved.map((flag) => `${flag} is no longer an option: write the value in game.json as ${MOVED[flag]}`);
  fail(`${lines.join("\n  ")}\n${USAGE}`, 2);
}
let args;
try {
  args = parseArgs(argv);
} catch (e) {
  if (e instanceof ModError) fail(`${e.message}\n${USAGE}`, 2);
  throw e;
}
if (args._.length !== 1) fail(USAGE, 2);

try {
  const { id, folder, repo } = placeGame(args._[0]);
  const missing = missingFiles(folder);
  const { manifest, pkg, pictures, problems } = loadPackage(folder);
  const unready = [...(missing.length ? [`missing: ${missing.join(", ")}`] : []), ...problems];
  if (unready.length) fail(`${shown(folder)} is not ready for release:\n  ${unready.join("\n  ")}`);

  const { list, problems: listProblems } = readList(repo);
  if (!list || listProblems.length) fail(`fix ${LIST} first:\n  ${listProblems.join("\n  ")}`);

  console.log(`Building ${id}...`);
  const { rom, bytes } = buildGame(folder);
  const facts = romFacts(bytes);
  console.log(`Built ${rom}: ${facts.size} bytes, sha256 ${facts.sha256}`);
  const unproven = reportProblems(folder, facts.sha256, pkg);
  if (unproven.length) fail(`the game is not cleared for release:\n  ${unproven.join("\n  ")}`);

  const old = list.games.find((g) => g.id === id);
  const entry = gameEntry(id, manifest, facts, pkg);
  const games = old ? list.games.map((g) => (g.id === id ? entry : g)) : [...list.games, entry];
  const text = listText({ format: list.format, games });
  const wrong = [...entryProblems(entry), ...listSizeProblems(Buffer.byteLength(text))];
  if (wrong.length) fail(`the entry for ${id} would not be read by PocketCart:\n  ${wrong.join("\n  ")}`);

  const target = join(repo, releaseFile(id));
  const release = dirname(target);
  mkdirSync(release, { recursive: true });
  for (const file of readdirSync(release)) if (/^shot-\d+\.png$/.test(file)) rmSync(join(release, file));
  writeFileSync(target, bytes);
  for (const picture of pictures) writeFileSync(join(release, picture.file), picture.bytes);
  writeFileSync(join(repo, LIST), text);

  const added = [`${id}.nes`, ...pictures.map((p) => p.file)].join(", ");
  console.log(`${old ? "Updated" : "Added"} ${id} ${pkg.version} in ${shown(join(repo, LIST))}.`);
  console.log(`Wrote ${added} in ${shown(release)}.`);
  if (old?.sha256 === facts.sha256) console.log("The ROM is the same as the one already listed.");
  console.log("Next:");
  console.log(`  1. ./pcart node tools/verify-games.mjs ${shown(repo)}`);
  console.log(`  2. Commit ${LIST} and games/${id}/ together, on a person's word (stage 8).`);
  console.log(
    "  3. Once that commit is on main, PocketCart lists the game within a few minutes; no site deploy is needed.",
  );
} catch (e) {
  if (e instanceof ReleaseError || e instanceof RomError) fail(e.message);
  throw e;
}
