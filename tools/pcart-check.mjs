#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Runs a game's test/gates.json on PocketCart and reports which gates pass.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { GatesError, INTERFACE, cheatsByRun, holdPlan, readGates, shown } from "./lib/gates.mjs";
import { SiteError, openSite, siteUrl } from "./lib/site.mjs";

const LAG_EVENT = 0xf0;
const SILENCE = 0.01;
const SPRITES_PER_LINE = 8;
const RANDOM_RAM_SEED = 0x5eed;
const HEADER = 16;
const MAPPERS = {
  0: { name: "NROM", maxSize: HEADER + 32768 + 8192 },
  4: { name: "MMC3", maxSize: HEADER + 65536 + 262144 },
};
const SOLIDS_MARKER = "PCART-SOLID-1";
// PocketCart takes a published game of up to 1 MiB and its header.
const LARGEST_FILE = HEADER + 1048576;
const USAGE = "usage: pcart-check.mjs <game-folder> [--url <address>] [--out <folder>] [--only <run>]";
const PARTIAL = 3;
const BENCH_NEEDS = ["haptics", "cheats"];

function fail(message) {
  console.error(`pcart-check: ${message}`);
  process.exit(2);
}

function parseArgs(argv) {
  const out = { game: null, url: siteUrl(), out: null, only: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--url" || arg === "--out" || arg === "--only") {
      const value = argv[++i];
      if (!value) fail(`${arg} needs a value`);
      out[arg.slice(2)] = value;
    } else if (arg.startsWith("--")) {
      fail(`unknown option ${arg}\n${USAGE}`);
    } else if (out.game) {
      fail("give one game folder");
    } else {
      out.game = arg;
    }
  }
  if (!out.game) fail(USAGE);
  return out;
}

// Runs inside the PocketCart page, so it can use nothing from this file.
async function playOnPocketCart({ rom, options, steps, cheats }) {
  const bench = await window.pocketcartTest.open(rom, options);
  const out = { link: bench.link, unread: [], steps: [], events: [], rumbles: [], haptics: [], fx: null, solids: null, crashed: null };
  if (cheats.length) out.unread = await bench.cheats(cheats);
  if (out.unread.length) {
    bench.close();
    return out;
  }
  const pixelsOf = async (png, area) => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const [x, y, wide, high] = area ?? [0, 0, bitmap.width, bitmap.height];
    return new Uint32Array(ctx.getImageData(x, y, wide, high).data.buffer);
  };
  const countColours = async (png) => {
    const pixels = await pixelsOf(png);
    const seen = new Set();
    for (let i = 0; i < pixels.length && seen.size < 64; i++) seen.add(pixels[i]);
    return seen.size;
  };
  try {
    for (const step of steps) {
      bench.hold(step.hold2, 2);
      bench.audio();
      let spritesPerLine = 0;
      const looks = new Set();
      for (const [frames, held] of step.plan) {
        bench.hold(held, 1);
        for (let f = 0; f < frames; f++) {
          bench.run(1);
          const now = bench.sprites().maxPerLine;
          if (now > spritesPerLine) spritesPerLine = now;
          if (step.watch) looks.add((await pixelsOf(await bench.png(), step.watch)).join());
        }
      }
      const record = { frame: bench.frame, hash: bench.hash(), swing: bench.audio().swing, spritesPerLine };
      if (step.watch) record.looks = looks.size;
      if (step.shot) {
        record.png = await bench.png();
        record.colours = await countColours(record.png);
      }
      out.steps.push(record);
    }
  } catch (e) {
    out.crashed = e instanceof Error ? e.message : String(e);
  }
  out.events = bench.events();
  out.rumbles = bench.rumbles();
  out.haptics = bench.haptics();
  if (typeof bench.fx === "function") out.fx = bench.fx();
  if (typeof bench.solids === "function") out.solids = bench.solids();
  bench.close();
  return out;
}

// Asked of every game: without haptics() a game that sends cues would look like one that sends none.
function missingFromBench(page, rom) {
  return page.evaluate(
    async ([data, names]) => {
      const bench = await window.pocketcartTest.open(data);
      const missing = names.filter((name) => typeof bench[name] !== "function");
      bench.close();
      return missing;
    },
    [rom, BENCH_NEEDS],
  );
}

const hex = (n) => n.toString(16).padStart(2, "0");
const codes = (list) => (list.length ? list.map(hex).join(" ") : "none");

function codeCounts(sent) {
  const counts = {};
  for (const { code } of sent) counts[code] = (counts[code] ?? 0) + 1;
  return counts;
}

function sameCounts(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((code) => (a[code] ?? 0) === (b[code] ?? 0));
}

function countsText(counts) {
  const parts = Object.entries(counts).filter(([, count]) => count > 0);
  return parts.map(([code, count]) => `${code} (${count} times)`).join(", ") || "none";
}

function fingerprint(result) {
  const pictures = result.steps.map((s) => [s.frame, s.hash]);
  return JSON.stringify([result.crashed, pictures, result.events, result.rumbles, result.haptics, result.fx]);
}

