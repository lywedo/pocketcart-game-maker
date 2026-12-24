#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Checks that this machine can build a game and test it on PocketCart, and says how to fix what is missing.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HOLD_LUA, findMesen, runMesen } from "./lib/mesen.mjs";
import { SiteError, siteUrl, visitSite } from "./lib/site.mjs";
import { PLACEHOLDER, TEMPLATES, copyTemplate } from "./lib/template.mjs";

const NODE_MAJOR = 22;
// What each template builds to with the cc65 2.19 release. Update a line whenever that template's ROM changes.
const RELEASE_ROMS = {
  "nes-mmc3": "68ccc60daf48c250029a7d9c9c6e2848a12ee4209b355d6f51a4ab10e2b5994a",
  "nes-nrom": "79a55dbd2b52cc6eeb41252ca857041a54844e9af1ebecf779a8fcec7c009a12",
};
const CC65_TOOLS = ["cc65", "ca65", "ld65"];
const USE_PCART =
  "run ./pcart doctor, whose container has everything. If you did, the container image is damaged: delete the image ./pcart version names (docker image rm <name>), then run ./pcart setup";
const RESTORE = "if you changed template/, undo it (git checkout -- template); otherwise update this repo (git pull)";
const USAGE = "usage: doctor.mjs [--url <address>] [--strict]";

let failures = 0;

function say(state, name, detail) {
  console.log(`  ${state.padEnd(4)} ${name.padEnd(10)} ${detail}`);
}

function fail(name, detail, fix) {
  failures++;
  say("FAIL", name, detail);
  console.log(`       ${"".padEnd(10)} What to do: ${fix}.`);
}

function parseArgs(argv) {
  const out = { url: siteUrl(), strict: false };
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
  else fail("node", `v${version} is older than ${NODE_MAJOR}`, USE_PCART);
}

function checkCc65() {
  const versions = [];
  for (const tool of CC65_TOOLS) {
    const done = spawnSync(tool, ["--version"], { encoding: "utf8" });
    if (done.error) {
      fail("cc65", `${tool} was not found`, USE_PCART);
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
      fail("build", `${template} does not build: ${why || "no output"}`, RESTORE);
      return null;
    }
    say("ok", "build", `${template} builds (${built[1]} bytes)`);
    if (built[2] === RELEASE_ROMS[template]) {
      say("ok", "bytes", `${template}: the same ROM bytes as the cc65 2.19 release gives (2.19 calls itself V2.18)`);
    } else {
      const detail = RELEASE_ROMS[template]
        ? "this cc65 gives other ROM bytes than the 2.19 release. Fine for making and testing a game; a release must be rebuilt with cc65 2.19"
        : "not compared: tools/doctor.mjs does not know what the cc65 2.19 release builds it to";
      if (strict) fail("bytes", `${template}: ${detail}`, `${RESTORE}, or rebuild the container image if its cc65 changed`);
      else say("note", "bytes", `${template}: ${detail}`);
    }
    return readFileSync(join(scratch, "build", `${PLACEHOLDER}.nes`));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function checkModTools() {
  if (spawnSync("da65", ["--version"], { encoding: "utf8" }).error) {
    fail("mod tools", "da65 was not found, so tools/pcart-mod.mjs cannot list a program", USE_PCART);
    return;
  }
  const require = createRequire(import.meta.url);
  try {
    for (const name of ["marked", "mermaid"]) require.resolve(`${name}/package.json`);
  } catch {
    fail("mod tools", "the report's packages are not installed, so tools/pcart-mod.mjs cannot draw diagrams", USE_PCART);
    return;
  }
  say("ok", "mod tools", "da65 and the report's packages, for tools/pcart-mod.mjs");
}

const benchHasEffects = (page, rom) =>
  page.evaluate(async (data) => {
    const bench = await window.pocketcartTest.open(data);
    const has = typeof bench.fx === "function";
    bench.close();
    return has;
  }, rom.toString("base64"));

async function checkSite(page, url, rom) {
  let site;
  try {
    site = await visitSite(page, url);
  } catch (e) {
    if (!(e instanceof SiteError)) throw e;
    failures++;
    say("FAIL", "pocketcart", e.message);
    return;
  }
  say("ok", "pocketcart", `${site.url} (build ${site.build}, test interface ${site.version})`);
  if (!rom) say("note", "effects", "not checked: needs a built ROM");
  else if (await benchHasEffects(page, rom)) say("ok", "effects", "this PocketCart can test panel effects (Link 3)");
  else {
    say("note", "effects", "this PocketCart is older than Link 3, so runs that expect panel effects fail until it is updated. Nothing to do on this machine");
  }
}

async function checkBrowserAndSite(url, rom) {
  let tools;
  try {
    tools = await import("./lib/browser.mjs");
  } catch (e) {
    if (e?.code !== "ERR_MODULE_NOT_FOUND") throw e;
    fail("packages", "the browser driver is not installed", USE_PCART);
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
    fail("browser", e.message, USE_PCART);
    say("note", "pocketcart", "not checked: needs a browser");
    return;
  }
  const { browser, label } = opened;
  try {
    say("ok", "browser", `${label}, version ${browser.version()}`);
    const context = await browser.newContext({ serviceWorkers: "block" });
    await checkSite(await context.newPage(), url, rom);
  } finally {
    await browser.close();
  }
}

/** Plays each built template; `roms` pairs a template's name with its ROM. */
function checkMesen(roms) {
  const mesen = findMesen();
  if (!mesen) {
    fail("mesen", "not found, so the second opinion and the mod tools' traces cannot run", USE_PCART);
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
      const why = done.error?.message ?? `it stopped with code ${done.status}`;
      const detail =
        done.status === 13
          ? "Mesen plays a ROM but ignores scripted button presses, so its runs would test nothing"
          : `${mesen} did not play ${template} (${why})`;
      fail("mesen", detail, `run this once more; if it fails again, ${USE_PCART}`);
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
  await checkBrowserAndSite(args.url, roms[0]?.[1]);
  checkMesen(roms);
  checkModTools();
  if (failures) console.log(`\n${failures} thing${failures === 1 ? "" : "s"} to fix before a game can be built and tested here. After a fix, run ./pcart doctor again.`);
  else console.log("\nReady: this machine can build a game and test it on PocketCart.");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(`doctor: ${e.stack ?? e}`);
  process.exit(2);
});
