// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "../lib/args.mjs";
import { MEMORY_MODES, OPCODES, decode } from "../lib/cpu6502.mjs";
import { holdPlan, shown } from "../lib/gates.mjs";
import { HOLD_LUA, MESEN_MISSING, findMesen, runMesen } from "../lib/mesen.mjs";
import { writeIndexed } from "../lib/png.mjs";
import { ModError, hex, hexText, offsetText, openProject, pickRom, range, readJson, readRun } from "../lib/project.mjs";
import { GREYS, sheetRows } from "../lib/tiles.mjs";
import { CODE, DATA } from "./layout.mjs";

const BODY = join(dirname(fileURLToPath(import.meta.url)), "trace.lua");
const BITS = { a: 0x80, b: 0x40, select: 0x20, start: 0x10, up: 0x08, down: 0x04, left: 0x02, right: 0x01 };
const EVENT_LIMIT = 40000;
const RAM_END = 0x7ff;
const TABLE = 0x400;
const SHOT = { tables: 0x1000, palette: 32, sprites: 256, patterns: 0x2000 };

const pack = (held) => held.reduce((bits, b) => bits | BITS[b], 0);
const spans = (list) => `{${list.map(([a, b]) => `{${a},${b}}`).join(",")}}`;

function header(out, run, watches) {
  const rows = run.steps.flatMap((step) => {
    const plan = holdPlan(step);
    return plan.map(([frames, held], i) => `{${frames},${pack(held)},${pack(step.hold2 ?? [])},${step.shot && i === plan.length - 1 ? `"${step.shot}"` : "false"}}`);
  });
  const modes = OPCODES.map((op, code) => (op && MEMORY_MODES.includes(op.mode) ? `[${code}]={${op.length},"${op.mode}"}` : null)).filter(Boolean);
  return [
    `local OUT = [==[${out}/]==]`,
    `local PLAN = {${rows.join(",")}}`,
    `local WRITES = ${spans(watches.writes)}`,
    `local READS = ${spans(watches.reads)}`,
    `local ROM_READS = ${spans(watches.rom)}`,
    `local MODES = {${modes.join(",")}}`,
    `local EVENT_LIMIT = ${EVENT_LIMIT}`,
    HOLD_LUA,
  ].join("\n");
}

function describeShot(shot, data) {
  const tables = data.subarray(0, SHOT.tables);
  const palette = data.subarray(SHOT.tables, SHOT.tables + SHOT.palette);
  const sprites = data.subarray(SHOT.tables + SHOT.palette, SHOT.tables + SHOT.palette + SHOT.sprites);
  const four = (from) => [0, 4, 8, 12].map((i) => hexText(palette.subarray(from + i, from + i + 4))).join(" | ");
  const lines = [
    `shot ${shot.name}, frame ${shot.frame}, as Mesen drew it`,
    `background ${shot.backgroundOn ? "on" : "off"}, tiles from pattern table $${hex(shot.background, 4)}; sprites ${shot.spritesOn ? "on" : "off"}, ${shot.tall ? "8x16" : "8x8"}, tiles from $${hex(shot.sprites, 4)}`,
    `scroll register $${hex(shot.scroll, 4)}, fine X ${shot.fine}`,
    `background palettes  ${four(0)}`,
    `sprite palettes      ${four(16)}`,
  ];
  for (let t = 0; t < 4; t++) {
    const table = tables.subarray(t * TABLE, (t + 1) * TABLE);
    const twin = [0, 1, 2].slice(0, t).find((other) => tables.subarray(other * TABLE, (other + 1) * TABLE).equals(table));
    if (twin !== undefined) {
      lines.push("", `nametable ${t} ($${hex(0x2000 + t * TABLE, 4)}) is the same as nametable ${twin}`);
      continue;
    }
    lines.push("", `nametable ${t} ($${hex(0x2000 + t * TABLE, 4)}): the tile number in each cell, 32 across and 30 down`);
    lines.push(`row   ${Array.from({ length: 32 }, (_, x) => String(x).padStart(2)).join(" ")}`);
    for (let y = 0; y < 30; y++) lines.push(`${String(y).padStart(3)} | ${hexText(table.subarray(y * 32, y * 32 + 32))}`);
    lines.push(`attributes: ${hexText(table.subarray(960, 1024))}`);
  }
  lines.push("", "sprites on screen:  #    x    y  tile  palette  flips  behind");
  for (let i = 0; i < 64; i++) {
    const [y, tile, attr, x] = sprites.subarray(i * 4, i * 4 + 4);
    if (y >= 239) continue;
    const flips = `${attr & 0x40 ? "H" : "-"}${attr & 0x80 ? "V" : "-"}`;
    lines.push(`                   ${String(i).padStart(2)}  ${String(x).padStart(3)}  ${String(y + 1).padStart(3)}    ${hex(tile)}        ${attr & 3}     ${flips}    ${attr & 0x20 ? "yes" : "no"}`);
  }
  return `${lines.join("\n")}\n`;
}

