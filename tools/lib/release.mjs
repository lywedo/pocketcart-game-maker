// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { GatesError, readGates } from "./gates.mjs";
import { RomError, readRom } from "./ines.mjs";
import {
  COLOUR,
  NAME,
  SHA256,
  YEAR,
  creditOf,
  packageProblems,
  proofProblems,
  shellColourOf,
  textProblem,
} from "./package.mjs";
import { hashes } from "./project.mjs";
import { checkTail } from "./solids.mjs";
import { PLACEHOLDER, templateFolder, templateOf } from "./template.mjs";

export const LIST = "games.json";
export const LIST_FORMAT = 1;
export const MAX_GAMES = 200;
export const MAX_ROM_BYTES = 1024 * 1024 + 16;
export const NEEDED = [
  ["README.md"],
  ["LICENSE"],
  ["PROVENANCE.md", "assets/PROVENANCE.md"],
  ["PLAYTEST.md"],
  ["test/gates.json"],
  ["test/out/report.json"],
  ["tools/build.mjs"],
];
// These run on the machine that builds the game, so a change to them is read by a person first.
export const RUN_ON_BUILD = ["tools", "cfg"];
const RUN_FROM_ART = "art/stacks.mjs";
export const FACTS = ["size", "sha256", "crc32", "mapper", "battery"];
const MAX_LIST_BYTES = 2 * 1024 * 1024;
const CRC32 = /^[0-9A-F]{8}$/;
const FIELDS = ["id", "title", "titleZh", "author", "year", "file", ...FACTS, "shellColor", "package"];

export class ReleaseError extends Error {}

export const isId = (id) => typeof id === "string" && id.length <= 40 && NAME.test(id);
export const releaseFile = (id) => `games/${id}/release/${id}.nes`;

export function gameEntry(id, manifest, facts, pkg) {
  const shellColor = shellColourOf(manifest);
  return {
    id,
    title: manifest.title.en,
    titleZh: manifest.title.zh,
    author: creditOf(manifest),
    ...(manifest.year === undefined ? {} : { year: manifest.year }),
    file: releaseFile(id),
    ...Object.fromEntries(FACTS.map((key) => [key, facts[key]])),
    ...(shellColor === undefined ? {} : { shellColor }),
    package: pkg,
  };
}

/** Names the parts of an entry that release-game would write differently; a changed key order counts. */
export function entryDifferences(entry, expected) {
  const differing = (a, b) => {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    return keys.filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
  };
  const names = differing(entry, expected).flatMap((key) => {
    if (key !== "package") return [key];
    const inside = differing(entry.package, expected.package).map((part) => `package.${part}`);
    return inside.length ? inside : ["the order of package"];
  });
  if (names.length === 0 && JSON.stringify(entry) !== JSON.stringify(expected)) return ["the order of its fields"];
  return names;
}

/** What is wrong with one games.json entry, by the rules PocketCart reads it with, plus a fixed field order. */
export function entryProblems(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return ["is not an object"];
  const out = [];
  if (!isId(entry.id)) return ["id must be lower-case letters, digits and dashes, at most 40"];
  for (const key of Object.keys(entry)) if (!FIELDS.includes(key)) out.push(`has a field PocketCart does not read: ${key}`);
  const order = Object.keys(entry).filter((k) => FIELDS.includes(k));
  if (order.join() !== FIELDS.filter((k) => k in entry).join()) out.push(`fields must come in this order: ${FIELDS.join(", ")}`);
  for (const [key, what] of [["title", "title"], ["author", "author"]]) {
    const problem = textProblem(entry[key], what);
    if (problem) out.push(problem);
  }
  if ("titleZh" in entry) {
    const problem = textProblem(entry.titleZh, "titleZh");
    if (problem) out.push(problem);
  }
  if ("year" in entry && !(typeof entry.year === "string" && YEAR.test(entry.year))) out.push('year must be four digits in quotes, like "2026"');
  if (entry.file !== releaseFile(entry.id)) out.push(`file must be ${releaseFile(entry.id)}`);
  if (!Number.isInteger(entry.size) || entry.size < 16 || entry.size > MAX_ROM_BYTES) out.push(`size must be a whole number from 16 to ${MAX_ROM_BYTES}`);
  if (typeof entry.sha256 !== "string" || !SHA256.test(entry.sha256)) out.push("sha256 must be 64 lower-case hex digits");
  if (typeof entry.crc32 !== "string" || !CRC32.test(entry.crc32)) out.push("crc32 must be 8 upper-case hex digits");
  if (!Number.isInteger(entry.mapper) || entry.mapper < 0 || entry.mapper > 255) out.push("mapper must be a whole number from 0 to 255");
  if (typeof entry.battery !== "boolean") out.push("battery must be true or false");
  if ("shellColor" in entry && !(typeof entry.shellColor === "string" && COLOUR.test(entry.shellColor))) out.push("shellColor must look like #1A2B3C");
  if ("package" in entry) out.push(...packageProblems(entry.package));
  return out;
}

