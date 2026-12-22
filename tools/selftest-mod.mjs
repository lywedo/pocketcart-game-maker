#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Runs every mod command on the template's placeholder game and checks what each one gives.
// The fixtures in tools/mod/selftest/ name offsets in that game: update them whenever the template's ROM changes.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATE = join(ROOT, "template", "nes-nrom");
const FIXTURES = join(ROOT, "tools", "mod", "selftest");
const MOD = join(ROOT, "tools", "pcart-mod.mjs");
const NAME = "selftest";

let failures = 0;
let count = 0;

function node(script, ...args) {
  const done = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  return { status: done.status, text: `${done.stdout ?? ""}${done.stderr ?? ""}` };
}

function verdict(name, problems, output) {
  count++;
  if (problems.length === 0) {
    console.log(`  ok   ${name}`);
    return true;
  }
  failures++;
  console.log(`  FAIL ${name}: ${problems.join("; ")}`);
  for (const line of output.trim().split("\n").slice(-6)) console.log(`         | ${line}`);
  return false;
}

/** Runs one mod command and tests its exit code, its output, the files it wrote and what they hold. */
function step(project, name, args, { status = 0, says = [], matches = [], files = [], holds = [] } = {}) {
  const done = node(MOD, ...args);
  const problems = [];
  if (done.status !== status) problems.push(`it exited ${done.status}, not ${status}`);
  for (const text of says) if (!done.text.includes(text)) problems.push(`its output lacks "${text}"`);
  for (const pattern of matches) if (!pattern.test(done.text)) problems.push(`its output does not match ${pattern}`);
  for (const file of files) if (!existsSync(join(project, file))) problems.push(`${file} was not written`);
  for (const [file, text] of holds) {
    const path = join(project, file);
    if (!existsSync(path) || !readFileSync(path, "utf8").includes(text)) problems.push(`${file} lacks "${text}"`);
  }
  return verdict(name, problems, done.text);
}

function buildTemplate(scratch) {
  const copy = join(scratch, "template");
  cpSync(TEMPLATE, copy, {
    recursive: true,
    filter: (from) => !from.slice(TEMPLATE.length).split(sep).some((part) => part === "build" || part === "out"),
  });
  const done = node(join(copy, "tools", "build.mjs"));
  const rom = join(copy, "build", "pocketcart-template.nes");
  return verdict("the template builds", done.status === 0 && existsSync(rom) ? [] : ["no ROM came out"], done.text) ? rom : null;
}

