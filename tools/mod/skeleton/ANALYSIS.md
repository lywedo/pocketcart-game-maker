# {{name}}: what the game is and how it works

Every fact here came from a tool's output or from the person, and says which. "Sure?" is **measured** (a tool showed it), **inferred** (it follows from measured facts) or **guess**.

## The ROM

| | |
|---|---|
| File | {{size}} bytes, sha256 `{{sha256}}` |
| Cartridge | mapper {{mapper}}, {{prg}} bytes of program, {{chr}} |

## Screens and story

<!-- One box per screen or scene, in the order a player meets them. Label each arrow with what the player does or what happens. Name the shot each box was seen in. -->

```mermaid
flowchart TD
  boot["Power on"] --> first["First screen<br/>(boot/first-screen)"]
```

<!-- Add the pictures that show it: ![Title](analysis/runs/boot/first-screen.png) -->

## Gameplay

<!-- The loop the player is in: the states the game moves between, what moves it from one to the next, and how a round is won or lost. -->

```mermaid
stateDiagram-v2
  [*] --> Title
```

## Memory

| Address | What it holds | How it was found | Sure? |
|---|---|---|---|

## ROM map

| File offset | What | How it was found | Sure? |
|---|---|---|---|

## What can be changed

<!-- For each thing the person may want: where it lives, what kind of change it is, and what could go wrong. -->

## Open questions