function describeWatches(found, watches, rom, bytes) {
  const lines = [];
  const groups = [
    ["write", watches.writes, "Writes to RAM", (n) => `$${hex(n, 4)}`],
    ["read", watches.reads, "Reads of RAM", (n) => `$${hex(n, 4)}`],
    ["rom", watches.rom, "Reads of the ROM at file offset", (n) => offsetText(n + rom.prgStart)],
  ];
  for (const [kind, list, title, show] of groups) {
    list.forEach(([from, to], i) => {
      const hits = found.filter((r) => r.kind === kind && r.group === i + 1).sort((a, b) => a.first - b.first);
      lines.push(`${title} ${show(from)}${to > from ? ` to ${show(to)}` : ""}: ${hits.length ? `${hits.length} places in the program` : "none during this run"}`);
      for (const r of hits) {
        const file = r.offset >= 0 ? r.offset + rom.prgStart : null;
        const where = kind === "rom" ? `${offsetText(r.fromOffset + rom.prgStart)}${r.toOffset > r.fromOffset ? ` to ${offsetText(r.toOffset + rom.prgStart)}` : ""}` : `$${hex(r.from, 4)}`;
        const times = `${r.count} time${r.count === 1 ? "" : "s"}, frame${r.first === r.last ? ` ${r.first}` : `s ${r.first} to ${r.last}`}`;
        if (r.pc === -2) {
          lines.push(`  the program itself runs through ${where} (it is code, not data it reads): ${times}`);
          continue;
        }
        const what = r.pc < 0 ? `(before $${hex(r.after, 4)}; not worked out, often a stack push)` : file === null ? "(code outside the ROM)" : decode(bytes, file, r.pc).text;
        const values = r.low === r.high ? `value ${hex(r.low)}` : `values ${hex(r.low)} to ${hex(r.high)}`;
        lines.push(`  ${r.pc < 0 ? "     " : `$${hex(r.pc, 4)}`}  ${file === null ? "        " : offsetText(file)}  ${what.padEnd(16)}  ${where}  ${times}, ${values}`);
      }
    });
  }
  return lines;
}

export async function run(argv) {
  const args = parseArgs(argv, { lists: ["--writes", "--reads", "--rom-reads"], values: ["--trial"], flags: ["--patched"] });
  if (args._.length !== 2) throw Object.assign(new ModError("give the project folder and one run"), { usage: true });
  const project = openProject(args._[0]);
  const run = readRun(project, args._[1]);
  const rom = pickRom(project, args);
  const mesen = findMesen();
  if (!mesen) throw new ModError(MESEN_MISSING);

  const ram = (list, what) =>
    (list ?? []).map((text) => {
      const [from, to] = range(text, what);
      if (to > RAM_END) throw new ModError(`${what}: console RAM is $0000 to $07FF`);
      return [from, to];
    });
  const { prgStart, prgSize } = project.rom;
  const watches = {
    writes: ram(args.writes, "--writes"),
    reads: ram(args.reads, "--reads"),
    rom: (args["rom-reads"] ?? []).map((text) => {
      const [from, to] = range(text, "--rom-reads");
      if (from < prgStart || to >= prgStart + prgSize) throw new ModError(`--rom-reads: the program is ${offsetText(prgStart)} to ${offsetText(prgStart + prgSize - 1)}`);
      return [from - prgStart, to - prgStart];
    }),
  };

  rmSync(project.path(rom.base, "trace", run.name), { recursive: true, force: true });
  const out = project.folderFor(rom.base, "trace", run.name);
  const frames = run.steps.reduce((sum, step) => sum + (step.mash ?? step.frames), 0);
  const done = runMesen(mesen, rom.path, header(out, run, watches) + readFileSync(BODY, "utf8"), { seconds: 120 + Math.ceil(frames / 30), files: true });
  if (existsSync(join(out, "error.txt"))) throw new ModError(`the trace script failed: ${readFileSync(join(out, "error.txt"), "utf8")}`);
  if (done.error || done.status !== 0 || !existsSync(join(out, "trace.json"))) {
    throw new ModError(`Mesen did not finish the run (${done.error?.message ?? `it stopped with code ${done.status}`})${done.output.trim() ? `:\n${done.output.trim().split("\n").slice(-5).join("\n")}` : ""}`);
  }

  const trace = readJson(join(out, "trace.json"));
  const flags = readFileSync(join(out, "cdl.bin"));
  let code = 0;
  let data = 0;
  for (const f of flags) {
    if (f & CODE) code++;
    else if (f & DATA) data++;
  }
  console.log(`Mesen played ${run.name} on ${shown(rom.path)}: ${trace.frames} frames`);
  console.log(`  program bytes: ${code} ran as code, ${data} were read as data, ${flags.length - code - data} were not touched in this run`);
  for (const shot of trace.shots) {
    const dump = readFileSync(join(out, `${shot.name}.bin`));
    writeFileSync(join(out, `${shot.name}.txt`), describeShot(shot, dump));
    const patterns = dump.subarray(dump.length - SHOT.patterns);
    for (const table of [0, 0x1000]) writeIndexed(join(out, `${shot.name}-tiles-${hex(table, 4)}.png`), sheetRows(patterns.subarray(table, table + 0x1000)), GREYS);
    console.log(`  shot ${shot.name.padEnd(14)} frame ${String(shot.frame).padStart(6)}  ${shown(join(out, `${shot.name}.txt`))} (the screen as tile numbers), .png, -tiles-0000.png, -tiles-1000.png`);
  }
  const lines = describeWatches(trace.found, watches, project.rom, rom.bytes);
  if (trace.capped) lines.push(`Stopped noting accesses after ${EVENT_LIMIT} of them; watch fewer addresses or a shorter run to see the rest.`);
  if (lines.length) {
    writeFileSync(join(out, "watch.txt"), `${lines.join("\n")}\n`);
    console.log(lines.join("\n"));
  }
  console.log(`Written to ${shown(out)}`);
  return 0;
}
