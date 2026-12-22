# Workflow: from idea to release

Every game goes through the same eight stages. Each stage leaves a file behind as evidence, and four of them stop for a person.

| # | Stage | What it produces (in `games/<name>/`) | Who decides |
|---|---|---|---|
| 1 | Idea | `IDEA.md`: the hook in two sentences, and why it is fun for three minutes. Offer two or three ideas | **A person picks one** |
| 2 | Spec | `SPEC.md`: goal, how you win and lose, controls, screens, list of art and sounds, limits (sprites per line, tiles, program size), the test runs you will script, what is out of scope, and the name check from [ORIGINALITY.md](ORIGINALITY.md) | **A person approves** |
| 3 | Build | Source in `src/`, art in `assets/*.png`, one `PROVENANCE.md` row per asset | Agent |
| 4 | Compile | `build/<name>.nes` from `./pcart node <game folder>/tools/build.mjs` | Machine |
| 5 | Test | `test/out/report.json` and screenshots from `pcart-check`, every gate passing | Machine |
| 6 | Playtest | `PLAYTEST.md`: date, minutes played, won or lost, fun from 1 to 5, three notes, "played again without being asked?" | **A person plays it** |
| 7 | Package | `README.md` for the game, the final report, the ROM's size and sha256 | Agent |
| 8 | Release | `release/<name>.nes` and the game's entry in `games.json`, from `release-game`; merged to the games repo's main branch, where PocketCart picks it up | **A person says go** |

## Stage notes

**1. Idea.** One screen, one mechanic, one clear goal. A game that needs scrolling, saving or more than 32 KB of program is a later game, not a first one.

**2. Spec.** Write the test runs before the code: the button presses that win, the presses (or the waiting) that lose, and the events each run must report. If you cannot script a win, the design is not clear enough yet.

**3. Build.** Start with `./pcart node tools/new-game.mjs <name>`. Replace the placeholder game in `src/main.c`, keep `src/runtime.s`, `src/pcart.c` and `src/pcart.h` unless the game truly needs a change there. Draw art as 128 pixel wide, four colour palette PNG files. Add each asset to `PROVENANCE.md` when you add the file, not at the end.

**4. Compile.** The build must finish without warnings you have not read. Check the map file (`build/<name>.map`) for how full the program area is; keep a tenth free.

**5. Test.** Run `./pcart node tools/pcart-check.mjs <game folder>`, then `./pcart node tools/pcart-portable.mjs <game folder>`. Fix the game until every gate passes, then open every screenshot and check it by eye: is the goal stated, are the controls shown, is the text inside the safe area, can you tell the player from the background? [GATES.md](GATES.md) lists what the machine checks and what it cannot.

**6. Playtest.** Give the person the ROM (they add the `.nes` file to PocketCart with "Add your own game") and the playtest form. Fun below 4 out of 5 means another round on the design, not on the polish. A concept that is still not fun after two rounds is dropped.

**7. Package.** The game's folder must build from a clean clone. Copy the last passing `test/out/` into the commit. Write the game's `README.md`: what it is, controls, how to build, licence (GPL-3.0-only), "made with AI assistance", and the Link extras it uses.

**8. Release.** Only on a person's word. Run `./pcart node tools/release-game.mjs <game folder> --title "<name>" --author <name>` (add `--title-zh`, `--year` and `--color` if wanted). It rebuilds the game, refuses unless `test/out/report.json` is a full pass for those exact bytes and `PLAYTEST.md` exists, then writes `release/<name>.nes` and the game's entry in the repo's `games.json`. Run `./pcart node tools/verify-games.mjs` next; it checks every listed game, rebuilds each one and compares the bytes. Commit the game's folder and `games.json` together. PocketCart reads the games repo's main branch on its own, so the game appears on the site a few minutes after that commit reaches main, with its credit and a link to its source. Nothing on the site needs a deploy. [RELEASING.md](RELEASING.md) has the details, including how to review someone else's pull request.

## When something goes wrong

- **A gate fails:** fix the game, not the gate. See the rule in [SKILL.md](../SKILL.md).
- **PocketCart and Mesen disagree:** PocketCart decides whether the game ships, but a Mesen failure usually means the game relies on something no real console promises. Find the cause before going on.
- **Someone says "this looks like X":** stop and follow the too-close steps in [ORIGINALITY.md](ORIGINALITY.md).
- **The template has a bug:** fix it in `template/nes-nrom/`, prove the placeholder still passes, then copy the fix into the game.
