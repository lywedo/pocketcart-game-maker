# Releasing a game

PocketCart reads the `pocketcart-games` repo live. Each time the site opens, it reads `games.json` from the main branch, through caches that are at most a few minutes old, and lists each game in it. When someone plays one, it loads `games/<name>/release/<name>.nes` from the same branch and checks that the bytes have the sha256 the list gives. So:

- **Whatever reaches main is on the site within minutes.** There is no other step and no site deploy.
- A game that is not in `games.json` is not on the site, whatever else its folder holds. Games in progress can sit in the repo without a release.
- Every release is a **package**: the ROM, a cover, English and Chinese text, controls, cheats and more. [PACKAGE.md](PACKAGE.md) has every rule. You write `game.json` and `assets/cover.png`; `release-game` does the rest.
- PocketCart skips an entry it cannot read, and refuses a ROM whose bytes differ from its entry. It never takes a link or a licence from the list: each game's credit names its author, GPL-3.0-only and the game's folder in the repo.

## `games.json`

```json
{
  "format": 1,
  "games": [
    {
      "id": "star-walk",
      "title": "Star Walk",
      "titleZh": "星星漫步",
      "author": "Mei Lin, Bo",
      "year": "2026",
      "file": "games/star-walk/release/star-walk.nes",
      "size": 40976,
      "sha256": "…64 lower-case hex digits…",
      "crc32": "…8 upper-case hex digits…",
      "mapper": 0,
      "battery": false,
      "shellColor": "#2B4C7E",
      "package": { "v": 1, "version": "1.0.0", "…": "…" }
    }
  ]
}
```

| Field | Rule |
|---|---|
| `id` | The game's folder name: lower-case letters, digits and dashes, at most 40 |
| `title`, `titleZh` | From `game.json`; 1 to 60 characters, no line breaks or control characters |
| `author` | The names under `authors` in `game.json`, joined by a comma and a space; the same limits |
| `year` | From `game.json`; optional; four digits, in quotes |
| `file` | Always `games/<id>/release/<id>.nes` |
| `size`, `sha256`, `crc32`, `mapper`, `battery` | Read from the released file; `release-game` fills them in |
| `shellColor` | The `color` under `shell` in `game.json`; optional; `#RRGGBB` in capitals |
| `package` | Everything else PocketCart shows, from `game.json` and the pictures; see [PACKAGE.md](PACKAGE.md) |

The list holds at most 200 games and 2 MiB, and each ROM at most 1 MiB plus its header. Nothing may follow a ROM's tile graphics except a whole, readable section of [live solids](SPRITE-STACKING.md#live-solids). Do not edit an entry by hand: `release-game` writes it, and `verify-games` checks that it is exactly what `release-game` would write from the game's folder. To change a title or a cover, change `game.json` or `assets/cover.png` and release again.

A list may still hold an entry without `package` from before packages, and PocketCart shows that game as a plain ROM. `verify-games` reports it as a problem: add `game.json` and release again.

## Your own release

1. Write `game.json` and make `assets/cover.png` ([PACKAGE.md](PACKAGE.md)). `authors` names the people who made this game. Raise `version` when players should notice a change.
2. `./pcart node tools/release-game.mjs <game folder>`. If it refuses, it names every problem it found; fix them and run it again.
3. `./pcart node tools/verify-games.mjs`
4. Commit `games.json` and the game's folder together, `release/` and `test/out/` included, on a branch. Push the branch to the maker's own fork and open a pull request; the games repo's CONTRIBUTING.md says what it must hold. An agent does this for the person it works for, then tells them the maintainer reviews and merges it. Only the games repo's maintainer pushes to main, and an agent does so only when the maintainer says so. The game carries its maker's name either way.

A game that sends panel effects can be released only once the live site has Link 3: `pcart-check` cannot pass on an older one. `./pcart doctor` says which one you have.

A new release of the same game replaces the ROM, the pictures and the entry. Players keep their saves, because those belong to the game's name, not its bytes. A save state from the old version may not load in the new one.

## Someone else's pull request

Merging is the release, so review the pull request as the release it is.

1. Check it out in a fresh clone beside the game maker, never in the folder you work in.
2. Read every change under the game's `tools/` and `cfg/` folders first, and `art/stacks.mjs` with every file it imports if the game has [stacked objects](SPRITE-STACKING.md). Those files run on your machine when the game is built. `verify-games` tells which template the game came from by its `cfg/` folder, and will not build a game that has an `art/stacks.mjs`, or whose `tools/` or `cfg/` differ from that template, until you pass `--trust-build-files`, and you should pass it only after reading them.
3. Run `./pcart node tools/verify-games.mjs <that clone>`. It must print "All checks pass." It rebuilds every listed game and compares the bytes with the released file, so a ROM that does not come from its source is caught. It also checks the package: the text rules, the pictures, and that the report proves the cheats, haptics and effects.
4. Check that `authors` names the contributor, and that they agree to any GitHub name in it being linked. Read the rest of `game.json`, both languages, and look at the cover and the screenshots in `release/`. Players see all of it within minutes, and the machine cannot tell whether the text is true, polite and well translated, or whether the cover is original.
5. Run `./pcart node tools/pcart-check.mjs <game folder>` yourself. The report in the pull request is the contributor's claim; your run is the proof.
6. Play the game with each cheat on and off, and read `PROVENANCE.md` against [ORIGINALITY.md](ORIGINALITY.md). The machine cannot judge fun or originality.
7. Only then merge.

If a released game turns out to be broken or too close to someone else's work, remove its entry from `games.json` on main. It leaves the site within minutes; players who stored it for offline play keep that copy.
