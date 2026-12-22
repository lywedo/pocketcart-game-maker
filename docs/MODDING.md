# Changing a game a person gives you

The second thing this skill does. A person hands over an NES game file; you work out what the game is and how it is built, write that down with diagrams of its screens and its gameplay, and then make the changes they ask for. The result is a changed ROM that is proven on PocketCart, and a small patch file that turns their original into it.

It works on any `.nes` file PocketCart can open. It has been used on mapper 0 games only so far; on a bank-switched game the tools work out where code sits from what a trace shows, and that path has had little use.

## Rules for this work

The rules in [SKILL.md](../SKILL.md) hold. These are added.

- **The person supplies the file.** Never download a ROM, never search for one, never say where one can be found. If `original.nes` is missing, stop and ask.
- **Nothing of the game leaves its project folder.** Not the file, not pictures of it, not its program listing, its graphics or its text. The folder is private: never put any of it in this repo or in `pocketcart-games`, and never upload it. `pcart-mod new` refuses to make a project inside either repo.
- **A patch is what gets shared, and only the person decides.** `out/<name>.bps` and `.ips` hold the differences and nothing else. Never hand out a ROM, changed or not. Whether a patch may be shared at all is the person's call, not yours.
- **Say what you saw, not what you remember.** Every fact in `ANALYSIS.md` names the tool output it came from. If you recognise the game, that changes nothing: do not write down addresses, codes or maps from memory or from the internet. They are often for another version of the file, and a wrong address corrupts the game quietly.
- **No game facts in this repo.** What you learn about one game goes in that game's project folder. Improve the tools or these pages when something would help with every game, and describe it without naming a game.
- **No cheat lists.** Find what this person asked for. Do not collect codes.
- **PocketCart decides.** `pcart-mod check` is the only proof that a change works. Mesen is used to find things; a Mesen picture is evidence about where something lives, never proof that a change is right.
- **Never weaken an expectation to get a pass.** If a check fails, fix the change. Change an expectation only when the person changed what they want.

## Stages

| # | Stage | What it produces (in the project folder) | Who decides |
|---|---|---|---|
| 1 | Start | The project, from `pcart-mod new <rom file>` | A person gives the file |
| 2 | Look | `analysis/scan/`: header, graphics sheets, plain text, unused space | Machine |
| 3 | Play | `runs/*.json` and `analysis/runs/`: pictures and memory at each shot | Agent |
| 4 | Understand | `ANALYSIS.md` and `report.html`: the screens, the gameplay, the memory map, the ROM map, what can be changed | **A person reads it and says what to change** |
| 5 | Plan | `changes.json`: each change and what it must be seen to do | **A person approves** |
| 6 | Build | `out/<name>.nes`, `.bps`, `.ips` | Machine |
| 7 | Prove | `out/check/report.json`, every gate passing, and before/after pictures you have looked at | Machine, then agent |
| 8 | Hand over | The patch, the report, and what is still unknown | **A person plays it** |

Stages 3 and 4 go round many times: play, look, guess, trace, play again. Stop exploring when you can answer what the person asked; a full map of the game is not the goal.

## Commands

Run them from this skill's folder. `<project>` is the path `new` printed.

```sh
./pcart node tools/pcart-mod.mjs new <rom file> [--name <name>]    # start; the ROM must be inside the shared folder
./pcart node tools/pcart-mod.mjs scan <project>                    # the file itself
./pcart node tools/pcart-mod.mjs play <project> [<run> ...]        # play runs on PocketCart
./pcart node tools/pcart-mod.mjs ram <project> "<condition>" ...   # search the memory play kept
./pcart node tools/pcart-mod.mjs trace <project> <run> [--writes <ram>] [--reads <ram>] [--rom-reads <offsets>]
./pcart node tools/pcart-mod.mjs disasm <project>                  # the program as assembly
./pcart node tools/pcart-mod.mjs find <project> --hex|--text|--relative|--pointer|--screen <what>
./pcart node tools/pcart-mod.mjs tiles <project> --at <offset> [--count <n>] [--text]
./pcart node tools/pcart-mod.mjs build <project>                   # apply changes.json
./pcart node tools/pcart-mod.mjs check <project>                   # prove it on PocketCart
./pcart node tools/pcart-mod.mjs report <project>                  # ANALYSIS.md as a page with drawn diagrams
```

