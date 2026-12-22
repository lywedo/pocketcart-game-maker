// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "../lib/args.mjs";
import { shown } from "../lib/gates.mjs";
import { writeIndexed } from "../lib/png.mjs";
import { ModError, hex, num, offsetText, openProject } from "../lib/project.mjs";
import { GREYS, TILE, sheetRows, tileToText } from "../lib/tiles.mjs";

const SHEET = 256;
const MOST_AS_TEXT = 16;

export async function run(argv) {
  const args = parseArgs(argv, { values: ["--at", "--count", "--out"], flags: ["--text"] });
  if (args._.length !== 1 || args.at === undefined) throw Object.assign(new ModError("give the project folder and --at <file offset>"), { usage: true });
  const project = openProject(args._[0]);
  const at = num(args.at, "--at");
  const count = args.count === undefined ? (args.text ? 1 : SHEET) : num(args.count, "--count");
  const bytes = project.original.subarray(at, at + count * TILE);
  if (count < 1 || bytes.length < count * TILE) throw new ModError(`${count} tiles from ${offsetText(at)} run past the end of the file`);

  if (args.text) {
    if (count > MOST_AS_TEXT) throw new ModError(`--text shows at most ${MOST_AS_TEXT} tiles at a time`);
    for (let t = 0; t < count; t++) {
      console.log(`tile ${hex(t)} at ${offsetText(at + t * TILE)}`);
      for (const line of tileToText(bytes.subarray(t * TILE))) console.log(`  "${line}",`);
    }
    return 0;
  }
  const out = args.out ? resolve(args.out) : project.path("analysis", "tiles", `at-${hex(at, 6)}.png`);
  mkdirSync(dirname(out), { recursive: true });
  writeIndexed(out, sheetRows(bytes), GREYS);
  console.log(`${count} tiles from ${offsetText(at)}, 16 across: ${shown(out)}`);
  console.log("Open the picture. Real graphics show shapes; anything else looks like noise.");
  return 0;
}
