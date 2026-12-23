#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Checks that this machine can build a game and test it on PocketCart, and says how to fix what is missing.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { INTERFACE } from "./lib/gates.mjs";
import { HOLD_LUA, findMesen, runMesen } from "./lib/mesen.mjs";
import { PLACEHOLDER, TEMPLATES, copyTemplate } from "./lib/template.mjs";

const DEFAULT_URL = "https://game.lywedo.com/";
const NODE_MAJOR = 22;
// What each template builds to with the cc65 2.19 release. Update a line whenever that template's ROM changes.
const RELEASE_ROMS = {
  "nes-mmc3": "2632eb0c1961a9a8411d28d7d96ddaac5bd0d2494879d5bac9937d5ff9baefa3",
  "nes-nrom": "2ab12b13310061d376dc4ba7b03d6ddc44a6d85c5fad473f1ad68e774c169e7d",
};
const CC65_TOOLS = ["cc65", "ca65", "ld65"];
const USE_PCART = "Run the tools through ./pcart, whose container has everything (see README.md)";
const USAGE = "usage: doctor.mjs [--url <address>] [--strict]";

let failures = 0;

function say(state, name, detail) {
  if (state === "FAIL") failures++;
  console.log(`  ${state.padEnd(4)} ${name.padEnd(10)} ${detail}`);
}

function parseArgs(argv) {
  const out = { url: process.env.POCKETCART_URL ?? DEFAULT_URL, strict: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--strict") out.strict = true;
    else if (argv[i] === "--url" && argv[i + 1]) out.url = argv[++i];
    else {
      console.error(USAGE);
      process.exit(2);
    }
  }
  return out;
}

function checkNode() {
  const version = process.versions.node;
  if (Number(version.split(".")[0]) >= NODE_MAJOR) say("ok", "node", `v${version}`);
  else say("FAIL", "node", `v${version} is older than ${NODE_MAJOR}. ${USE_PCART}`);
}

function checkCc65() {
  const versions = [];
  for (const tool of CC65_TOOLS) {
    const done = spawnSync(tool, ["--version"], { encoding: "utf8" });
    if (done.error) {
      say("FAIL", "cc65", `${tool} was not found. ${USE_PCART}`);
      return false;
    }
    versions.push(`${done.stdout}${done.stderr}`.trim().split("\n")[0]);
  }
  say("ok", "cc65", versions[0]);
  return true;
}

