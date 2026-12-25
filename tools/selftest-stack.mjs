#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Tries stacked and live solids in both templates: good ones build and draw where they should, bad ones stop the build.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { solid } from "../template/nes-mmc3/tools/stack-shapes.mjs";
import { GatesError, checkSteps } from "./lib/gates.mjs";
import { RomError, readRom } from "./lib/ines.mjs";
import { MESEN_MISSING, findMesen, runMesen } from "./lib/mesen.mjs";
import { SOLIDS_MARKER, readSolids } from "./lib/solids.mjs";

const NEW_GAME = join(dirname(fileURLToPath(import.meta.url)), "new-game.mjs");
const SHAPES = `import { solid } from "../tools/stack-shapes.mjs";
const box = solid(16, 16, 20).box(0, 20, 12, 6, "a").box(8, 4, 4, 1, "b", { y: 4 });
const pole = solid(8, 8, 40).lathe(0, Array(40).fill(4), "a");
const gate = solid(8, 8, 40).box(0, 6, 8, 8, "a").box(30, 6, 8, 8, "b");
`;
const MOST = "tiles: 64, sprites: 12, line: 3, box: [40, 48]";
const BOX = `name: "box", solid: box, views: 4, lean: 8, slot: 3, inks: { a: [1, 2, 3], b: 3 }, most: { ${MOST} }`;
const POLE = `name: "pole", solid: pole, lean: 32, slot: 4, inks: { a: [1, 2, 3] }, round: "a", most: { ${MOST} }`;
const SIGN = `name: "sign", solid: box, box: [4, 4], inks: { a: 1, b: 3 }, pose: (frame) => ({ turn: frame * 8 })`;
const TABLE = "table: { first: 64, tiles: 64 }";
const sprites = (...list) => `sprites: [${list.map((one) => `{ ${one} }`).join(", ")}]`;
const back = (most, object, set = "") => `backs: [{ name: "street", frames: 4, most: { tiles: ${most} }, objects: [{ ${SIGN}, ${object} }], ${set} }]`;
const WATER = 'sheet: "assets/chr/bg-water.png"';
const GOOD = {
  "nes-nrom": `${sprites(BOX, POLE)}, ${TABLE}`,
  "nes-mmc3": `${sprites(BOX, POLE)}, ${back(16, "", `${WATER}, first: 64`)}`,
};

const BAD = [
  ["too many tiles", `${BOX}, most: { ${MOST}, tiles: 2 }`, "tiles in all; its budget is 2"],
  ["too many sprites in a view", `${BOX}, most: { ${MOST}, sprites: 2 }`, "sprites; its budget is 2"],
  ["too many sprites on a line", `${BOX}, most: { ${MOST}, line: 1 }`, "sprites on one line; its budget is 1"],
  ["a view wider than its box", `${BOX}, most: { ${MOST}, box: [8, 48] }`, "pixels across at its full lean; its budget is 8"],
  ["a view taller than its box", `${BOX}, most: { ${MOST}, box: [40, 9] }`, "pixels from top to bottom; its budget is 9"],
  ["a fifth colour", `${BOX}, inks: { a: [1, 2, 4], b: 3 }`, "uses colour 4; a tile has only colours 1 to 3"],
  ["an ink without a colour", `${BOX}, inks: { a: 1 }`, 'its slices use "b"'],
  ["views that all look the same", `${BOX}, pose: () => ({ turn: 5 })`, "all 4 views look the same"],
  ["a gap where the lean would break", `${BOX}, solid: gate, views: 1`, "8 empty lines in the middle"],
  ["a misspelt option", `${BOX}, veiws: 8`, 'does not know "veiws"'],
];
const BAD_BANKED = [
  ["a shared bank that overflows", sprites(`${BOX}, views: 32, bank: "all", most: { ${MOST}, tiles: 999 }`, `${POLE}, slot: 3, bank: "all"`), "the bank all is shared by 2 sprites"],
  ["a background over its tiles", back(3, ""), "tiles; its budget is 3"],
  ["a background that never changes", back(16, "pose: () => ({})"), "all 4 frames look the same"],
  ["a background larger than its box", back(16, "box: [4, 2]"), "its box is 16"],
  ["a background on tiles in use", back(16, "", `${WATER}, first: 0`), "must be empty in every frame; the stacks go there"],
  ["a sheet with too few pictures", back(16, "", `${WATER}, frames: 3`), "must be 64 pixels high, or 192"],
];
const BAD_PLAIN = [
  ["no place for the tiles", sprites(BOX), "needs table"],
  ["a place that is too small", `${sprites(BOX)}, table: { first: 64, tiles: 3 }`, "gives them 3"],
  ["a place already in use", `${sprites(BOX)}, table: { first: 0, tiles: 64 }`, "must be empty; the stacks go there"],
  ["a turning background", back(16, ""), "use the nes-mmc3 template"],
];
const BAD_VIEWS = [
  ["an area outside the picture", { area: [250, 0, 16, 8], least: 2 }, "inside the 256 by 240 picture"],
  ["a gate that one picture would pass", { area: [0, 0, 8, 8], least: 1 }, "from 2 to"],
  ["more pictures than frames", { area: [0, 0, 8, 8], least: 31 }, "from 2 to the step's 30 frames"],
];