/** Reads games.json; a repo without one has no released games. Problems are named per entry. */
export function readList(repo) {
  const path = join(repo, LIST);
  if (!existsSync(path)) return { list: { format: LIST_FORMAT, games: [] }, problems: [], missing: true };
  let list;
  try {
    list = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    return { list: null, problems: [`${LIST} is not valid JSON: ${e.message}`] };
  }
  if (!list || typeof list !== "object" || Array.isArray(list)) return { list: null, problems: [`${LIST} must hold an object`] };
  const problems = [];
  if (list.format !== LIST_FORMAT) problems.push(`${LIST} must say "format": ${LIST_FORMAT}`);
  if (!Array.isArray(list.games)) return { list: null, problems: [...problems, `${LIST} needs a "games" list`] };
  for (const key of Object.keys(list)) if (key !== "format" && key !== "games") problems.push(`${LIST} has a field PocketCart does not read: ${key}`);
  if (list.games.length > MAX_GAMES) problems.push(`${LIST} lists ${list.games.length} games; PocketCart reads at most ${MAX_GAMES}`);
  const seen = new Set();
  list.games.forEach((entry, i) => {
    const name = isId(entry?.id) ? entry.id : `entry ${i + 1}`;
    if (isId(entry?.id) && seen.has(entry.id)) problems.push(`${name}: listed twice`);
    if (isId(entry?.id)) seen.add(entry.id);
    for (const p of entryProblems(entry)) problems.push(`${name}: ${p}`);
  });
  problems.push(...listSizeProblems(statSync(path).size));
  return { list, problems };
}

export const listText = (list) => `${JSON.stringify(list, null, 2)}\n`;

export const listSizeProblems = (bytes) =>
  bytes > MAX_LIST_BYTES ? [`${LIST} is ${bytes} bytes; PocketCart reads at most ${MAX_LIST_BYTES}`] : [];

/** The facts games.json records about a ROM, read from its bytes. */
export function romFacts(bytes) {
  if (bytes.length > MAX_ROM_BYTES) throw new RomError(`it is ${bytes.length} bytes; PocketCart takes a published game of up to ${MAX_ROM_BYTES}`);
  const rom = readRom(bytes);
  checkTail(bytes, rom);
  const { size, sha256, crc32 } = hashes(bytes);
  return { size, sha256, crc32, mapper: rom.mapper, battery: rom.battery };
}

/** A game folder sits at <games repo>/games/<id>; anything else is refused. */
export function placeGame(folder) {
  const path = resolve(folder);
  const id = basename(path);
  if (!isId(id)) throw new ReleaseError(`${id} is not a game name: use lower-case letters, digits and dashes`);
  if (basename(dirname(path)) !== "games") throw new ReleaseError(`${path} must sit in the games/ folder of a pocketcart-games clone`);
  return { id, folder: path, repo: dirname(dirname(path)) };
}

export function missingFiles(folder) {
  const there = (file) => existsSync(join(folder, file)) && statSync(join(folder, file)).isFile();
  return NEEDED.filter((choices) => !choices.some(there)).map((choices) => choices.join(" or "));
}

/** Builds the game with its own build script and returns the ROM's path inside the folder and its bytes. */
export function buildGame(folder) {
  let gates;
  try {
    gates = readGates(folder);
  } catch (e) {
    if (e instanceof GatesError) throw new ReleaseError(e.message);
    throw e;
  }
  const done = spawnSync(process.execPath, [join(folder, "tools", "build.mjs")], { cwd: folder, encoding: "utf8" });
  if (done.status !== 0) throw new ReleaseError(`the build failed:\n${`${done.stdout}${done.stderr}`.trim()}`);
  const path = join(folder, gates.rom);
  if (!existsSync(path)) throw new ReleaseError(`the build finished but ${gates.rom} is missing`);
  return { rom: gates.rom, bytes: readFileSync(path) };
}

/** What stops test/out/report.json from proving this exact ROM passed every gate and does what its package claims. */
export function reportProblems(folder, sha256, pkg = null) {
  const path = join(folder, "test", "out", "report.json");
  if (!existsSync(path)) return ["test/out/report.json is missing: run pcart-check"];
  let report;
  try {
    report = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    return [`test/out/report.json is not valid JSON: ${e.message}`];
  }
  const out = [];
  if (report.tool !== "pcart-check") out.push("test/out/report.json was not written by pcart-check");
  if (report.passed !== true) out.push("test/out/report.json does not record a full pass");
  if (report.rom?.sha256 !== sha256) out.push(`test/out/report.json tested a different ROM (sha256 ${report.rom?.sha256 ?? "missing"}): run pcart-check again`);
  if (!Array.isArray(report.gates) || report.gates.length === 0 || report.gates.some((g) => !g.ok)) out.push("test/out/report.json lists a gate that did not pass");
  if (pkg) out.push(...proofProblems(report, pkg));
  return out;
}

function filesUnder(root, sub = "") {
  const here = join(root, sub);
  if (!existsSync(here)) return [];
  return readdirSync(here, { withFileTypes: true }).flatMap((d) => {
    const rel = sub ? `${sub}/${d.name}` : d.name;
    return d.isDirectory() ? filesUnder(root, rel) : [rel];
  });
}

/** Files in tools/ and cfg/ that differ from the game's template, its name put in, and the stacks script it adds. */
export function changedBuildFiles(folder, id) {
  const template = templateFolder(templateOf(folder));
  const out = existsSync(join(folder, RUN_FROM_ART)) ? [RUN_FROM_ART] : [];
  for (const dir of RUN_ON_BUILD) {
    const theirs = new Set(filesUnder(join(folder, dir)));
    const ours = new Set(filesUnder(join(template, dir)));
    for (const file of new Set([...theirs, ...ours])) {
      const rel = `${dir}/${file}`;
      if (!theirs.has(file) || !ours.has(file)) {
        out.push(rel);
        continue;
      }
      const a = readFileSync(join(folder, rel));
      const b = Buffer.from(readFileSync(join(template, rel), "latin1").replaceAll(PLACEHOLDER, id), "latin1");
      if (!a.equals(b)) out.push(rel);
    }
  }
  return out.sort();
}

export { RomError };
