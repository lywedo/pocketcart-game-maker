// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "../lib/args.mjs";
import { shown } from "../lib/gates.mjs";
import { applyBps, applyIps, makeBps, makeIps } from "../lib/patch.mjs";
import { readIndexed } from "../lib/png.mjs";
import { ModError, hashes, hex, hexBytes, hexText, num, offsetText, openProject, readJson, resultsOf } from "../lib/project.mjs";
import { loadTable } from "../lib/table.mjs";
import { TILE, sheetBytes, tileFromText } from "../lib/tiles.mjs";

const NAME = /^[a-z0-9-]+$/;
const NOP = 0xea;

function expectOld(original, at, old, id) {
  const found = original.subarray(at, at + old.length);
  if (!found.equals(old)) throw new ModError(`change ${id}: the game does not hold the "old" bytes at ${offsetText(at)}. It holds ${hexText(found)}, not ${hexText(old)}`);
}

function assemble(project, change, at, size) {
  const { id } = change;
  if (change.cpu === undefined) throw new ModError(`change ${id}: an asm change needs "cpu", the CPU address its first byte runs at`);
  const cpu = num(change.cpu, `change ${id}, cpu`);
  let source;
  if (change.source) {
    const file = project.path(change.source);
    if (!existsSync(file)) throw new ModError(`change ${id}: ${change.source} is missing`);
    source = readFileSync(file, "utf8");
  } else if (Array.isArray(change.code)) {
    source = change.code.join("\n");
  } else {
    throw new ModError(`change ${id}: an asm change needs "source" (a file in the project) or "code" (a list of lines)`);
  }
  const scratch = mkdtempSync(join(tmpdir(), "pcart-asm-"));
  try {
    writeFileSync(join(scratch, "patch.s"), `.setcpu "6502"\n${source}\n`);
    writeFileSync(join(scratch, "patch.cfg"), `MEMORY { ROOM: start = $${hex(cpu, 4)}, size = ${size}, file = %O; }\nSEGMENTS { CODE: load = ROOM, type = ro; }\n`);
    for (const [tool, args] of [
      ["ca65", ["-o", "patch.o", "patch.s"]],
      ["ld65", ["-C", "patch.cfg", "-o", "patch.bin", "patch.o"]],
    ]) {
      const done = spawnSync(tool, args, { cwd: scratch, encoding: "utf8" });
      if (done.error?.code === "ENOENT") throw new ModError(`${tool} was not found. Run the tools through ./pcart, whose container has it (see README.md).`);
      if (done.status !== 0) {
        const said = `${done.stderr ?? ""}${done.stdout ?? ""}`.trim();
        const why = /overflow/i.test(said) ? `the code does not fit in ${size} bytes` : said;
        throw new ModError(`change ${id}: ${tool} refused the code: ${why}`);
      }
    }
    return readFileSync(join(scratch, "patch.bin"));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** The byte runs one change writes, as [file offset, bytes]. */
function edits(project, change) {
  const { original } = project;
  const { id } = change;
  if (change.parts !== undefined) {
    if (change.kind !== "bytes" && change.kind !== "text") throw new ModError(`change ${id}: only bytes and text changes take "parts"`);
    if (!Array.isArray(change.parts) || change.parts.length === 0) throw new ModError(`change ${id}: "parts" is a list of places, each with "at", "old" and "new"`);
    return change.parts.flatMap((part) => edits(project, { ...part, parts: undefined, kind: change.kind, id }));
  }
  const at = num(change.at, `change ${id}, at`);
  if (change.kind === "bytes") {
    if (change.old === undefined || change.new === undefined) throw new ModError(`change ${id}: a bytes change needs "old" and "new"`);
    const old = Buffer.from(hexBytes(change.old, `change ${id}, old`));
    const fresh = Buffer.from(hexBytes(change.new, `change ${id}, new`));
    if (old.length !== fresh.length) throw new ModError(`change ${id}: "old" is ${old.length} bytes and "new" is ${fresh.length}; they must be the same length`);
    expectOld(original, at, old, id);
    return [[at, fresh]];
  }
  if (change.kind === "text") {
    if (typeof change.old !== "string" || typeof change.new !== "string") throw new ModError(`change ${id}: a text change needs "old" and "new" as text`);
    const table = loadTable(change.table ? project.path("tables", `${change.table}.tbl`) : null);
    const old = table.encode(change.old);
    let fresh = table.encode(change.new);
    expectOld(original, at, old, id);
    if (fresh.length > old.length) throw new ModError(`change ${id}: the new text is ${fresh.length - old.length} bytes longer than the room the old text leaves`);
    if (fresh.length < old.length) {
      if (typeof change.pad !== "string") throw new ModError(`change ${id}: the new text is shorter than the old; say what fills the rest, for example "pad": " "`);
      const pad = table.encode(change.pad);
      if (pad.length !== 1) throw new ModError(`change ${id}: "pad" must be one character the table turns into one byte`);
      fresh = Buffer.concat([fresh, Buffer.alloc(old.length - fresh.length, pad[0])]);
    }
    return [[at, fresh]];
  }
  if (change.kind === "tiles") {
    if (change.png) {
      const file = project.path(change.png);
      if (!existsSync(file)) throw new ModError(`change ${id}: ${change.png} is missing`);
      return [[at, sheetBytes(readIndexed(file), change.png)]];
    }
    if (!change.tiles || typeof change.tiles !== "object") throw new ModError(`change ${id}: a tiles change needs "tiles" (tile number to 8 rows of text) or "png"`);
    return Object.entries(change.tiles).map(([tile, rows]) => [at + num(tile, `change ${id}, tile`) * TILE, tileFromText(rows, `change ${id}, tile ${tile}`)]);
  }
  if (change.kind === "asm") {
    if (change.free) {
      const size = num(change.size ?? "", `change ${id}, size`);
      const room = original.subarray(at, at + size);
      if (room.length < size || !room.every((b) => b === room[0]) || (room[0] !== 0xff && room[0] !== 0x00)) {
        throw new ModError(`change ${id}: ${offsetText(at)} to ${offsetText(at + size - 1)} is not blank space (all $FF or all $00), so code there would overwrite something`);
      }
      return [[at, assemble(project, change, at, size)]];
    }
    if (change.old === undefined) throw new ModError(`change ${id}: an asm change needs "old", the bytes it replaces, or "free": true with "size" for blank space`);
    const old = Buffer.from(hexBytes(change.old, `change ${id}, old`));
    expectOld(original, at, old, id);
    const code = assemble(project, change, at, old.length);
    return [[at, Buffer.concat([code, Buffer.alloc(old.length - code.length, NOP)])]];
  }
  throw new ModError(`change ${id}: "kind" must be bytes, text, tiles or asm`);
}

/** Applies changes.json to a copy of the original and writes the changed ROM with its patches. */
export function buildMod(project, trial) {
  const list = trial === undefined ? "changes.json" : join("trials", `${trial}.json`);
  const base = resultsOf({ patched: true, trial });
  if (!existsSync(project.path(list))) throw new ModError(`${shown(project.path(list))} is missing`);
  const spec = readJson(project.path(list));
  if (!Array.isArray(spec.changes) || spec.changes.length === 0) throw new ModError(`${shown(project.path(list))} lists no changes yet`);
  const { original } = project;
  const changed = Buffer.from(original);
  const taken = [];
  const summary = [];
  for (const change of spec.changes) {
    if (typeof change.id !== "string" || !NAME.test(change.id)) throw new ModError('every change needs an "id" of lower-case letters, digits and dashes');
    if (summary.some((s) => s.id === change.id)) throw new ModError(`two changes are named ${change.id}`);
    let differing = 0;
    let first = null;
    for (const [at, bytes] of edits(project, change)) {
      if (at < 0 || at + bytes.length > original.length) throw new ModError(`change ${change.id}: ${offsetText(at)} plus ${bytes.length} bytes runs past the end of the file`);
      const clash = taken.find((t) => at < t.to && t.from < at + bytes.length);
      if (clash) throw new ModError(`changes ${clash.id} and ${change.id} both write to ${offsetText(Math.max(at, clash.from))}`);
      taken.push({ from: at, to: at + bytes.length, id: change.id });
      for (let i = 0; i < bytes.length; i++) if (original[at + i] !== bytes[i]) differing++;
      bytes.copy(changed, at);
      first = first === null ? at : Math.min(first, at);
    }
    summary.push({ id: change.id, kind: change.kind, at: first, differing, why: change.why ?? "" });
  }
  const idle = summary.filter((s) => s.differing === 0).map((s) => s.id);
  if (idle.length) throw new ModError(`${idle.length === 1 ? "change" : "changes"} ${idle.join(", ")} would leave the game exactly as it is`);

  const out = project.folderFor(base);
  const files = { rom: join(out, `${project.name}.nes`), bps: join(out, `${project.name}.bps`), ips: join(out, `${project.name}.ips`) };
  writeFileSync(files.rom, changed);
  if (trial !== undefined) return { changed, summary, expect: [], files, sums: hashes(changed) };
  const bps = makeBps(original, changed);
  const ips = makeIps(original, changed);
  if (!applyBps(original, bps).equals(changed) || !applyIps(original, ips).equals(changed)) throw new ModError("a patch did not rebuild the changed ROM; this is a fault in the tool");
  writeFileSync(files.bps, bps);
  writeFileSync(files.ips, ips);
  return { changed, summary, expect: spec.expect ?? [], files, sizes: { bps: bps.length, ips: ips.length }, sums: hashes(changed) };
}

export async function run(argv) {
  const args = parseArgs(argv, { values: ["--trial"] });
  if (args._.length !== 1) throw Object.assign(new ModError("give the project folder"), { usage: true });
  const project = openProject(args._[0]);
  const built = buildMod(project, args.trial);
  const total = built.summary.reduce((sum, s) => sum + s.differing, 0);
  console.log(`Built ${shown(built.files.rom)}: ${built.summary.length} change${built.summary.length === 1 ? "" : "s"}, ${total} bytes differ from the original`);
  for (const s of built.summary) console.log(`  ${s.id.padEnd(18)} ${s.kind.padEnd(6)} ${offsetText(s.at)}  ${String(s.differing).padStart(5)} bytes`);
  console.log(`  sha256   ${built.sums.sha256}`);
  if (args.trial !== undefined) {
    console.log(`A trial build is for looking, not for keeping: play or trace it with --trial ${args.trial}. It gets no patch and is never checked.`);
    return 0;
  }
  console.log(`  patches  ${shown(built.files.bps)} (${built.sizes.bps} bytes), ${shown(built.files.ips)} (${built.sizes.ips} bytes); each rebuilds the changed ROM from the original`);
  console.log(`Next: node tools/pcart-mod.mjs check ${shown(project.root)}`);
  return 0;
}
