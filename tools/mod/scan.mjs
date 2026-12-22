// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "../lib/args.mjs";
import { shown } from "../lib/gates.mjs";
import { fixedAddress, vectors } from "../lib/ines.mjs";
import { writeIndexed } from "../lib/png.mjs";
import { ModError, hex, offsetText, openProject } from "../lib/project.mjs";
import { GREYS, sheetRows } from "../lib/tiles.mjs";

const PAGE = 4096;
const MIN_TEXT = 5;
const MIN_BLANK = 32;
const MOST_LINES = 2000;

function strings(bytes, from, to) {
  const found = [];
  let start = -1;
  for (let at = from; at <= to; at++) {
    const printable = at < to && bytes[at] >= 0x20 && bytes[at] <= 0x7e;
    if (printable && start < 0) start = at;
    if (!printable && start >= 0) {
      if (at - start >= MIN_TEXT) found.push([start, bytes.toString("latin1", start, at)]);
      start = -1;
    }
  }
  return found;
}

function blanks(bytes, from, to) {
  const found = [];
  let start = from;
  for (let at = from + 1; at <= to; at++) {
    if (at < to && bytes[at] === bytes[start]) continue;
    if (at - start >= MIN_BLANK && (bytes[start] === 0xff || bytes[start] === 0x00)) found.push([start, at - start, bytes[start]]);
    start = at;
  }
  return found;
}

export async function run(argv) {
  const args = parseArgs(argv);
  if (args._.length !== 1) throw Object.assign(new ModError("give the project folder"), { usage: true });
  const project = openProject(args._[0]);
  const { original: bytes, rom } = project;
  const out = project.folderFor("analysis", "scan");
  const prgEnd = rom.prgStart + rom.prgSize;
  const at = vectors(bytes, rom);
  const where = (prgOffset) => {
    const cpu = fixedAddress(rom, prgOffset);
    return cpu === null ? "" : ` (CPU $${hex(cpu, 4)})`;
  };

  const pages = [];
  for (let start = 0; start < rom.chrSize; start += PAGE) {
    const file = `chr-${String(start / PAGE).padStart(2, "0")}.png`;
    writeIndexed(join(out, file), sheetRows(bytes.subarray(rom.chrStart + start, rom.chrStart + start + PAGE)), GREYS);
    pages.push({ page: start / PAGE, file, offset: rom.chrStart + start });
  }

  const text = strings(bytes, rom.prgStart, prgEnd);
  writeFileSync(
    join(out, "strings.txt"),
    `${text.slice(0, MOST_LINES).map(([offset, s]) => `${offsetText(offset)}  ${s}`).join("\n")}\n`,
  );
  const blank = blanks(bytes, rom.prgStart, prgEnd);
  writeFileSync(
    join(out, "blank.txt"),
    `${blank.map(([offset, length, value]) => `${offsetText(offset)}  ${String(length).padStart(6)} bytes of $${hex(value)}${where(offset - rom.prgStart)}`).join("\n")}\n`,
  );
  const facts = {
    size: bytes.length,
    mapper: rom.mapper,
    nes2: rom.nes2,
    battery: rom.battery,
    trainer: rom.trainer,
    mirroring: rom.mirroring,
    program: { offset: rom.prgStart, size: rom.prgSize },
    graphics: { offset: rom.chrStart, size: rom.chrSize, pages },
    vectors: at,
    bytesAfterTheRom: rom.extra,
  };
  writeFileSync(join(out, "rom.json"), `${JSON.stringify(facts, null, 2)}\n`);

  console.log(`ROM ${bytes.length} bytes, mapper ${rom.mapper}, ${rom.mirroring} mirroring${rom.battery ? ", battery save" : ""}${rom.trainer ? ", trainer" : ""}`);
  console.log(`  program   ${offsetText(rom.prgStart)} to ${offsetText(prgEnd - 1)} (${rom.prgSize} bytes)${fixedAddress(rom, 0) === null ? "; banks move, so run a trace to learn their CPU addresses" : `, at CPU $${hex(fixedAddress(rom, 0), 4)}`}`);
  console.log(
    rom.chrSize
      ? `  graphics  ${offsetText(rom.chrStart)} to ${offsetText(rom.chrStart + rom.chrSize - 1)} (${rom.chrSize} bytes): ${pages.length} tile sheets, chr-00.png to ${pages.at(-1).file}`
      : "  graphics  none in the ROM: the program writes tiles to graphics RAM. Trace a run to see them, then look for them with the tiles command",
  );
  console.log(`  vectors   reset $${hex(at.reset, 4)}, NMI $${hex(at.nmi, 4)}, IRQ $${hex(at.irq, 4)}`);
  console.log(`  text      ${text.length} runs of plain ASCII, ${MIN_TEXT} characters or longer (strings.txt)${text.length ? "" : ": the game most likely uses its own character codes"}`);
  console.log(`  blank     ${blank.length} runs of ${MIN_BLANK} or more equal bytes in the program (blank.txt)`);
  if (rom.extra) console.log(`  note      ${rom.extra} bytes follow the ROM data in the file`);
  console.log(`Written to ${shown(out)}`);
  return 0;
}
