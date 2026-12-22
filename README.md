# PocketCart Game Maker

A skill for AI coding agents. It turns an idea into a small, original NES game and proves the game works on [PocketCart](https://game.lywedo.com/), the browser emulator the games are made for.

The repo holds three things:

- **Instructions for the agent** ([SKILL.md](SKILL.md) and [docs/](docs/)): the stages from idea to release, the gates a game must pass, the NES pitfalls to avoid and the rules that keep every game original.
- **A game template** ([template/nes-nrom/](template/nes-nrom/)): a tiny C and assembly starting point that builds a standard `.nes` file with cc65, including a placeholder game that already passes every gate.
- **Test tools** ([tools/](tools/)): `pcart-check` plays a game's scripted runs on PocketCart and reports which gates pass.

Finished games are published with their full source in [pocketcart-games](https://github.com/lywedo/pocketcart-games).

## PocketCart is required

The game maker has no emulator of its own. `pcart-check` opens PocketCart in a headless browser and drives the site's [test interface](docs/TEST-INTERFACE.md); without PocketCart there is no test result, and the workflow does not accept a game without one. The ROM is handed to the page and runs inside your own browser; the tool does not send it to a server.

The games themselves are ordinary NES ROMs and run on other emulators. They also carry [PocketCart Link](docs/POCKETCART-LINK.md), a small port that only PocketCart answers, so extras such as device rumble work there and stay quiet elsewhere.

## Quick start

You need [Nix](https://nixos.org/) with flakes on Linux; the dev shell pins every tool, so the same source always gives the same ROM bytes.

```sh
nix develop                       # cc65, make, Python, Node.js, Chromium and Mesen
npm ci                            # the browser driver used by pcart-check

cd template/nes-nrom && make      # builds build/pocketcart-template.nes
cd ../..
node tools/pcart-check.mjs template/nes-nrom
```

The last command prints one line per gate and writes `test/out/report.json` plus screenshots.

Without Nix, install cc65 2.19, GNU make, Python 3, Node.js 22 or newer and Chromium yourself, and set `CHROMIUM_PATH` if Chromium is not on your `PATH`. As root or inside a container, also set `PCART_NO_SANDBOX=1`.

## Use it as a skill

Clone this repo and the games repo side by side, then link this one into your agent's skills folder. For Claude Code:

```sh
git clone https://github.com/lywedo/pocketcart-game-maker
git clone https://github.com/lywedo/pocketcart-games
ln -s "$PWD/pocketcart-game-maker" ~/.claude/skills/pocketcart-game-maker
```

Then ask for a game, for example "make a NES game about a lighthouse keeper". The agent reads [SKILL.md](SKILL.md), builds and tests the game, and stops to ask you at four points: the idea, the spec, the playtest and the release.

An agent without skill support can be started inside this repo instead: `AGENTS.md` and `CLAUDE.md` both lead to `SKILL.md`.

New games go into `pocketcart-games/games/`, one folder each. To start one by hand, or to keep games somewhere else:

```sh
node tools/new-game.mjs my-game-name                    # into ../pocketcart-games/games/
node tools/new-game.mjs my-game-name --to ~/my-games    # into another folder
```

## What the tools check

| Tool | What it does | Needs |
|---|---|---|
| `tools/pcart-check.mjs <game>` | Runs `test/gates.json` on PocketCart: boots, scripted win and lose runs, a random-input soak, late frames, sprites per line, sound, repeatability, and that nothing depends on what RAM held at power on | PocketCart, Chromium |
| `tools/pcart-portable.mjs <game>` | Optional second opinion: replays the same runs in Mesen to show the ROM also runs away from PocketCart and reads no memory it never wrote | Mesen |
| `tools/new-game.mjs <name>` | Copies the template into the games repo under a new name | none |

Details are in [docs/GATES.md](docs/GATES.md).

## Licence

- This repo is under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): you may use, change and share it for noncommercial purposes. For anything commercial, ask first.
- The folder `template/` is the exception. It is under the [GNU General Public License, version 3 only](template/nes-nrom/LICENSE), so that games built from it can be published under that licence.
- See [NOTICE](NOTICE) for the required copyright line and third-party material.

Made with AI assistance.
