#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Checks a pocketcart-games clone before its main branch moves: PocketCart lists whatever main holds within minutes.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/args.mjs";
import { shown } from "./lib/gates.mjs";
import { ModError } from "./lib/project.mjs";
import { LIST, ReleaseError, RomError, buildGame, changedBuildFiles, isId, missingFiles, readList, releaseFile, reportProblems, romFacts } from "./lib/release.mjs";

const DEFAULT_REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "pocketcart-games");
const USAGE = `usage: verify-games.mjs [<pocketcart-games folder>] [--no-build] [--trust-build-files]
  --no-build             skip rebuilding each listed game (faster; not enough before a merge)
  --trust-build-files    rebuild games whose tools/ or cfg/ differ from the template, after a person has read them`;
const FACTS = ["size", "sha256", "crc32", "mapper", "battery"];

let args;
try {
  args = parseArgs(process.argv.slice(2), { flags: ["--no-build", "--trust-build-files"] });
} catch (e) {
  if (e instanceof ModError) {
    console.error(`verify-games: ${e.message}\n${USAGE}`);
    process.exit(2);
  }
  throw e;
}
if (args._.length > 1) {
  console.error(USAGE);
  process.exit(2);
}
const repo = resolve(args._[0] ?? DEFAULT_REPO);
if (!existsSync(join(repo, "games"))) {
  console.error(`verify-games: ${shown(repo)} has no games/ folder; give the path of a pocketcart-games clone`);
  process.exit(2);
}

const problems = [];
const note = (who, text) => problems.push(`${who}: ${text}`);
const { list, problems: listProblems, missing } = readList(repo);
for (const p of listProblems) problems.push(p);
const listed = new Set((list?.games ?? []).filter((g) => isId(g?.id)).map((g) => g.id));
console.log(`${shown(join(repo, LIST))}: ${missing ? "absent, so no games are released" : `${listed.size} game${listed.size === 1 ? "" : "s"} listed`}`);

for (const entry of list?.games ?? []) {
  if (!isId(entry?.id)) continue;
  const id = entry.id;
  const folder = join(repo, "games", id);
  const before = problems.length;
  if (!existsSync(folder)) {
    note(id, `listed, but games/${id}/ does not exist`);
    continue;
  }
  for (const file of missingFiles(folder)) note(id, `${file} is missing`);
  const romPath = join(repo, releaseFile(id));
  let released = null;
  if (!existsSync(romPath)) note(id, `${releaseFile(id)} is missing`);
  else {
    released = readFileSync(romPath);
    try {
      const facts = romFacts(released);
      for (const key of FACTS) if (entry[key] !== facts[key]) note(id, `${LIST} says ${key} ${entry[key]}, the released file has ${facts[key]}`);
      for (const p of reportProblems(folder, facts.sha256)) note(id, p);
    } catch (e) {
      if (!(e instanceof RomError)) throw e;
      note(id, `${releaseFile(id)} is not an NES file PocketCart can read: ${e.message}`);
    }
  }
  const changed = changedBuildFiles(folder, id);
  if (args["no-build"]) {
    if (changed.length) console.log(`  ${id}: tools/ or cfg/ differ from the template: ${changed.join(", ")}`);
  } else if (changed.length && !args["trust-build-files"]) {
    note(id, `not rebuilt: these differ from the template and run on this machine during a build: ${changed.join(", ")}. Read them, then run again with --trust-build-files`);
  } else if (released) {
    try {
      const { bytes } = buildGame(folder);
      if (!bytes.equals(released)) note(id, "a clean build does not give the released bytes; the release must come from the committed source");
    } catch (e) {
      if (!(e instanceof ReleaseError)) throw e;
      note(id, e.message);
    }
  }
  console.log(`  ${problems.length === before ? "ok  " : "FAIL"} ${id}${entry.title ? ` (${entry.title})` : ""}`);
}

for (const dir of readdirSync(join(repo, "games"), { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  const release = join(repo, "games", dir.name, "release");
  if (!existsSync(release)) continue;
  if (!listed.has(dir.name)) {
    note(dir.name, `has a release/ folder but is not in ${LIST}`);
    continue;
  }
  for (const file of readdirSync(release)) {
    if (file !== `${dir.name}.nes` || !statSync(join(release, file)).isFile()) note(dir.name, `release/ may hold only ${dir.name}.nes, not ${file}`);
  }
}

if (problems.length) {
  console.log(`\n${problems.length} problem${problems.length === 1 ? "" : "s"}; do not merge until each is fixed:`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log(`\nAll checks pass${args["no-build"] ? ", without rebuilding" : ""}.`);
