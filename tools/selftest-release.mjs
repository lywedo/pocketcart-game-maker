#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Runs the release tools on a throwaway games repo holding the placeholder game of each template.
// The test report and pictures it writes stand in for a pcart-check pass; only pcart-check itself plays the game.

import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readPixels, writeIndexed } from "./lib/png.mjs";

const TOOLS = dirname(fileURLToPath(import.meta.url));
const NEW_GAME = join(TOOLS, "new-game.mjs");
const RELEASE = join(TOOLS, "release-game.mjs");
const VERIFY = join(TOOLS, "verify-games.mjs");
const COVER = join(TOOLS, "make-cover.mjs");
const ID = "demo-game";
const BANKED_ID = "banked-game";
const CHEAT_CODE = ["03F8:01"];
const MANIFEST = {
  package: 1,
  title: { en: "Demo Game", zh: "演示游戏" },
  author: "lywedo",
  year: "2026",
  version: "1.0.0",
  license: "GPL-3.0-only",
  shellColor: "#A1B2C3",
  tagline: { en: "A stand-in for the self-test.", zh: "自检用的替身。" },
  description: { en: "Line one.\nLine two.", ja: "一行目。", zh: "第一行。\n第二行。" },
  controls: [{ input: { en: "D-pad", zh: "方向键" }, action: { en: "Walk", zh: "行走" } }],
  capabilities: ["haptics"],
  cheats: [
    {
      id: "endless-time",
      name: { en: "Endless time", zh: "时间无限" },
      description: { en: "The timer never runs out.", zh: "计时永不结束。" },
      code: CHEAT_CODE,
    },
  ],
  haptics: { 16: [40, 60, 120], 6: [10, 30, 10] },
  screenshots: ["win-play", "win-won"],
};
const RUNS = [
  { name: "win", haptics: [{ frame: 90, code: 6 }], cheats: [] },
  { name: "endless", haptics: [], cheats: [{ id: "endless-time", code: CHEAT_CODE }] },
];
const FX_RUNS = RUNS.map((run) => ({ ...run, fx: [{ frame: 90, code: 16 }] }));
const { author: _author, shellColor: _shellColor, ...PLAIN } = MANIFEST;
const FULL_MANIFEST = {
  ...PLAIN,
  title: { en: "Banked Game", zh: "分页游戏" },
  shell: { board: "purple", material: "frosted", color: "#D9432B" },
  authors: [{ github: "mei-lin", name: "Mei Lin" }, { name: "Bo" }],
  capabilities: ["haptics", "effects"],
  effects: { 17: { color: "#3B1E6E", kind: "tint" }, 16: { strength: 1, ms: 600, color: "#FF8A00", kind: "pulse" } },
};

const LIVE_STACKS = `import { solid } from "../tools/stack-shapes.mjs";
const box = solid(10, 10, 10).box(0, 10, 10, 10, "a");
export default { live: { channels: { box: { slot: 2, tiles: 24 } }, models: [{ name: "box", solid: box, inks: { a: [1, 2, 3] } }] } };
`;

let failures = 0;
let count = 0;

function node(script, ...args) {
  const done = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  return { status: done.status, text: `${done.stdout ?? ""}${done.stderr ?? ""}` };
}

function step(name, script, args, { status = 0, says = [] } = {}, after = () => []) {
  count++;
  const done = node(script, ...args);
  const problems = [];
  if (done.status !== status) problems.push(`it exited ${done.status}, not ${status}`);
  for (const text of says) if (!done.text.includes(text)) problems.push(`its output lacks "${text}"`);
  problems.push(...after());
  if (problems.length === 0) return console.log(`  ok   ${name}`);
  failures++;
  console.log(`  FAIL ${name}: ${problems.join("; ")}`);
  for (const line of done.text.trim().split("\n").slice(-8)) console.log(`         | ${line}`);
}

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

function drawPicture(path, width, height) {
  mkdirSync(dirname(path), { recursive: true });
  const rows = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => ((x >> 4) + (y >> 4)) % 3),
  );
  writeIndexed(path, rows, [
    [16, 24, 48],
    [240, 200, 80],
    [200, 60, 60],
  ]);
}

