// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// A mod project: one folder holding the person's ROM, what was learned about it and the changes to make.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { crc32 } from "node:zlib";
import { GatesError, checkSteps } from "./gates.mjs";
import { RomError, readRom } from "./ines.mjs";

export const FORMAT = 1;
export const ORIGINAL = "original.nes";
const NAME = /^[a-z0-9-]+$/;

export class ModError extends Error {}

export const hex = (n, width = 2) => n.toString(16).toUpperCase().padStart(width, "0");
export const offsetText = (n) => `0x${hex(n, 6)}`;

/** A number written as 123, 0x7B or $7B. */
export function num(text, what = "number") {
  const s = String(text).trim();
  const m = /^(?:0x|\$)([0-9a-f]+)$/i.exec(s);
  if (m) return parseInt(m[1], 16);
  if (/^\d+$/.test(s)) return Number(s);
  throw new ModError(`${what}: "${text}" is not a number (write 123, 0x7B or $7B)`);
}

/** "0x10-0x1F" or "0x10" as [first, last]. */
export function range(text, what = "range") {
  const [a, b] = String(text).split("-");
  const first = num(a, what);
  const last = b === undefined ? first : num(b, what);
  if (last < first) throw new ModError(`${what}: "${text}" ends before it starts`);
  return [first, last];
}

/** "A9 05" as bytes; `??` is allowed only where `wild` is true and reads as null. */
export function hexBytes(text, what = "bytes", wild = false) {
  const parts = String(text).trim().split(/[\s,]+/).filter(Boolean);
  if (parts.length === 0) throw new ModError(`${what}: no bytes given`);
  return parts.map((p) => {
    if (wild && p === "??") return null;
    if (!/^[0-9a-f]{2}$/i.test(p)) throw new ModError(`${what}: "${p}" is not a byte; write two hex digits such as A9`);
    return parseInt(p, 16);
  });
}

export const hexText = (bytes) => Array.from(bytes, (b) => hex(b)).join(" ");

export function hashes(bytes) {
  const sum = (kind) => createHash(kind).update(bytes).digest("hex");
  return { size: bytes.length, crc32: hex(crc32(bytes), 8), sha1: sum("sha1"), sha256: sum("sha256") };
}

export function readJson(path) {
  if (!existsSync(path)) throw new ModError(`${path} is missing`);
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new ModError(`${path} is not valid JSON: ${e.message}`);
  }
}

export function openProject(folder) {
  const root = resolve(folder);
  if (!existsSync(join(root, "mod.json"))) throw new ModError(`${folder} is not a mod project: it has no mod.json. Start one with "pcart-mod.mjs new <rom file>"`);
  const meta = readJson(join(root, "mod.json"));
  if (meta.format !== FORMAT) throw new ModError(`${folder}/mod.json is format ${meta.format}; this tool reads format ${FORMAT}`);
  const romPath = join(root, ORIGINAL);
  if (!existsSync(romPath)) throw new ModError(`${romPath} is missing. The person must put their ROM back; this tool never fetches one`);
  const original = readFileSync(romPath);
  if (hashes(original).sha256 !== meta.rom.sha256) throw new ModError(`${romPath} is not the file this project was started from (its sha256 differs from mod.json)`);
  let rom;
  try {
    rom = readRom(original);
  } catch (e) {
    if (e instanceof RomError) throw new ModError(e.message);
    throw e;
  }
  const path = (...parts) => join(root, ...parts);
  const folderFor = (...parts) => {
    const dir = path(...parts);
    mkdirSync(dir, { recursive: true });
    return dir;
  };
  return { root, name: meta.name, meta, original, rom, path, folderFor };
}

export function listRuns(project) {
  const dir = project.path("runs");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -5))
    .sort();
}

/** A run's steps from power on. A run that names another in "after" starts with that run's steps, minus its shots. */
export function readRun(project, name, chain = []) {
  if (!NAME.test(name)) throw new ModError(`a run name uses lower-case letters, digits and dashes; "${name}" does not`);
  if (chain.includes(name)) throw new ModError(`runs ${[...chain, name].join(" -> ")} follow each other in a circle`);
  const file = project.path("runs", `${name}.json`);
  if (!existsSync(file)) throw new ModError(`there is no run named ${name} (${file} is missing)`);
  const run = readJson(file);
  try {
    checkSteps(name, run.steps);
  } catch (e) {
    if (e instanceof GatesError) throw new ModError(e.message);
    throw e;
  }
  const shots = run.steps.map((s) => s.shot).filter(Boolean);
  const twice = shots.find((s, i) => shots.indexOf(s) !== i);
  if (twice) throw new ModError(`run ${name} uses the shot name ${twice} twice`);
  const before = run.after ? readRun(project, run.after, [...chain, name]).steps.map(({ shot, ...step }) => step) : [];
  return { name, steps: [...before, ...run.steps], shots };
}

/** Where results for the original, the built mod (`patched`) or a trial build (`trial`) are kept. */
export function resultsOf({ patched, trial } = {}) {
  if (trial === undefined) return patched ? "out" : "analysis";
  if (!NAME.test(trial)) throw new ModError(`a trial name uses lower-case letters, digits and dashes; "${trial}" does not`);
  return join("out", "trials", trial);
}

/** The ROM a command works on: the person's original, the changed one that "build" wrote, or a trial build. */
export function pickRom(project, which = {}) {
  const base = resultsOf(which);
  if (base === "analysis") return { bytes: project.original, path: project.path(ORIGINAL), base };
  const path = project.path(base, `${project.name}.nes`);
  if (!existsSync(path)) throw new ModError(`${path} is missing; run "pcart-mod.mjs build${which.trial === undefined ? "" : ` --trial ${which.trial}`}" first`);
  return { bytes: readFileSync(path), path, base };
}
