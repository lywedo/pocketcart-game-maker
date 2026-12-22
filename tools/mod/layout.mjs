// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// What the traces of a project say about its program: which bytes are code, and where the CPU sees each part.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { OPCODES } from "../lib/cpu6502.mjs";
import { fixedAddress } from "../lib/ines.mjs";
import { readJson } from "../lib/project.mjs";

export const CODE = 0x01;
export const DATA = 0x02;
const ENTRY = 0x0c;
const PAGE = 0x1000;

export function traces(project) {
  const dir = project.path("analysis", "trace");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .sort()
    .filter((run) => existsSync(project.path("analysis", "trace", run, "trace.json")) && existsSync(project.path("analysis", "trace", run, "cdl.bin")))
    .map((run) => ({ run, trace: readJson(project.path("analysis", "trace", run, "trace.json")), cdl: readFileSync(project.path("analysis", "trace", run, "cdl.bin")) }));
}

/** One flag byte per program byte, from every trace together; null when nothing has been traced. */
export function codeMap(project, kept = traces(project)) {
  const fitting = kept.filter((t) => t.cdl.length === project.rom.prgSize);
  if (fitting.length === 0) return null;
  const all = Buffer.alloc(project.rom.prgSize);
  for (const { cdl } of fitting) for (let i = 0; i < all.length; i++) all[i] |= cdl[i];
  return all;
}

function instructionStarts(prg, flags) {
  const starts = [];
  let at = 0;
  while (at < prg.length) {
    if (!(flags[at] & CODE)) {
      at++;
      continue;
    }
    starts.push(at);
    at += OPCODES[prg[at]]?.length ?? 1;
  }
  return starts;
}

/** The CPU address of the start of each 4 KB of program, or undefined where no trace saw it mapped. */
export function pageAddresses(project, kept = traces(project)) {
  const { rom, original } = project;
  const pages = new Array(rom.prgSize / PAGE);
  if (fixedAddress(rom, 0) !== null) {
    for (let p = 0; p < pages.length; p++) pages[p] = fixedAddress(rom, p * PAGE);
    return pages;
  }
  const seen = pages.fill(null).map(() => new Map());
  for (const { trace } of kept) {
    for (const [cpuPage, offset, count] of trace.layout) {
      const slot = seen[offset / PAGE];
      if (slot) slot.set(cpuPage * PAGE, (slot.get(cpuPage * PAGE) ?? 0) + count);
    }
  }
  const flags = codeMap(project, kept);
  const prg = original.subarray(rom.prgStart, rom.prgStart + rom.prgSize);
  const jumps = [];
  if (flags) {
    for (const at of instructionStarts(prg, flags)) {
      if (prg[at] === 0x20 || prg[at] === 0x4c) jumps.push(prg[at + 1] | (prg[at + 2] << 8));
    }
  }
  return seen.map((slot, p) => {
    let best;
    let bestScore = -1;
    for (const [base, count] of slot) {
      const landed = jumps.filter((t) => t >= base && t < base + PAGE && flags[p * PAGE + t - base] & ENTRY).length;
      const score = landed * 1e9 + count;
      if (score > bestScore) [best, bestScore] = [base, score];
    }
    return best;
  });
}

export function cpuAddress(pages, prgOffset) {
  const base = pages[Math.floor(prgOffset / PAGE)];
  return base === undefined ? null : base + (prgOffset % PAGE);
}
