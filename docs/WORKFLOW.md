# Workflow: from idea to release

Every game goes through the same eight stages. Each stage leaves a file behind as evidence, and four of them stop for a person.

The person only talks. At each of the four stops, ask one plain question and take any clear yes in any language; run every command and write every file yourself, the ones a person decides included. On first use, set the tools up with `./pcart setup`. How to talk with someone who is not technical is in [SKILL.md](../SKILL.md).

| # | Stage | What it produces (in `games/<name>/`) | Who decides |
|---|---|---|---|
| 1 | Idea | `IDEA.md`: the hook in two sentences, and why it is fun for three minutes. Offer two or three ideas | **A person picks one** |
| 2 | Spec | `SPEC.md`: goal, how you win and lose, controls, screens, the template (`nes-nrom` or `nes-mmc3`), list of art and sounds, limits (sprites per line, tiles, program size), the test runs you will script, what is out of scope, and the name check from [ORIGINALITY.md](ORIGINALITY.md) | **A person approves** |
| 3 | Build | Source in `src/`, art in `assets/*.png`, one `PROVENANCE.md` row per asset | Agent |
| 4 | Compile | `build/<name>.nes` from `./pcart node <game folder>/tools/build.mjs` | Machine |
| 5 | Test | `test/out/report.json` and screenshots from `pcart-check`, every gate passing | Machine |
| 6 | Playtest | `PLAYTEST.md`: date, minutes played, won or lost, fun from 1 to 5, three notes, "played again without being asked?" | **A person plays it** |
| 7 | Package | `game.json`, `assets/cover.png`, `README.md` for the game, the final report, the ROM's size and sha256 | Agent |
| 8 | Release | The ROM and pictures in `release/` and the game's entry in `games.json`, from `release-game`, in a pull request; once the maintainer merges it to the games repo's main branch, PocketCart picks it up | **A person says go** |

## Stage notes

**1. Idea.** One screen, one mechanic, one clear goal. A game that needs scrolling, saving or more than 32 KB of program is a later game, not a first one; when its turn comes, the `nes-mmc3` template covers scrolling and size. Build the ideas on whatever the person said, even if it was only "a tank game"; if they have no idea yet, offer three different ones. *Ask: "Which one shall I make?"*

**2. Spec.** You choose the template and every other technical detail; do not ask about them. Tell the person the plan in a few plain sentences: what you do, how you win, how you lose, how it looks. *Ask: "Shall I build it like this?"* Write the test runs before the code: the button presses that win, the presses (or the waiting) that lose, and the events each run must report. If you cannot script a win, the design is not clear enough yet.

**3. Build.** Start with `./pcart node tools/new-game.mjs <name>`, adding `--template nes-mmc3` if the spec chose it, and `--author "<name>"` with `--github <user>` if you already know whose name goes on the game. Start with `nes-nrom` unless the game needs more than 8 KB of tiles, animated or layered backgrounds, split-screen scrolling, or more data than fits. Replace the placeholder game in `src/main.c`, keep `src/runtime.s`, `src/pcart.c` and `src/pcart.h` (in `nes-mmc3`, also `src/far.s`) unless the game truly needs a change there. Draw art as 128 pixel wide, four colour palette PNG files; `nes-mmc3` keeps its tile sheets in `assets/chr/`, by the rules in [its README](../template/nes-mmc3/README.md). Add each asset to `PROVENANCE.md` when you add the file, not at the end.

When something should look 3D, such as a lantern that turns or a street that leans as you walk, bake it from slices as [SPRITE-STACKING.md](SPRITE-STACKING.md) shows. Settle it in the spec: how many views, how many sprites on a line, and whether it is a sprite or part of the background.

Wire three extras while you write the game, because a release needs at least one cheat and players notice the other two:

- **Haptic cues.** Call `pc_haptic()` at the moments the player should feel, such as a hit, a pickup or a win, with a standard cue from `pcart.h` or one of the game's own ([POCKETCART-LINK.md](POCKETCART-LINK.md)).
- **Panel effects.** Call `pc_fx()` at the two or three biggest moments, such as a win, a heavy hit or a boss arriving. The space around the screen flashes, shakes or glows. Use a standard effect from `pcart.h`, or one of the game's own with an entry in `game.json` ([PACKAGE.md](PACKAGE.md), Panel effects).
- **Cheat switches.** Read `pc_switch[0]` to `pc_switch[7]` where a cheat changes the rules, for example `if (!pc_switch[0])` around the line that counts the timer down. Read the switch each time it matters, so the cheat can be turned off during play ([PACKAGE.md](PACKAGE.md), Cheats).