function effectsVerdict(expected, sent, site) {
  if (!sent) {
    const why = `this PocketCart is older than Link 3, so it cannot show or record panel effects (${site.url}, build ${site.build})`;
    return { ok: false, detail: `${why}. Not checked: run this again once the site has Link 3` };
  }
  const counts = codeCounts(sent);
  const got = countsText(counts);
  const ok = sameCounts(counts, expected);
  return { ok, detail: ok ? `panel effects ${got}` : `expected panel effects ${countsText(expected)}; got ${got}` };
}

function solidsVerdict(solids, site) {
  if (!solids) return { ok: false, detail: `this PocketCart draws none of the game's live solids: it is older than Link 4, or cannot read them (${site.url}, build ${site.build})` };
  const { drawn, over } = solids;
  return { ok: over === 0, detail: over ? `${over} times a live solid needed more room than its channel has` : `${drawn} pictures of live solids, all within their channels` };
}

function judgeRun(run, cheats, base, again, fills, site, bringsSolids) {
  const gates = [];
  const add = (gate, ok, detail) => gates.push({ run: run.name, gate, ok, detail });
  const expect = run.expect ?? {};
  if (cheats.length) {
    const on = `switched on ${cheats.map((c) => c.id).join(", ")}`;
    const unread = base.unread.map((code) => code.replaceAll("\n", " ")).join(", ");
    add("cheats", !unread, unread ? `PocketCart cannot read the cheat code ${unread}, so the run was not played` : on);
    if (unread) return gates;
  }
  const frames = base.steps.at(-1)?.frame ?? 0;
  add("runs", base.crashed === null, base.crashed === null ? `${frames} frames without a crash` : `crashed: ${base.crashed}`);
  if (base.crashed !== null) return gates;

  const lag = base.events.filter((e) => e.code === LAG_EVENT);
  const maxLag = expect.maxLag ?? 0;
  add("speed", lag.length <= maxLag, lag.length ? `${lag.length} late frames, first at frame ${lag[0].frame} (limit ${maxLag})` : "no late frames");

  const seen = base.events.filter((e) => e.code !== LAG_EVENT).map((e) => e.code);
  if (expect.events) {
    const ok = seen.length === expect.events.length && seen.every((c, i) => c === expect.events[i]);
    add("events", ok, ok ? `events ${codes(seen)}` : `expected events ${codes(expect.events)}, got ${codes(seen)}`);
  }
  if (expect.rumbles !== undefined) {
    add("rumble", base.rumbles.length === expect.rumbles, `${base.rumbles.length} rumbles (expected ${expect.rumbles})`);
  }
  if (expect.haptics) {
    const felt = codeCounts(base.haptics);
    const ok = sameCounts(felt, expect.haptics);
    const got = countsText(felt);
    add("haptics", ok, ok ? `haptic cues ${got}` : `expected haptic cues ${countsText(expect.haptics)}; got ${got}`);
  }
  if (expect.fx) {
    const { ok, detail } = effectsVerdict(expect.fx, base.fx, site);
    add("effects", ok, detail);
  }

  if (bringsSolids) {
    const { ok, detail } = solidsVerdict(base.solids, site);
    add("solids", ok, detail);
  }

  const limit = expect.spritesPerLine ?? SPRITES_PER_LINE;
  const worst = Math.max(...base.steps.map((s) => s.spritesPerLine));
  add("sprites", worst <= limit, `at most ${worst} sprites on one line (limit ${limit})`);

  run.steps.forEach((step, i) => {
    const got = base.steps[i];
    if (!got) return;
    if (step.sound === true) add("sound", got.swing >= SILENCE, `step ${i + 1} should make sound (level ${got.swing.toFixed(3)})`);
    if (step.sound === false) add("sound", got.swing < SILENCE, `step ${i + 1} should be silent (level ${got.swing.toFixed(3)})`);
    if (step.shot) add("picture", got.colours >= 2, `shot ${step.shot} shows ${got.colours} colours`);
    if (step.views) {
      const { area, least } = step.views;
      add("views", got.looks >= least, `step ${i + 1} shows ${got.looks} different pictures in the area ${area.join(", ")} (at least ${least})`);
    }
  });

  const same = fingerprint(again) === fingerprint(base);
  add("repeatable", same, "a second identical run gives the same pictures, events, cues and effects");
  const differing = fills.filter((f) => fingerprint(f.result) !== fingerprint(base)).map((f) => f.label);
  const memory = differing.length ? `the run changes when RAM starts as ${differing.join(", ")}` : "the run does not depend on what RAM held at power on";
  add("memory", differing.length === 0, memory);
  return gates;
}

