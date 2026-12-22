#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Checks that this machine can build a game and test it on PocketCart, and says how to fix what is missing.

import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { INTERFACE } from "./lib/gates.mjs";
import { HOLD_LUA, findMesen, runMesen } from "./lib/mesen.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATE = join(ROOT, "template", "nes-nrom");
const DEFAULT_URL = "https://game.lywedo.com/";
const NODE_MAJOR = 22;
// What template/nes-nrom builds to with the cc65 2.19 release. Update it whenever the template's ROM changes.
const RELEASE_ROM = "2ab12b13310061d376dc4ba7b03d6ddc44a6d85c5fad473f1ad68e774c169e7d";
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

function checkBuild(strict) {
  const scratch = mkdtempSync(join(tmpdir(), "pcart-doctor-"));
  try {
    cpSync(TEMPLATE, scratch, {
      recursive: true,
      filter: (from) => !from.slice(TEMPLATE.length).split(sep).some((part) => part === "build" || part === "out"),
    });
    const done = spawnSync(process.execPath, [join(scratch, "tools", "build.mjs")], { encoding: "utf8" });
    const built = /: (\d+) bytes, sha256 ([0-9a-f]{64})/.exec(done.stdout ?? "");
    if (done.status !== 0 || !built) {
      const why = `${done.stderr ?? ""}`.trim().split("\n").slice(-3).join(" | ");
      say("FAIL", "build", `the template does not build: ${why || "no output"}`);
      return;
    }
    say("ok", "build", `the template builds (${built[1]} bytes)`);
    if (built[2] === RELEASE_ROM) say("ok", "bytes", "the same ROM bytes as the cc65 2.19 release gives (2.19 calls itself V2.18)");
    else {
      const detail = "this cc65 gives other ROM bytes than the 2.19 release. Fine for making and testing a game; a release must be rebuilt with cc65 2.19";
      say(strict ? "FAIL" : "note", "bytes", detail);
    }
    return readFileSync(join(scratch, "build", "pocketcart-template.nes"));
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

function checkMesen(rom) {
  const mesen = findMesen();
  if (!mesen) {
    say("FAIL", "mesen", `not found, so the second opinion and the mod tools' traces cannot run. ${USE_PCART}`);
    return;
  }
  if (!rom) {
    say("note", "mesen", `${mesen} is there; not tried, because there is no built ROM to play`);
    return;
  }
  const scratch = mkdtempSync(join(tmpdir(), "pcart-doctor-"));
  try {
    const file = join(scratch, "template.nes");
    writeFileSync(file, rom);
    const lua = `${HOLD_LUA}local frame = 0
emu.addEventCallback(function() if not hold(16, 128) then emu.stop(13) end end, emu.eventType.inputPolled)
emu.addEventCallback(function() frame = frame + 1 if frame >= 10 then emu.stop(0) end end, emu.eventType.endFrame)
`;
    const done = runMesen(mesen, file, lua, { seconds: 60 });
    if (done.status === 0) say("ok", "mesen", `${mesen} plays a ROM and takes both players' buttons`);
    else if (done.status === 13) say("FAIL", "mesen", "Mesen plays a ROM but ignores scripted button presses, so its runs would test nothing");
    else say("FAIL", "mesen", `${mesen} did not play the template (${done.error?.message ?? `it stopped with code ${done.status}`})`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log("PocketCart Game Maker: checking this machine\n");
  checkNode();
  let rom = null;
  if (checkCc65()) rom = checkBuild(args.strict) ?? null;
  else say("note", "build", "not checked: needs cc65");
  await checkBrowserAndSite(args.url);
  checkMesen(rom);
  checkModTools();
  if (failures) console.log(`\n${failures} thing${failures === 1 ? "" : "s"} to fix before a game can be built and tested here.`);
  else console.log("\nReady: this machine can build a game and test it on PocketCart.");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(`doctor: ${e.stack ?? e}`);
  process.exit(2);
});
