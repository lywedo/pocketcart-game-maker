// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "../lib/args.mjs";
import { shown } from "../lib/gates.mjs";
import { ModError, hashes, listRuns, openProject, pickRom, readRun } from "../lib/project.mjs";
import { openSite, siteUrl } from "../lib/site.mjs";
import { contactSheet, playRun } from "./bench.mjs";

export async function run(argv) {
  const args = parseArgs(argv, { values: ["--url", "--trial"], flags: ["--patched"] });
  if (args._.length < 1) throw Object.assign(new ModError("give the project folder"), { usage: true });
  const project = openProject(args._[0]);
  const names = args._.length > 1 ? args._.slice(1) : listRuns(project);
  if (names.length === 0) throw new ModError(`${shown(project.path("runs"))} holds no runs`);
  const runs = names.map((name) => readRun(project, name));
  const rom = pickRom(project, args);
  const sha256 = hashes(rom.bytes).sha256;

  const { page, site, close } = await openSite(args.url ?? siteUrl());
  let crashed = 0;
  try {
    console.log(`PocketCart ${site.url} (build ${site.build}), playing ${shown(rom.path)}`);
    for (const run of runs) {
      const result = await playRun(page, rom.bytes, run);
      rmSync(project.path(rom.base, "runs", run.name), { recursive: true, force: true });
      const out = project.folderFor(rom.base, "runs", run.name);
      for (const shot of result.shots) writeFileSync(join(out, `${shot.name}.png`), shot.png);
      if (result.shots.length > 1) {
        writeFileSync(join(out, "sheet.png"), await contactSheet(page, result.shots.map((s) => ({ label: `${s.name}  (frame ${s.frame})`, png: s.png }))));
      }
      const record = {
        run: run.name,
        rom: sha256,
        site,
        frames: result.frames,
        crashed: result.crashed,
        steps: result.steps,
        shots: result.shots.map(({ name, frame, hash, ram, oam }) => ({
          name,
          frame,
          hash,
          file: `${name}.png`,
          ram: Buffer.from(ram).toString("hex"),
          oam: Buffer.from(oam).toString("hex"),
        })),
      };
      writeFileSync(join(out, "run.json"), `${JSON.stringify(record)}\n`);
      if (result.crashed) crashed++;
      console.log(`  ${result.crashed ? "FAIL" : "ok  "} ${run.name.padEnd(14)} ${result.frames} frames, ${result.shots.length} shots${result.crashed ? `, crashed: ${result.crashed}` : ""}`);
      for (const shot of result.shots) console.log(`         frame ${String(shot.frame).padStart(6)}  ${shown(join(out, `${shot.name}.png`))}`);
      if (result.shots.length > 1) console.log(`         all of them    ${shown(join(out, "sheet.png"))}`);
    }
  } finally {
    await close();
  }
  console.log("Look at the pictures before you write about them.");
  return crashed ? 1 : 0;
}
