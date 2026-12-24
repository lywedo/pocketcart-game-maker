# The game package, version 1

A released game is a package: the ROM plus a cover, text in more than one language, a controls list, the names of the people who made it, the look of its cartridge, cheats the player can switch on, and the vibration patterns and panel effects it plays. PocketCart shows all of it on the shelf and on the game's page.

A package is **data only**. It holds text, numbers and PNG pictures. It cannot hold HTML, scripts, links or anything PocketCart would run, and PocketCart builds every address itself.

## Where it lives

```
games/<id>/
  game.json            the package manifest you write
  assets/cover.png     the cover you draw or generate
  release/
    <id>.nes           the ROM              } written by release-game;
    cover.png          a copy of the cover  } never edit these by hand
    shot-1.png ...     up to four screenshots
games.json             the list PocketCart reads; each game's entry carries its package
```

`release-game` checks `game.json`, copies the pictures into `release/` and writes the game's entry in `games.json`, with the package inside it under `"package"`. PocketCart reads only `games.json` and the files in `release/`.

The list stays `"format": 1`. An entry without `"package"` is a plain ROM and PocketCart lists it as before, but `release-game` no longer writes one: every release is a package.

## `game.json`

```json
{
  "package": 1,
  "title": { "en": "Star Walk", "zh": "星星漫步" },
  "authors": [{ "name": "Mei Lin", "github": "mei-lin" }, { "name": "Bo" }],
  "year": "2026",
  "version": "1.0.0",
  "license": "GPL-3.0-only",
  "shell": { "color": "#2B4C7E", "material": "translucent", "board": "green" },
  "tagline": { "en": "Catch three stars before the night ends.", "zh": "在天亮前接住三颗星星。" },
  "description": { "en": "A one-screen walk under a falling sky...", "zh": "……" },
  "controls": [
    { "input": { "en": "D-pad", "zh": "方向键" }, "action": { "en": "Walk", "zh": "行走" } },
    { "input": { "en": "A", "zh": "A" }, "action": { "en": "Catch a star", "zh": "接住星星" } }
  ],
  "capabilities": ["haptics", "effects"],
  "cheats": [
    {
      "id": "endless-night",
      "name": { "en": "Endless night", "zh": "长夜无尽" },
      "description": { "en": "The timer never runs out.", "zh": "计时永不结束。" },
      "code": ["03F8:01"]
    }
  ],
  "haptics": { "6": [10, 30, 10], "16": [40, 60, 120] },
  "effects": {
    "16": { "kind": "pulse", "color": "#FFD23F", "ms": 600, "strength": 2 },
    "17": { "kind": "tint", "color": "#3B1E6E" }
  },
  "screenshots": ["win-play", "win-won"]
}
```

| Field | Rule |
|---|---|
| `package` | The package version: `1` |
| `title` | Localized text, at most 60 characters. `en` becomes the entry's `title` and `zh` its `titleZh` |
| `authors` | The 1 to 8 people who made the game; see below |
| `year` | Optional; four digits in quotes |
| `version` | The game's own version: `1.0` or `1.0.0`, each part 1 to 3 digits |
| `license` | `GPL-3.0-only`, the licence of the games repo |
| `shell` | Optional; how the cartridge looks; see below |
| `tagline` | Localized text, at most 80 characters, one line. Shown on the shelf |
| `description` | Localized text, at most 600 characters and 8 lines. Shown on the game's page |
| `controls` | 1 to 16 rows, each `input` (localized, at most 24) and `action` (localized, at most 60) |
| `capabilities` | A list, possibly empty, of what the game uses beyond a plain ROM; see below |
| `cheats` | 1 to 16 cheats; see below |
| `haptics` | Optional; patterns for haptic cues; see below |
| `effects` | Optional; the game's panel effects; see below |
| `screenshots` | Optional; up to 4 names of `pcart-check` pictures in `test/out/`, without `.png` |

The cover is always `assets/cover.png`.

### Localized text

A localized text is an object with one string per language: `{ "en": "...", "zh": "..." }`.

- `en` and `zh` are both required for a release. PocketCart shows the player's language and falls back to `en`.
- Other languages may be added under their language tag (`ja`, `pt-BR`); at most 8 languages per text. PocketCart keeps them for the day it speaks that language.
- Each string has no spaces at either end, is not empty, and holds no control characters. Only `description` may hold line breaks (`\n`).
- Lengths are counted in UTF-16 units, the way JavaScript's `length` counts them.

### Authors

The credit goes to the people who made the game, not to the owner of the games repo. PocketCart shows every name on the game's page.

- `name`: 1 to 40 characters. A real name or a nickname, as that person wants it shown.
- `github`: optional; the person's GitHub user name, 1 to 39 letters, digits and dashes, with no dash at either end. PocketCart links the name to `https://github.com/<github>`. No other link is possible.
- The names joined by a comma and a space must fit in 60 characters. That line becomes the entry's `author`.

Both templates start with the placeholder name `your-name`, and `release-game` refuses it. `new-game --author "Mei Lin" --github mei-lin` writes the real one.

