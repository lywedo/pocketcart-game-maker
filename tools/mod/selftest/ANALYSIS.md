# selftest: what the game is and how it works

The placeholder game from `template/nes-nrom`, studied by the self-test. Every fact here came from a run the self-test plays.

## Screens and story

```mermaid
flowchart TD
  boot["Power on"] --> title["Title<br/>(boot/first-screen)"]
  title -- "Start" --> play["Field with three stars<br/>(start/play)"]
  play -- "A on the third star" --> won["YOU WIN<br/>(stars/won)"]
```

![Title](analysis/runs/boot/first-screen.png) ![Play](analysis/runs/start/play.png) ![Won](analysis/runs/stars/won.png)

## Gameplay

```mermaid
stateDiagram-v2
  [*] --> Title
  Title --> Walking: Start
  Walking --> Walking: D-pad moves the player
  Walking --> Walking: A while touching a star, count plus 1
  Walking --> Won: count reaches 3
```

## Memory

| Address | What it holds | How it was found | Sure? |
|---|---|---|---|
| `$042B` | Stars collected, 0 to 3 | `ram` search: one more at each star; `trace --writes` shows `INC $042B` | measured |

## ROM map

| File offset | What | How it was found | Sure? |
|---|---|---|---|
| 0x0009C4 | "PRESS START" as plain ASCII | `find --text` | measured |
