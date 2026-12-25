# Quality gates

A gate is a yes-or-no check with evidence. `pcart-check` runs the machine gates on PocketCart; a person answers the rest.

```sh
./pcart node tools/pcart-check.mjs <game folder> [--only <run>] [--out <folder>]
```

It reads `<game>/test/gates.json`, opens PocketCart in the container's headless Chromium, plays every run, prints one line per gate and writes `test/out/report.json` and the screenshots. The report also records the site's build and the browser's version.

| Exit code | Meaning |
|---|---|
| 0 | Every gate of every run passed |
| 1 | At least one gate failed |
| 2 | The tool could not run (no PocketCart, or one too old to record haptic cues and apply cheats; no ROM; a bad `gates.json`; an unknown run name; a cheat that `game.json` does not have) |
| 3 | `--only` was used and that run passed. This is never a full result |

`--only <run>` plays a single run while you are fixing it. It writes screenshots but no report, and it can never exit 0.

## What the machine checks

For the ROM file:

| Gate | Passes when |
|---|---|
| `opens` | PocketCart accepts the file as an NES game |
| `mapper` | The cartridge type is one a template builds: mapper 0 (NROM) or mapper 4 (MMC3) |
| `size` | The file is no larger than that cartridge allows: 32 KB of program and 8 KB of graphics for mapper 0, 64 KB and 256 KB for mapper 4, plus the header. A ROM with live solids may be up to 1 MiB plus the header |
| `link` | The ROM carries the PocketCart Link marker |
| `battery` | The header's battery-save bit matches `expect.battery` (off unless stated) |

For each run in `gates.json`:

| Gate | Passes when |
|---|---|
| `cheats` | PocketCart could read every code line of the run's cheats. Only for a run that lists `cheats`; when it fails, the run is not played |
| `runs` | The game plays every step without crashing the emulator |
| `speed` | The game finished every frame in time. Each template's runtime reports each late frame through Link; the limit is 0 unless `maxLag` says otherwise |
| `events` | The Link events the game reported are exactly the list in `expect.events`, in order |
| `rumble` | The number of rumble requests equals `expect.rumbles` |
| `haptics` | The haptic cues the game sent match `expect.haptics` exactly: each code as often as stated, and no code that is not listed |
| `effects` | The panel effects the game sent match `expect.fx` in the same way. Fails when the site is older than Link 3, because it then cannot record them |
| `solids` | Only for a ROM with [live solids](SPRITE-STACKING.md#live-solids): PocketCart could read them, and no solid ever needed more room than its channel has. Fails on a site older than Link 4 |
| `sprites` | No screen line ever carried more than 8 sprites (checked every frame). More than 8 means some vanish on a real console |
| `sound` | A step marked `"sound": true` made sound; one marked `"sound": false` was silent |
| `picture` | Every screenshot shows at least two colours (not a blank screen) |
| `views` | A step marked with `views` showed at least that many different pictures in its area. It proves that something turns, blinks or moves |
| `repeatable` | Playing the run a second time gives the same pictures, events, rumbles, haptic cues and panel effects |
| `memory` | The run is the same whether the console's RAM starts as `$FF` in every byte (PocketCart's default), as all zeros or as random bytes, so the game reads nothing it did not set first |

## What only a person can check

| Gate | Evidence |
|---|---|
| The goal is clear | Title or first screen says it in one line; the person agrees after looking at the screenshot |
| The controls are taught | Shown on the title, and the first seconds of play ask for each action |
| It is fun for about three minutes | `PLAYTEST.md` from at least two sessions: fun 4 or more out of 5, and "played again without being asked" |
| It looks and sounds acceptable | The person has seen the screenshots and heard the game |
| It is original | The checklist in [ORIGINALITY.md](ORIGINALITY.md), signed in `PROVENANCE.md` |

## Writing `test/gates.json`

```json
{
  "interface": 1,
  "rom": "build/my-game.nes",
  "expect": { "battery": false },
  "runs": [
    {
      "name": "win",
      "steps": [
        { "frames": 30 },
        { "frames": 2, "hold": ["start"] },
        { "frames": 20, "shot": "play" },
        { "frames": 28, "hold": ["left", "up"] },
        { "frames": 2, "hold": ["a"] },
        { "frames": 10, "sound": true }
      ],
      "expect": { "events": [1, 2, 16], "haptics": { "6": 1 }, "fx": { "16": 1 } }
    },
    {
      "name": "cheat-endless-time",
      "cheats": ["endless-time"],
      "steps": [
        { "frames": 30 },
        { "frames": 2, "hold": ["start"] },
        { "frames": 1300, "shot": "still-playing" }
      ],
      "expect": { "events": [1, 2] }
    }
  ]
}
```

