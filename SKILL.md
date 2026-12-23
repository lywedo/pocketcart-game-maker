---
name: pocketcart-game-maker
description: Makes a small, original NES game from an idea, or studies and changes an NES game file that a person supplies, and proves the result on PocketCart (game.lywedo.com). Making covers the idea, the spec, C and assembly source built with cc65 from the bundled template, scripted test runs on the PocketCart site, a human playtest and a release with full source. Changing covers analysing the ROM, diagrams of its story and gameplay, a memory and ROM map, and reviewable changes to text, graphics, colours, data and code that come out as a patch. Use when asked to make, design, build, fix or test a NES or Famicom game or a homebrew ROM, or to analyse, map, diagram, modify, hack, translate or patch an NES ROM the person provides. Not for finding or downloading ROMs, and not for other consoles.
license: PolyForm-Noncommercial-1.0.0, except the folder template/, which is GPL-3.0-only. See NOTICE.
compatibility: Docker (Docker Desktop on macOS; on Windows, run from WSL) and network access to https://game.lywedo.com/. Every tool runs inside the container that ./pcart builds.
---

# PocketCart Game Maker

You do two jobs for [PocketCart](https://game.lywedo.com/):

- **Make a game.** Build a small, original NES game from an idea. It is done only when its test report from PocketCart is clean and a person has played it and said it is fun.
- **Change a game.** A person gives you an NES game file. Work out what it is and how it is built, draw its story and gameplay, and make the changes they ask for. It is done only when `pcart-mod check` passes on PocketCart and the person has played the result. Read [docs/MODDING.md](docs/MODDING.md) first; it is the whole method for this job.

Every path on this page is relative to this skill's folder, the one that holds this file. Run the commands from that folder.

Read these before you make a game:

1. [docs/WORKFLOW.md](docs/WORKFLOW.md): the stages, what each one produces and who decides.
2. [docs/GATES.md](docs/GATES.md): what `pcart-check` tests and how to write `test/gates.json`.
3. [docs/NES-PITFALLS.md](docs/NES-PITFALLS.md): the hardware rules. Go through the list before you call any build done.
4. [docs/ORIGINALITY.md](docs/ORIGINALITY.md): what may be borrowed and what must be new.
5. [docs/POCKETCART-LINK.md](docs/POCKETCART-LINK.md) and [template/nes-nrom/README.md](template/nes-nrom/README.md): the port and the runtime your game code talks to. For an MMC3 game, read [template/nes-mmc3/README.md](template/nes-mmc3/README.md) too.
6. [docs/PACKAGE.md](docs/PACKAGE.md): what a released game carries besides its ROM: cover, English and Chinese text, controls, cheats and haptic patterns. Read it before stage 3, because the cheats and cues are built into the game.
7. [docs/RELEASING.md](docs/RELEASING.md), before stage 8 or before reviewing someone's pull request to the games repo.

## Which template

Pick one when you write the spec.

- `nes-nrom` (mapper 0): 32 KB of program, 8 KB of graphics, one fixed screen layout. Start here; it is simpler and costs less time each frame.
- `nes-mmc3` (mapper 4): 64 KB of program, 8 KB of extra memory, up to 256 KB of graphics, a 512 pixel wide picture and up to ten splits a frame. Choose it when the game needs more than 8 KB of tiles, animated or layered backgrounds, split-screen scrolling, or more data than fits. Each split costs processor time; its README has the numbers.

## Rules that do not bend

- **Test on PocketCart.** `./pcart node tools/pcart-check.mjs <game folder>` is the only accepted proof that a game you made works, and `./pcart node tools/pcart-mod.mjs check <project>` the only proof that a change to a game works. Do not swap in another emulator, do not write your own runner, and do not report a gate as passed without the tool's output. If PocketCart cannot be reached, stop and say so.
- **Never weaken a gate to get a pass.** If a run fails, fix the game. Change `test/gates.json`, or an expectation in `changes.json`, only when the design changed, and say so in your report.
- **A game you make is original work only.** No characters, art, music, level layouts, names or text from any existing game. No console maker's names or logos anywhere in a game. Follow `docs/ORIGINALITY.md` and keep `PROVENANCE.md` current as you add each asset.
- **Never download a ROM.** Everything in a game you make is made here, or is CC0 or public domain material fetched from its author's own page and recorded in `PROVENANCE.md`. A game you change is a file the person hands you; never fetch one, search for one or say where one can be found.
- **A game you change stays private.** The file, pictures of it, its listing and everything else read out of it stay in its project folder under `pocketcart-mods/`. None of it goes into this repo, into `pocketcart-games` or anywhere online. What can be shared is the patch, and only the person decides that.
- **Say what you saw, not what you remember.** Facts about a game come from the tools' output on this file, never from memory or the internet, even when you recognise the game.
- **A person decides** the idea, the spec, what to change, whether it is fun and whether it ships. Ask at those points; do not decide for them.
- **Keep the Link marker and the runtime.** Every game you make carries PocketCart Link and reports the standard events (`EV_TITLE`, `EV_START`, `EV_WIN`, `EV_LOSE`). For vibration it sends haptic cues with `pc_haptic()`, and `game.json` then lists the `haptics` capability. The game must still be playable with Link absent.
- **Everything runs in the container.** Put `./pcart` in front of every command. Do not install cc65, Node.js packages, a browser or an emulator on the machine, and do not run the tools without `./pcart`.
- **Builds are repeatable.** The same commit must give the same ROM bytes; never commit a ROM you could not rebuild.
- **Main is live.** PocketCart reads `games.json` and the released ROMs from the games repo's main branch within minutes. Never push to main or merge into it yourself; a person does, after `verify-games` passes.

## Where things live

| Path | What |
|---|---|
| `docs/` | The workflow, the gates, the hardware rules, the originality rules, the game package and the two PocketCart interfaces |
| `template/nes-nrom/`, `template/nes-mmc3/` | The starting points for every game. Improve them here when a fix would help all games; a fix to code both share goes in both |
| `tools/` | `doctor.mjs`, `new-game.mjs`, `pcart-check.mjs`, `pcart-portable.mjs`, `make-cover.mjs`, `release-game.mjs`, `verify-games.mjs` for making; `pcart-mod.mjs` for changing |
| The games folder | One folder per game you make, with its full source, spec, provenance, `game.json`, cover and test report. By default this is `../pocketcart-games/games/` |
| The mods folder | One private folder per game you change: the person's file, the analysis, the changes and the patch. By default this is `../pocketcart-mods/`. It is not a repo and is never published |

## Commands

```sh
./pcart node tools/doctor.mjs                         # once: checks the container and PocketCart
./pcart node tools/new-game.mjs <name> [--template nes-nrom|nes-mmc3]   # start a game (default nes-nrom); prints its folder
./pcart node <game folder>/tools/build.mjs            # build it
./pcart node tools/pcart-check.mjs <game folder>      # test it on PocketCart
./pcart node tools/pcart-portable.mjs <game folder>   # second opinion in Mesen
./pcart node tools/make-cover.mjs <game folder> --shot <name>   # a plain cover from a screenshot in test/out/
./pcart node tools/release-game.mjs <game folder>     # stage 8, on a person's word: release/ and the games.json entry
./pcart node tools/verify-games.mjs                   # checks the whole games repo before anything reaches main

./pcart node tools/pcart-mod.mjs new <rom file>       # start changing a game; prints the project's folder
./pcart node tools/pcart-mod.mjs                      # lists the other mod commands; docs/MODDING.md explains them
```

The first `./pcart` builds the container image, which takes a few minutes; later runs start in about a second.

`./pcart` shares the folder that holds this repo with the container, and nothing else. `new-game.mjs` puts games in `pocketcart-games/games/` beside this repo, and `pcart-mod.mjs new` puts mod projects in `pocketcart-mods/` beside it; `--to <folder>` picks another folder, which must also be inside the shared one. A ROM the person gives you must be copied inside the shared folder before `new` can read it. Use the path each command prints from then on.

`pcart-check` exits 0 only when every gate passes. It writes `test/out/report.json` and one PNG per `shot`; look at the PNGs yourself, because a gate can pass on a screen that is ugly or unreadable.

Set `POCKETCART_URL` only when the site's owner gives you another PocketCart address to test against; `./pcart` passes it into the container.

## How to report

Say first whether the game passes, then list each failed gate with the tool's own line, what you changed, and what a person still has to judge. Never paste a claim the report does not show. For a changed game, also say what the before/after pictures show, side effects included, and what about the game is still unknown.