function main() {
  const scratch = mkdtempSync(join(tmpdir(), "pcart-selftest-"));
  try {
    console.log("pcart-mod self-test, on the template's placeholder game");
    const rom = buildTemplate(scratch);
    if (!rom) return;
    const project = join(scratch, "mods", NAME);
    const p = project;

    step(p, "new refuses a folder that is published", ["new", rom, "--name", "x", "--to", join(ROOT, "build")], { status: 2, says: ["is published"] });
    if (!step(p, "new", ["new", rom, "--name", NAME, "--to", join(scratch, "mods")], { files: ["mod.json", "original.nes", ".gitignore", "runs/boot.json"] })) return;
    cpSync(FIXTURES, project, { recursive: true });

    step(p, "scan", ["scan", p], { files: ["analysis/scan/rom.json", "analysis/scan/chr-00.png"], holds: [["analysis/scan/blank.txt", "0x000A2C"]] });
    step(p, "play", ["play", p], { files: ["analysis/runs/stars/won.png", "analysis/runs/stars/sheet.png", "analysis/runs/boot/run.json"] });
    step(p, "ram search", ["ram", p, "stars/one-star - stars/at-star = 1", "stars/two-stars - stars/one-star = 1", "stars/won - stars/two-stars = 1"], { says: ["1 of 2048", "$042B"] });
    step(p, "ram --show", ["ram", p, "--show", "0x42B"], { matches: [/stars\/won\s+\d+\s+03/] });
    step(p, "ram refuses an unknown shot", ["ram", p, "stars/nowhere = 1"], { status: 2, says: ["is not a shot"] });
    step(p, "trace", ["trace", p, "stars", "--writes", "0x42B", "--rom-reads", "0x9C4-0x9CE"], {
      files: ["analysis/trace/stars/cdl.bin", "analysis/trace/stars/won.txt", "analysis/trace/stars/won-tiles-1000.png"],
      holds: [["analysis/trace/stars/watch.txt", "INC $042B"]],
    });
    step(p, "trace of the first screen", ["trace", p, "boot"], { holds: [["analysis/trace/boot/first-screen.txt", "50 52 45 53 53"]] });
    step(p, "disasm", ["disasm", p], { says: ["ran as code"], files: ["analysis/disasm/prg-00000-at-8000.s"], holds: [["analysis/disasm/prg-00000-at-8000.s", "file 0x000490"]] });
    step(p, "find --text", ["find", p, "--text", "PRESS START"], { says: ["1 match", "0x0009C4"] });
    step(p, "find --relative", ["find", p, "--relative", "START"], { says: ["0x0009CA"] });
    step(p, "find --screen", ["find", p, "--screen", "boot/first-screen:13,10,11"], { says: ["0x0009C4"] });
    step(p, "find --hex with a wildcard", ["find", p, "--hex", "EE ?? 04"], { says: ["0x000490", "CPU $8480"] });
    step(p, "tiles as text", ["tiles", p, "--at", "0x009010", "--count", "4", "--text"], { says: ["tile 02"] });
    step(p, "tiles as a picture", ["tiles", p, "--at", "0x009010"], { files: ["analysis/tiles/at-009010.png"] });

    step(p, "build", ["build", p], { says: ["6 changes"], files: [`out/${NAME}.nes`, `out/${NAME}.bps`, `out/${NAME}.ips`] });
    step(p, "check passes", ["check", p], { says: ["gates passed"], files: ["out/check/sheet.png"], holds: [["out/check/report.json", '"passed": true']] });
    step(p, "build stops when the old bytes are not there", ["build", p, "--trial", "wrong-offset"], { status: 2, says: ["does not hold"] });
    step(p, "trial build", ["build", p, "--trial", "head-start"], { says: ["gets no patch"], files: [`out/trials/head-start/${NAME}.nes`] });
    step(p, "play a trial build", ["play", p, "start", "--trial", "head-start"], { files: ["out/trials/head-start/runs/start/play.png"] });
    step(p, "ram of a trial build", ["ram", p, "--trial", "head-start", "--show", "0x42B"], { matches: [/start\/play\s+\d+\s+02/] });
    step(p, "trace the built mod", ["trace", p, "start", "--patched"], { files: ["out/trace/start/play.txt"] });

    const changes = join(project, "changes.json");
    const good = readFileSync(changes, "utf8");
    const edit = (change) => {
      const spec = JSON.parse(good);
      change(spec);
      writeFileSync(changes, JSON.stringify(spec, null, 2));
    };
    edit((spec) => (spec.expect.find((e) => e.change === "head-start").is = 3));
    step(p, "check fails on a wrong expectation", ["check", p], { status: 1, says: ["FAIL expect"] });
    edit((spec) => (spec.expect = spec.expect.filter((e) => e.change !== "text-colour")));
    step(p, "check fails when a change has no expectation", ["check", p], { status: 1, says: ["no expectation names text-colour"] });
    writeFileSync(changes, good);

    step(p, "report", ["report", p], { says: ["2 diagrams drawn"], files: ["analysis/report/diagram-1.png", "analysis/report/diagram-2.png"], holds: [["report.html", "<svg"]] });
    const analysis = join(project, "ANALYSIS.md");
    const page = readFileSync(analysis, "utf8");
    writeFileSync(analysis, page.replace("flowchart TD", "flowchart TD\n  broken[["));
    step(p, "report names a diagram that cannot be drawn", ["report", p], { status: 2, says: ["could not draw 1 of 2"] });
    writeFileSync(analysis, `${page}\n![Nothing](analysis/runs/boot/nothing.png)\n`);
    step(p, "report names a picture that is missing", ["report", p], { status: 2, says: ["nothing.png"] });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    console.log(`\n${count - failures} of ${count} self-test steps passed.`);
  }
}

main();
process.exit(failures ? 1 : 0);
