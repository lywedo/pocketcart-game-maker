# PocketCart Link, version 2

PocketCart Link is a four-byte port that a game can use to talk to the emulator it is running on. Only [PocketCart](https://game.lywedo.com/) answers it. On any other emulator, and on a real console, the port is simply not there: reads return nothing useful, writes go nowhere, and the game carries on.

That is the whole idea: one ROM that runs everywhere, with extras where PocketCart is the host.

Version 2 adds **haptic cues**: the game names what just happened (a light hit, a knockout) and the host turns it into a vibration pattern. Games built for version 1 run unchanged.

## Switching it on

PocketCart fits the port only when both are true:

1. The ROM is mapper 0 (NROM) or mapper 4 (MMC3).
2. The ROM contains the twelve ASCII bytes `PCART-LINK-1` somewhere after its 16-byte header.

Each template's `runtime.s` holds that marker. A ROM without it is never given a port, so old games behave exactly as before. The marker is the same for versions 1 and 2, because version 2 only gives a meaning to a write that version 1 told games never to make.

## The registers

The port lives at `$4100` to `$4103`, in the address range the console leaves to the cartridge and both NROM and MMC3 leave unused.

| Address | Read | Write |
|---|---|---|
| `$4100` | `$50` (the letter P) | An **event** code, from the game to the host |
| `$4101` | `$43` (the letter C) | **Rumble**: shake the device for this many frames |
| `$4102` | Link version: `$02` | A **haptic cue** code (version 2) |
| `$4103` | What the host can do: bit 0 events, bit 1 rumble, bit 2 haptic cues. Version 2 reads `$07` | Reserved; do not write |

The read values are constant, so they never change what a game does from one run to the next. Save states, rewind and replays are not affected by the port.

## Detecting it

Read `$4100` and `$4101` once at start-up. If they are `$50` and `$43`, Link is present and `$4102` holds its version. Anything else means no Link. Where there is no port, a read of `$41xx` returns whatever was last on the bus, which is `$41`; checking both bytes makes a false match impossible in practice.

Both templates do this for you and store the version in `pc_link` (0 when absent). Use `pc_event()`, `pc_haptic()` and `pc_rumble()` from `pcart.h`; all three do nothing when the host cannot take them.

## Events

An event is one byte. The host does nothing with it during normal play; test tools record it with the frame it arrived on, which is how `pcart-check` knows a scripted run reached the title, started, won or lost.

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

Send an event when the thing has happened and is on screen, not when it is about to. Events are for the few moments that mark progress; a thing that happens many times a second belongs in a haptic cue.

## Haptic cues

A cue is one byte written to `$4102`. It says what the player should feel, not how: the host picks the vibration pattern.

| Code | Name in `pcart.h` | Meaning |
|---|---|---|
| `$01` | `HAPTIC_LIGHT` | A light hit lands |
| `$02` | `HAPTIC_HEAVY` | A heavy hit lands |
| `$03` | `HAPTIC_SLAM` | A body or a big object hits the ground |
| `$04` | `HAPTIC_KO` | A knockout, or something destroyed for good |
| `$05` | `HAPTIC_BOSS` | A boss or a danger arrives |
| `$06` | `HAPTIC_PICKUP` | The player picked something up |
| `$07` | `HAPTIC_HURT` | The player took damage |
| `$08` | `HAPTIC_WIN` | A round or the game is won |
| `$09` to `$0F` | | Reserved for later standard cues |
| `$10` to `$7F` | | The game's own cues |
| `$00`, `$80` to `$FF` | | Reserved; the host ignores them |

How the host picks the pattern:

1. If the game's package declares a pattern for the code, that pattern plays (see [PACKAGE.md](PACKAGE.md), `haptics`).
2. Otherwise a standard cue plays PocketCart's own default pattern for it.
3. Otherwise nothing happens. So a game's own cue needs a pattern in its package.

A new cue starts at once unless the pattern already playing has more time left than the whole of the new one; a long knockout buzz is not cut short by a light tap that follows it.

PocketCart vibrates only on devices and browsers that can, and only while the player has "Game vibration" switched on. iPhone and iPad browsers cannot vibrate at all. Treat cues as a garnish: the game must read the same with them off.

Test tools record every cue with the frame it arrived on; `pcart-check` compares the counts with `expect.haptics`.

## Rumble

Writing 1 to 60 to `$4101` asks the host to vibrate the device for that many frames (60 frames is one second; larger values are cut to 60). It follows the same "Game vibration" switch. New games should send haptic cues instead; rumble stays so that version 1 games keep working.

## Rules for games

- Never make play depend on Link. No level, ending, item or score may need it.
- Say on the title screen or in the game's README which extras need PocketCart.
- Write a cue to `$4102` only when the version read from it is 2 or more. `pc_haptic()` checks this for you.
- Do not write to `$4103`, and do not read meaning into values this page does not list. Later versions will add features through the bits of `$4103`.

## Other consoles

Link is NES only today. The cue codes and the package's pattern table do not depend on the console, so a GBA port would only need its own way to carry the byte.
