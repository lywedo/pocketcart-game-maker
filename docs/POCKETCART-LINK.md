# PocketCart Link, version 4

PocketCart Link is a small port that a game can use to talk to the emulator it is running on. Only [PocketCart](https://game.lywedo.com/) answers it. On any other emulator, and on a real console, the port is simply not there: reads return nothing useful, writes go nowhere, and the game carries on.

That is the whole idea: one ROM that runs everywhere, with extras where PocketCart is the host.

Version 2 added **haptic cues**: the game names what just happened (a light hit, a knockout) and the host turns it into a vibration pattern. Version 3 adds **panel effects**: the area around the game's picture can flash, shake, glow or change colour. Version 4 adds **live solids**: a helper chip that draws a game's 3D objects from any side into its tiles. Games built for an earlier version run unchanged.

## Switching it on

PocketCart fits the port only when both are true:

1. The ROM is mapper 0 (NROM) or mapper 4 (MMC3).
2. The ROM contains the twelve ASCII bytes `PCART-LINK-1` somewhere after its 16-byte header.

Each template's `runtime.s` holds that marker. A ROM without it is never given a port, so old games behave exactly as before. The marker is the same for every version, because each new version only gives a meaning to a write that games were told never to make.

## The registers

The port lives at `$4100` to `$4103`, in the address range the console leaves to the cartridge and both NROM and MMC3 leave unused.

| Address | Read | Write |
|---|---|---|
| `$4100` | `$50` (the letter P) | An **event** code, from the game to the host |
| `$4101` | `$43` (the letter C) | **Rumble**: shake the device for this many frames |
| `$4102` | Link version: `$04` | A **haptic cue** code (version 2 and up) |
| `$4103` | What the host can do: bit 0 events, bit 1 rumble, bit 2 haptic cues, bit 3 panel effects, bit 4 live solids. Reads `$0F`, or `$1F` for a ROM that carries solids | A **panel effect** code (version 3 and up) |

A ROM with [live solids](#live-solids-version-4) has a few more registers, at `$4110` to `$411B` and `$4200` to `$42FF`.

The read values are constant, so they never change what a game does from one run to the next. Save states, rewind and replays are not affected by the port.

## Detecting it

Read `$4100` and `$4101` once at start-up. If they are `$50` and `$43`, Link is present and `$4102` holds its version. Anything else means no Link. Where there is no port, a read of `$41xx` returns whatever was last on the bus, which is `$41`; checking both bytes makes a false match impossible in practice.

Both templates do this for you and store the version in `pc_link` (0 when absent). Use `pc_event()`, `pc_haptic()`, `pc_fx()` and `pc_rumble()` from `pcart.h`; all four do nothing when the host cannot take them.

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

## Panel effects

An effect is one byte written to `$4103`. It plays on what surrounds the picture: the backdrop, the screen's frame, the small light on the panel. It never draws over the game's picture.

| Code | Name in `pcart.h` | What it does by default |
|---|---|---|
| `$01` | `FX_FLASH` | A short white flash |
| `$02` | `FX_SHAKE` | A small shake of the screen's frame |
| `$03` | `FX_QUAKE` | A big, longer shake |
| `$04` | `FX_DANGER` | A red glow that swells and fades |
| `$05` | `FX_POWER` | A golden glow that swells and fades |
| `$06` | `FX_PARTY` | Confetti in mixed colours |
| `$07` | `FX_DIM` | Darkens the surround until `FX_CLEAR` |
| `$08` | `FX_CLEAR` | Ends a tint, a dim and anything still playing |
| `$09` to `$0F` | | Reserved; the host ignores them |
| `$10` to `$7F` | | The game's own effects |
| `$00`, `$80` to `$FF` | | Reserved; the host ignores them |

The host picks the effect the way it picks a vibration pattern: the package's entry for the code if there is one (see [PACKAGE.md](PACKAGE.md), `effects`), else the standard effect, else nothing. So a game's own effect needs an entry in its package.

What the player sees also depends on the host:

- The player can switch "Game effects" off, in the settings or the pause menu.
- At most three flashes and glows together start in any one second; the rest are dropped. So a burst of flashes can swallow a danger glow sent right after it. Confetti has the same limit of its own.
- In one frame only the last effect of each kind starts, and a tint or a dim changes at most about three times a second.
- When the device asks for reduced motion, shakes and confetti do nothing, and flashes and glows become a soft fade.
- Rewinding sends no effects. Loading a state, a reset and leaving the game clear everything, a tint and a dim included.

So treat effects as a garnish too, and never let one be the only sign of something the player must know. Keep them for the few moments that matter; an effect on every hit soon means nothing.

Test tools record every effect with the frame it arrived on; `pcart-check` compares the counts with `expect.fx`.

## Rumble

Writing 1 to 60 to `$4101` asks the host to vibrate the device for that many frames (60 frames is one second; larger values are cut to 60). It follows the same "Game vibration" switch. New games should send haptic cues instead; rumble stays so that version 1 games keep working.

## Live solids (version 4)

A game can carry voxel models behind its tile graphics. PocketCart's solid chip draws them from any side, while the game runs, into ordinary 8 by 8 tiles, which the game shows as ordinary sprites or background. [SPRITE-STACKING.md](SPRITE-STACKING.md#live-solids) says how to make them, and the templates' `stack.h` names the registers.

PocketCart fits the chip when the ROM has Link (mapper 0 or 4 and the marker), has tile graphics ROM, and carries a readable solid section straight after it. The build writes that section; it starts with the ASCII bytes `PCART-SOLID-1`. Only then is bit 4 of `$4103` set. Ask for it (`solid_ready()` does) after checking that the version is 4 or more.

Models are numbered from 1. A **channel**, numbered from 0, is a place for tiles that the ROM declares: part of a sprite bank, or a box in a background bank.

| Write | Meaning | 0 means |
|---|---|---|
| `$4110` | Which channel the writes and reads below are about, 0 to 31 | |
| `$4111` | Model. **This sets all the registers below back to neutral** | no solid: an empty sprite list, or a background channel's own tiles again. A number with no model counts as 0 |
| `$4112` | Pose; larger numbers wrap round | the first |
| `$4113`, `$4114`, `$4115` | Yaw, tip and roll, 256 to a full turn. A growing yaw turns it clockwise seen from above | as made |
| `$4116`, `$4117` | Size and height, where 128 is as made | 128 |
| `$4118` | Where round the solid the light stands | the model's own light |
| `$4119` | Shade: 1 one tone lighter, 2 one tone darker | as it is |
| `$411A` | Crumble: how much has fallen away | whole |
| `$411B` | Layer: 1 only the first inks, 2 only the second inks | both |

| Read | Gives |
|---|---|
| `$4110` | The 1 KB tile bank that the chosen channel writes |
| `$4111` | The sprite slot, 2 to 5, where a sprite channel's bank belongs |
| `$4200` to `$42FF` | For a sprite channel, the sprite list of what was just set. Reading `$4200` makes it |

The list has the form of the lists that `stack-bake.mjs` writes: the number of sprites, then for each band of 8 lines its height and, for each sprite, its place across, tile and attribute (`$10` marks the last of a band), and a 0 at the end. Heights and places count from where the object stands.

### When tiles change

New tiles go in when the program writes `$4014`, the sprite DMA, so tiles and sprites change in the same picture, and a late frame shows the old one. Only the channels used since the last DMA change: a sprite channel whose list was read, a background channel whose model was written. A channel you leave alone keeps what it shows. Save states and rewind keep the channels, and a reset puts the ROM's own tiles back.

### Other emulators

They have none of this. `solid_ready()` is 0 there, writes to these addresses go nowhere, and emulators that load a ROM by its header ignore the bytes behind the tile graphics. So the game must look and play properly without the chip.

## Rules for games

- Never make play depend on Link. No level, ending, item or score may need it.
- Say on the title screen or in the game's README which extras need PocketCart.
- Write a cue to `$4102` only when the version read from it is 2 or more, and an effect to `$4103` only when it is 3 or more. `pc_haptic()` and `pc_fx()` check this for you.
- Do not read meaning into values this page does not list. Later versions will add features through the free bits of `$4103`.

## Other consoles

Link is NES only today. The codes and the package's tables do not depend on the console, so a GBA port would only need its own way to carry the byte.
