# PocketCart Game Maker

Tell your AI coding agent what game you would like, in your own words, and it makes it: a small, original retro game you can play in your browser on [PocketCart](https://game.lywedo.com/). You do not need to know how to program.

## Quick start

You need a coding agent (such as Claude Code, Codex, GitHub Copilot or Gemini CLI), `git`, and [Docker](https://docs.docker.com/get-docker/), started. On Windows, do everything inside [WSL](https://learn.microsoft.com/windows/wsl/install), with Docker Desktop on Windows.

1. **Set it up, once.** Paste this into a terminal:

   ```sh
   mkdir -p ~/pocketcart && cd ~/pocketcart
   git clone https://github.com/lywedo/pocketcart-game-maker
   ./pocketcart-game-maker/install.sh
   ```

   Or ask your agent to do it: "Clone https://github.com/lywedo/pocketcart-game-maker into ~/pocketcart and run its install.sh."

2. **Start your agent again and talk to it.** "Make me a game about a lighthouse keeper." "I want a tank game." "帮我做个游戏。" No idea yet? Say so, and it offers you three.

3. **Answer its four questions:** which idea, is the plan right, was it fun, shall I release it. It does the rest and tells you what is happening.

The first set-up downloads about 380 MB, takes 1.6 GB of disk and 2 to 4 minutes on a fast connection. If something is missing, `install.sh` says what to do; then run it again. It is safe to repeat.

## What it does

It is a skill for AI coding agents, with two jobs. Both end with proof on PocketCart, the browser emulator the games are made for.

- **Make a game.** It turns an idea into a small, original NES game.
- **Change a game.** You give it an NES game file you have. It works out how the game is built, draws its story and its gameplay as diagrams, and makes the changes you ask for: text, graphics, colours, levels, rules. You get the changed ROM and a small patch file.

The repo holds four things:

- **Instructions for the agent** ([SKILL.md](SKILL.md) and [docs/](docs/)): the stages from idea to release, the gates a game must pass, the NES pitfalls to avoid, the rules that keep every made game original, and the method for studying and changing an existing one.
- **Two game templates**: C and assembly starting points that build a standard `.nes` file with cc65, each with a placeholder game that already passes every gate. [Which to choose](#two-templates) is below.
- **Test tools** ([tools/](tools/)): `pcart-check` plays a game's scripted runs on PocketCart and reports which gates pass.
- **Mod tools** ([tools/pcart-mod.mjs](tools/pcart-mod.mjs)): play a game by script, search its memory, trace its code, find its text and data, apply a list of changes and prove them on PocketCart.

Finished original games are published with their full source in [pocketcart-games](https://github.com/lywedo/pocketcart-games). Each is a package: the ROM with a cover, English and Chinese text, a controls list, its authors' names, its own cartridge look, cheats, vibration patterns and effects around the screen ([docs/PACKAGE.md](docs/PACKAGE.md)). PocketCart reads that repo live: a game is on the site a few minutes after its release reaches the main branch ([docs/RELEASING.md](docs/RELEASING.md)). Games you change are never published: they stay in a private folder on your machine.

## Two templates

Start with `nes-nrom`. It is simpler and costs less time each frame. Choose `nes-mmc3` when the game needs more than 8 KB of tiles, animated or layered backgrounds, split-screen scrolling, or more data than fits.

| Template | Cartridge | What it gives |
|---|---|---|
| [template/nes-nrom/](template/nes-nrom/) | Mapper 0 (NROM) | 32 KB of program, 8 KB of graphics, one fixed screen layout |
| [template/nes-mmc3/](template/nes-mmc3/) | Mapper 4 (MMC3) | 64 KB of program (32 KB of code, plus four data banks reached through the runtime), 8 KB of extra memory, up to 256 KB of graphics in switchable 1 KB banks, a picture 512 pixels wide, and up to ten split lines a frame, so each band of the screen can have its own horizontal scroll and tile bank |

Each split costs processor time in every frame; [the MMC3 template's README](template/nes-mmc3/README.md) has the numbers. Both templates build plain `.nes` files that also run on other emulators.

Both can also show objects that look 3D: lanterns that turn, posts that lean as you walk past and, in `nes-mmc3`, buildings that turn in the background. You draw an object as a pile of slices and the build makes its views. [docs/SPRITE-STACKING.md](docs/SPRITE-STACKING.md) explains it, and [template/nes-mmc3/examples/stack/](template/nes-mmc3/examples/stack/) is a small demo. On PocketCart a game can also have its objects drawn live, from any side: see [template/nes-mmc3/examples/solids/](template/nes-mmc3/examples/solids/).

## PocketCart is required

The game maker has no emulator of its own. `pcart-check` and the mod tools open PocketCart in a headless browser and drive the site's [test interface](docs/TEST-INTERFACE.md); without PocketCart there is no test result, and the workflow does not accept a game or a change without one. The ROM is handed to the page and runs inside the browser on your machine; the tools do not send it to a server.

The games themselves are ordinary NES ROMs and run on other emulators. They also carry [PocketCart Link](docs/POCKETCART-LINK.md), a small port that only PocketCart answers, so extras such as vibration, effects around the screen and live 3D objects work there and stay quiet elsewhere.

## What `install.sh` does

1. Checks that `git` and Docker are ready, and says what to do if not.
2. Clones [pocketcart-games](https://github.com/lywedo/pocketcart-games) beside this repo, unless it is there. New games go into it.
3. Links this repo into each of these skills folders that exists: `~/.claude/skills` (Claude Code), `~/.agents/skills` (Codex, Copilot, Gemini CLI, Cursor, OpenCode), `~/.copilot/skills`, `~/.gemini/skills`, `~/.cursor/skills` and `~/.config/opencode/skills`. It creates no such folder; if you have none, it tells you which one to make.
4. Runs `./pcart setup`: builds the tools and checks them.

It changes nothing else. An agent without skill support can be started inside this repo instead: `AGENTS.md` and `CLAUDE.md` both lead to `SKILL.md`. To update later, run `git pull` in this folder, then `./pcart setup`.

## Running the tools yourself

Your agent does this for you. By hand, run everything from inside this folder through `./pcart`:

| Command | What it does |
|---|---|
| `./pcart setup` | Builds the tools if needed, then checks everything |
| `./pcart doctor` | The check alone. Every failing line says what to do |
| `./pcart docker` | Checks only that Docker is ready |
| `./pcart version`, `./pcart help` | The versions in use; the list of commands |
| `./pcart node tools/new-game.mjs my-game --author "Mei Lin" --github mei-lin` | Starts a game in `../pocketcart-games/games/my-game`. Add `--template nes-mmc3` for the bigger template |
| `./pcart node template/nes-nrom/tools/build.mjs` | Builds the placeholder game |
| `./pcart node tools/pcart-check.mjs template/nes-nrom` | Plays its test runs on PocketCart, prints one line per gate, and writes `test/out/report.json` and screenshots |

`./pcart <command>` runs one command in a container, in the same folder you ran it from. The container holds Node.js 22, cc65 2.19, Chromium and Mesen 2.1.1; none of them is installed on your machine. It can see the folder that holds this repo, and nothing else, so keep both repos together in a folder of their own. Files it writes belong to you, not to root.

**The first build** downloads about 380 MB and makes an image of 1.6 GB. Measured twice on one computer with a fast connection, it took about 2 minutes and just under 4. If it stops halfway, `./pcart` says whether it looks like the network; run the same command again and it continues where it stopped.

**Two optional settings**, as environment variables:

- `PCART_IMAGE` names a ready-made container image to use instead of building one, for example one your team keeps in its own registry. It must be built from this repo's `Dockerfile`. No such image is published.
- `POCKETCART_URL` tests against another PocketCart address.

**To remove everything**, delete the image `./pcart version` names (`docker image rm <name>`), the links in the skills folders, and the two repos.

## Change a game you have

Tell your agent where the game file is and what you want, for example "analyse this ROM and draw how the game plays" or "make the timer twice as long". It copies the file to where its tools can read it. By hand, put the file inside the folder that holds this repo; then it starts like this:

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
| `tools/doctor.mjs` | Checks the container: Node.js, cc65 (by building and checking both templates), the browser, that Mesen plays a ROM and takes button presses, the mod tools' packages, that PocketCart answers, and whether it knows panel effects |
| `tools/pcart-check.mjs <game>` | Runs `test/gates.json` on PocketCart: boots, scripted win and lose runs, a random-input soak, late frames, sprites per line, sound, objects that must turn, live solids that fit their channels, repeatability, and that nothing depends on what RAM held at power on |
| `tools/pcart-portable.mjs <game>` | Second opinion: replays the same runs in Mesen to show the ROM also runs away from PocketCart and reads no memory it never wrote |
| `tools/new-game.mjs <name>` | Copies a template (`nes-nrom` unless `--template` says otherwise) into the games repo under a new name, with its maker's name from `--author` |
| `tools/make-cover.mjs <game> --shot <name>` | Makes a plain 960 by 512 cover from one of the game's own test screenshots |
| `tools/release-game.mjs <game>` | Rebuilds a finished game, checks its `game.json` and pictures, checks its report is a full pass for those exact bytes that also proves its cheats, haptics and panel effects, and writes its ROM and pictures into `release/` and its entry into the games repo's `games.json` |
| `tools/verify-games.mjs [<games repo>]` | Checks the games repo before anything reaches main, where PocketCart reads it live: every entry and package, every released file, every test report, a byte-identical rebuild of each game, and no stray files |
| `tools/selftest-release.mjs` | Runs the release and cover tools on a throwaway games repo holding a template's placeholder game |
| `tools/pcart-mod.mjs check <project>` | For a changed game: rebuilds it from the original, checks that both patches reproduce it, plays every run on the original and on the changed ROM on PocketCart, and tests what each change was expected to do |
| `tools/selftest-mod.mjs` | Runs every mod command on the `nes-nrom` placeholder game, start to finish |
| `tools/selftest-stack.mjs` | Builds stacked and live objects in both templates, checks in Mesen that every stacked sprite lands where it should, unpacks the live ones again, and gives the build bad objects |

`release-game` and `verify-games` tell which template a game came from by its `cfg/` folder, and compare its `tools/` and `cfg/` with that template. `verify-games` also names a game's `art/stacks.mjs`, because the build runs it.

Details are in [docs/GATES.md](docs/GATES.md), [docs/PACKAGE.md](docs/PACKAGE.md), [docs/SPRITE-STACKING.md](docs/SPRITE-STACKING.md) and [docs/MODDING.md](docs/MODDING.md).

## Licence

- This repo is under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): you may use, change and share it for noncommercial purposes. For anything commercial, ask first.
- The folder `template/` is the exception. It is under the [GNU General Public License, version 3 only](template/nes-nrom/LICENSE), so that games built from it can be published under that licence.
- See [NOTICE](NOTICE) for the required copyright line and third-party material.

Made with AI assistance.