const scratch = mkdtempSync(join(tmpdir(), "pcart-release-"));
try {
  const repo = join(scratch, "pocketcart-games");
  const game = join(repo, "games", ID);
  const list = join(repo, "games.json");
  const release = join(game, "release");
  const released = join(release, `${ID}.nes`);
  const report = join(game, "test", "out", "report.json");
  const manifest = join(game, "game.json");
  const cover = join(game, "assets", "cover.png");
  const shot = (name) => join(game, "test", "out", `${name}.png`);
  mkdirSync(join(repo, "games"), { recursive: true });
  const made = node(NEW_GAME, ID, "--to", join(repo, "games"));
  if (made.status !== 0) throw new Error(`new-game failed:\n${made.text}`);
  console.log("new-game");
  step("says the author is still a placeholder", NEW_GAME, ["nameless", "--to", join(repo, "games")], {
    says: ['the placeholder "your-name"', "Ask whose name goes on the game"],
  });
  rmSync(join(repo, "games", "nameless"), { recursive: true });

  const built = (folder = game) => {
    const done = node(join(folder, "tools", "build.mjs"));
    if (done.status !== 0) throw new Error(`the build failed:\n${done.text}`);
    return readFileSync(join(folder, "build", `${basename(folder)}.nes`));
  };
  const passReport = (forSha, runs = RUNS, path = report) => {
    mkdirSync(dirname(path), { recursive: true });
    const gates = [{ run: "rom", gate: "boots", ok: true, detail: "stand-in" }];
    writeJson(path, { tool: "pcart-check", passed: true, rom: { sha256: forSha }, gates, runs });
  };
  const kept = (paths, work) => {
    const before = paths.map((path) => [path, existsSync(path) ? readFileSync(path) : null]);
    work();
    for (const [path, bytes] of before) bytes === null ? rmSync(path, { force: true }) : writeFileSync(path, bytes);
  };
  const withManifest = (change) => {
    const copy = structuredClone(MANIFEST);
    change(copy);
    writeJson(manifest, copy);
  };
  const refuses = (name, change, says) =>
    kept([manifest, cover, report], () => {
      change();
      step(name, RELEASE, [game], { status: 1, says }, () => (existsSync(list) ? ["it wrote games.json"] : []));
    });
  const refusesText = (name, change, says) => refuses(name, () => withManifest(change), says);

  console.log("release-game");
  writeJson(manifest, MANIFEST);
  drawPicture(cover, 960, 512);
  drawPicture(shot("win-play"), 256, 240);
  drawPicture(shot("win-won"), 256, 240);
  step("refuses a game with no playtest and no report", RELEASE, [game], {
    status: 1,
    says: ["missing: PLAYTEST.md, test/out/report.json"],
  });
  writeFileSync(join(game, "PLAYTEST.md"), "# Playtest\n\nStand-in for the self-test.\n");
  passReport("0".repeat(64));
  step("refuses a report about another ROM", RELEASE, [game], { status: 1, says: ["tested a different ROM"] });
  const rom = built();
  passReport(sha(rom));
  step(
    "sends the old title and author options to game.json",
    RELEASE,
    [game, "--title", "Demo", "--author", "lywedo"],
    {
      status: 2,
      says: [
        '--title is no longer an option: write the value in game.json as "title"',
        "--author is no longer an option",
      ],
    },
  );
  refusesText("refuses an entry PocketCart would not read", (m) => (m.year = "26"), ["year must be four digits"]);

  refuses("refuses a game with no game.json", () => rmSync(manifest), ["game.json is missing"]);
  refuses("refuses a game.json that is not JSON", () => writeFileSync(manifest, "{"), ["game.json is not valid JSON"]);
  refusesText("refuses a text with no Chinese", (m) => delete m.tagline.zh, ['tagline needs "zh"']);
  refuses("refuses a game with no cover", () => rmSync(cover), ["assets/cover.png is missing"]);
  refuses("refuses a cover of the wrong size", () => drawPicture(cover, 480, 256), [
    "is 480 by 256; it must be 960 by 512",
  ]);
  refuses("refuses a cover cut short", () => writeFileSync(cover, readFileSync(cover).subarray(0, 200)), [
    "is damaged",
  ]);
  refusesText("refuses a screenshot that is not in test/out/", (m) => (m.screenshots = ["nowhere"]), [
    "test/out/nowhere.png is missing",
  ]);
  refusesText("refuses a game with no cheats", (m) => (m.cheats = []), ["cheats must be a list of 1 to 16"]);
  refusesText("refuses a cheat code it cannot read", (m) => (m.cheats[0].code = ["03f8:1"]), ['code "03f8:1" must be']);
  refusesText("refuses a cheat that mixes code forms", (m) => m.cheats[0].code.push("SXIOPO"), [
    "mixes RAM or ROM codes with Game Genie codes",
  ]);
  refusesText("refuses a code address outside RAM and ROM", (m) => (m.cheats[0].code = ["0800:01", "7FFF:01"]), [
    'code "0800:01" has an address PocketCart cannot change',
    'code "7FFF:01" has an address PocketCart cannot change',
  ]);
  refusesText("refuses a compare byte on a RAM address", (m) => (m.cheats[0].code = ["03F8?00:01"]), [
    'code "03F8?00:01" has a compare byte on a RAM address',
  ]);
  refusesText("refuses a cheat no run uses", (m) => (m.cheats[0].id = "moon-jump"), [
    "no run in the test report uses the cheat moon-jump",
  ]);
  refusesText("refuses a cheat tested with another code", (m) => (m.cheats[0].code = ["03F9:01"]), [
    "used another code for the cheat endless-time",
  ]);
  refusesText("refuses a game.json without capabilities", (m) => delete m.capabilities, [
    'game.json needs "capabilities"',
  ]);
  refusesText("refuses an unknown capability", (m) => m.capabilities.push("smell"), ['capabilities names "smell"']);
  refuses(
    "refuses cues the capabilities do not name",
    () => withManifest((m) => ((m.capabilities = []), delete m.haptics)),
    ["shows haptic cues (1 in all), so capabilities must list"],
  );
  refuses(
    "refuses a haptics capability with no cue in the report",
    () =>
      passReport(
        sha(rom),
        RUNS.map((run) => ({ ...run, haptics: [] })),
      ),
    ["the test report shows no haptic cue"],
  );
  refuses(
    "refuses a report from before cues were recorded",
    () =>
      passReport(
        sha(rom),
        RUNS.map(({ name }) => ({ name })),
      ),
    ["does not record haptic cues"],
  );
  refusesText("refuses a haptics table without the capability", (m) => (m.capabilities = []), [
    'a game with a haptics table must list "haptics"',
  ]);
  refusesText("refuses a key PACKAGE.md does not list", (m) => (m.homepage = "x"), ["does not list: homepage"]);
  refusesText(
    "refuses a package over 16,384 bytes",
    (m) => {
      const filler = "长".repeat(160);
      m.cheats = Array.from({ length: 16 }, (_, i) => ({
        ...m.cheats[0],
        id: `cheat-${i + 1}`,
        description: { en: "Long.", zh: filler, ja: filler, ko: filler },
      }));
    },
    ["the limit is 16,384, so shorten its text"],
  );
  refusesText("refuses the placeholder author", (m) => ((m.authors = [{ name: "your-name" }]), delete m.author), [
    'the author is still the template\'s, "your-name"',
  ]);
  refusesText("refuses the placeholder as a single author", (m) => (m.author = "your-name"), [
    "the author is still the template's",
  ]);
  refusesText("refuses an author that differs from authors", (m) => (m.authors = [{ name: "Mei" }, { name: "Bo" }]), [
    'author must equal the names in authors: "Mei, Bo"',
  ]);
  refusesText(
    "refuses authors it cannot credit",
    (m) => {
      delete m.author;
      m.authors = [{ name: "Mei", github: "-mei" }, { name: "x".repeat(41) }, { name: "Bo", url: "x" }];
    },
    ["authors 1 github must be a GitHub user name", "authors 2 name must be 1 to 40", "authors 3 has a key"],
  );
  refusesText(
    "refuses authors whose joined names are too long",
    (m) => {
      delete m.author;
      m.authors = [{ name: "x".repeat(40) }, { name: "y".repeat(40) }];
    },
    ["must fit in 60 characters; they take 82"],
  );
  refusesText("refuses two shell colours that differ", (m) => (m.shell = { color: "#000000" }), [
    "shellColor and shell color must be the same",
  ]);
  refusesText("refuses an empty shell", (m) => (m.shell = {}), ["shell must be an object with at least one of"]);
  refusesText(
    "refuses a shell look it does not know",
    (m) => (m.shell = { color: "#a1b2c3", material: "wood", board: "pink", size: 2 }),
    ["shell color must look like", "shell material must be one of", "shell board must be one of", "list: size"],
  );
  refusesText("refuses an effects table without the capability", (m) => (m.effects = { 16: { kind: "pulse" } }), [
    'a game with an effects table must list "effects"',
  ]);
  refusesText(
    "refuses effects the site would not play",
    (m) => {
      m.capabilities.push("effects");
      m.effects = {
        128: { kind: "flash" },
        16: { kind: "glow" },
        17: { kind: "tint" },
        18: { kind: "shake", color: "#FFFFFF", ms: 20, strength: 4 },
        19: { kind: "clear", ms: 100 },
      };
    },
    [
      'effects has "128"',
      "effects 16 kind must be one of flash, shake, pulse, tint, dim, burst, clear",
      'effects 17: a tint needs "color"',
      "effects 18: a shake takes no color",
      "effects 18 ms must be a whole number from 50 to 1000",
      "effects 18 strength must be 1 to 3",
      "effects 19: a clear takes no ms",
    ],
  );
  refusesText("refuses an effects capability the report does not record", (m) => m.capabilities.push("effects"), [
    "does not record panel effects for every run",
  ]);
  refuses(
    "refuses an effects capability with no effect in the report",
    () => {
      withManifest((m) => m.capabilities.push("effects"));
      passReport(
        sha(rom),
        RUNS.map((run) => ({ ...run, fx: [] })),
      );
    },
    ["the test report shows no panel effect"],
  );
  refuses("refuses effects the capabilities do not name", () => passReport(sha(rom), FX_RUNS), [
    'shows panel effects (2 in all), so capabilities must list "effects"',
  ]);
  refusesText("refuses the template's own title", (m) => (m.title.en = "PocketCart Template"), [
    "title is still the template's",
  ]);
  refusesText(
    "names every problem at once",
    (m) => {
      m.version = "one";
      m.license = "MIT";
      m.haptics = { 200: [1], 6: [2000] };
      delete m.author;
    },
    ["version must look like", "license must be", 'haptics has "200"', "haptics cue 6", 'game.json needs "authors"'],
  );

  mkdirSync(release, { recursive: true });
  writeFileSync(join(release, "shot-4.png"), "stale");
  step(
    "writes the release and its games.json entry",
    RELEASE,
    [game],
    { says: ["Added demo-game", "verify-games"] },
    () => {
      const entry = readJson(list).games[0];
      const out = [];
      if (!readFileSync(released).equals(rom)) out.push("release/ does not hold the built ROM");
      if (
        entry?.sha256 !== sha(rom) ||
        entry?.shellColor !== "#A1B2C3" ||
        entry?.file !== `games/${ID}/release/${ID}.nes`
      ) {
        out.push(`games.json has ${JSON.stringify(entry)}`);
      }
      const fields = "id,title,titleZh,author,year,file,size,sha256,crc32,mapper,battery,shellColor,package";
      if (Object.keys(entry).join() !== fields) out.push(`the entry's fields are ${Object.keys(entry)}`);
      const keys = "v,version,license,title,tagline,description,controls,capabilities,cheats,haptics,cover,screenshots";
      if (Object.keys(entry.package).join() !== keys) out.push(`the package's keys are ${Object.keys(entry.package)}`);
      if (Object.keys(entry.package.description).join() !== "en,zh,ja") out.push("the languages are out of order");
      if (entry.package.cover.sha256 !== sha(readFileSync(cover))) out.push("the entry has the wrong cover");
      const files = readdirSync(release).sort().join();
      if (files !== `cover.png,${ID}.nes,shot-1.png,shot-2.png`) out.push(`release/ holds ${files}`);
      return out;
    },
  );
  step("keeps the entry as it is on a repeat release", RELEASE, [game], {
    says: ["Updated demo-game", "same as the one already listed"],
  });

  console.log("verify-games");
  step("passes a sound repo, rebuilding the game", VERIFY, [repo], {
    says: ["ok   demo-game (Demo Game)", "All checks pass."],
  });

  const catches = (name, paths, change, says) =>
    kept(paths, () => {
      change();
      step(name, VERIFY, [repo, "--no-build"], { status: 1, says });
    });
  const spoil = (path) => {
    const bytes = readFileSync(path);
    bytes[bytes.length - 1] ^= 0xff;
    writeFileSync(path, bytes);
  };
  const editEntry = (change) => {
    const changed = readJson(list);
    change(changed.games[0]);
    writeJson(list, changed);
  };

  catches("catches a released file that is not the listed one", [released], () => spoil(released), ["says sha256"]);
  const extra = join(release, "extra.nes");
  catches("catches a stray file in release/", [extra], () => writeFileSync(extra, "x"), [
    `may hold only ${ID}.nes, cover.png, shot-1.png, shot-2.png as plain files, not extra.nes`,
  ]);
  const unlisted = join(release, "shot-3.png");
  catches("catches a screenshot the entry does not list", [unlisted], () => writeFileSync(unlisted, "x"), [
    "not shot-3.png",
  ]);
  const releasedCover = join(release, "cover.png");
  catches("catches a released picture that was changed", [releasedCover], () => spoil(releasedCover), [
    "for release/cover.png, the file has",
  ]);
  catches("catches an entry edited by hand", [list], () => editEntry((e) => (e.package.tagline.en = "Better!")), [
    "not what release-game would write now (package.tagline)",
  ]);
  catches("catches a package that breaks a rule", [list], () => editEntry((e) => (e.package.script = "x")), [
    "package has a key docs/PACKAGE.md does not list: script",
  ]);
  catches(
    "catches a game.json changed since the release",
    [manifest],
    () => withManifest((m) => (m.version = "1.0.1")),
    ["not what release-game would write now (package.version)"],
  );
  catches("catches a report that no longer proves the cheats", [report], () => passReport(sha(rom), RUNS.slice(0, 1)), [
    "no run in the test report uses the cheat endless-time",
  ]);
  catches("catches a game released before packages", [list], () => editEntry((e) => delete e.package), [
    "released before packages: add game.json and release again",
  ]);

  mkdirSync(join(repo, "games", "other", "release"), { recursive: true });
  writeFileSync(join(repo, "games", "other", "release", "other.nes"), rom);
  step("catches a release that games.json does not list", VERIFY, [repo, "--no-build"], {
    status: 1,
    says: ["other: has a release/ folder"],
  });
  rmSync(join(repo, "games", "other"), { recursive: true });

  const buildScript = join(game, "tools", "build.mjs");
  kept([buildScript], () => {
    appendFileSync(buildScript, "\n");
    step("will not run changed build files unread", VERIFY, [repo], {
      status: 1,
      says: ["tools/build.mjs", "--trust-build-files"],
    });
    step("runs them once a person has read them", VERIFY, [repo, "--trust-build-files"], {
      says: ["All checks pass."],
    });
  });

  const main = join(game, "src", "main.c");
  kept([main], () => {
    appendFileSync(main, "\nconst unsigned char selftest_extra[] = { 1, 2, 3 };\n");
    step("catches a release that its source no longer builds", VERIFY, [repo], {
      status: 1,
      says: ["a clean build does not give the released bytes"],
    });
  });

  catches(
    "catches a field PocketCart does not read",
    [list],
    () => editEntry((e) => (e.url = "https://example.invalid/")),
    ["field PocketCart does not read: url"],
  );

  console.log("make-cover");
  kept([manifest, cover], () => {
    withManifest((m) => ((m.shell = { color: "#102030" }), delete m.shellColor));
    step("takes the colour from shell", COVER, [game, "--shot", "win-play", "--force"], {}, () =>
      readPixels(readFileSync(cover))[0][0] === 0x102030 ? [] : ["the background is not the shell colour"],
    );
  });
  step("will not replace a cover by itself", COVER, [game, "--shot", "win-play"], { status: 1, says: ["add --force"] });
  let first = null;
  step(
    "makes a cover in the shell colour from a screenshot",
    COVER,
    [game, "--shot", "win-play", "--force"],
    {},
    () => {
      first = readFileSync(cover);
      const rows = readPixels(first);
      const out = [];
      if (rows.length !== 512 || rows[0].length !== 960) out.push(`the cover is ${rows[0].length} by ${rows.length}`);
      if (rows[0][0] !== 0xa1b2c3) out.push("the background is not the shell colour");
      const source = readPixels(readFileSync(shot("win-play")));
      const same = source.every((row, y) => row.every((rgb, x) => rows[16 + y * 2][224 + x * 2] === rgb));
      if (!same) out.push("the screenshot is not in the middle at twice its size");
      return out;
    },
  );
  step("makes the same bytes from the same screenshot", COVER, [game, "--shot", "win-play", "--force"], {}, () =>
    first?.equals(readFileSync(cover)) ? [] : ["the bytes differ"],
  );
  step("releases the game with that cover", RELEASE, [game], { says: ["Updated demo-game"] });
  step("passes the repo with that cover", VERIFY, [repo, "--no-build"], {
    says: ["All checks pass, without rebuilding."],
  });

  console.log("a game made from nes-mmc3");
  const banked = join(repo, "games", BANKED_ID);
  const bankedReport = join(banked, "test", "out", "report.json");
  step("names the templates when asked for an unknown one", NEW_GAME, [BANKED_ID, "--template", "nes-none"], {
    status: 2,
    says: ["no template named nes-none; the templates are nes-mmc3, nes-nrom"],
  });
  const make = [BANKED_ID, "--template", "nes-mmc3", "--to", join(repo, "games")];
  step("refuses a GitHub name it cannot link", NEW_GAME, [...make, "--author", "Mei", "--github", "mei lin"], {
    status: 2,
    says: ["--github must be a GitHub user name"],
  });
  step(
    "makes the game under its author's name",
    NEW_GAME,
    [...make, "--author", 'Mei "$&" Lin', "--github", "mei-lin"],
    { says: ["from nes-mmc3", 'Its author is Mei "$&" Lin (GitHub: mei-lin)'] },
    () => {
      const out = existsSync(join(banked, "cfg", "mmc3.cfg")) ? [] : ["it has no cfg/mmc3.cfg"];
      const written = JSON.stringify(readJson(join(banked, "game.json")).authors);
      if (written !== JSON.stringify([{ name: 'Mei "$&" Lin', github: "mei-lin" }])) out.push(`authors is ${written}`);
      return out;
    },
  );
  writeJson(join(banked, "game.json"), FULL_MANIFEST);
  writeFileSync(join(banked, "PLAYTEST.md"), "# Playtest\n\nStand-in for the self-test.\n");
  drawPicture(join(banked, "assets", "cover.png"), 960, 512);
  drawPicture(join(banked, "test", "out", "win-play.png"), 256, 240);
  drawPicture(join(banked, "test", "out", "win-won.png"), 256, 240);
  const bankedRom = built(banked);
  passReport(sha(bankedRom), FX_RUNS, bankedReport);
  step("releases it as mapper 4, with its authors, shell and effects", RELEASE, [banked], { says: [`Added ${BANKED_ID}`] }, () => {
    const { games } = readJson(list);
    const out = [];
    if (games.map((g) => `${g.id} ${g.mapper}`).join() !== `${ID} 0,${BANKED_ID} 4`) {
      out.push(`games.json lists ${games.map((g) => `${g.id} as mapper ${g.mapper}`).join(", ")}`);
    }
    if (games[1]?.sha256 !== sha(bankedRom)) out.push("the entry has another sha256");
    if (games[1]?.author !== "Mei Lin, Bo") out.push(`the entry's author is ${games[1]?.author}`);
    if (games[1]?.shellColor !== "#D9432B") out.push(`the entry's shellColor is ${games[1]?.shellColor}`);
    const { haptics: _, ...pkg } = games[1]?.package ?? {};
    const keys =
      "v,version,license,title,tagline,description,controls,capabilities,cheats,effects,authors,shell,cover,screenshots";
    if (Object.keys(pkg).join() !== keys) out.push(`the package's keys are ${Object.keys(pkg)}`);
    const added = JSON.stringify([pkg.effects, pkg.authors, pkg.shell]);
    const wanted = JSON.stringify([
      { 16: { kind: "pulse", color: "#FF8A00", ms: 600, strength: 1 }, 17: { kind: "tint", color: "#3B1E6E" } },
      [{ name: "Mei Lin", github: "mei-lin" }, { name: "Bo" }],
      { color: "#D9432B", material: "frosted", board: "purple" },
    ]);
    if (added !== wanted) out.push(`the package holds ${added}`);
    if (!readFileSync(join(banked, "release", `${BANKED_ID}.nes`)).equals(bankedRom)) {
      out.push("release/ does not hold the built ROM");
    }
    return out;
  });
  step("passes a repo with a game of each template, rebuilding both", VERIFY, [repo], {
    says: ["2 games listed", `ok   ${ID}`, `ok   ${BANKED_ID}`, "All checks pass."],
  });
  const reports = (name, paths, change, files) =>
    kept(paths, () => {
      change();
      step(name, VERIFY, [repo], { status: 1, says: ["1 problem;", `during a build: ${files}. Read them`] });
    });
  const packer = join(banked, "tools", "pack-screen.mjs");
  const layout = join(banked, "cfg", "mmc3.cfg");
  const plainLayout = join(banked, "cfg", "nrom256.cfg");
  reports(
    "reports a changed file in its tools/",
    [packer],
    () => appendFileSync(packer, "\n"),
    "tools/pack-screen.mjs",
  );
  reports("reports a changed file in its cfg/", [layout], () => appendFileSync(layout, "\n"), "cfg/mmc3.cfg");
  reports(
    "reports the other template's cfg/ file",
    [plainLayout],
    () => writeFileSync(plainLayout, readFileSync(join(game, "cfg", "nrom256.cfg"))),
    "cfg/nrom256.cfg",
  );
  const stacks = join(banked, "art", "stacks.mjs");
  mkdirSync(dirname(stacks));
  reports("reports the stacks script a game adds", [stacks], () => writeFileSync(stacks, "export default {};\n"), "art/stacks.mjs");
  kept([layout], () => {
    rmSync(layout);
    step("reports a game whose cfg/ fits no template", VERIFY, [repo], {
      status: 1,
      says: [`${BANKED_ID}: not rebuilt`, "cfg/nrom256.cfg", "tools/build.mjs"],
    });
  });

  console.log("live solids behind the tile graphics");
  const bankedRelease = join(banked, "release", `${BANKED_ID}.nes`);
  writeFileSync(stacks, LIVE_STACKS);
  const solidRom = built(banked);
  passReport(sha(solidRom), FX_RUNS, bankedReport);
  step("releases a game that brings live solids", RELEASE, [banked], { says: [`Updated ${BANKED_ID}`] }, () =>
    readFileSync(bankedRelease).equals(solidRom) && solidRom.includes("PCART-SOLID-1") ? [] : ["release/ does not hold the ROM with its solids"],
  );
  step("passes a repo with live solids, rebuilding", VERIFY, [repo, "--trust-build-files"], { says: ["All checks pass."] });
  const tail = solidRom.indexOf("PCART-SOLID-1");
  const patched = (at, value) => {
    const bytes = Buffer.from(solidRom);
    bytes[at] = value;
    return bytes;
  };
  const refusesTail = (name, path, bytes, says) =>
    catches(name, [path], () => writeFileSync(path, bytes), [says]);
  const damaged = "the live solids behind the tile graphics are damaged";
  refusesTail("catches solids cut short", bankedRelease, solidRom.subarray(0, -1), `${damaged}: they say`);
  refusesTail("catches bytes after the solids", bankedRelease, Buffer.concat([solidRom, Buffer.alloc(1)]), `${damaged}: they say`);
  refusesTail("catches solids of an unknown kind of channel", bankedRelease, patched(tail + 20, 9), "a channel is empty or of an unknown kind");
  refusesTail("catches a spoiled solids marker", bankedRelease, patched(tail, 0), "and they are not live solids");
  refusesTail("catches unexpected bytes behind a plain ROM", released, Buffer.concat([rom, Buffer.alloc(100, 1)]), "100 bytes follow the ROM data");
  refusesTail("catches a file over 1 MiB", released, Buffer.concat([rom, Buffer.alloc(1048576)]), "PocketCart takes a published game of up to 1048592");
  const bankedScript = join(banked, "tools", "build.mjs");
  kept([bankedScript, bankedReport, list], () => {
    appendFileSync(bankedScript, '\nif (!clean) appendFileSync(join(ROOT, "build", `${GAME}.nes`), "junk");\n');
    passReport(sha(Buffer.concat([solidRom, Buffer.from("junk")])), FX_RUNS, bankedReport);
    step("will not release a ROM with an unexpected tail", RELEASE, [banked], { status: 1, says: [`${damaged}: they say`] });
  });
  rmSync(banked, { recursive: true });

  console.log("an empty repo");
  rmSync(list);
  rmSync(release, { recursive: true });
  step("passes a repo with nothing released", VERIFY, [repo], {
    says: ["absent, so no games are released", "All checks pass."],
  });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

console.log(`\n${count - failures} of ${count} checks passed.`);
process.exit(failures ? 1 : 0);
