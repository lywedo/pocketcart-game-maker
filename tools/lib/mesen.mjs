// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Plays a ROM in Mesen with a Lua script and no window.

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onPath } from "./find.mjs";

export const MESEN_MISSING = "Mesen was not found. Run the tools through ./pcart, whose container has it (see README.md).";

export const findMesen = () => process.env.MESEN_PATH ?? onPath(["Mesen", "mesen", "Mesen2"]);

/** Lua: hold(one, two) presses both players' buttons; false if Mesen ignored them. A is bit 128, Right is bit 1. */
export const HOLD_LUA = `local PAD = { "a", "b", "select", "start", "up", "down", "left", "right" }
local function hold(one, two)
  local taken = true
  for port, bits in ipairs({ one, two }) do
    local want = {}
    for i, name in ipairs(PAD) do want[name] = bits & (128 >> (i - 1)) ~= 0 end
    -- Mesen 2.1.1 takes the port from the third argument, so it is given twice.
    emu.setInput(want, port - 1, port - 1)
    local now = emu.getInput(port - 1)
    for _, name in ipairs(PAD) do taken = taken and now[name] == want[name] end
  end
  return taken
end
`;

const RAM_CODE = /^([0-9A-F]{4})(?:\?([0-9A-F]{2}))?:([0-9A-F]{2})$/;
const RAM_END = 0x0800;

/** Lua that writes RAM cheats after every frame, or null when a line is a ROM code, which this cannot apply. */
export function cheatLua(lines) {
  const writes = [];
  for (const line of lines) {
    const [, address, compare, value] = RAM_CODE.exec(line) ?? [];
    if (address === undefined || parseInt(address, 16) >= RAM_END) return null;
    const write = `emu.write(0x${address}, 0x${value}, emu.memType.nesMemory)`;
    const when = `emu.read(0x${address}, emu.memType.nesMemory) == 0x${compare}`;
    writes.push(compare === undefined ? `  ${write}` : `  if ${when} then ${write} end`);
  }
  return writes.length ? `emu.addEventCallback(function()\n${writes.join("\n")}\nend, emu.eventType.endFrame)\n` : "";
}

/** `files` lets the script write to disk, which Mesen forbids unless its settings allow it. */
export function runMesen(mesen, rom, lua, { seconds = 120, files = false } = {}) {
  const scratch = mkdtempSync(join(tmpdir(), "pcart-mesen-"));
  try {
    // Without a settings file Mesen opens its first-run window; with one, it plugs in only the controllers named.
    mkdirSync(join(scratch, ".config", "Mesen2"), { recursive: true });
    const settings = { Nes: { Port1: { Type: "NesController" }, Port2: { Type: "NesController" } } };
    if (files) settings.Debug = { ScriptWindow: { AllowIoOsAccess: true, ScriptTimeout: 120 } };
    writeFileSync(join(scratch, ".config", "Mesen2", "settings.json"), JSON.stringify(settings));
    const script = join(scratch, "script.lua");
    writeFileSync(script, lua);
    const done = spawnSync(mesen, ["--testrunner", `--timeout=${seconds}`, rom, script], {
      env: { ...process.env, HOME: scratch },
      encoding: "utf8",
      timeout: (seconds + 30) * 1000,
    });
    return { status: done.status, error: done.error ?? null, output: `${done.stdout ?? ""}${done.stderr ?? ""}` };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
