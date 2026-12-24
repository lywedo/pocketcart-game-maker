// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

export const INTERFACE = 1;

// Relative paths mean the same inside the container and on the machine that runs it.
export function shown(path) {
  return relative(process.cwd(), path) || ".";
}
export const PAD = ["up", "down", "left", "right", "a", "b", "select", "start"];
const NAME = /^[a-z0-9-]+$/;
const CODE = /^[1-9]\d{0,2}$/;
const LAST_CODE = 127;
const SCREEN = { wide: 256, high: 240 };
const MOST_WATCHED = 600;

export class GatesError extends Error {}

export function readGates(folder) {
  const path = join(folder, "test", "gates.json");
  if (!existsSync(path)) throw new GatesError(`${path} is missing`);
  let gates;
  try {
    gates = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new GatesError(`${path} is not valid JSON: ${e.message}`);
  }
  if (gates.interface !== INTERFACE) throw new GatesError(`${path} asks for test interface ${gates.interface}; this tool speaks ${INTERFACE}`);
  if (typeof gates.rom !== "string") throw new GatesError(`${path} needs "rom", the ROM's path inside the game folder`);
  if (!Array.isArray(gates.runs) || gates.runs.length === 0) throw new GatesError(`${path} needs at least one run`);
  const names = new Set();
  for (const run of gates.runs) {
    if (typeof run.name !== "string" || !NAME.test(run.name)) throw new GatesError("every run needs a name of lower-case letters, digits and dashes");
    if (names.has(run.name)) throw new GatesError(`two runs are named ${run.name}`);
    names.add(run.name);
    checkSteps(run.name, run.steps);
    checkCheatIds(run.name, run.cheats);
    checkCounts(run.name, "haptics", "haptic cue", run.expect?.haptics);
    checkCounts(run.name, "fx", "panel effect", run.expect?.fx);
  }
  return gates;
}

function checkCheatIds(name, ids) {
  if (ids === undefined) return;
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string" || !NAME.test(id))) {
    throw new GatesError(`run ${name}: "cheats" is a list of cheat ids from game.json`);
  }
  if (new Set(ids).size !== ids.length) throw new GatesError(`run ${name} lists a cheat twice`);
}

function checkCounts(name, key, what, counts) {
  if (counts === undefined) return;
  if (counts === null || typeof counts !== "object" || Array.isArray(counts)) {
    throw new GatesError(`run ${name}: "${key}" is an object of ${what} codes and counts, such as { "6": 3 }`);
  }
  for (const [code, count] of Object.entries(counts)) {
    if (!CODE.test(code) || Number(code) > LAST_CODE) {
      throw new GatesError(`run ${name}: ${what} "${code}" is not a decimal code from 1 to ${LAST_CODE}`);
    }
    if (!Number.isInteger(count) || count < 0) {
      throw new GatesError(`run ${name}: the count of ${what} ${code} must be a whole number`);
    }
  }
}

function packageCheats(folder) {
  const path = join(folder, "game.json");
  if (!existsSync(path)) throw new GatesError(`${shown(path)} is missing, but test/gates.json uses its cheats`);
  let cheats;
  try {
    cheats = JSON.parse(readFileSync(path, "utf8"))?.cheats;
  } catch (e) {
    throw new GatesError(`${shown(path)} is not valid JSON: ${e.message}`);
  }
  if (!Array.isArray(cheats)) throw new GatesError(`${shown(path)} has no "cheats" list`);
  return cheats;
}

/** Each run's cheats as [{ id, code: [lines] }], looked up in the game's game.json and keyed by run name. */
export function cheatsByRun(folder, gates) {
  const listed = gates.runs.some((run) => run.cheats?.length) ? packageCheats(folder) : [];
  const find = (run, id) => {
    const cheat = listed.find((c) => c?.id === id);
    if (!cheat) throw new GatesError(`run ${run.name} uses the cheat ${id}, which game.json does not have`);
    const { code } = cheat;
    if (!Array.isArray(code) || code.length === 0 || code.some((line) => typeof line !== "string")) {
      throw new GatesError(`game.json: the cheat ${id} needs "code", a list of code lines`);
    }
    return { id, code: [...code] };
  };
  return new Map(gates.runs.map((run) => [run.name, (run.cheats ?? []).map((id) => find(run, id))]));
}

export function checkSteps(name, steps) {
  if (!Array.isArray(steps) || steps.length === 0) throw new GatesError(`run ${name} needs steps`);
  for (const step of steps) {
    const frames = step.mash ?? step.frames;
    if (!Number.isInteger(frames) || frames < 1) throw new GatesError(`run ${name}: every step needs "frames" or "mash" of 1 or more`);
    for (const b of [...(step.hold ?? []), ...(step.hold2 ?? []), ...(step.buttons ?? [])]) {
      if (!PAD.includes(b)) throw new GatesError(`run ${name}: unknown button ${b}`);
    }
    if (step.shot !== undefined && !NAME.test(step.shot)) throw new GatesError(`run ${name}: a shot name uses lower-case letters, digits and dashes`);
    if (step.views !== undefined) checkViews(name, step.views, frames);
  }
}

function checkViews(name, views, frames) {
  const { area, least } = views ?? {};
  const whole = Array.isArray(area) && area.length === 4 && area.every((n) => Number.isInteger(n) && n >= 0);
  const [x, y, wide, high] = whole ? area : [];
  if (!whole || !wide || !high || x + wide > SCREEN.wide || y + high > SCREEN.high) {
    throw new GatesError(`run ${name}: "views" needs "area", [left, top, width, height] in pixels inside the ${SCREEN.wide} by ${SCREEN.high} picture`);
  }
  if (!Number.isInteger(least) || least < 2 || least > frames) {
    throw new GatesError(`run ${name}: "views" needs "least", how many different pictures its area must show: from 2 to the step's ${frames} frames`);
  }
  if (frames > MOST_WATCHED) throw new GatesError(`run ${name}: a step with "views" lasts at most ${MOST_WATCHED} frames, because every one is looked at`);
}

function xorshift(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s >>> 0;
  };
}

/** A step as a list of [frames, buttons held by player 1]; a mash step becomes its seeded random presses. */
export function holdPlan(step) {
  if (step.mash === undefined) return [[step.frames, step.hold ?? []]];
  const next = xorshift(step.seed ?? 1);
  const every = step.every ?? 6;
  const buttons = step.buttons ?? PAD;
  const plan = [];
  for (let left = step.mash; left > 0; left -= every) {
    const bits = next();
    plan.push([Math.min(every, left), buttons.filter((_, i) => (bits >> i) & 1)]);
  }
  return plan;
}
