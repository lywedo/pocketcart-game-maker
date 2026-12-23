# PocketCart Game Maker

A skill for AI coding agents, with two jobs. Both end with proof on [PocketCart](https://game.lywedo.com/), the browser emulator the games are made for.

- **Make a game.** It turns an idea into a small, original NES game.
- **Change a game.** You give it an NES game file you have. It works out how the game is built, draws its story and its gameplay as diagrams, and makes the changes you ask for: text, graphics, colours, levels, rules. You get the changed ROM and a small patch file.

The repo holds four things:

- **Instructions for the agent** ([SKILL.md](SKILL.md) and [docs/](docs/)): the stages from idea to release, the gates a game must pass, the NES pitfalls to avoid, the rules that keep every made game original, and the method for studying and changing an existing one.
- **Two game templates**: C and assembly starting points that build a standard `.nes` file with cc65, each with a placeholder game that already passes every gate. [Which to choose](#two-templates) is below.
- **Test tools** ([tools/](tools/)): `pcart-check` plays a game's scripted runs on PocketCart and reports which gates pass.
- **Mod tools** ([tools/pcart-mod.mjs](tools/pcart-mod.mjs)): play a game by script, search its memory, trace its code, find its text and data, apply a list of changes and prove them on PocketCart.

Finished original games are published with their full source in [pocketcart-games](https://github.com/lywedo/pocketcart-games). Each is a package: the ROM with a cover, English and Chinese text, a controls list, cheats and haptic patterns ([docs/PACKAGE.md](docs/PACKAGE.md)). PocketCart reads that repo live: a game is on the site a few minutes after its release reaches the main branch ([docs/RELEASING.md](docs/RELEASING.md)). Games you change are never published: they stay in a private folder on your machine.

## Two templates

Start with `nes-nrom`. It is simpler and costs less time each frame. Choose `nes-mmc3` when the game needs more than 8 KB of tiles, animated or layered backgrounds, split-screen scrolling, or more data than fits.

| Template | Cartridge | What it gives |
|---|---|---|
| [template/nes-nrom/](template/nes-nrom/) | Mapper 0 (NROM) | 32 KB of program, 8 KB of graphics, one fixed screen layout |
| [template/nes-mmc3/](template/nes-mmc3/) | Mapper 4 (MMC3) | 64 KB of program (32 KB of code, plus four data banks reached through the runtime), 8 KB of extra memory, up to 256 KB of graphics in switchable 1 KB banks, a picture 512 pixels wide, and up to ten split lines a frame, so each band of the screen can have its own horizontal scroll and tile bank |

Each split costs processor time in every frame; [the MMC3 template's README](template/nes-mmc3/README.md) has the numbers. Both templates build plain `.nes` files that also run on other emulators.

## PocketCart is required

The game maker has no emulator of its own. `pcart-check` and the mod tools open PocketCart in a headless browser and drive the site's [test interface](docs/TEST-INTERFACE.md); without PocketCart there is no test result, and the workflow does not accept a game or a change without one. The ROM is handed to the page and runs inside the browser on your machine; the tools do not send it to a server.

The games themselves are ordinary NES ROMs and run on other emulators. They also carry [PocketCart Link](docs/POCKETCART-LINK.md), a small port that only PocketCart answers, so extras such as device rumble work there and stay quiet elsewhere.

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) and a network connection; on macOS and Windows that means Docker Desktop, and on Windows you run the commands from WSL. Nothing else is installed on your machine: every tool runs in a container that `./pcart` builds the first time you use it (a few minutes), with Node.js 22, cc65 2.19, Chromium and Mesen 2.1.1.

```sh
git clone https://github.com/lywedo/pocketcart-game-maker
git clone https://github.com/lywedo/pocketcart-games
cd pocketcart-game-maker

./pcart node tools/doctor.mjs                           # builds the container, then checks it and PocketCart
./pcart node template/nes-nrom/tools/build.mjs          # builds the placeholder game
./pcart node tools/pcart-check.mjs template/nes-nrom    # plays its test runs on PocketCart
```

The last command prints one line per gate and writes `test/out/report.json` plus screenshots.

`./pcart <command>` runs one command in the container, in the same folder you ran it from. It shares the folder that holds this repo, and nothing else, so keep the games repo beside it. Files it writes belong to you, not to root. To remove everything later, delete the image: `docker image rm` followed by the name `./pcart` printed when it built it (`pocketcart-game-maker:local-…`).

## Use it as a skill

With both repos cloned as above, link this one into your agent's skills folder. For Claude Code:

```sh
ln -s "$PWD" ~/.claude/skills/pocketcart-game-maker     # run inside pocketcart-game-maker
```

Then ask for a game, for example "make a NES game about a lighthouse keeper". The agent reads [SKILL.md](SKILL.md), builds and tests the game through `./pcart`, and stops to ask you at four points: the idea, the spec, the playtest and the release.

An agent without skill support can be started inside this repo instead: `AGENTS.md` and `CLAUDE.md` both lead to `SKILL.md`.

New games go into `pocketcart-games/games/`, one folder each. To start one by hand:

```sh
./pcart node tools/new-game.mjs my-game-name            # creates ../pocketcart-games/games/my-game-name
```

That copies `nes-nrom`. Add `--template nes-mmc3` to start from the other one.

## Change a game you have

Put the game file somewhere inside the folder that holds this repo, then ask your agent, for example "analyse this ROM and draw how the game plays" or "make the timer twice as long". By hand it starts like this:

```sh
./pcart node tools/pcart-mod.mjs new ../my-roms/some-game.nes    # creates ../pocketcart-mods/some-game
./pcart node tools/pcart-mod.mjs scan ../pocketcart-mods/some-game
./pcart node tools/pcart-mod.mjs play ../pocketcart-mods/some-game
```

What you get in the project folder:

- `report.html`: one page you can open without a network. It has a diagram of the screens and story, a diagram of the gameplay loop, a table of what the game keeps in memory, a map of the ROM, and a list of what can be changed. Every fact says how it was found and how sure it is.
- `changes.json`: the changes as a short, readable list. Each build starts again from your untouched file, so removing a line removes that change.
- `out/`: the changed ROM, a BPS and an IPS patch, and before/after pictures from PocketCart.

The rules are strict on purpose. The tools never download a ROM. Everything read out of your game stays in its project folder, which is outside every repo. The patch is the only thing meant for sharing, and whether you may share it is for you to decide. The method is in [docs/MODDING.md](docs/MODDING.md).

Limits: NES only, and so far used on mapper 0 games; bank-switched games are supported but little tried. The tools find things by playing and tracing, so a part of the game no scripted run reaches stays unknown until a run reaches it.

## What the tools check

| Tool | What it does |
|---|---|
| `tools/doctor.mjs` | Checks the container: Node.js, cc65 (by building and checking both templates), the browser, that Mesen plays a ROM and takes button presses, the mod tools' packages, and that PocketCart answers |
| `tools/pcart-check.mjs <game>` | Runs `test/gates.json` on PocketCart: boots, scripted win and lose runs, a random-input soak, late frames, sprites per line, sound, repeatability, and that nothing depends on what RAM held at power on |
| `tools/pcart-portable.mjs <game>` | Second opinion: replays the same runs in Mesen to show the ROM also runs away from PocketCart and reads no memory it never wrote |
| `tools/new-game.mjs <name>` | Copies a template (`nes-nrom` unless `--template` says otherwise) into the games repo under a new name |
| `tools/make-cover.mjs <game> --shot <name>` | Makes a plain 960 by 512 cover from one of the game's own test screenshots |
| `tools/release-game.mjs <game>` | Rebuilds a finished game, checks its `game.json` and pictures, checks its report is a full pass for those exact bytes that also proves its cheats and haptics, and writes its ROM and pictures into `release/` and its entry into the games repo's `games.json` |
| `tools/verify-games.mjs [<games repo>]` | Checks the games repo before anything reaches main, where PocketCart reads it live: every entry and package, every released file, every test report, a byte-identical rebuild of each game, and no stray files |
| `tools/selftest-release.mjs` | Runs the release and cover tools on a throwaway games repo holding a template's placeholder game |
| `tools/pcart-mod.mjs check <project>` | For a changed game: rebuilds it from the original, checks that both patches reproduce it, plays every run on the original and on the changed ROM on PocketCart, and tests what each change was expected to do |
| `tools/selftest-mod.mjs` | Runs every mod command on the `nes-nrom` placeholder game, start to finish |

`release-game` and `verify-games` tell which template a game came from by its `cfg/` folder, and compare its `tools/` and `cfg/` with that template.

Details are in [docs/GATES.md](docs/GATES.md), [docs/PACKAGE.md](docs/PACKAGE.md) and [docs/MODDING.md](docs/MODDING.md).

## Licence

- This repo is under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): you may use, change and share it for noncommercial purposes. For anything commercial, ask first.
- The folder `template/` is the exception. It is under the [GNU General Public License, version 3 only](template/nes-nrom/LICENSE), so that games built from it can be published under that licence.
- See [NOTICE](NOTICE) for the required copyright line and third-party material.

Made with AI assistance.
