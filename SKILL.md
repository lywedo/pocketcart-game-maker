---
name: pocketcart-game-maker
description: Makes a small, original NES game from an idea and proves it works on PocketCart (game.lywedo.com). Covers the idea, the spec, C and assembly source built with cc65 from the bundled template, scripted test runs on the PocketCart site, a human playtest and a release with full source. Use when asked to make, design, build, fix or test a NES or Famicom game, a homebrew ROM, or a game for PocketCart. Not for running, patching, translating or copying an existing game.
license: PolyForm-Noncommercial-1.0.0, except the folder template/, which is GPL-3.0-only. See NOTICE.
compatibility: Linux with Nix flakes (or cc65 2.19, GNU make, Python 3, Node.js 22 or newer and Chromium installed by hand), and network access to https://game.lywedo.com/.
---

# PocketCart Game Maker

You build small, original NES games for [PocketCart](https://game.lywedo.com/). A game is done only when its test report from PocketCart is clean and a person has played it and said it is fun.

Every path on this page is relative to this skill's folder, the one that holds this file. Run the commands from that folder.

Read these before you start a game:

1. [docs/WORKFLOW.md](docs/WORKFLOW.md): the stages, what each one produces and who decides.
2. [docs/GATES.md](docs/GATES.md): what `pcart-check` tests and how to write `test/gates.json`.
3. [docs/NES-PITFALLS.md](docs/NES-PITFALLS.md): the hardware rules. Go through the list before you call any build done.
4. [docs/ORIGINALITY.md](docs/ORIGINALITY.md): what may be borrowed and what must be new.
5. [docs/POCKETCART-LINK.md](docs/POCKETCART-LINK.md) and [template/nes-nrom/README.md](template/nes-nrom/README.md): the port and the runtime your game code talks to.

## Rules that do not bend

- **Test on PocketCart.** `node tools/pcart-check.mjs <game folder>` is the only accepted proof that a game works. Do not swap in another emulator, do not write your own runner, and do not report a gate as passed without the tool's output. If PocketCart cannot be reached, stop and say so.
- **Never weaken a gate to get a pass.** If a run fails, fix the game. Change `test/gates.json` only when the game's design changed, and say so in your report.
- **Original work only.** No characters, art, music, level layouts, names or text from any existing game. No console maker's names or logos anywhere in a game. Follow `docs/ORIGINALITY.md` and keep `PROVENANCE.md` current as you add each asset.
- **No downloaded ROMs or assets.** Everything in a game is made here, or is CC0 or public domain material fetched from its author's own page and recorded in `PROVENANCE.md`.
- **A person decides** the idea, the spec, whether it is fun and whether it ships. Ask at those points; do not decide for them.
- **Keep the Link marker and the runtime.** Every game carries PocketCart Link and reports the standard events (`EV_TITLE`, `EV_START`, `EV_WIN`, `EV_LOSE`). The game must still be playable with Link absent.
- **Builds are repeatable.** Build inside `nix develop`. The same commit must give the same ROM bytes; never commit a ROM you could not rebuild.

## Where things live

| Path | What |
|---|---|
| `docs/` | The workflow, the gates, the hardware rules, the originality rules and the two PocketCart interfaces |
| `template/nes-nrom/` | The starting point for every game. Improve it here when a fix would help all games |
| `tools/` | `new-game.mjs`, `pcart-check.mjs`, `pcart-portable.mjs` |
| The games folder | One folder per game, with its full source, spec, provenance and test report. By default this is `pocketcart-games/games/` beside this repo |

## Commands

```sh
nix develop                                    # enter the pinned tool shell first
npm ci                                         # once
node tools/new-game.mjs <name>                 # start a game from the template; prints the new game's folder
make -C <game folder>                          # build it
node tools/pcart-check.mjs <game folder>
node tools/pcart-portable.mjs <game folder>    # optional, needs Mesen
```

If your shell does not stay open between commands, put `nix develop -c` in front of each one instead, for example `nix develop -c make -C <game folder>`.

`new-game.mjs` looks for `pocketcart-games/games/` beside this repo. If it is somewhere else, pass `--to <folder>`. Use the folder it prints as `<game folder>` from then on.

`pcart-check` exits 0 only when every gate passes. It writes `test/out/report.json` and one PNG per `shot`; look at the PNGs yourself, because a gate can pass on a screen that is ugly or unreadable.

Set `POCKETCART_URL` only when the site's owner gives you another PocketCart address to test against.

## How to report

Say first whether the game passes, then list each failed gate with the tool's own line, what you changed, and what a person still has to judge. Never paste a claim the report does not show.
