# Releasing a game

PocketCart reads the `pocketcart-games` repo live. Each time the site opens, it reads `games.json` from the main branch, through caches that are at most a few minutes old, and lists each game in it. When someone plays one, it loads `games/<name>/release/<name>.nes` from the same branch and checks that the bytes have the sha256 the list gives. So:

- **Whatever reaches main is on the site within minutes.** There is no other step and no site deploy.
- A game that is not in `games.json` is not on the site, whatever else its folder holds. Games in progress can sit in the repo without a release.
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
      "author": "lywedo",
      "year": "2026",
      "file": "games/star-walk/release/star-walk.nes",
      "size": 40976,
      "sha256": "…64 lower-case hex digits…",
      "crc32": "…8 upper-case hex digits…",
      "mapper": 0,
      "battery": false,
      "shellColor": "#2B4C7E"
    }
  ]
}
```

| Field | Rule |
|---|---|
| `id` | The game's folder name: lower-case letters, digits and dashes, at most 40 |
| `title`, `author` | 1 to 60 characters, no line breaks or control characters |
| `titleZh` | Optional; the Chinese title shown when the site is in Chinese |
| `year` | Optional; four digits, in quotes |
| `file` | Always `games/<id>/release/<id>.nes` |
| `size`, `sha256`, `crc32`, `mapper`, `battery` | Read from the released file; `release-game` fills them in |
| `shellColor` | Optional; the cartridge colour on the shelf, `#RRGGBB` in capitals |

The list holds at most 200 games and each ROM at most 1 MiB plus its header. Do not edit the ROM facts by hand: `release-game` writes the entry and `verify-games` checks every field against the file.

## Your own release

1. `./pcart node tools/release-game.mjs <game folder> --title "<name>" --author <name>`
2. `./pcart node tools/verify-games.mjs`
3. Commit `games.json`, `games/<name>/release/<name>.nes` and `games/<name>/test/out/` together, then push to main when a person says go.

A new release of the same game replaces the file and its entry. Players keep their saves, because those belong to the game's name, not its bytes. A save state from the old version may not load in the new one.

## Someone else's pull request

Merging is the release, so review the pull request as the release it is.

1. Check it out in a fresh clone beside the game maker, never in the folder you work in.
2. Read every change under the game's `tools/` and `cfg/` folders first. Those files run on your machine when the game is built. `verify-games` will not build a game whose `tools/` or `cfg/` differ from the template until you pass `--trust-build-files`, and you should pass it only after reading them.
3. Run `./pcart node tools/verify-games.mjs <that clone>`. It must print "All checks pass." It rebuilds every listed game and compares the bytes with the released file, so a ROM that does not come from its source is caught.
4. Run `./pcart node tools/pcart-check.mjs <game folder>` yourself. The report in the pull request is the contributor's claim; your run is the proof.
5. Play the game, and read `PROVENANCE.md` against [ORIGINALITY.md](ORIGINALITY.md). The machine cannot judge fun or originality.
6. Only then merge.

If a released game turns out to be broken or too close to someone else's work, remove its entry from `games.json` on main. It leaves the site within minutes; players who stored it for offline play keep that copy.