The older form, one string such as `"author": "Mei Lin"` (1 to 60 characters), still works in place of `authors`. In a file with both, `author` must equal the joined names.

### The cartridge's look

`shell` is the look the cartridge has until the player picks another one; the player can always go back to it. Give at least one of:

| Key | Values |
|---|---|
| `color` | `#RRGGBB` in capitals |
| `material` | `glossy`, `matte`, `metallic`, `translucent` or `frosted` |
| `board` | `green`, `blue`, `red`, `black` or `purple`: the circuit board seen through a `translucent` or `frosted` shell |

PocketCart fills in what you leave out: `glossy`, `green`, and a colour made from the title. Choose the look together with the cover, so that the two belong together.

The older key, `"shellColor": "#2B4C7E"`, still works for the colour alone. In a file with both, the two colours must be the same.

### Capabilities

| Token | Meaning | Proof `release-game` asks for |
|---|---|---|
| `haptics` | The game sends haptic cues through PocketCart Link | The test report shows at least one cue; and a report with cues needs this token |
| `effects` | The game sends panel effects through PocketCart Link | The test report shows at least one effect; and a report with effects needs this token |
| `two-players` | A second controller does something | None; a person checks |

PocketCart shows a badge for each token it knows and ignores the rest.

### Cheats

A cheat is a switch on the game's page. Each has an `id` (words of lower-case letters and digits joined by single dashes, at most 24 characters, unique in the game), a localized `name` (at most 40), a localized `description` (at most 160) and a `code`: 1 to 8 lines, each either

- a RAM or ROM code, `AAAA:VV` or `AAAA?CC:VV` in capital hexadecimal (address, optional compare byte, value), or
- a Game Genie code of 6 or 8 capital letters, using only the letters such codes have: `APZLGITYEOXUKSVN`.

Two more rules keep out codes the cheat engine cannot run:

- All lines of one cheat have the same form: either all RAM or ROM codes, or all Game Genie codes.
- A RAM code's address is below `$0800` and has no compare byte (`AAAA:VV` only). A ROM code's address is `$8000` or above, and its compare byte is optional. Addresses from `$0800` to `$7FFF` are refused.

PocketCart feeds the lines to the same cheat engine that runs codes a player types. A RAM code (address below `$0800`) is written into memory after every frame for as long as the cheat is on. Players can switch a cheat on or off before starting and from the pause menu while playing.

Both templates make cheats safe to switch off again. Each keeps eight **cheat switches** at `$03F8` to `$03FF`. `pc_frame()` copies them into `pc_switch[0]` to `pc_switch[7]` and clears them, so `pc_switch[n]` is non-zero only while something keeps writing the address. A cheat that holds switch 0 is `"code": ["03F8:01"]`, and the game reads it with `if (pc_switch[0])`. On other emulators the same code works as an ordinary RAM cheat.

Every cheat must be proven: at least one run in `test/gates.json` lists its id under `"cheats"`, and that run's gates show the cheat doing its job (for example, the run that normally loses no longer reports the lose event). `release-game` refuses a cheat no passing run uses. Say in the description when a cheat only takes effect at the start of a new game.

### Haptic patterns

`haptics` maps a cue code, written in decimal (`"1"` to `"127"`), to a pattern: 1 to 8 whole numbers of milliseconds, each from 1 to 1000, that alternate vibrate, pause, vibrate. A pattern lasts at most 2000 ms in total, and the table holds at most 32 cues.

A standard cue (`"1"` to `"8"`, see [POCKETCART-LINK.md](POCKETCART-LINK.md)) that the table leaves out plays PocketCart's default for it. A game's own cue (`"16"` and up) plays only when the table gives it a pattern. A game with a `haptics` table must declare the `haptics` capability.

### Panel effects

`effects` maps an effect code, written in decimal (`"1"` to `"127"`), to what PocketCart does around the screen when the game sends it. The table holds at most 32 codes. Each entry has a `kind`, and only the keys that kind takes:

| `kind` | What happens | `color` | `ms`: range, and the value when left out |
|---|---|---|---|
| `flash` | The area around the screen lights up and fades | Optional; white | 50 to 400; 120 |
| `shake` | The screen's frame shakes | Not allowed | 50 to 1000; 200 |
| `pulse` | A glow around the screen swells and fades | Optional; white | 100 to 3000; 600 |
| `tint` | The surround takes this colour until the next `tint`, a `clear` or the end of the game | **Required** | Not allowed |
| `dim` | Everything around the screen darkens until a `clear` | Not allowed | Not allowed |
| `burst` | Particles fall across the panel | Optional; mixed colours | 300 to 3000; 1500 |
| `clear` | Ends a `tint`, a `dim` and anything still playing | Not allowed | Not allowed |

`color` is `#RRGGBB` in capitals. Every kind except `clear` also takes a `strength` of 1, 2 or 3; without it, 2.