const GAME = `#include <stdlib.h>
#include "stack.h"
#include "stacks.h"

void main(void) {
    unsigned char i;
    pc_screen_on();
    for (;;) {
        pc_oam_begin();
        pc_oam_first += 68;
        for (i = 0; i < 14; ++i) {
            stk_x = rand() % 400 - 72;
            stk_y = rand() % 420 - 90;
            stk_attr = i & 3;
            if (rand() & 1) {
                stk_view = rand() & 3;
                stk_lean = (rand() & 1) ? 0 : rand() % 17 - 8;
                stk_draw(stk_box);
            } else {
                stk_view = 0;
                stk_lean = rand() % 65 - 32;
                stk_draw(stk_pole);
            }
        }
        pc_frame();
    }
}
`;
// The same solid as `box` above, to compare with what comes back out of the ROM.
const PACKED_BOX = solid(16, 16, 20).box(0, 20, 12, 6, "a").box(8, 4, 4, 1, "b", { y: 4 });
const LIVE_SHEETS = {
  "nes-nrom": { wall: 'sheet: "bg", page: 2', part: 'sheet: ["bg"], pages: [0, 2], first: 100', used: "sprites" },
  "nes-mmc3": { wall: 'sheet: "bg-common"', part: 'sheet: ["bg-common", "bg-water"], first: 100', used: "spr-main" },
};
const FIFTEEN = Object.fromEntries([..."abcdefghijklmno"].map((ink) => [ink, 1]));
const MODEL = `name: "box", solid: box, inks: { a: [1, 2, 3], b: 3 }`;
const CHANNEL = "slot: 5, tiles: 32";
const live = (channel, model, more = "") => `live: { channels: { box: { ${channel} } }, models: [{ ${model} }]${more} }`;
const BAD_LIVE = [
  ["a live option it does not know", () => live(CHANNEL, `${MODEL}, yaw: 3`), 'does not know "yaw"'],
  ["15 inks", () => live(CHANNEL, `${MODEL}, inks: ${JSON.stringify(FIFTEEN)}`), "needs from 1 to 14 inks"],
  ["a side over 128", () => live(CHANNEL, `${MODEL}, solid: solid(129, 8, 8)`), "a solid is 1 to 128 cells each way"],
  ["a channel on tiles in use", ({ used }) => live(`slot: 2, tiles: 8, sheet: "${used}"`, MODEL), "are in use"],
  ["a live solid over its budget", () => live(CHANNEL, `${MODEL}, most: { sprites: 1 }`), "sprites; its budget is 1"],
  ["an outline in a colour that is not there", () => live(CHANNEL, `${MODEL}, outline: 4`), "outline is a colour from 1 to 3"],
  ["a live solid named like a register", () => live(CHANNEL, `${MODEL}, name: "size"`), "uses that name itself"],
  ["a sprite channel that says part", () => live(`${CHANNEL}, part: true`, MODEL), "only a background channel, with a box, can have part"],
  ["a sheet that is not there",() => live(`${CHANNEL}, sheet: "spr-nowhere"`, MODEL), "there is no tile sheet named spr-nowhere"],
];
const BAD_LIVE_HERE = {
  "nes-nrom": ["a channel in a bank its slot never shows", () => live(`${CHANNEL}, sheet: "sprites", page: 0`, MODEL), "slot 5 always shows page 3"],
  "nes-mmc3": ["a background that starts at an odd bank", () => live('sheet: "bg-common", page: 1, box: [6, 6]', MODEL), "starts at an even one"],
};
const PLAYED_FRAMES = 900;
const FEWEST_DRAWS = 3000;
const WRONG = 21;
const TOO_FEW = 22;

