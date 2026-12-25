# PocketCart test interface, version 1

PocketCart puts one object on its page for test tools: `window.pocketcartTest`. It runs a game in the same emulator core that players get, but without a screen, a clock or a sound device, so a test can play thousands of frames in a few seconds and get the same answer every time.

`tools/pcart-check.mjs` and the `play`, `check` and `new` commands of `tools/pcart-mod.mjs` are built on it. You only need this page if you are changing those tools.

Everything happens inside the page. A ROM passed to `inspect` or `open` stays in the browser's memory; it is not uploaded and not added to the visitor's library.

## The object

```ts
window.pocketcartTest: {
  version: number;                 // 1
  build: string;                   // which build of the site answered
  inspect(rom): Promise<RomReport>;
  open(rom, options?): Promise<Bench>;
}
```

`rom` is the file as a base64 string or as an array of byte values.

A tool must check `version` and refuse a number it does not know. The number changes whenever something on this page changes meaning.

## `inspect(rom)`

```ts
interface RomReport {
  ok: boolean;          // PocketCart can run it
  reason?: string;      // why not, when ok is false
  platform?: "nes" | "gba";
  mapper?: number;      // NES only
  battery?: boolean;
  link: boolean;        // carries the PocketCart Link marker on a mapper that supports it
  size: number;         // bytes
  crc32: string;
  sha256: string;
}
```

## `open(rom, options)`

Starts the game from power on and returns a bench. NES games only.

```ts
interface BenchOptions {
  ramFill?: number | "random";   // what RAM holds at power on; the default is 0xFF in every byte
  seed?: number;                 // for "random"
}
```

## The bench

| Member | What it does |
|---|---|
| `frame` | Frames played so far |
| `link` | True when the Link port is fitted for this game |
| `crashed` | The emulator's message once the game has crashed, otherwise `null` |
| `hold(buttons, player = 1)` | Sets which buttons are down from now on: `up`, `down`, `left`, `right`, `a`, `b`, `select`, `start` |
| `run(frames)` | Plays that many frames; throws if the game crashes |
| `play(steps)` | For each `{ frames, hold?, hold2?, shot? }`: hold, run, and return `{ frame, hash, png? }` |
| `hash()` | An 8-digit fingerprint of the current picture |
| `png()` | The current picture as a base64 PNG, 256 by 240 |
| `ram(address = 0, length = 2048)` | A copy of console RAM, `$0000` to `$07FF` |
| `oam()` | A copy of the 256-byte sprite table |
| `sprites()` | `{ height, shown, visible, maxPerLine }` for the current frame. While the game has sprites switched off, `shown` is false and the counts are 0 |
| `events()` | Link events since the last call: `{ frame, code }` |
| `rumbles()` | Link rumble requests since the last call: `{ frame, frames }` |
| `haptics()` | Link haptic cues since the last call: `{ frame, code }` |
| `fx()` | Link panel effects since the last call: `{ frame, code }`. Only on a site with Link 3 |
| `solids()` | What the solid chip has done since the start, as `{ drawn, over, milliseconds, slowest }`: pictures drawn (a repeated one is not drawn again), times a solid needed more room than its channel has, and the time spent, in all and on the slowest one. `null` for a game without live solids. Only on a site with Link 4 |
| `cheats(codes)` | Switches on the cheats in `codes`, an array with one string per cheat and `\n` between a cheat's lines. They go through the site's own cheat engine, the one that runs codes a player types. Returns the strings it could not read; an empty array means all are on |
| `audio()` | Sound since the last call: `{ samples, swing, rms }`. `swing` is the distance between the loudest and quietest sample; under 0.01 is silence. The first 8 frames after power on or `load` are left out |
| `save()` / `load(state)` | A full save state and its return |
| `close()` | Lets go of the game |

`hash()` and the pictures depend only on the ROM, the RAM fill, the cheats and the buttons held on each frame, so two runs with the same inputs match exactly.

`haptics()`, `cheats()` and `fx()` came later than the rest without changing the version number, because they change no older member. Before using one, check that the bench has it: `typeof bench.fx === "function"`. `pcart-check` needs the first two for every game, and `fx()` only for a run with `expect.fx`. `solids()` came the same way; `pcart-check` needs it only for a ROM with live solids.

## Using it from a tool

```js
const page = await context.newPage();
await page.goto("https://game.lywedo.com/");
await page.waitForFunction(() => typeof window.pocketcartTest?.open === "function");
const result = await page.evaluate(async (rom) => {
  const bench = await window.pocketcartTest.open(rom);
  bench.run(60);
  const out = { hash: bench.hash(), events: bench.events() };
  bench.close();
  return out;
}, romAsBase64);
```

Do the whole run inside one `page.evaluate`; the bench is an object in the page and cannot cross to your tool.