A standard effect (`"1"` to `"8"`, see [POCKETCART-LINK.md](POCKETCART-LINK.md)) that the table leaves out plays PocketCart's default for it. Codes `"9"` to `"15"` are reserved. A game's own effect (`"16"` and up) plays only when the table gives it an entry. A game that sends any effect must declare the `effects` capability, with or without a table.

### Pictures

| Picture | Rule |
|---|---|
| `assets/cover.png` | PNG, 960 by 512 pixels, at most 262,144 bytes. The cartridge label is wide, and PocketCart crops a little from the edges, so keep the title away from them |
| Screenshots | The named `pcart-check` pictures, 256 by 240, at most 65,536 bytes each. They become `release/shot-1.png` to `shot-4.png` in the order listed |

PNG files must have bit depth 8 and not be interlaced; indexed colour is fine, and so is every other standard colour type.

`./pcart node tools/make-cover.mjs <game folder> --shot <name>` makes a plain cover from one of the game's own screenshots, on the cartridge's colour. A drawn cover is better; put the script that draws it in the game's `art/` folder so the cover can be rebuilt.

## The entry in `games.json`

`release-game` writes the entry; do not edit it by hand.

```json
{
  "id": "star-walk",
  "title": "Star Walk",
  "titleZh": "星星漫步",
  "author": "Mei Lin, Bo",
  "year": "2026",
  "file": "games/star-walk/release/star-walk.nes",
  "size": 40976,
  "sha256": "...",
  "crc32": "...",
  "mapper": 0,
  "battery": false,
  "shellColor": "#2B4C7E",
  "package": {
    "v": 1,
    "version": "1.0.0",
    "license": "GPL-3.0-only",
    "title": { "en": "Star Walk", "zh": "星星漫步" },
    "tagline": { "en": "...", "zh": "..." },
    "description": { "en": "...", "zh": "..." },
    "controls": [{ "input": { "en": "A", "zh": "A" }, "action": { "en": "...", "zh": "..." } }],
    "capabilities": ["haptics", "effects"],
    "cheats": [{ "id": "endless-night", "name": { "en": "...", "zh": "..." }, "description": { "en": "...", "zh": "..." }, "code": ["03F8:01"] }],
    "haptics": { "6": [10, 30, 10] },
    "effects": { "17": { "kind": "tint", "color": "#3B1E6E" } },
    "authors": [{ "name": "Mei Lin", "github": "mei-lin" }, { "name": "Bo" }],
    "shell": { "color": "#2B4C7E", "material": "translucent", "board": "green" },
    "cover": { "file": "cover.png", "size": 48211, "sha256": "...", "width": 960, "height": 512 },
    "screenshots": [{ "file": "shot-1.png", "size": 2301, "sha256": "...", "width": 256, "height": 240 }]
  }
}
```

The keys of `package` come in the order shown, and each localized text gives `en`, then `zh`, then its other languages. `haptics`, `effects`, `authors`, `shell` and `screenshots` are left out when `game.json` has none. The entry's own `author` is the joined names, and its `shellColor` is the colour in `shell`. Written out as compact JSON in UTF-8, a `package` is at most 16,384 bytes. `games.json` as a whole is at most 2 MiB.

## How PocketCart reads a package

PocketCart checks every entry again; it trusts nothing because a tool wrote it.

- An entry whose ROM fields are wrong is left out, as before.
- A `package` that breaks any rule on this page is dropped as a whole, and the game is listed as a plain ROM. One bad package never hides another game or stops the shelf.
- PocketCart is more lenient than `release-game` in these places only: `zh` may be missing, `cheats` and `controls` may be empty, `cover` and `screenshots` may be absent, the cover may be any size from 320 by 160 to 1024 by 1024, an unknown `material` or `board` is ignored, and a malformed `shell` drops only the `shell`. Unknown keys and unknown capability tokens are ignored, so a later package version can add to this one.
- A `package` whose `v` is not 1 is ignored.
- Pictures are served only from `release/`, only under the names `cover.png` and `shot-1.png` to `shot-4.png`, and only when their bytes match the sha256 in the entry, start as a PNG and declare a size within the limits. They are sent as `image/png` and nothing else.
- All text is shown as text. Nothing in a package is treated as markup.
- The credit on the game's page names every author, the licence and the source. PocketCart builds each link in it, the ones to GitHub user pages included.

## What `release-game` refuses

A release stops, with each reason named, when:

- `game.json` is missing, is not valid JSON, has a key this page does not list, or breaks a rule above;
- any localized text lacks `en` or `zh`;
- the title is still a template's own, or an author is still `your-name`;
- `assets/cover.png` is missing, is not a 960 by 512 PNG or is too large;
- a named screenshot is not in `test/out/`;
- `cheats` is empty, a code line is not one of the two forms, or a cheat is not used by a passing run in the test report;
- `capabilities` is missing, names an unknown token or the same token twice, or disagrees with the cues or effects in the test report;
- the finished `package` is over 16,384 bytes.

`verify-games` repeats every check for every listed game, and also checks that the entry is exactly what `release-game` would write from the folder, that the pictures in `release/` match their sizes and sha256s, and that `release/` holds nothing else.