/** Builds one template in a scratch folder and returns its ROM, or null when it does not build. */
function checkBuild(template, strict) {
  const scratch = mkdtempSync(join(tmpdir(), "pcart-doctor-"));
  try {
    copyTemplate(template, scratch);
    const done = spawnSync(process.execPath, [join(scratch, "tools", "build.mjs")], { encoding: "utf8" });
    const built = /: (\d+) bytes, sha256 ([0-9a-f]{64})/.exec(done.stdout ?? "");
    if (done.status !== 0 || !built) {
      const why = `${done.stderr ?? ""}`.trim().split("\n").slice(-3).join(" | ");
      say("FAIL", "build", `${template} does not build: ${why || "no output"}`);
      return null;
    }
    say("ok", "build", `${template} builds (${built[1]} bytes)`);
    if (built[2] === RELEASE_ROMS[template]) {
      say("ok", "bytes", `${template}: the same ROM bytes as the cc65 2.19 release gives (2.19 calls itself V2.18)`);
    } else {
      const detail = RELEASE_ROMS[template]
        ? "this cc65 gives other ROM bytes than the 2.19 release. Fine for making and testing a game; a release must be rebuilt with cc65 2.19"
        : "not compared: tools/doctor.mjs does not know what the cc65 2.19 release builds it to";
      say(strict ? "FAIL" : "note", "bytes", `${template}: ${detail}`);
    }
    return readFileSync(join(scratch, "build", `${PLACEHOLDER}.nes`));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function checkModTools() {
  if (spawnSync("da65", ["--version"], { encoding: "utf8" }).error) {
    say("FAIL", "mod tools", `da65 was not found, so tools/pcart-mod.mjs cannot list a program. ${USE_PCART}`);
    return;
  }
  const require = createRequire(import.meta.url);
  try {
    for (const name of ["marked", "mermaid"]) require.resolve(`${name}/package.json`);
  } catch {
    say("FAIL", "mod tools", `the report's packages are not installed, so tools/pcart-mod.mjs cannot draw diagrams. ${USE_PCART}`);
    return;
  }
  say("ok", "mod tools", "da65 and the report's packages, for tools/pcart-mod.mjs");
}

async function checkBrowserAndSite(url) {
  let tools;
  try {
    tools = await import("./lib/browser.mjs");
  } catch (e) {
    if (e?.code !== "ERR_MODULE_NOT_FOUND") throw e;
    say("FAIL", "packages", `the browser driver is not installed. ${USE_PCART}`);
    say("note", "browser", "not checked: needs the browser driver");
    say("note", "pocketcart", "not checked: needs a browser");
    return;
  }
  say("ok", "packages", "the browser driver is installed");
  let opened;
  try {
    opened = await tools.openBrowser();
  } catch (e) {
    if (!(e instanceof tools.BrowserError)) throw e;
    say("FAIL", "browser", e.message);
    say("note", "pocketcart", "not checked: needs a browser");
    return;
  }
  const { browser, label } = opened;
  try {
    say("ok", "browser", `${label}, version ${browser.version()}`);
    const context = await browser.newContext({ serviceWorkers: "block" });
    const page = await context.newPage();
    try {
      await page.goto(url, { waitUntil: "load", timeout: 60000 });
      await page.waitForFunction(() => typeof window.pocketcartTest?.open === "function", null, { timeout: 30000 });
    } catch {
      say("FAIL", "pocketcart", `${url} did not offer the PocketCart test interface. Check the network connection`);
      return;
    }
    const site = await page.evaluate(() => ({ version: window.pocketcartTest.version, build: window.pocketcartTest.build ?? "unknown" }));
    if (site.version === INTERFACE) say("ok", "pocketcart", `${url} (build ${site.build}, test interface ${site.version})`);
    else say("FAIL", "pocketcart", `${url} speaks test interface ${site.version}; these tools speak ${INTERFACE}. Update this repo`);
  } finally {
    await browser.close();
  }
}

/** Plays each built template; `roms` pairs a template's name with its ROM. */
function checkMesen(roms) {
  const mesen = findMesen();
  if (!mesen) {
    say("FAIL", "mesen", `not found, so the second opinion and the mod tools' traces cannot run. ${USE_PCART}`);
    return;
  }
  if (roms.length === 0) {
    say("note", "mesen", `${mesen} is there; not tried, because there is no built ROM to play`);
    return;
  }
  const scratch = mkdtempSync(join(tmpdir(), "pcart-doctor-"));
  try {
    const file = join(scratch, "template.nes");
    const lua = `${HOLD_LUA}local frame = 0
emu.addEventCallback(function() if not hold(16, 128) then emu.stop(13) end end, emu.eventType.inputPolled)
emu.addEventCallback(function() frame = frame + 1 if frame >= 10 then emu.stop(0) end end, emu.eventType.endFrame)
`;
    for (const [template, rom] of roms) {
      writeFileSync(file, rom);
      const done = runMesen(mesen, file, lua, { seconds: 60 });
      if (done.status === 0) continue;
      if (done.status === 13) say("FAIL", "mesen", "Mesen plays a ROM but ignores scripted button presses, so its runs would test nothing");
      else say("FAIL", "mesen", `${mesen} did not play ${template} (${done.error?.message ?? `it stopped with code ${done.status}`})`);
      return;
    }
    say("ok", "mesen", `${mesen} plays ${roms.map(([template]) => template).join(" and ")} and takes both players' buttons`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log("PocketCart Game Maker: checking this machine\n");
  checkNode();
  let roms = [];
  if (checkCc65()) roms = TEMPLATES.map((name) => [name, checkBuild(name, args.strict)]).filter(([, rom]) => rom);
  else say("note", "build", "not checked: needs cc65");
  await checkBrowserAndSite(args.url);
  checkMesen(roms);
  checkModTools();
  if (failures) console.log(`\n${failures} thing${failures === 1 ? "" : "s"} to fix before a game can be built and tested here.`);
  else console.log("\nReady: this machine can build a game and test it on PocketCart.");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(`doctor: ${e.stack ?? e}`);
  process.exit(2);
});
