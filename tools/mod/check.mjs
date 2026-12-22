// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "../lib/args.mjs";
import { INTERFACE, shown } from "../lib/gates.mjs";
import { ModError, hex, listRuns, num, openProject, readRun } from "../lib/project.mjs";
import { openSite, siteUrl } from "../lib/site.mjs";
import { contactSheet, playRun } from "./bench.mjs";
import { buildMod } from "./build.mjs";

const RAM_END = 0x7ff;
const MOST_PAIRS = 12;

function readExpectations(list, built, runs) {
  if (!Array.isArray(list)) throw new ModError('changes.json: "expect" must be a list');
  return list.map((item, i) => {
    const label = `expectation ${i + 1}`;
    if (item.change !== undefined && !built.summary.some((s) => s.id === item.change)) throw new ModError(`${label} names change ${item.change}, which changes.json does not list`);
    const run = runs.find((r) => r.name === item.run);
    if (!run) throw new ModError(`${label} names run ${item.run}; the runs are ${runs.map((r) => r.name).join(", ")}`);
    if (!run.shots.includes(item.shot)) throw new ModError(`${label}: run ${item.run} has no shot ${item.shot} of its own; its shots are ${run.shots.join(", ")}`);
    if (item.picture !== undefined) {
      if (item.picture !== "changed" && item.picture !== "same") throw new ModError(`${label}: "picture" is "changed" or "same"`);
      return { ...item, label };
    }
    if (item.ram === undefined) throw new ModError(`${label} needs "picture" or "ram"`);
    const ram = num(item.ram, `${label}, ram`);
    if (ram > RAM_END) throw new ModError(`${label}: console RAM is $0000 to $07FF`);
    const tests = Object.keys(TESTS).filter((key) => item[key] !== undefined);
    if (tests.length === 0 && item.compared === undefined) throw new ModError(`${label}: say what the byte must be with "is", "above", "below" or "compared"`);
    if (item.compared !== undefined && !COMPARED[item.compared]) throw new ModError(`${label}: "compared" is "higher", "lower" or "same", against the original game at the same shot`);
    const numbers = Object.fromEntries([...tests, ...(item.was === undefined ? [] : ["was"])].map((key) => [key, num(item[key], `${label}, ${key}`)]));
    return { ...item, ...numbers, label, ram, tests };
  });
}

const TESTS = {
  is: [(got, want) => got === want, "expected"],
  above: [(got, want) => got > want, "expected above"],
  below: [(got, want) => got < want, "expected below"],
};
const COMPARED = {
  higher: (now, then) => now > then,
  lower: (now, then) => now < then,
  same: (now, then) => now === then,
};

function judge(item, original, changed) {
  const before = original.shots.find((s) => s.name === item.shot);
  const after = changed.shots.find((s) => s.name === item.shot);
  const where = `${item.run}/${item.shot}`;
  if (!before || !after) return [false, `${where} was not reached`];
  if (item.picture === "changed") return [before.hash !== after.hash, before.hash !== after.hash ? `the picture at ${where} is different` : `the picture at ${where} did not change`];
  if (item.picture === "same") return [before.hash === after.hash, before.hash === after.hash ? `the picture at ${where} is the same` : `the picture at ${where} changed, and it should not have`];
  const now = after.ram[item.ram];
  const then = before.ram[item.ram];
  const wanted = [...item.tests.map((key) => `${TESTS[key][1]} $${hex(item[key])}`), ...(item.compared ? [`expected ${item.compared === "same" ? "the same as" : `${item.compared} than`} the original`] : [])];
  const said = `$${hex(item.ram, 4)} at ${where} is $${hex(now)} and the original holds $${hex(then)} (${wanted.join(", ")})`;
  if (!item.tests.every((key) => TESTS[key][0](now, item[key]))) return [false, said];
  if (item.compared && !COMPARED[item.compared](now, then)) return [false, said];
  if (item.was !== undefined && then !== item.was) return [false, `${said}, but the original was expected to hold $${hex(item.was)}`];
  return [true, said];
}