function judgeRom(report, expect, bringsSolids) {
  const gates = [];
  const add = (gate, ok, detail) => gates.push({ run: "rom", gate, ok, detail });
  const opens = report.ok && report.platform === "nes";
  add("opens", opens, report.ok ? `PocketCart reads it as ${report.platform}` : `PocketCart refuses it: ${report.reason}`);
  if (!opens) return gates;
  const mapper = MAPPERS[report.mapper];
  add("mapper", mapper !== undefined, mapper ? `mapper ${report.mapper} (${mapper.name})` : `mapper ${report.mapper} is not one this skill builds for`);
  const limit = bringsSolids ? LARGEST_FILE : mapper?.maxSize;
  if (mapper) add("size", report.size <= limit, `${report.size} bytes (limit ${limit})`);
  add("link", report.link, report.link ? "carries the PocketCart Link marker" : "the PocketCart Link marker is missing");
  const battery = expect?.battery ?? false;
  add("battery", report.battery === battery, `battery save ${report.battery ? "on" : "off"} (expected ${battery ? "on" : "off"})`);
  return gates;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const folder = resolve(args.game);
  const gates = readGates(folder);
  const cheatsFor = cheatsByRun(folder, gates);
  if (args.only && !gates.runs.some((run) => run.name === args.only)) {
    fail(`test/gates.json has no run named ${args.only}`);
  }
  const romPath = join(folder, gates.rom);
  if (!existsSync(romPath)) fail(`${shown(romPath)} is missing; build the game first: node ${shown(join(folder, "tools", "build.mjs"))}`);
  const file = readFileSync(romPath);
  const bringsSolids = file.includes(SOLIDS_MARKER);
  const rom = file.toString("base64");
  const outDir = resolve(args.out ?? join(folder, "test", "out"));
  mkdirSync(outDir, { recursive: true });

  const { page, site, label, browserVersion, close } = await openSite(args.url);
  const results = [];
  const runs = [];
  let report;
  try {
    console.log(`PocketCart ${site.url} (build ${site.build}, test interface ${site.version})`);
    console.log(`Browser ${label}, version ${browserVersion}`);

    report = await page.evaluate((data) => window.pocketcartTest.inspect(data), rom);
    console.log(`ROM ${gates.rom}: ${report.size} bytes, sha256 ${report.sha256}`);
    results.push(...judgeRom(report, gates.expect, bringsSolids));

    if (results.every((g) => g.ok)) {
      const chosen = gates.runs.filter((run) => !args.only || run.name === args.only);
      const missing = await missingFromBench(page, rom);
      if (missing.length) {
        const names = missing.map((name) => `${name}()`).join(" or ");
        const where = `this PocketCart build is too old (${site.url}, build ${site.build})`;
        throw new SiteError(`${where}: its bench has no ${names}`);
      }
      for (const run of chosen) {
        const cheats = cheatsFor.get(run.name);
        const cheatCodes = cheats.map((cheat) => cheat.code.join("\n"));
        const steps = run.steps.map((step) => ({ plan: holdPlan(step), hold2: step.hold2 ?? [], shot: Boolean(step.shot) }));
        const play = (options, played = steps) => page.evaluate(playOnPocketCart, { rom, options, steps: played, cheats: cheatCodes });
        const base = await play({}, steps.map((step, i) => ({ ...step, watch: run.steps[i].views?.area ?? null })));
        const again = await play({});
        const fills = [
          { label: "all zero", result: await play({ ramFill: 0 }) },
          { label: "random", result: await play({ ramFill: "random", seed: RANDOM_RAM_SEED }) },
        ];
        results.push(...judgeRun(run, cheats, base, again, fills, site, bringsSolids));
        const shots = [];
        base.steps.forEach((step, i) => {
          const name = run.steps[i].shot;
          if (!name || !step.png) return;
          const file = `${run.name}-${name}.png`;
          writeFileSync(join(outDir, file), Buffer.from(step.png, "base64"));
          shots.push(file);
        });
        runs.push({
          name: run.name,
          cheats,
          crashed: base.crashed,
          steps: base.steps.map(({ frame, hash, swing, spritesPerLine }) => ({ frame, hash, swing: Number(swing.toFixed(4)), spritesPerLine })),
          events: base.events,
          rumbles: base.rumbles,
          haptics: base.haptics,
          ...(base.fx ? { fx: base.fx } : {}),
          shots,
        });
      }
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
  if (args.only) {
    console.log(`\n${results.length - failed} of ${results.length} gates passed for the ROM and run ${args.only}.`);
    console.log("This was a partial run: no report was written, and it does not count as a pass.");
    process.exit(failed ? 1 : PARTIAL);
  }
  const passed = failed === 0;
  const summary = {
    tool: "pcart-check",
    interface: INTERFACE,
    site,
    browser: { engine: "chromium", version: browserVersion },
    rom: { path: gates.rom, ...report },
    passed,
    gates: results,
    runs,
  };
  writeFileSync(join(outDir, "report.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`\n${results.length - failed} of ${results.length} gates passed. Report and screenshots: ${shown(outDir)}`);
  process.exit(passed ? 0 : 1);
}

main().catch((e) => fail(e instanceof GatesError || e instanceof SiteError ? e.message : (e.stack ?? String(e))));
