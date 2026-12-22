#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Optional second opinion: replays test/gates.json in Mesen to show the ROM also runs away from PocketCart.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { GatesError, PAD, holdPlan, readGates } from "./lib/gates.mjs";

const BITS = { a: 0x80, b: 0x40, select: 0x20, start: 0x10, up: 0x08, down: 0x04, left: 0x02, right: 0x01 };
const VERDICTS = {
  0: null,
  10: "PocketCart Link reads as present, though Mesen has no Link port",
  11: "the game stopped counting frames (it hung or crashed)",
  12: "the game ran late on at least one frame",
};
const TIME_LIMIT_MS = 120000;

function fail(message) {
  console.error(`pcart-portable: ${message}`);
  process.exit(2);
}

function findMesen() {
  if (process.env.MESEN_PATH) return process.env.MESEN_PATH;
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    for (const name of ["Mesen", "mesen", "Mesen2"]) {
      const path = join(dir, name);
      if (existsSync(path)) return path;
    }
  }
  return null;
}

function labels(path) {
  if (!existsSync(path)) fail(`${path} is missing; build the game first`);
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
local function press(bits, port)
  emu.setInput({ a = bits & 128 ~= 0, b = bits & 64 ~= 0, select = bits & 32 ~= 0, start = bits & 16 ~= 0,
    up = bits & 8 ~= 0, down = bits & 4 ~= 0, left = bits & 2 ~= 0, right = bits & 1 ~= 0 }, port)
end
emu.addEventCallback(function()
  local row = plan[index]
  press(row and row[2] or 0, 0)
  press(row and row[3] or 0, 1)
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
  const romPath = join(folder, gates.rom);
  if (!existsSync(romPath)) fail(`${romPath} is missing; build the game first`);
  const at = labels(romPath.replace(/\.nes$/, ".lbl"));
  const mesen = findMesen();
  if (!mesen) fail("Mesen is not installed (set MESEN_PATH to its program). This check is optional.");

  const scratch = mkdtempSync(join(tmpdir(), "pcart-portable-"));
  let failed = 0;
  try {
    // Without a settings file Mesen opens its first-run window and never starts the test.
    mkdirSync(join(scratch, ".config", "Mesen2"), { recursive: true });
    writeFileSync(join(scratch, ".config", "Mesen2", "settings.json"), "{}");
    for (const run of gates.runs) {
      const lua = join(scratch, `${run.name}.lua`);
      writeFileSync(lua, script(run, at));
      const done = spawnSync(mesen, ["--testrunner", romPath, lua], {
        env: { ...process.env, HOME: scratch },
        encoding: "utf8",
        timeout: TIME_LIMIT_MS,
      });
      const output = `${done.stdout ?? ""}${done.stderr ?? ""}`;
      const stray = [...new Set([...output.matchAll(/Uninitialized memory read: (\$[0-9A-Fa-f]+)/g)].map((m) => m[1]))];
      const problems = [];
      if (done.error) problems.push(`Mesen did not finish: ${done.error.message}`);
      else if (!(done.status in VERDICTS)) problems.push(`Mesen stopped with code ${done.status}`);
      else if (VERDICTS[done.status]) problems.push(VERDICTS[done.status]);
      if (stray.length) problems.push(`it read memory it never wrote: ${stray.join(" ")}`);
      if (problems.length) failed++;
      console.log(`  ${problems.length ? "FAIL" : "ok  "} ${run.name.padEnd(10)} ${problems.join("; ") || "runs in Mesen with Link off"}`);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  console.log(`\n${gates.runs.length - failed} of ${gates.runs.length} runs are fine away from PocketCart.`);
  process.exit(failed ? 1 : 0);
}

try {
  main();
} catch (e) {
  fail(e instanceof GatesError ? e.message : (e.stack ?? String(e)));
}