let count = 0;
let failures = 0;

function report(name, problem) {
  count++;
  if (problem) failures++;
  console.log(`  ${problem ? "FAIL" : "ok  "} ${name}${problem ? `: ${problem}` : ""}`);
}

function node(...args) {
  const done = spawnSync(process.execPath, args, { encoding: "utf8" });
  return { status: done.status, text: `${done.stdout}${done.stderr}` };
}

// Works out from the object's own bytes where each sprite belongs, and compares that with what stk_draw wrote.
const compareLua = (at) => `
local nes = emu.memType.nesMemory
local function byte(a) return emu.read(a, nes) end
local function word(a) return byte(a) + 256 * byte(a + 1) end
local function signed(n, half) return n >= half and n - 2 * half or n end
local frame, draws, wrong, waiting = 0, 0, 0, {}
local function wanted(object)
  local list, view = {}, word(object + 7 + 3 * byte(${at._stk_view}))
  if byte(view) > byte(${at.pc_oam_left}) then return list end
  local x = signed(word(${at._stk_x}), 32768) - byte(object + 1)
  local y = signed(word(${at._stk_y}), 32768) + byte(object + 4) - 256
  local lean, p, band = signed(byte(${at._stk_lean}), 128), view + 1, 0
  while byte(p) ~= 0 do
    local top, last = y + byte(p), false
    p = p + 1
    while not last do
      local left, flags = x + byte(p) + math.floor(lean * band / 16 + 0.5), byte(p + 2)
      if left >= 0 and left <= 255 and top >= 0 and top <= 255 then
        list[#list + 1] = top .. " " .. byte(p + 1) .. " " .. (flags | byte(${at._stk_attr})) .. " " .. left
      end
      last = flags & 16 ~= 0
      p = p + 3
    end
    band = band + 1
  end
  return list
end
emu.addMemoryCallback(function()
  local s = emu.getState()
  local back = byte(0x100 + (s["cpu.sp"] + 1) % 256) + 256 * byte(0x100 + (s["cpu.sp"] + 2) % 256) + 1
  if waiting[back] == nil then
    emu.addMemoryCallback(function()
      local one = waiting[back]
      if not one then return end
      waiting[back] = false
      local got = {}
      for i = 0, one.left - byte(${at.pc_oam_left}) - 1 do
        local o = ${at._pc_oam} + (one.first + 4 * i) % 256
        got[#got + 1] = byte(o) .. " " .. byte(o + 1) .. " " .. byte(o + 2) .. " " .. byte(o + 3)
      end
      draws = draws + 1
      if table.concat(got, ",") ~= table.concat(one.list, ",") then wrong = wrong + 1 end
    end, emu.callbackType.exec, back)
  end
  waiting[back] = { list = wanted(s["cpu.a"] + 256 * s["cpu.x"]), left = byte(${at.pc_oam_left}), first = byte(${at.pc_oam_next}) }
end, emu.callbackType.exec, ${at._stk_draw})
emu.addEventCallback(function()
  frame = frame + 1
  if frame < ${PLAYED_FRAMES} then return end
  emu.stop(wrong > 0 and ${WRONG} or draws < ${FEWEST_DRAWS} and ${TOO_FEW} or 0)
end, emu.eventType.endFrame)
`;

function packedProblem(bytes) {
  const rom = readRom(bytes);
  const section = bytes.subarray(rom.chrStart + rom.chrSize);
  if (section.subarray(0, SOLIDS_MARKER.length).toString("latin1") !== SOLIDS_MARKER) return "no marker behind the tile graphics";
  let read;
  try {
    read = readSolids(section, rom.chrSize);
  } catch (e) {
    if (!(e instanceof RomError)) throw e;
    return e.message;
  }
  const parts = read.channels.map(({ part, banks }) => (part ? new Set(banks).size : 0)).join();
  if (parts !== "0,0,2") return `the last channel should be a part in two banks, not ${parts}`;
  const [pose] = read.models[0].poses;
  const inks = { 0: 0, ["a".charCodeAt(0)]: 1, ["b".charCodeAt(0)]: 2 };
  return pose.cells.every((ink, i) => ink === inks[PACKED_BOX.cells[i]]) ? "" : "the cells do not unpack to the original";
}

