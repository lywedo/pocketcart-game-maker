// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "../lib/args.mjs";
import { ModError, hex, hexBytes, hexText, num, offsetText, openProject } from "../lib/project.mjs";
import { loadTable } from "../lib/table.mjs";
import { cpuAddress, pageAddresses } from "./layout.mjs";

const MOST = 40;
const CONTEXT = 16;
const KINDS = ["hex", "text", "relative", "pointer", "screen"];

function search(bytes, from, to, pattern) {
  const hits = [];
  for (let at = from; at + pattern.length <= to; at++) {
    let i = 0;
    while (i < pattern.length && (pattern[i] === null || bytes[at + i] === pattern[i])) i++;
    if (i === pattern.length) hits.push(at);
  }
  return hits;
}

/** Text whose letters keep their alphabet order in the game's own codes: only the steps between letters are matched. */
function relative(bytes, from, to, text) {
  if (!/^(?:[A-Z]{4,}|[a-z]{4,}|[0-9]{4,})$/.test(text) || new Set(text).size < 3) {
    throw new ModError("--relative needs one word of at least four capitals, four small letters or four digits, with three or more different characters");
  }
  const steps = Array.from({ length: text.length - 1 }, (_, i) => text.charCodeAt(i + 1) - text.charCodeAt(i));
  const hits = [];
  for (let at = from; at + text.length <= to; at++) {
    if (steps.every((step, i) => bytes[at + i + 1] - bytes[at + i] === step)) hits.push(at);
  }
  return hits;
}

function screenTiles(project, spec) {
  const m = /^([a-z0-9-]+)\/([a-z0-9-]+):(\d+),(\d+),(\d+)$/.exec(spec);
  if (!m) throw new ModError("--screen takes run/shot:row,column,length, for example boot/title:13,10,11");
  const [, run, shot, row, column, length] = m;
  const file = project.path("analysis", "trace", run, `${shot}.bin`);
  if (!existsSync(file)) throw new ModError(`there is no traced shot ${run}/${shot}; run "pcart-mod.mjs trace" on that run first`);
  const start = Number(row) * 32 + Number(column);
  if (Number(row) > 29 || Number(column) + Number(length) > 32 || Number(length) < 2) throw new ModError("--screen: a row is 0 to 29, and column plus length must stay within 32");
  return [...readFileSync(file).subarray(start, start + Number(length))];
}

export async function run(argv) {
  const args = parseArgs(argv, { values: ["--hex", "--text", "--table", "--relative", "--pointer", "--screen"] });
  const kinds = KINDS.filter((k) => args[k] !== undefined);
  if (args._.length !== 1 || kinds.length !== 1) throw Object.assign(new ModError("give the project folder and one of --hex, --text, --relative, --pointer, --screen"), { usage: true });
  const project = openProject(args._[0]);
  const { original: bytes, rom } = project;
  const prgEnd = rom.prgStart + rom.prgSize;
  const end = rom.chrStart + rom.chrSize;
  const pages = pageAddresses(project);

  let hits;
  let length;
  let note = null;
  if (args.hex !== undefined) {
    const pattern = hexBytes(args.hex, "--hex", true);
    hits = search(bytes, rom.prgStart, end, pattern);
    length = pattern.length;
  } else if (args.text !== undefined) {
    const pattern = [...loadTable(args.table ? project.path("tables", `${args.table}.tbl`) : null).encode(args.text)];
    hits = search(bytes, rom.prgStart, end, pattern);
    length = pattern.length;
    if (hits.length === 0 && !args.table) note = "Nothing as plain ASCII. The game may use its own character codes: try --relative with one word from the screen, or --screen on a traced shot.";
  } else if (args.relative !== undefined) {
    hits = relative(bytes, rom.prgStart, prgEnd, args.relative);
    length = args.relative.length;
  } else if (args.pointer !== undefined) {
    const address = num(args.pointer, "--pointer");
    hits = search(bytes, rom.prgStart, prgEnd, [address & 0xff, address >> 8]);
    length = 2;
    note = "A two-byte match can be chance. Trust one only when the bytes around it look like a table of addresses, or a trace shows them read.";
  } else {
    const pattern = screenTiles(project, args.screen);
    hits = search(bytes, rom.prgStart, end, pattern);
    length = pattern.length;
    console.log(`The screen holds tiles ${hexText(pattern)} there.`);
    if (hits.length === 0) note = "The ROM does not hold those tile numbers in a row. The text may be stored with an offset, packed, or built by code: watch the reads while the screen is drawn (trace --rom-reads).";
  }

  console.log(`${hits.length} match${hits.length === 1 ? "" : "es"}.`);
  for (const at of hits.slice(0, MOST)) {
    const inProgram = at < prgEnd;
    const cpu = inProgram ? cpuAddress(pages, at - rom.prgStart) : null;
    const where = inProgram ? (cpu === null ? "program, CPU address not known yet" : `CPU $${hex(cpu, 4)}`) : "graphics";
    const shownBytes = bytes.subarray(at, Math.min(end, at + Math.max(length, CONTEXT)));
    const extra = args.relative !== undefined ? `  so "${args.relative[0]}" is $${hex(bytes[at])}` : "";
    console.log(`  ${offsetText(at)}  ${where.padEnd(12)}  ${hexText(shownBytes)}${extra}`);
  }
  if (hits.length > MOST) console.log(`  ... and ${hits.length - MOST} more.`);
  if (note) console.log(note);
  return hits.length ? 0 : 1;
}