Projects go in `pocketcart-mods/<name>/` beside this repo. `README.md` in each project lists its files.

| Command | Where it runs | What it gives you |
|---|---|---|
| `scan` | on the file | `rom.json` (mapper, sizes, vectors), one picture per 4 KB of graphics ROM, `strings.txt` (plain ASCII), `blank.txt` (runs of $FF or $00) |
| `play` | PocketCart | per shot: a PNG, all 2 KB of console RAM and the sprite table; `sheet.png` with every shot of the run |
| `ram` | on what `play` kept | the RAM addresses that fit your conditions, or one address across every shot |
| `trace` | Mesen | which program bytes ran as code and which were read as data; per shot the screen as tile numbers, the palettes, the sprites and both pattern tables; and `watch.txt`: which instruction wrote or read the addresses you named |
| `disasm` | cc65's da65 | `analysis/disasm/*.s`: the program with the file offset on every line, and `map.txt` |
| `find` | on the file | file offsets of bytes, text or an address, each with its CPU address |
| `tiles` | on the file | any part of the file drawn as tiles, or one tile as text you can edit |

`play`, `ram` and `trace` look at the unchanged game. Add `--patched` to look at the built mod, or `--trial <name>` for a trial build (below).

## Runs

A run is a button script that plays the game from power on, the same way every time. It is the only way these tools play a game, so a good set of runs is most of the work.

```json
{
  "after": "start",
  "steps": [
    { "frames": 60, "hold": ["right"], "shot": "walked-right" },
    { "frames": 2, "hold": ["a"] },
    { "frames": 30, "shot": "after-jump" }
  ]
}
```

- `frames` with `hold` (player one) and `hold2` (player two); buttons are `a b select start up down left right`. A step with no `hold` waits.
- `shot` names a point where pictures and memory are kept. Names are lower-case letters, digits and dashes.
- `"after": "<run>"` starts with another run's steps, so a long path is written once.
- `mash` in place of `frames` presses buttons at random, repeatably (`seed`, `every`, `buttons`).

Press a button for 2 frames, then wait: many games ignore a press that lasts one frame, and many ignore one that arrives during a fade. After each `play`, open `sheet.png`. If a shot does not show what its name says, the run is wrong and everything built on it is wrong.

## Finding things

Work from what a player sees to where it lives. Each step narrows the next.

**A number the game tracks** (lives, energy, a counter). Make runs with shots where the number differs, then let `ram` cross them off:

```sh
./pcart node tools/pcart-mod.mjs ram <project> "start/begin - play/after-hit = 1"
./pcart node tools/pcart-mod.mjs ram <project> "play/a > play/b" "play/b > play/c"
./pcart node tools/pcart-mod.mjs ram <project> --show 0x42B
```

A condition compares two shots, or a shot and a number; several conditions must all hold. Keep adding shots until one address is left, then `--show` it across every shot and see that it follows the picture. A value may be stored as digits, as a number, times some factor, or counted downwards.

**The code that changes it.** `trace <project> <run> --writes <address>` lists every instruction that wrote there, with the CPU address, the file offset, how many times and in which frames. Read the code around it in the listing from `disasm`. A write count twice the size you expect is normal for `INC`, `DEC` and the shifts: the CPU writes the old value back before the new one.

**Text.** Try `find --text "WORD"`. If the game does not use ASCII, try `find --relative WORD`, which matches the steps between letters and so works whatever codes the game uses. If that fails, trace a shot that shows the text and ask for the tile numbers on screen: `find --screen <run>/<shot>:<row>,<column>,<length>`. Once you know a few letters, write `tables/<name>.tbl` (`41=A`, one per line) and use `--table <name>`. Tall letters are often stored twice, once per row of tiles, with separate codes for each row.

**Colours.** The trace's `<shot>.txt` shows the palettes in use. `find --hex` those bytes. Then prove that the game reads them from where you found them: `trace <run> --rom-reads <first>-<last>` names the instruction that read them and when. Bytes that merely look the same are a coincidence until a trace shows them being read.

