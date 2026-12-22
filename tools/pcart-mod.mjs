#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Studies a ROM the person supplies and changes it. The steps are in docs/MODDING.md.

import { GatesError } from "./lib/gates.mjs";
import { RomError } from "./lib/ines.mjs";
import { PatchError } from "./lib/patch.mjs";
import { PngError } from "./lib/png.mjs";
import { ModError } from "./lib/project.mjs";
import { SiteError } from "./lib/site.mjs";
import { TableError } from "./lib/table.mjs";
import { TileError } from "./lib/tiles.mjs";

const COMMANDS = {
  new: ["<rom file> [--name <name>] [--to <folder>]", "start a project from the person's ROM"],
  scan: ["<project>", "read the file itself: header, graphics, plain text, unused space"],
  play: ["<project> [<run> ...] [--patched | --trial <name>]", "play runs on PocketCart; keep pictures and memory at each shot"],
  ram: ["<project> <condition> ... | --show <address> [--patched | --trial <name>]", "search the memory kept by play"],
  trace: ["<project> <run> [--writes <ram>,...] [--reads <ram>,...] [--rom-reads <file offsets>,...] [--patched | --trial <name>]", "play a run in Mesen; record code, data and screens"],
  find: ["<project> --hex|--text|--relative|--pointer|--screen <what>", "search the ROM"],
  tiles: ["<project> --at <offset> [--count <n>] [--text] [--out <png>]", "show any part of the ROM as tiles"],
  disasm: ["<project>", "write the program as assembly, using what trace recorded"],
  build: ["<project> [--trial <name>]", "apply changes.json; write the changed ROM and its patches"],
  check: ["<project>", "prove the changed ROM on PocketCart"],
  report: ["<project>", "turn ANALYSIS.md into report.html with drawn diagrams"],
};
const EXPECTED = [ModError, GatesError, RomError, PatchError, PngError, SiteError, TableError, TileError];

function usage() {
  const width = Math.max(...Object.keys(COMMANDS).map((c) => c.length));
  return ["usage: pcart-mod.mjs <command> ...", "", ...Object.entries(COMMANDS).map(([c, [args, what]]) => `  ${c.padEnd(width)}  ${what}\n  ${" ".repeat(width)}    ${c} ${args}`)].join("\n");
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || !(command in COMMANDS)) {
    console.error(command ? `pcart-mod: there is no command "${command}"\n\n${usage()}` : usage());
    process.exit(2);
  }
  const { run } = await import(`./mod/${command}.mjs`);
  try {
    process.exit((await run(rest)) ?? 0);
  } catch (e) {
    if (!EXPECTED.some((kind) => e instanceof kind)) throw e;
    console.error(`pcart-mod ${command}: ${e.message}`);
    if (e instanceof ModError && e.usage) console.error(`usage: pcart-mod.mjs ${command} ${COMMANDS[command][0]}`);
    process.exit(2);
  }
}

main().catch((e) => {
  console.error(`pcart-mod: ${e.stack ?? e}`);
  process.exit(2);
});
