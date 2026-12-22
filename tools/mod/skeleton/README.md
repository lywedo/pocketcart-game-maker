# {{name}}

A PocketCart Game Maker mod project. It holds one game file that a person supplied, what has been learned about it and the changes being made to it.

**This folder is private.** The game, pictures of it, its program listing and its graphics stay on this machine. Do not publish the folder, and do not copy any of it into a public repo. If you have the right to share your change, share the patch in `out/`, never a ROM.

| File | What |
|---|---|
| `original.nes` | The person's game file. Nothing ever writes to it |
| `mod.json` | The project's name and the game file's size and checksums |
| `runs/` | Button scripts, one per file. Each plays the game from power on |
| `tables/` | Text tables: which byte the game uses for which character |
| `ANALYSIS.md` | What the game is and how it works, with diagrams |
| `changes.json` | The changes, and what each one must be seen to do |
| `trials/` | Change lists that are not kept: throwaway builds made only to look at a part of the game that is hard to reach |
| `analysis/` | Tool output: pictures, memory, traces, listings. Safe to delete; the tools write it again |
| `out/` | The changed ROM, the patches (`.bps`, `.ips`) and the check report |
| `report.html` | `ANALYSIS.md` as a page with drawn diagrams |

The commands are in `docs/MODDING.md` of the PocketCart Game Maker skill.
