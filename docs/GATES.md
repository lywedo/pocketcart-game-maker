# Quality gates

A gate is a yes-or-no check with evidence. `pcart-check` runs the machine gates on PocketCart; a person answers the rest.

```sh
node tools/pcart-check.mjs <game folder> [--only <run>] [--out <folder>]
```

It reads `<game>/test/gates.json`, opens PocketCart in headless Chromium, plays every run, prints one line per gate and writes `test/out/report.json` and the screenshots.

| Exit code | Meaning |
|---|---|
| 0 | Every gate of every run passed |
| 1 | At least one gate failed |
| 2 | The tool could not run (no PocketCart, no ROM, a bad `gates.json`, an unknown run name) |
| 3 | `--only` was used and that run passed. This is never a full result |

`--only <run>` plays a single run while you are fixing it. It writes screenshots but no report, and it can never exit 0.

If Chromium refuses to start because it runs as root or inside a container, set `PCART_NO_SANDBOX=1`.

## What the machine checks

For the ROM file:

| Gate | Passes when |
|---|---|
| `opens` | PocketCart accepts the file as an NES game |
| `mapper` | The cartridge type is one the template builds (mapper 0, NROM) |
| `size` | The file is no larger than that cartridge allows |
| `link` | The ROM carries the PocketCart Link marker |
| `battery` | The header's battery-save bit matches `expect.battery` (off unless stated) |

For each run in `gates.json`:

| Gate | Passes when |
|---|---|
| `runs` | The game plays every step without crashing the emulator |
| `speed` | The game finished every frame in time. The template reports each late frame through Link; the limit is 0 unless `maxLag` says otherwise |
| `events` | The Link events the game reported are exactly the list in `expect.events`, in order |
| `rumble` | The number of rumble requests equals `expect.rumbles` |
| `sprites` | No screen line ever carried more than 8 sprites (checked every frame). More than 8 means some vanish on a real console |
| `sound` | A step marked `"sound": true` made sound; one marked `"sound": false` was silent |
| `picture` | Every screenshot shows at least two colours (not a blank screen) |
| `repeatable` | Playing the run a second time gives the same pictures and events |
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
      "expect": { "events": [1, 2, 16], "rumbles": 1 }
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
- A **mash step** presses random buttons: `{ "mash": 7200, "seed": 7, "every": 5 }` plays 7200 frames and picks a new random set of buttons every 5 frames. The same seed always gives the same presses. `"buttons": [...]` limits which buttons are used.
- `expect.events` lists the Link event codes the run must report, as numbers (16 is `$10`). Late-frame events are counted by `speed` and are not part of this list.
- `expect.rumbles`, `expect.maxLag` and `expect.spritesPerLine` are optional.

## The runs every game needs

1. **boot**: wait for the title, take a screenshot, expect the title event and silence if the title has no music.
2. **win**: the shortest scripted path from the title to the win screen and back to the title.
3. **lose**: at least one scripted way to lose. If the game can time out, script that too.
4. **soak**: at least two minutes (7200 frames) of mashing after the title.

Press a button for 2 frames, not 1, and leave 2 free frames between presses of the same button; the game sees a press only when the button goes from up to down between two frames it reads.

## Reading a failure

- `events` shows what was expected and what arrived, as hexadecimal codes. A missing event usually means the scripted presses did not reach the goal: look at the screenshots of the steps before it.
- `speed` names the first late frame. Open the step that covers that frame and look for the heavy work: too many sprites built in C, a screen-sized loop while the picture is on.
- `memory` means a variable is read before it is set. The template clears all RAM at reset, so suspect code that runs before that clear, or the 256 bytes at `$0300` if you changed the runtime.
- `repeatable` failing while `memory` passes means the game uses something that differs between runs. Nothing in the template does; look at what you added.

## The optional second opinion

```sh
node tools/pcart-portable.mjs <game folder>
```

This replays the same runs, both players' buttons included, in Mesen, a very accurate emulator with no Link port. It passes when the game keeps running, never runs late, reads no memory it never wrote, and sees Link as absent. It cannot check events, because the events travel over Link. PocketCart's verdict decides whether a game ships; this check shows the ROM is also a healthy NES program anywhere else.