**Graphics.** `scan` draws the graphics ROM. For games that keep graphics in the program, `tiles --at <offset>` draws any part of the file; real graphics show shapes, anything else is noise. `tiles --at <offset> --text` prints one tile as eight rows of eight characters, `.` for colour 0 and `1` to `3` for the others, ready to edit and paste into a `tiles` change.

**Tables and levels.** `find --pointer <cpu address>` looks for a two-byte address, which is how a table of addresses shows up. Data read as the game starts a level shows in the listing as loops that load, mask and store; follow where the loop's address comes from. Data is not always in the program: some games keep level maps in the graphics ROM and read them through the PPU, so search the whole file. When a block of data has a length, a count or a total stored beside it, change both, or the game ends early or never.

**The parts no run reaches.** If something takes too long to reach by script, make a trial build: a change list in `trials/<name>.json` (same format as `changes.json`, no expectations) that makes the game easier to walk through, for example a target of one where the game wants a hundred.

```sh
./pcart node tools/pcart-mod.mjs build <project> --trial <name>
./pcart node tools/pcart-mod.mjs play <project> <run> --trial <name>     # results go to out/trials/<name>/
```

A trial build is for looking. It gets no patch, is never checked, and what you learn from it is marked as seen on the trial build, because the trial itself may have changed what the game does next.

## changes.json

This example changes the template's own placeholder game; `tools/mod/selftest/` holds a complete project for it.

```json
{
  "changes": [
    { "id": "text-colour", "kind": "bytes", "at": "0x00090A", "old": "30", "new": "2A", "why": "Green text" },
    { "id": "title-text", "kind": "text", "at": "0x000958", "old": "PRESS START", "new": "PUSH START", "pad": " " },
    { "id": "star-art", "kind": "tiles", "at": "0x009010", "tiles": { "0x02": ["...33...", "..3223..", ".322223.", "32222223", "32222223", ".322223.", "..3223..", "...33..."] } },
    { "id": "head-start", "kind": "asm", "at": "0x0002DC", "cpu": "0x82CC", "old": "A9 00", "code": ["lda #$02"], "why": "Begin with two stars" }
  ],
  "expect": [
    { "change": "text-colour", "run": "boot", "shot": "first-screen", "picture": "changed" },
    { "change": "title-text", "run": "boot", "shot": "first-screen", "picture": "changed" },
    { "change": "star-art", "run": "start", "shot": "play", "picture": "changed" },
    { "change": "head-start", "run": "start", "shot": "play", "ram": "0x042B", "is": 2, "was": 0 },
    { "run": "boot", "shot": "first-screen", "ram": "0x042B", "compared": "same" }
  ]
}
```

Every build starts from the untouched original and applies the whole list, so the list is the mod: delete a line and that change is gone.

| Kind | Needs | Notes |
|---|---|---|
| `bytes` | `at`, `old`, `new` as hex | Same length. `old` must be what the file holds there, or the build stops: that is what catches a wrong offset or a different version of the game |
| `text` | `at`, `old`, `new`, optional `table`, `pad` | `new` may be shorter if `pad` says what fills the rest; never longer |
| `tiles` | `at` (where tile 0 of the sheet starts) and `tiles`, or `png` (a 128-pixel-wide, 4-colour sheet) | Tile numbers as the trace shows them |
| `asm` | `at`, `cpu` (the address the first byte runs at), `code` lines or a `source` file, and either `old` (replaced in place, padded with `NOP`) or `"free": true` with `size` | ca65 syntax. Free space must be a run of $FF or $00 from `scan`'s `blank.txt`; the build refuses anything else |

A `bytes` or `text` change that touches several places takes `"parts": [{ "at", "old", "new" }, ...]` and stays one change with one reason.

`at` is always an offset into the file, header included, as every tool prints it. `cpu` is where the program sees that byte. They are different numbers; the listing shows both on every line.

An expectation says what a change must be seen to do, at one shot of one run:

- `"picture": "changed"` or `"same"`, against the original at the same shot.
- `"ram": <address>` with any of `"is"`, `"above"`, `"below"` (a number), `"compared"` (`"higher"`, `"lower"` or `"same"`, against the original at that shot), and `"was"` (what the original must hold, to prove the run still measures what you think).
- `"change"` names the change it proves. Every change needs at least one. An expectation with no `change` is a guard: something that must stay as it was.

