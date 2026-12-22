#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Checks a pocketcart-games clone before its main branch moves: PocketCart lists whatever main holds within minutes.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./lib/args.mjs";
import { shown } from "./lib/gates.mjs";
import { loadPackage, packageProblems, pictureFacts } from "./lib/package.mjs";
import { PngError } from "./lib/png.mjs";
import { ModError } from "./lib/project.mjs";
import {
  FACTS,
  LIST,
  ReleaseError,
  RomError,
  buildGame,
  changedBuildFiles,
  entryDifferences,
  gameEntry,
  isId,
  missingFiles,
  readList,
  releaseFile,
  reportProblems,
  romFacts,
} from "./lib/release.mjs";

const DEFAULT_REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "pocketcart-games");
const USAGE = `usage: verify-games.mjs [<pocketcart-games folder>] [--no-build] [--trust-build-files]
  --no-build             skip rebuilding each listed game (faster; not enough before a merge)
  --trust-build-files    rebuild games whose tools/ or cfg/ differ from the template, after a person has read them`;
const ANY_PICTURES = ["cover.png", "shot-1.png", "shot-2.png", "shot-3.png", "shot-4.png"];
const picturesOf =(pkg) => [pkg.cover, ...(pkg.screenshots ?? [])];

function releasedPictureProblems(release, pkg) {
  return picturesOf(pkg).flatMap((listed) => {
    const path = join(release, listed.file);
    if (!existsSync(path)) return [`release/${listed.file} is missing`];
    try {
      const facts = pictureFacts(readFileSync(path), listed.file);
      return ["size", "sha256", "width", "height"]
        .filter((key) => facts[key] !== listed[key])
        .map((key) => `${LIST} says ${key} ${listed[key]} for release/${listed.file}, the file has ${facts[key]}`);
    } catch (e) {
      if (!(e instanceof PngError)) throw e;
      return [`release/${listed.file} ${e.message}`];
    }
  });
}

/** Problems with the package of one listed game, and the package its folder gives, for the report's proof rules. */
function checkPackage(entry, folder) {
  if (!Object.hasOwn(entry, "package")) {
    return { problems: ["released before packages: add game.json and release again"], pkg: null };
  }
  const { manifest, pkg, problems } = loadPackage(folder);
  const found = [...problems];
  if (packageProblems(entry.package).length === 0) {
    found.push(...releasedPictureProblems(join(folder, "release"), entry.package));
    const names = pkg ? entryDifferences(entry, gameEntry(entry.id, manifest, entry, pkg)) : [];
    if (names.length) {
      found.push(`its entry is not what release-game would write now (${names.join(", ")}); release it again`);
    }
  }
  return { problems: found, pkg };
}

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
  const { problems: packageFaults, pkg } = checkPackage(entry, folder);
  for (const p of packageFaults) note(id, p);
  const romPath = join(repo, releaseFile(id));
  let released = null;
  if (!existsSync(romPath)) note(id, `${releaseFile(id)} is missing`);
  else {
    released = readFileSync(romPath);
    try {
      const facts = romFacts(released);
      for (const key of FACTS) if (entry[key] !== facts[key]) note(id, `${LIST} says ${key} ${entry[key]}, the released file has ${facts[key]}`);
      for (const p of reportProblems(folder, facts.sha256, pkg)) note(id, p);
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
  const pkg = list.games.find((g) => g?.id === dir.name)?.package;
  const readable = pkg !== undefined && packageProblems(pkg).length === 0;
  const pictures = readable ? picturesOf(pkg).map((p) => p.file) : pkg === undefined ? [] : ANY_PICTURES;
  const allowed = [`${dir.name}.nes`, ...pictures];
  for (const file of readdirSync(release, { withFileTypes: true })) {
    if (allowed.includes(file.name) && file.isFile()) continue;
    note(dir.name, `release/ may hold only ${allowed.join(", ")} as plain files, not ${file.name}`);
  }
}

if (problems.length) {
  console.log(`\n${problems.length} problem${problems.length === 1 ? "" : "s"}; do not merge until each is fixed:`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log(`\nAll checks pass${args["no-build"] ? ", without rebuilding" : ""}.`);