export async function run(argv) {
  const args = parseArgs(argv, { values: ["--url"] });
  if (args._.length !== 1) throw Object.assign(new ModError("give the project folder"), { usage: true });
  const project = openProject(args._[0]);
  const built = buildMod(project);
  const runs = listRuns(project).map((name) => readRun(project, name));
  if (runs.length === 0) throw new ModError(`${shown(project.path("runs"))} holds no runs`);
  const expectations = readExpectations(built.expect, built, runs);

  const results = [];
  const add = (group, gate, ok, detail) => results.push({ run: group, gate, ok, detail });
  const total = built.summary.reduce((sum, s) => sum + s.differing, 0);
  add("rom", "changes", true, `${built.summary.length} changes applied, ${total} bytes differ from the original`);
  add("rom", "patch", true, "the BPS and the IPS patch each rebuild the changed ROM from the original");
  const unproven = built.summary.filter((s) => !expectations.some((e) => e.change === s.id)).map((s) => s.id);
  add("rom", "proof", unproven.length === 0, unproven.length ? `no expectation names ${unproven.join(", ")}; say what each change must be seen to do` : "every change is named by an expectation");

  rmSync(project.path("out", "check"), { recursive: true, force: true });
  const out = project.folderFor("out", "check");
  const { page, site, browserVersion, close } = await openSite(args.url ?? siteUrl());
  const record = [];
  const pairs = [];
  try {
    console.log(`PocketCart ${site.url} (build ${site.build}, test interface ${site.version})`);
    const inspect = (bytes) => page.evaluate((data) => window.pocketcartTest.inspect(data), bytes.toString("base64"));
    const before = await inspect(project.original);
    const after = await inspect(built.changed);
    const opens = after.ok && after.platform === "nes";
    add("rom", "opens", opens, opens ? "PocketCart reads the changed ROM as an NES game" : `PocketCart refuses the changed ROM: ${after.reason ?? `it reads it as ${after.platform}`}`);
    if (opens) {
      const same = after.mapper === before.mapper && after.battery === before.battery;
      add("rom", "cartridge", same, same ? `still mapper ${after.mapper}` : `the header changed: mapper ${before.mapper} to ${after.mapper}, battery ${before.battery} to ${after.battery}`);
      for (const run of runs) {
        const original = await playRun(page, project.original, run);
        const changed = await playRun(page, built.changed, run);
        const again = await playRun(page, built.changed, run);
        if (original.crashed) {
          add(run.name, "runs", false, `the original game crashes in this run, so the run proves nothing: ${original.crashed}`);
          continue;
        }
        add(run.name, "runs", changed.crashed === null, changed.crashed === null ? `${changed.frames} frames without a crash` : `the changed game crashed: ${changed.crashed}`);
        if (changed.crashed) continue;
        const prints = (r) => JSON.stringify(r.steps);
        add(run.name, "repeatable", prints(changed) === prints(again), "a second identical run gives the same pictures");
        const differing = [];
        for (const shot of changed.shots) {
          const old = original.shots.find((s) => s.name === shot.name);
          if (!old || old.hash === shot.hash) continue;
          differing.push(shot.name);
          writeFileSync(join(out, `${run.name}-${shot.name}-original.png`), old.png);
          writeFileSync(join(out, `${run.name}-${shot.name}-changed.png`), shot.png);
          pairs.push({ label: `${run.name}/${shot.name}: original`, png: old.png }, { label: `${run.name}/${shot.name}: changed`, png: shot.png });
        }
        for (const item of expectations.filter((e) => e.run === run.name)) add(run.name, "expect", ...judge(item, original, changed));
        record.push({ name: run.name, frames: changed.frames, shots: changed.shots.map((s) => s.name), differing });
        console.log(`  ${run.name}: ${differing.length ? `pictures differ at ${differing.join(", ")}` : "no picture differs"}`);
      }
      if (pairs.length) writeFileSync(join(out, "sheet.png"), await contactSheet(page, pairs.slice(0, MOST_PAIRS * 2), 2));
    }
  } finally {
    await close();
  }

  let current = "";
  for (const g of results) {
    if (g.run !== current) console.log(`\n${g.run}`);
    current = g.run;
    console.log(`  ${g.ok ? "ok  " : "FAIL"} ${g.gate.padEnd(10)} ${g.detail}`);
  }
  const failed = results.filter((g) => !g.ok).length;
  const summary = {
    tool: "pcart-mod check",
    interface: INTERFACE,
    site,
    browser: { engine: "chromium", version: browserVersion },
    original: { sha256: project.meta.rom.sha256 },
    changed: built.sums,
    changes: built.summary,
    passed: failed === 0,
    gates: results,
    runs: record,
  };
  writeFileSync(join(out, "report.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`\n${results.length - failed} of ${results.length} gates passed. Report and before/after pictures: ${shown(out)}`);
  if (pairs.length) console.log(`Look at ${shown(join(out, "sheet.png"))}, original beside changed: a gate can pass on a change that looks wrong.`);
  return failed ? 1 : 0;
}