Write the expectation before the change, the way a test run is written before the game.

## What check proves

| Gate | Passes when |
|---|---|
| `changes` | every change applied, with `old` matching the file |
| `patch` | the BPS and the IPS patch each rebuild the changed ROM from the original |
| `proof` | every change is named by an expectation |
| `opens` | PocketCart reads the changed ROM as an NES game |
| `cartridge` | the mapper and battery flag did not change |
| `runs` | each run finishes on the changed game without the emulator stopping (the original must finish too, or the run proves nothing) |
| `repeatable` | a second identical run gives the same pictures |
| `expect` | each expectation holds |

It exits 0 only when every gate passes, and writes `out/check/sheet.png` with each differing shot, original beside changed. **Open it.** The gates prove a byte moved or a picture differs; only your eyes can tell that the new text is spelled right, that a colour change did not also recolour something that shared the palette, and that nothing else on screen broke. Report what you see there, including side effects.

Every run in `runs/` is played, so a change that breaks a screen you already have a run for is caught even with no expectation about it. More runs mean a stronger check.

## ANALYSIS.md and the diagrams

`ANALYSIS.md` is what the person reads to decide what to change, so write it for someone who has played the game and never seen its insides. The skeleton has the sections. Two diagrams are required:

- **Screens and story**, a Mermaid `flowchart`: one box per screen or scene in the order a player meets them, each arrow labelled with what the player does or what happens. For a game with a story, the boxes are its chapters and scenes, with the text you actually saw.
- **Gameplay**, a Mermaid `stateDiagram-v2`: the loop the player is in, what moves the game from one state to the next, and how a round is won or lost.

Draw only what a run showed. Use a dashed arrow (`-. "label" .->`) for anything seen only in a trial build or inferred from code, and say so beside the diagram. Add more diagrams when they help, such as how a level is stored.

Every table has a "Sure?" column: **measured** (a tool showed it), **inferred** (it follows from measured facts) or **guess**. End with the open questions; an honest list of what is unknown is part of the result.

`pcart-mod report` turns the file into `report.html`, with the diagrams drawn and the pictures inside it, and writes a picture of each diagram to `analysis/report/`. It stops and names any diagram Mermaid cannot draw and any picture that is not a file in the project. Open each diagram's picture: a diagram that draws can still be unreadable.

## Things that bite

- **Unreached is not unused.** The listing marks bytes no traced run touched as data. They may be the ending, a later level or a rare case. Only runs of $FF or $00 count as free space, and even those deserve a `--rom-reads` watch before code goes there.
- **A watch over code.** `--rom-reads` on a range the program also runs through reports "the program itself runs through" for those bytes. That is the CPU fetching instructions, not the game reading data.
- **Frame numbers differ a little between emulators.** `watch.txt` counts Mesen's frames. Use it to learn which instruction, then prove timing on PocketCart.
- **The same value in two places.** A limit is often written once where it is set and again where it is tested. Find every writer with `--writes` before changing one constant.
- **Shared palettes and shared tiles.** One palette colours many things, and one tile is drawn in many places. The before/after sheet shows what else moved.
- **Colour $0D.** Never write it into a palette; see [NES-PITFALLS.md](NES-PITFALLS.md).
- **In-place code must fit.** An `asm` change with `old` cannot grow. To add behaviour, put a routine in free space and replace three bytes of the original with a `JSR` to it, then run the instructions you displaced inside the routine.
- **Banks.** On a bank-switched game one CPU address can mean several file offsets. Trust the file offset; the tools print the CPU address only where a trace has shown which bank was in place.
- **Checksums.** A few games add up their own program and refuse to start if it changed. If the changed game stops at boot and the original does not, look for a loop that reads the whole program (`--rom-reads` over a wide range shows it).

## Handing over

Tell the person, in this order: what changed and that `check` passed (with the tool's own summary line); what you saw in the before/after sheet, side effects included; what is still unknown; and where the files are. Give them `out/<name>.bps` (or `.ips`) for sharing and `out/<name>.nes` for playing on PocketCart through "Add your own game". Remind them once that the changed ROM is as private as the original.
