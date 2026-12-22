// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "../lib/args.mjs";
import { shown } from "../lib/gates.mjs";
import { vectors } from "../lib/ines.mjs";
import { ModError, hex, offsetText, openProject } from "../lib/project.mjs";
import { CODE, DATA, codeMap, pageAddresses, traces } from "./layout.mjs";

const PAGE = 0x1000;
const REGISTERS = {
  0x2000: "PPUCTRL", 0x2001: "PPUMASK", 0x2002: "PPUSTATUS", 0x2003: "OAMADDR", 0x2004: "OAMDATA", 0x2005: "PPUSCROLL", 0x2006: "PPUADDR", 0x2007: "PPUDATA",
  0x4000: "SQ1_VOL", 0x4001: "SQ1_SWEEP", 0x4002: "SQ1_LO", 0x4003: "SQ1_HI", 0x4004: "SQ2_VOL", 0x4005: "SQ2_SWEEP", 0x4006: "SQ2_LO", 0x4007: "SQ2_HI",
  0x4008: "TRI_LINEAR", 0x400a: "TRI_LO", 0x400b: "TRI_HI", 0x400c: "NOISE_VOL", 0x400e: "NOISE_LO", 0x400f: "NOISE_HI",
  0x4010: "DMC_FREQ", 0x4011: "DMC_RAW", 0x4012: "DMC_START", 0x4013: "DMC_LEN", 0x4014: "OAMDMA", 0x4015: "SND_CHN", 0x4016: "JOY1", 0x4017: "JOY2",
};

/** Neighbouring 4 KB pieces that the CPU also sees side by side become one listing. */
function segments(pages) {
  const out = [];
  pages.forEach((base, p) => {
    if (base === undefined) return;
    const last = out.at(-1);
    if (last && last.page + last.count === p && last.base + last.count * PAGE === base) last.count++;
    else out.push({ page: p, base, count: 1 });
  });
  return out;
}

function ranges(flags, from, to, base) {
  const out = [];
  let start = from;
  const kind = (i) => (flags[i] & CODE ? "Code" : "ByteTable");
  for (let i = from + 1; i <= to; i++) {
    if (i < to && kind(i) === kind(start)) continue;
    out.push(`RANGE { START $${hex(base + start - from, 4)}; END $${hex(base + i - 1 - from, 4)}; TYPE ${kind(start)}; };`);
    start = i;
  }
  return out;
}

export async function run(argv) {
  const args = parseArgs(argv);
  if (args._.length !== 1) throw Object.assign(new ModError("give the project folder"), { usage: true });
  const project = openProject(args._[0]);
  const kept = traces(project);
  const flags = codeMap(project, kept);
  if (!flags) throw new ModError('nothing has been traced yet, so code cannot be told from data. Run "pcart-mod.mjs trace" on at least one run first');
  const { rom, original } = project;
  const pages = pageAddresses(project, kept);
  const parts = segments(pages);
  const unseen = pages.filter((base) => base === undefined).length;
  const out = project.folderFor("analysis", "disasm");
  const scratch = mkdtempSync(join(tmpdir(), "pcart-disasm-"));
  const at = vectors(original, rom);
  const map = [`Made from the traces of: ${kept.map((t) => t.run).join(", ")}`, ""];
  let code = 0;
  let data = 0;
  for (const f of flags) {
    if (f & CODE) code++;
    else if (f & DATA) data++;
  }

  try {
    for (const part of parts) {
      const from = part.page * PAGE;
      const size = part.count * PAGE;
      const end = part.base + size - 1;
      const name = `prg-${hex(from, 5)}-at-${hex(part.base, 4)}.s`;
      const labels = Object.entries(REGISTERS).map(([address, label]) => `LABEL { ADDR $${hex(Number(address), 4)}; NAME "${label}"; };`);
      const named = new Set();
      for (const [label, address] of Object.entries(at)) {
        const offset = from + address - part.base;
        if (address < part.base || address > end || !(flags[offset] & CODE) || named.has(address)) continue;
        named.add(address);
        labels.push(`LABEL { ADDR $${hex(address, 4)}; NAME "${label}"; };`);
      }
      const info = [
        `GLOBAL { STARTADDR $${hex(part.base, 4)}; INPUTOFFS ${rom.prgStart + from}; INPUTSIZE ${size}; CPU "6502"; COMMENTS 4; };`,
        ...ranges(flags, from, from + size, part.base),
        ...labels,
      ];
      writeFileSync(join(scratch, "info"), `${info.join("\n")}\n`);
      const done = spawnSync("da65", ["-i", join(scratch, "info"), "-o", join(scratch, "out.s"), project.path("original.nes")], { encoding: "utf8" });
      if (done.error?.code === "ENOENT") throw new ModError("da65 was not found. Run the tools through ./pcart, whose container has it (see README.md).");
      if (done.status !== 0) throw new ModError(`da65 failed on ${name}: ${(done.stderr || done.error?.message || "").trim()}`);
      const shift = rom.prgStart + from - part.base;
      const listing = readFileSync(join(scratch, "out.s"), "utf8").replace(/; ([0-9A-F]{4}) /g, (_, a) => `; ${a} file ${offsetText(parseInt(a, 16) + shift)} `);
      writeFileSync(join(out, name), listing);
      map.push(`${name}: file ${offsetText(rom.prgStart + from)} to ${offsetText(rom.prgStart + from + size - 1)} is CPU $${hex(part.base, 4)} to $${hex(end, 4)}`);
      let start = from;
      const kind = (i) => (flags[i] & CODE ? "code" : flags[i] & DATA ? "data" : "not reached");
      for (let i = from + 1; i <= from + size; i++) {
        if (i < from + size && kind(i) === kind(start)) continue;
        map.push(`  ${offsetText(rom.prgStart + start)}  $${hex(part.base + start - from, 4)}  ${String(i - start).padStart(6)} bytes  ${kind(start)}`);
        start = i;
      }
      console.log(`  ${shown(join(out, name))}`);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  writeFileSync(join(out, "map.txt"), `${map.join("\n")}\n`);
  console.log(`Program of ${rom.prgSize} bytes: ${code} ran as code, ${data} were read as data, ${rom.prgSize - code - data} were not reached by any traced run.`);
  console.log(`  ${shown(join(out, "map.txt"))} lists every stretch with its file offset.`);
  if (unseen) console.log(`  ${unseen * PAGE} bytes sit in banks no traced run switched in; they are not listed. Trace a run that reaches them.`);
  console.log("Bytes that no run reached are listed as data, whatever they are. Trace more of the game to turn them into code.");
  return 0;
}
