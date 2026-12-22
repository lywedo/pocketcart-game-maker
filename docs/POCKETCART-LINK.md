# PocketCart Link, version 1

PocketCart Link is a four-byte port that a game can use to talk to the emulator it is running on. Only [PocketCart](https://game.lywedo.com/) answers it. On any other emulator, and on a real console, the port is simply not there: reads return nothing useful, writes go nowhere, and the game carries on.

That is the whole idea: one ROM that runs everywhere, with extras where PocketCart is the host.

## Switching it on

PocketCart fits the port only when both are true:

1. The ROM is mapper 0 (NROM).
2. The ROM contains the twelve ASCII bytes `PCART-LINK-1` somewhere after its 16-byte header.

The template's `runtime.s` holds that marker. A ROM without it is never given a port, so old games behave exactly as before.

## The registers

The port lives at `$4100` to `$4103`, in the address range the console leaves to the cartridge and NROM leaves empty.

| Address | Read | Write |
|---|---|---|
| `$4100` | `$50` (the letter P) | An **event** code, from the game to the host |
| `$4101` | `$43` (the letter C) | **Rumble**: shake the device for this many frames |
| `$4102` | Link version: `$01` | Reserved; do not write |
| `$4103` | What the host can do: bit 0 events, bit 1 rumble. Version 1 always reads `$03` | Reserved; do not write |

The read values are constant, so they never change what a game does from one run to the next. Save states, rewind and replays are not affected by the port.

## Detecting it

Read `$4100` and `$4101` once at start-up. If they are `$50` and `$43`, Link is present and `$4102` holds its version. Anything else means no Link. Where there is no port, a read of `$41xx` returns whatever was last on the bus, which is `$41`; checking both bytes makes a false match impossible in practice.

The template does this for you and stores the result in `pc_link` (0 when absent). Use `pc_event()` and `pc_rumble()` from `pcart.h`; both do nothing when `pc_link` is 0.

## Events

An event is one byte. The host does nothing with it during normal play in version 1; test tools record it with the frame it arrived on, which is how `pcart-check` knows a scripted run reached the title, started, won or lost.

| Code | Meaning | Who sends it |
|---|---|---|
| `$01` | Title screen is showing | Every game |
| `$02` | A play session started | Every game |
| `$03` | The player won | Every game |
| `$04` | The player lost | Every game |
| `$10` to `$EF` | The game's own (collected an item, cleared a wave, and so on) | The game |
| `$F0` | A frame was late | The template's runtime |
| `$F1` to `$FF` | Reserved for the runtime | Nobody yet |
| `$00`, `$05` to `$0F` | Reserved | Nobody yet |

Send an event when the thing has happened and is on screen, not when it is about to.

## Rumble

Writing 1 to 60 to `$4101` asks the host to vibrate the device for that many frames (60 frames is one second; larger values are cut to 60). PocketCart does it only on devices that can vibrate, and only while the player has vibration switched on in settings. Treat it as a garnish: the game must read the same with it off.

## Rules for games

- Never make play depend on Link. No level, ending, item or score may need it.
- Say on the title screen or in the game's README which extras need PocketCart.
- Do not write to `$4102` or `$4103`, and do not read meaning into values this page does not list. Later versions will add features through the bits of `$4103`.
