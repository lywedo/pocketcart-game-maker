// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "../lib/args.mjs";
import { shown } from "../lib/gates.mjs";
import { readRom } from "../lib/ines.mjs";
import { FORMAT, ModError, ORIGINAL, hashes } from "../lib/project.mjs";
import { openSite, siteUrl } from "../lib/site.mjs";

const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SKELETON = join(SKILL, "tools", "mod", "skeleton");
const PUBLIC_FOLDERS = [SKILL, resolve(SKILL, "..", "pocketcart-games")];

const inside = (folder, path) => !relative(folder, path).startsWith("..");

export async function run(argv) {
  const args = parseArgs(argv, { values: ["--name", "--to", "--url"] });
  if (args._.length !== 1) throw Object.assign(new ModError("give the ROM file"), { usage: true });
  const source = resolve(args._[0]);
  if (!existsSync(source)) {
    throw new ModError(`${args._[0]} was not found. The container sees only the folder that holds this repo, so the person's ROM must be copied somewhere inside it first`);
  }
  const bytes = readFileSync(source);
  const rom = readRom(bytes);
  const name = args.name ?? basename(source, extname(source)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (!/^[a-z0-9-]+$/.test(name)) throw new ModError(`a project name uses lower-case letters, digits and dashes; "${name}" does not. Pick one with --name`);
  const target = join(resolve(args.to ?? join(SKILL, "..", "pocketcart-mods")), name);
  const open = PUBLIC_FOLDERS.find((folder) => inside(folder, target));
  if (open) throw new ModError(`${shown(target)} is inside ${shown(open)}, which is published. A mod project holds someone's game and must stay out of it`);
  if (existsSync(target)) throw new ModError(`${shown(target)} already exists; pick another name with --name`);

  const { page, site, close } = await openSite(args.url ?? siteUrl());
  let report;
  try {
    report = await page.evaluate((data) => window.pocketcartTest.inspect(data), bytes.toString("base64"));
  } finally {
    await close();
  }
  if (!report.ok || report.platform !== "nes") {
    const why = report.ok ? `it is a ${report.platform} game, and this workflow handles NES games only` : report.reason;
    throw new ModError(`PocketCart cannot take this file (${why}). This workflow only changes games PocketCart runs`);
  }

  mkdirSync(target, { recursive: true });
  cpSync(SKELETON, target, { recursive: true });
  renameSync(join(target, "gitignore"), join(target, ".gitignore"));
  writeFileSync(join(target, ORIGINAL), bytes);
  const sums = hashes(bytes);
  const meta = { format: FORMAT, name, rom: { file: ORIGINAL, from: basename(source), ...sums, mapper: rom.mapper, battery: rom.battery } };
  writeFileSync(join(target, "mod.json"), `${JSON.stringify(meta, null, 2)}\n`);
  for (const file of ["ANALYSIS.md", "README.md"]) {
    const text = readFileSync(join(target, file), "utf8")
      .replaceAll("{{name}}", name)
      .replaceAll("{{size}}", String(sums.size))
      .replaceAll("{{mapper}}", String(rom.mapper))
      .replaceAll("{{prg}}", String(rom.prgSize))
      .replaceAll("{{chr}}", rom.chrSize ? `${rom.chrSize} bytes of graphics ROM` : "no graphics ROM: the program copies its tiles into graphics RAM")
      .replaceAll("{{sha256}}", sums.sha256);
    writeFileSync(join(target, file), text);
  }

  console.log(`Project ${shown(target)}`);
  console.log(`  ROM      ${sums.size} bytes, mapper ${rom.mapper}, program ${rom.prgSize} bytes, graphics ${rom.chrSize || "in RAM"}${rom.battery ? ", battery save" : ""}`);
  console.log(`  sha256   ${sums.sha256}`);
  console.log(`  PocketCart (build ${site.build}) runs it.`);
  console.log(`Next: node tools/pcart-mod.mjs scan ${shown(target)}`);
  return 0;
}
