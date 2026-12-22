#!/usr/bin/env node
// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Runs release-game and verify-games on a throwaway games repo holding the template's placeholder game.
// The test report it writes stands in for a pcart-check pass; only pcart-check itself plays the game.

import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TOOLS = dirname(fileURLToPath(import.meta.url));
const NEW_GAME = join(TOOLS, "new-game.mjs");
const RELEASE = join(TOOLS, "release-game.mjs");
const VERIFY = join(TOOLS, "verify-games.mjs");
const ID = "demo-game";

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

const scratch = mkdtempSync(join(tmpdir(), "pcart-release-"));
try {
  const repo = join(scratch, "pocketcart-games");
  const game = join(repo, "games", ID);
  const list = join(repo, "games.json");
  const released = join(game, "release", `${ID}.nes`);
  const report = join(game, "test", "out", "report.json");
  mkdirSync(join(repo, "games"), { recursive: true });
  const made = node(NEW_GAME, ID, "--to", join(repo, "games"));
  if (made.status !== 0) throw new Error(`new-game failed:\n${made.text}`);

  const built = () => {
    const done = node(join(game, "tools", "build.mjs"));
    if (done.status !== 0) throw new Error(`the build failed:\n${done.text}`);
    return readFileSync(join(game, "build", `${ID}.nes`));
  };
  const passReport = (forSha) => {
    mkdirSync(dirname(report), { recursive: true });
    const gates = [{ run: "rom", gate: "boots", ok: true, detail: "stand-in" }];
    writeFileSync(report, `${JSON.stringify({ tool: "pcart-check", passed: true, rom: { sha256: forSha }, gates }, null, 2)}\n`);
  };

  console.log("release-game");
  step("refuses a game with no playtest and no report", RELEASE, [game], { status: 1, says: ["missing: PLAYTEST.md, test/out/report.json"] });
  writeFileSync(join(game, "PLAYTEST.md"), "# Playtest\n\nStand-in for the self-test.\n");
  passReport("0".repeat(64));
  step("refuses a report about another ROM", RELEASE, [game], { status: 1, says: ["tested a different ROM"] });
  const rom = built();
  passReport(sha(rom));
  step("asks for a title and author on a first release", RELEASE, [game], { status: 2, says: ["give --title and --author"] });
  step("refuses an entry PocketCart would not read", RELEASE, [game, "--title", "Demo", "--author", "lywedo", "--year", "26"], {
    status: 1,
    says: ["year must be four digits"],
  });
  step(
    "writes the release and its games.json entry",
    RELEASE,
    [game, "--title", "Demo Game", "--author", "lywedo", "--year", "2026", "--color", "#a1b2c3"],
    { says: ["Added demo-game", "verify-games"] },
    () => {
      const entry = JSON.parse(readFileSync(list, "utf8")).games[0];
      const out = [];
      if (!readFileSync(released).equals(rom)) out.push("release/ does not hold the built ROM");
      if (entry?.sha256 !== sha(rom) || entry?.shellColor !== "#A1B2C3" || entry?.file !== `games/${ID}/release/${ID}.nes`) {
        out.push(`games.json has ${JSON.stringify(entry)}`);
      }
      return out;
    },
  );
  step("keeps the listed details on a repeat release", RELEASE, [game], { says: ["Updated demo-game", "same as the one already listed"] }, () =>
    JSON.parse(readFileSync(list, "utf8")).games[0]?.title === "Demo Game" ? [] : ["the title was lost"],
  );

  console.log("verify-games");
  step("passes a sound repo, rebuilding the game", VERIFY, [repo], { says: ["ok   demo-game (Demo Game)", "All checks pass."] });

  const good = readFileSync(released);
  const bad = Buffer.from(good);
  bad[bad.length - 1] ^= 0xff;
  writeFileSync(released, bad);
  step("catches a released file that is not the listed one", VERIFY, [repo, "--no-build"], { status: 1, says: ["says sha256"] });
  writeFileSync(released, good);

  writeFileSync(join(game, "release", "extra.nes"), good);
  step("catches a stray file in release/", VERIFY, [repo, "--no-build"], { status: 1, says: ["may hold only demo-game.nes, not extra.nes"] });
  rmSync(join(game, "release", "extra.nes"));

  mkdirSync(join(repo, "games", "other", "release"), { recursive: true });
  writeFileSync(join(repo, "games", "other", "release", "other.nes"), good);
  step("catches a release that games.json does not list", VERIFY, [repo, "--no-build"], { status: 1, says: ["other: has a release/ folder"] });
  rmSync(join(repo, "games", "other"), { recursive: true });

  const buildScript = join(game, "tools", "build.mjs");
  const script = readFileSync(buildScript);
  appendFileSync(buildScript, "\n");
  step("will not run changed build files unread", VERIFY, [repo], { status: 1, says: ["tools/build.mjs", "--trust-build-files"] });
  step("runs them once a person has read them", VERIFY, [repo, "--trust-build-files"], { says: ["All checks pass."] });
  writeFileSync(buildScript, script);

  const main = join(game, "src", "main.c");
  const source = readFileSync(main);
  appendFileSync(main, "\nconst unsigned char selftest_extra[] = { 1, 2, 3 };\n");
  step("catches a release that its source no longer builds", VERIFY, [repo], { status: 1, says: ["a clean build does not give the released bytes"] });
  writeFileSync(main, source);

  const text = readFileSync(list, "utf8");
  const changed = JSON.parse(text);
  changed.games[0].url = "https://example.invalid/";
  writeFileSync(list, JSON.stringify(changed));
  step("catches a field PocketCart does not read", VERIFY, [repo, "--no-build"], { status: 1, says: ["field PocketCart does not read: url"] });
  writeFileSync(list, text);

  rmSync(list);
  rmSync(join(game, "release"), { recursive: true });
  step("passes a repo with nothing released", VERIFY, [repo], { says: ["absent, so no games are released", "All checks pass."] });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

console.log(`\n${count - failures} of ${count} checks passed.`);
process.exit(failures ? 1 : 0);