- `interface` is the PocketCart test interface version the file was written for (1).
- `rom` is the built file, relative to the game folder.
- Each **run** starts from power on and has a `name` (lower-case letters, digits, dashes) and `steps`.
- A **step** plays `frames` frames (60 a second) while holding the listed buttons: `up`, `down`, `left`, `right`, `a`, `b`, `select`, `start`. `hold` is player 1, `hold2` is player 2. A step with no `hold` releases everything.
- `"shot": "name"` saves a screenshot at the end of the step as `test/out/<run>-<name>.png`.
- `"sound": true` or `false` checks the sound made during that step.
- `"views": { "area": [16, 112, 40, 40], "least": 8 }` looks at that part of the picture (left, top, width, height in pixels) after every frame of the step, at most 600, and counts the different pictures. Pick an area that holds only the thing you are testing, while the camera stands still. [SPRITE-STACKING.md](SPRITE-STACKING.md) uses it for objects that turn.
- A **mash step** presses random buttons: `{ "mash": 7200, "seed": 7, "every": 5 }` plays 7200 frames and picks a new random set of buttons every 5 frames. The same seed always gives the same presses. `"buttons": [...]` limits which buttons are used.
- `expect.events` lists the Link event codes the run must report, as numbers (16 is `$10`). Late-frame events are counted by `speed` and are not part of this list.
- `expect.haptics` counts haptic cues: each key is a cue code in decimal, in quotes, and its value is how many times the run must send it. `{}` means the run sends none. Leave the field out where the count does not matter, such as a soak run. The codes are in [POCKETCART-LINK.md](POCKETCART-LINK.md).
- `expect.fx` counts panel effects, by the same rules. A game that sends none can leave it out.
- `cheats` lists cheat ids from the game's `game.json` (see [PACKAGE.md](PACKAGE.md)). `pcart-check` switches them on through PocketCart's own cheat engine before the first step, and they stay on for the whole run, in every replay of it.
- `expect.rumbles`, `expect.maxLag` and `expect.spritesPerLine` are optional.

## The runs every game needs

1. **boot**: wait for the title, take a screenshot, expect the title event and silence if the title has no music.
2. **win**: the shortest scripted path from the title to the win screen and back to the title.
3. **lose**: at least one scripted way to lose. If the game can time out, script that too.
4. **soak**: at least two minutes (7200 frames) of mashing after the title.
5. **One run for each cheat**: play what the cheat changes and expect the changed outcome. The best proof is the losing run repeated with the cheat on, now without the lose event.

Press a button for 2 frames, not 1, and leave 2 free frames between presses of the same button; the game sees a press only when the button goes from up to down between two frames it reads.

## What the report holds

`test/out/report.json` lists every gate under `gates`, and under `runs` what each run did. The release tools read these fields of each run:

| Field | What |
|---|---|
| `name` | The run's name |
| `cheats` | The cheats that were on, as `{ "id": "endless-time", "code": ["03F8:01"] }`; empty when there were none |
| `events`, `haptics` | Every Link event and haptic cue the game sent, as `{ "frame": 118, "code": 6 }` |
| `rumbles` | Every rumble request, as `{ "frame": 118, "frames": 4 }` |
| `fx` | Every panel effect, in the same form as a haptic cue. Absent when the site was older than Link 3 |

## Reading a failure

- `cheats` names the code PocketCart could not read. Compare it with the two forms in [PACKAGE.md](PACKAGE.md).
- `haptics` shows the expected and the recorded counts, by decimal cue code. No cues at all usually means the game calls `pc_rumble()` or the site's Link is older than version 2.
- `effects` shows the same for panel effects. "This PocketCart is older than Link 3" is not a fault in the game: nothing was checked, so do not remove `expect.fx`. Wait for the site to be updated, or test against another PocketCart address its owner gives you.
- `events` shows what was expected and what arrived, as hexadecimal codes. A missing event usually means the scripted presses did not reach the goal: look at the screenshots of the steps before it.
- `solids` saying that solids needed more room means a channel has too few tiles, or its box is too small: compare with what the build prints for that model. "Draws none of the game's live solids" means an older PocketCart, or a section it cannot read, such as a background channel in an odd bank.
- `speed` names the first late frame. Open the step that covers that frame and look for the heavy work: too many sprites built in C, a screen-sized loop while the picture is on.
- `views` counting 1 means the area never changed: the angle stands still, the area is in the wrong place, or the tile bank is not swapped. A count between 1 and what you asked for usually means the step is too short for a full turn.
- `memory` means a variable is read before it is set. Both templates clear all RAM at reset, so suspect code that runs before that clear, or the 256 bytes at `$0300` if you changed the runtime.
- `repeatable` failing while `memory` passes means the game uses something that differs between runs. Nothing in either template does; look at what you added.

## The second opinion

```sh
./pcart node tools/pcart-portable.mjs <game folder>
```

This replays the same runs, both players' buttons included, in Mesen, a very accurate emulator with no Link port. It passes when the game keeps running, never runs late, reads no memory it never wrote, and sees Link as absent. It cannot check events or haptic cues, because they travel over Link.

A run with cheats is played with its RAM codes (addresses below `$0800`) written after every frame, as PocketCart does. The check shows the game stays healthy with the cheat on, not that the cheat works. A run whose cheat uses a ROM code or a Game Genie code is not played here; the tool prints `skip` for it and leaves it out of the count.

PocketCart's verdict decides whether a game ships; this check shows the ROM is also a healthy NES program anywhere else.