function labels(path) {
  const found = readFileSync(path, "utf8").matchAll(/^al ([0-9A-F]+) \.(\w+)$/gm);
  return Object.fromEntries([...found].map(([, at, name]) => [name, parseInt(at, 16)]));
}

const mesen = findMesen();
if (!mesen) {
  console.error(`selftest-stack: ${MESEN_MISSING}`);
  process.exit(2);
}
const scratch = mkdtempSync(join(tmpdir(), "pcart-stack-"));
try {
  for (const [template, good] of Object.entries(GOOD)) {
    console.log(template);
    const game = join(scratch, template);
    const made = node(NEW_GAME, basename(game), "--template", template, "--to", scratch);
    if (made.status !== 0) throw new Error(`new-game failed:\n${made.text}`);
    const script = join(game, "tools", "build.mjs");
    const rom = join(game, "build", `${basename(game)}.nes`);
    const write = (stacks) => writeFileSync(join(game, "art", "stacks.mjs"), `${SHAPES}export default { ${stacks} };\n`);
    mkdirSync(join(game, "art"));

    write(good);
    writeFileSync(join(game, "src", "main.c"), GAME);
    const done = node(script);
    if (done.status !== 0) throw new Error(`the build failed:\n${done.text}`);
    const first = readFileSync(rom);
    node(script);
    report("builds the same bytes twice", readFileSync(rom).equals(first) ? "" : "the ROM differs");
    const played = runMesen(mesen, rom, compareLua(labels(rom.replace(/nes$/, "lbl"))));
    const said = { 0: "", [WRONG]: "a sprite is not where its view, lean and place put it", [TOO_FEW]: "too few objects were drawn" };
    report("draws every sprite in its place, clipped at each edge", said[played.status] ?? `Mesen stopped with code ${played.status}`);
    const preview = node(join(game, "tools", "stack-preview.mjs"));
    report("draws the contact sheets", preview.status === 0 && existsSync(join(game, "build", "stacks", "box.png")) ? "" : preview.text.trim());

    const extra = template === "nes-nrom" ? BAD_PLAIN : BAD_BANKED;
    const alone = (object) => `${sprites(object)}${template === "nes-nrom" ? `, ${TABLE}` : ""}`;
    for (const [name, stacks, says] of [...BAD.map(([name, object, says]) => [name, alone(object), says]), ...extra]) {
      write(stacks);
      const { status, text } = node(script);
      const problem = status === 0 ? "the build went on" : text.includes(says) ? "" : `it does not say "${says}": ${text.trim().split("\n").slice(-2).join(" ")}`;
      report(`stops at ${name}`, problem);
    }

    const sheets = LIVE_SHEETS[template];
    const channels = `channels: { box: { ${CHANNEL} }, wall: { ${sheets.wall}, box: [6, 6] }, top: { ${sheets.part}, box: [6, 2], part: true } }`;
    write(`${good}, live: { ${channels}, models: [{ ${MODEL} }] }`);
    const packed = node(script);
    if (packed.status !== 0) throw new Error(`the build with live solids failed:\n${packed.text}`);
    const solids = readFileSync(rom);
    node(script);
    report("packs the same live solids twice", readFileSync(rom).equals(solids) ? "" : "the ROM differs");
    report("packs them so that they unpack to the original", packedProblem(solids));
    const drawn = node(join(game, "tools", "stack-preview.mjs"));
    report("draws the sheets of the live solids", drawn.status === 0 && existsSync(join(game, "build", "stacks", "live-box.png")) ? "" : drawn.text.trim());

    for (const [name, stacks, says] of [...BAD_LIVE, BAD_LIVE_HERE[template]]) {
      write(`${good}, ${stacks(sheets)}`);
      const { status, text } = node(script);
      const problem = status === 0 ? "the build went on" : text.includes(says) ? "" : `it does not say "${says}": ${text.trim().split("\n").slice(-2).join(" ")}`;
      report(`stops at ${name}`, problem);
    }
  }
  console.log("test/gates.json");
  for (const [name, views, says] of BAD_VIEWS) {
    let text = "";
    try {
      checkSteps("turning", [{ frames: 30, views }]);
    } catch (e) {
      if (!(e instanceof GatesError)) throw e;
      text = e.message;
    }
    report(`refuses ${name}`, text.includes(says) ? "" : `it says "${text}"`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

console.log(`\n${count - failures} of ${count} checks passed.`);
process.exit(failures ? 1 : 0);