Write each cheat into `game.json` now; the tests in stage 5 take its code from there.

**4. Compile.** The build must finish without warnings you have not read. Check the map file (`build/<name>.map`) for how full the program area is; keep a tenth free.

**5. Test.** Run `./pcart node tools/pcart-check.mjs <game folder>`, then `./pcart node tools/pcart-portable.mjs <game folder>`. Fix the game until every gate passes, then open every screenshot and check it by eye: is the goal stated, are the controls shown, is the text inside the safe area, can you tell the player from the background? [GATES.md](GATES.md) lists what the machine checks and what it cannot.

Every cheat needs a run in `test/gates.json` that lists its id under `"cheats"` and shows it working: play the run that normally loses with the cheat on, and expect no lose event. A game with haptic cues states the count of each cue in `expect.haptics`, at least in the win run, and one with panel effects does the same in `expect.fx`. If you change a cheat's code, the cues or the effects later, run `pcart-check` again; `release-game` compares the report with `game.json`.

**6. Playtest.** Give the person the ROM (they add the `.nes` file to PocketCart with "Add your own game"). *Ask: "How much fun was it, from 1 to 5, and what bothered you?"* Write their answers into `PLAYTEST.md` yourself; put in only what they said. Fun below 4 out of 5 means another round on the design, not on the polish. A concept that is still not fun after two rounds is dropped.

**7. Package.** The game's folder must build from a clean clone. Copy the last passing `test/out/` into the commit. Write the game's `README.md`: what it is, controls, how to build, licence (GPL-3.0-only), "made with AI assistance", and the Link extras it uses.

Then finish the package by the rules in [PACKAGE.md](PACKAGE.md):

- **`game.json`.** `new-game` copied the template's; rewrite all of it for this game: title, tagline, description and controls in English and Chinese, version, capabilities, cheats, haptic patterns, panel effects and the screenshots to show. Say only what the game does.
- **`authors`**, in `game.json`. Ask the person what name goes on the game, and whether to link their GitHub name. It is their game, so it carries their name, not yours or the repo owner's.
- **`shell`**, in `game.json`. Pick the cartridge's colour, material and board to match the cover.
- **`assets/cover.png`**, 960 by 512. Draw it with a script kept in the game's `art/` folder, or make a plain one with `./pcart node tools/make-cover.mjs <game folder> --shot <name> --force` (`--force` because the template's cover is there). Look at it, and give it a row in `PROVENANCE.md`.

**8. Release.** Only on a person's word. *Ask: "Shall I release it, so that everyone can play it?"* Run `./pcart node tools/release-game.mjs <game folder>`; the title, authors and the rest come from `game.json`. It rebuilds the game and refuses, naming each reason, unless:

- `PLAYTEST.md` and the other files of the earlier stages exist;
- `game.json` follows every rule, has English and Chinese for every text, and no longer has the template's title or author;
- the cover is a 960 by 512 PNG and each named screenshot is in `test/out/`;
- `test/out/report.json` is a full pass for the exact bytes just built;
- that report has a run for every cheat, with the same code, and shows haptic cues exactly when `capabilities` lists `haptics`, and panel effects exactly when it lists `effects`.

Then it writes the ROM and pictures into `release/` and the game's entry into the repo's `games.json`. Run `./pcart node tools/verify-games.mjs` next; it repeats these checks for every listed game, rebuilds each one and compares the bytes. Commit the game's folder and `games.json` together on a branch, push it to the person's own fork and open the pull request for them; say in one sentence that the maintainer reviews and merges it. Only the games repo's maintainer puts a game on main. PocketCart reads the games repo's main branch on its own, so the game appears on the site a few minutes after that commit reaches main, with its credit and a link to its source. Nothing on the site needs a deploy. [RELEASING.md](RELEASING.md) has the details, including how to review someone else's pull request.

## When something goes wrong

- **A gate fails:** fix the game, not the gate. See the rule in [SKILL.md](../SKILL.md).
- **PocketCart and Mesen disagree:** PocketCart decides whether the game ships, but a Mesen failure usually means the game relies on something no real console promises. Find the cause before going on.
- **Someone says "this looks like X":** stop and follow the too-close steps in [ORIGINALITY.md](ORIGINALITY.md).
- **A template has a bug:** fix it in `template/nes-nrom/` or `template/nes-mmc3/`, in both if they share the code. Prove each changed placeholder still passes, then copy the fix into the game.
