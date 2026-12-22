#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Second opinion: replays test/gates.json in Mesen to show the ROM also runs away from PocketCart.

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { GatesError, cheatsByRun, holdPlan, readGates, shown } from "./lib/gates.mjs";
import { HOLD_LUA, MESEN_MISSING, cheatLua, findMesen, runMesen } from "./lib/mesen.mjs";

const BITS = { a: 0x80, b: 0x40, select: 0x20, start: 0x10, up: 0x08, down: 0x04, left: 0x02, right: 0x01 };
const VERDICTS = {
  0: null,
  10: "PocketCart Link reads as present, though Mesen has no Link port",
  11: "the game stopped counting frames (it hung or crashed)",
  12: "the game ran late on at least one frame",
  13: "Mesen did not take the run's button presses, so nothing was tested",
};

function fail(message) {
  console.error(`pcart-portable: ${message}`);
  process.exit(2);
}

function labels(path) {
  if (!existsSync(path)) fail(`${shown(path)} is missing; build the game first`);
  const found = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = /^al ([0-9A-Fa-f]+) \.(\w+)$/.exec(line.trim());
    if (m) found[m[2]] = parseInt(m[1], 16);
  }
  for (const name of ["_pc_link", "_pc_frames", "_pc_lag"]) {
    if (found[name] === undefined) fail(`${path} has no ${name}; the game must use the template's runtime`);
  }
  return found;
}

const pack = (held) => held.reduce((bits, b) => bits | BITS[b], 0);

function script(run, at) {
  const rows = run.steps.flatMap((step) => holdPlan(step).map(([frames, held]) => `{${frames},${pack(held)},${pack(step.hold2 ?? [])}}`));
  return `local plan = {${rows.join(",")}}
local index, left, frame = 1, plan[1][1], 0
local nes = emu.memType.nesMemory
${HOLD_LUA}emu.addEventCallback(function()
  local row = plan[index]
  if not hold(row and row[2] or 0, row and row[3] or 0) then emu.stop(13) end
end, emu.eventType.inputPolled)
emu.addEventCallback(function()
  frame = frame + 1
  left = left - 1
  if left > 0 then return end
  index = index + 1
  if plan[index] then
    left = plan[index][1]
    return
  end
  local counted = emu.read(${at._pc_frames}, nes) + 256 * emu.read(${at._pc_frames + 1}, nes)
  if emu.read(${at._pc_link}, nes) ~= 0 then emu.stop(10)
  elseif frame % 65536 - counted > 10 then emu.stop(11)
  elseif emu.read(${at._pc_lag}, nes) ~= 0 then emu.stop(12)
  else emu.stop(0) end
end, emu.eventType.endFrame)
`;
}

function main() {
  const game = process.argv[2];
  if (!game || process.argv.length > 3) fail("usage: pcart-portable.mjs <game-folder>");
  const folder = resolve(game);
  const gates = readGates(folder);
  const cheatsFor = cheatsByRun(folder, gates);
  const romPath = join(folder, gates.rom);
  if (!existsSync(romPath)) fail(`${shown(romPath)} is missing; build the game first`);
  const at = labels(romPath.replace(/\.nes$/, ".lbl"));
  const mesen = findMesen();
  if (!mesen) fail(MESEN_MISSING);

  let failed = 0;
  let skipped = 0;
  for (const run of gates.runs) {
    const cheats = cheatsFor.get(run.name);
    const cheating = cheatLua(cheats.flatMap((cheat) => cheat.code));
    if (cheating === null) {
      skipped++;
      const why = "not played: this run uses a ROM code, and only RAM cheats can be applied in Mesen";
      console.log(`  skip ${run.name.padEnd(10)} ${why}`);
      continue;
    }
    const done = runMesen(mesen, romPath, script(run, at) + cheating);
    const stray = [...new Set([...done.output.matchAll(/Uninitialized memory read: (\$[0-9A-Fa-f]+)/g)].map((m) => m[1]))];
    const problems = [];
    if (done.error) problems.push(`Mesen did not finish: ${done.error.message}`);
    else if (!(done.status in VERDICTS)) problems.push(`Mesen stopped with code ${done.status}`);
    else if (VERDICTS[done.status]) problems.push(VERDICTS[done.status]);
    if (stray.length) problems.push(`it read memory it never wrote: ${stray.join(" ")}`);
    if (problems.length) failed++;
    const fine = `runs in Mesen with Link off${cheats.length ? ` and ${cheats.map((c) => c.id).join(", ")} on` : ""}`;
    console.log(`  ${problems.length ? "FAIL" : "ok  "} ${run.name.padEnd(10)} ${problems.join("; ") || fine}`);
  }
  const played = gates.runs.length - skipped;
  const unplayed = skipped ? ` ${skipped} not played.` : "";
  console.log(`\n${played - failed} of ${played} runs are fine away from PocketCart.${unplayed}`);
  process.exit(failed ? 1 : 0);
}

try {
  main();
} catch (e) {
  fail(e instanceof GatesError ? e.message : (e.stack ?? String(e)));
}
