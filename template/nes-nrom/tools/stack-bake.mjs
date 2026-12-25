// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Turns the solids in art/stacks.mjs into tiles, sprite lists and tile maps, and refuses what is over its budget.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { pngToChr } from "./png2chr.mjs";
import { liveExports, liveHeader, liveSheets, liveSource, readLive } from "./solid-pack.mjs";
import { FULL_TURN, drawSolid, isTone } from "./stack-draw.mjs";
import { StackError } from "./stack-shapes.mjs";

export const STACKS = join("art", "stacks.mjs");
const TILE = 8;
const TILE_BYTES = 16;
const BANK_TILES = 64;
const FIRST_SLOT = 2;
const LAST_SLOT = 5;
const BACK_TILES = 128;
const BACK_FIRST = 0x80;
const FLIP_H = 0x40;
const FLIP_V = 0x80;
const LAST_IN_BAND = 0x10;
const MOST_LEAN = 64;
const MOST_FRAMES = 32;
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const LOOK = { tilt: 0.5, rise: 1, light: "left", outline: 0, seams: true, shadows: true, hang: false, round: "", colours: [0x00, 0x10, 0x30] };
const DRAWN = ["name", "solid", "inks", "pose", ...Object.keys(LOOK)];
const SPRITE_OPTIONS = [...DRAWN, "views", "sides", "lean", "slot", "bank", "most"];
const BACK_OPTIONS = ["name", "frames", "first", "sheet", "most", "objects"];
const BACK_OBJECT_OPTIONS = [...DRAWN, "box", "behind"];

const symbol = (name) => name.replaceAll("-", "_");
const constant = (name) => symbol(name).toUpperCase();
const powerOfTwo = (n) => Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;

function check(ok, message) {
  if (!ok) throw new StackError(message);
}

function checkOptions(object, options, where) {
  const odd = Object.keys(object).find((key) => !options.includes(key));
  check(odd === undefined, `${where} does not know "${odd}"; it knows ${options.join(", ")}`);
}

function drawViews(object, count, poseOf, where) {
  const poses = Array.from({ length: count }, (_, view) => ({ solid: object.solid, ...poseOf(view) }));
  const look = readLook(object, new Set(poses.map(({ solid }) => solid)), where);
  const pictures = poses.map((pose) => drawSolid(pose.solid, look, pose));
  pictures.forEach((picture, view) => check(picture.high > 0, `${where}: view ${view} is empty`));
  return { look, pictures };
}

function readLook(object, solids, where) {
  const look = { ...LOOK, ...Object.fromEntries(Object.keys(LOOK).filter((key) => object[key] !== undefined).map((key) => [key, object[key]])) };
  check(look.tilt >= 0.2 && look.tilt <= 1, `${where}: tilt is from 0.2 (seen from the side) to 1 (seen from above), not ${look.tilt}`);
  check(look.rise > 0 && look.rise <= 4, `${where}: rise is how many lines one slice stands above the last, up to 4, not ${look.rise}`);
  check(["left", "right", "front"].includes(look.light), `${where}: light is "left", "right" or "front", not ${JSON.stringify(look.light)}`);
  check(look.outline === 0 || (isTone(look.outline) && look.outline > 0), `${where}: the outline uses colour ${look.outline}; a tile has only colours 1 to 3 and 0 for clear`);
  const inks = new Map();
  for (const [ink, tones] of Object.entries(object.inks ?? {})) {
    const list = Array.isArray(tones) ? tones : [tones, tones, tones];
    check(ink.length === 1 && list.length === 3, `${where}: ink "${ink}" needs one colour, or three: in shade, lit, brightest`);
    const wrong = list.find((tone) => !isTone(tone));
    check(wrong === undefined, `${where}: ink "${ink}" uses colour ${wrong}; a tile has only colours 1 to 3 and 0 for clear`);
    inks.set(ink.charCodeAt(0), { tones: list, round: look.round.includes(ink) });
  }
  for (const solid of solids) {
    check(solid?.cells instanceof Uint8Array, `${where} needs a solid from tools/stack-shapes.mjs`);
    for (const code of new Set(solid.cells)) {
      check(!code || inks.has(code), `${where}: its slices use "${String.fromCharCode(code)}", which inks does not name`);
    }
  }
  return { ...look, inks };
}

function readMost(most, keys, where) {
  for (const key of keys) check(Number.isInteger(most?.[key]) && most[key] > 0, `${where} needs most.${key}, its budget, as a whole number`);
  check(Array.isArray(most.box) && most.box.length === 2 && most.box.every((n) => n > 0), `${where} needs most.box, the pixels [across, down] that no view may pass`);
  return most;
}

const flipRow = (key, y) => [...key.slice(y * TILE, y * TILE + TILE)].reverse().join("");
const rowsOf = (key) => Array.from({ length: TILE }, (_, y) => key.slice(y * TILE, y * TILE + TILE));
const flipH = (key) => rowsOf(key).map((_, y) => flipRow(key, y)).join("");
const flipV = (key) => rowsOf(key).reverse().join("");

function tileAt({ rows, wide, high }, left, top) {
  let key = "";
  for (let y = top; y < top + TILE; y++) {
    for (let x = left; x < left + TILE; x++) key += x >= 0 && y >= 0 && x < wide && y < high ? rows[y][x] : 0;
  }
  return key;
}

export function tileBytes(key) {
  const out = Buffer.alloc(TILE_BYTES);
  [...key].forEach((colour, i) => {
    const bit = 0x80 >> (i % TILE);
    if (colour & 1) out[i >> 3] |= bit;
    if (colour & 2) out[TILE + (i >> 3)] |= bit;
  });
  return out;
}

class Pool {
  constructor(from) {
    this.tiles = from ? new Map(from.tiles) : new Map();
  }

  find(key) {
    for (const [flips, form] of [[0, key], [FLIP_H, flipH(key)], [FLIP_V, flipV(key)], [FLIP_H | FLIP_V, flipH(flipV(key))]]) {
      if (this.tiles.has(form)) return { tile: this.tiles.get(form), flips };
    }
    return null;
  }

  add(key) {
    const known = this.find(key);
    if (known) return known;
    this.tiles.set(key, this.tiles.size);
    return { tile: this.tiles.size - 1, flips: 0 };
  }
}

function coverings(picture, top) {
  const used = [];
  for (let x = 0; x < picture.wide; x++) {
    let filled = false;
    for (let y = Math.max(0, top); y < Math.min(picture.high, top + TILE); y++) filled ||= picture.rows[y][x] !== 0;
    if (filled) used.push(x);
  }
  const fromLeft = [];
  for (const x of used) if (!fromLeft.length || x >= fromLeft.at(-1) + TILE) fromLeft.push(x);
  const fromRight = [];
  for (const x of used.toReversed()) if (!fromRight.length || x <= fromRight.at(-1) - 1) fromRight.push(x - TILE + 1);
  return [fromLeft, fromRight.reverse()];
}

function cut(pictures, phase, hang) {
  const pool = new Pool();
  const views = pictures.map((picture) => {
    const bands = [];
    for (let top = Math.floor((picture.top - phase) / TILE) * TILE + phase; top < picture.top + picture.high; top += TILE) {
      const down = top - picture.top;
      const choices = coverings(picture, down).map((places) => places.map((x) => ({ x: picture.left + x, key: tileAt(picture, x, down) })));
      const known = choices.map((sprites) => sprites.filter(({ key }) => pool.find(key)).length);
      const sprites = choices[known[1] > known[0] ? 1 : 0];
      for (const { key } of sprites) pool.add(key);
      bands.push({ top, sprites });
    }
    while (bands.length && bands[0].sprites.length === 0) bands.shift();
    while (bands.length && bands.at(-1).sprites.length === 0) bands.pop();
    return hang ? bands : bands.reverse();
  });
  const line = Math.max(...views.flat().map((band) => band.sprites.length));
  const sprites = Math.max(...views.map(spriteCount));
  const all = views.reduce((sum, bands) => sum + spriteCount(bands), 0);
  return { views, line, sprites, all, tiles: pool.tiles.size };
}

const spriteCount = (bands) => bands.reduce((sum, band) => sum + band.sprites.length, 0);

const cheaper = (a, b) => a.line - b.line || a.sprites - b.sprites || a.all - b.all || a.tiles - b.tiles;

// Must give what stack.s gives, or the width check passes a view that the console draws wider.
export const leanShift = (lean, band) => Math.floor((lean * band) / 16 + 0.5);

function bakeSprite(object) {
  const where = `sprite ${object.name}`;
  check(NAME.test(object.name ?? ""), `every sprite needs a name of lower-case letters, digits and dashes, not ${JSON.stringify(object.name)}`);
  checkOptions(object, SPRITE_OPTIONS, where);
  const most = readMost(object.most, ["tiles", "sprites", "line"], where);
  const { views = 1, sides = 1, lean = 0, slot = LAST_SLOT, pose } = object;
  check(Number.isInteger(views) && views >= 1 && views <= FULL_TURN, `${where}: views is a whole number from 1 to ${FULL_TURN}, not ${views}`);
  check(pose || (powerOfTwo(views) && powerOfTwo(sides) && views * sides <= FULL_TURN), `${where}: views and sides are 1, 2, 4, 8 and so on, and together at most ${FULL_TURN}, not ${views} and ${sides}`);
  check(Number.isInteger(lean) && lean >= 0 && lean <= MOST_LEAN, `${where}: lean is the most it will lean, 0 to ${MOST_LEAN} sixteenths of a pixel a band, not ${lean}`);
  check(slot >= FIRST_SLOT && slot <= LAST_SLOT, `${where}: slot is a sprite slot, ${FIRST_SLOT} to ${LAST_SLOT}, not ${slot}`);

  const stepTurn = FULL_TURN / (views * sides);
  const { look, pictures } = drawViews(object, views, pose ?? ((view) => ({ turn: view * stepTurn })), where);
  const looks = new Set(pictures.map((picture) => JSON.stringify([picture.left, picture.top, picture.rows.map((row) => row.join(""))])));
  check(views === 1 || looks.size > 1, `${where}: all ${views} views look the same; mark one side of it, or give it 1 view`);

  const phases = Array.from({ length: TILE }, (_, phase) => cut(pictures, phase, look.hang));
  const { views: bandsOf, ...facts } = phases.reduce((best, one) => (cheaper(one, best) < 0 ? one : best));
  const reachOf = (picture, bands) => {
    let [left, right] = [Infinity, -Infinity];
    bands.forEach((band, i) => {
      for (const by of [-lean, lean]) {
        const shift = leanShift(by, i);
        for (const { x, key } of band.sprites) {
          const filled = [...key].map((colour, at) => (colour === "0" ? -1 : at % TILE)).filter((at) => at >= 0);
          left = Math.min(left, x + shift + Math.min(...filled));
          right = Math.max(right, x + shift + Math.max(...filled) + 1);
        }
      }
    });
    return right - left;
  };
  const problems = [];
  const over = (what, got, allowed, view) => got > allowed && problems.push(`${where}: ${view}${got} ${what}; its budget is ${allowed}`);
  over("tiles in all", facts.tiles, most.tiles, "");
  bandsOf.forEach((bands, view) => {
    const at = `view ${view} has `;
    over("sprites", spriteCount(bands), most.sprites, at);
    over("sprites on one line", Math.max(...bands.map((band) => band.sprites.length)), most.line, at);
    over(`pixels across${lean ? " at its full lean" : ""}`, reachOf(pictures[view], bands), most.box[0], at);
    over("pixels from top to bottom", pictures[view].high, most.box[1], at);
    if (lean && bands.some((band) => band.sprites.length === 0)) problems.push(`${where}: view ${view} has 8 empty lines in the middle, so its lean would break there`);
  });
  return { name: object.name, group: object.bank ?? object.name, slot, views, sides, lean, turns: !pose, look, most, pictures, bands: bandsOf, looks: looks.size, facts, problems };
}

function packBanks(sprites, table) {
  const banks = new Map();
  const problems = [];
  for (const sprite of sprites) {
    check(NAME.test(sprite.group), `sprite ${sprite.name}: bank is a name of lower-case letters, digits and dashes`);
    const name = table ? "all" : sprite.group;
    const group = banks.get(name) ?? { slot: sprite.slot, members: 0, pools: [new Pool()] };
    banks.set(name, group);
    if (!table) check(group.slot === sprite.slot, `the sprites that share the bank ${name} must name the same slot`);
    group.members++;
    sprite.placed = sprite.bands.map((bands) => {
      const keys = bands.flatMap((band) => band.sprites.map(({ key }) => key));
      let pool = new Pool(group.pools.at(-1));
      for (const key of keys) pool.add(key);
      if (!table && pool.tiles.size > BANK_TILES) {
        pool = new Pool();
        for (const key of keys) pool.add(key);
        check(pool.tiles.size <= BANK_TILES, `sprite ${sprite.name}: one view needs ${pool.tiles.size} tiles; a bank holds ${BANK_TILES}`);
        group.pools.push(pool);
      }
      group.pools[group.pools.length - 1] = pool;
      return group.pools.length - 1;
    });
  }
  for (const [name, { members, pools }] of banks) {
    if (table && pools[0].tiles.size > table.tiles) problems.push(`the stacks need ${pools[0].tiles.size} sprite tiles; the table in art/stacks.mjs gives them ${table.tiles}`);
    if (!table && members > 1 && pools.length > 1) problems.push(`the bank ${name} is shared by ${members} sprites, whose views need more than the ${BANK_TILES} tiles it holds: give one of them its own slot and bank`);
  }
  return { banks, problems };
}

/** The tiles each frame starts from: the sheet's own picture for that frame, or its only one. */
function sheetTiles(root, sheet, frames, where) {
  const size = BACK_TILES * TILE_BYTES;
  if (sheet === undefined) return Array.from({ length: frames }, () => Buffer.alloc(size));
  const path = join(root, sheet);
  check(existsSync(path), `${where}: there is no tile sheet ${sheet} in the game's folder`);
  const tiles = pngToChr(path);
  const pictures = tiles.length / size;
  check(pictures === 1 || pictures === frames, `${where}: ${sheet} must be 64 pixels high, or ${64 * frames}: one picture of ${BACK_TILES} tiles for each frame`);
  return Array.from({ length: frames }, (_, frame) => Buffer.from(tiles.subarray((frame % pictures) * size, ((frame % pictures) + 1) * size)));
}

function bakeBack(set, root) {
  const where = `back ${set.name}`;
  check(NAME.test(set.name ?? ""), `every back needs a name of lower-case letters, digits and dashes, not ${JSON.stringify(set.name)}`);
  checkOptions(set, BACK_OPTIONS, where);
  const { frames, first = 0, sheet, objects = [] } = set;
  check(Number.isInteger(frames) && frames >= 1 && frames <= MOST_FRAMES, `${where}: frames is a whole number from 1 to ${MOST_FRAMES}, not ${frames}`);
  check(Number.isInteger(set.most?.tiles) && set.most.tiles > 0, `${where} needs most.tiles, its budget, as a whole number`);
  check(Number.isInteger(first) && first >= 0 && first + set.most.tiles <= BACK_TILES, `${where}: first and most.tiles must fit the ${BACK_TILES} tiles of a bank`);
  check(objects.length > 0, `${where} has no objects`);
  const banks = sheetTiles(root, sheet, frames, where);
  const used = banks.some((bank) => bank.subarray(first * TILE_BYTES, (first + set.most.tiles) * TILE_BYTES).some(Boolean));
  check(!used, `${where}: tiles ${first} to ${first + set.most.tiles - 1} of ${sheet} must be empty in every frame; the stacks go there`);

  const pool = new Map();
  const made = objects.map((object) => {
    const at = `${where}, ${object.name}`;
    check(NAME.test(object.name ?? ""), `${where}: every object needs a name`);
    checkOptions(object, BACK_OBJECT_OPTIONS, at);
    check(typeof object.pose === "function", `${at} needs pose(frame), which returns { turn, lean }`);
    const [columns, lines] = object.box ?? [];
    check(columns > 0 && lines > 0, `${at} needs box, its size in tiles [across, down]`);
    const { look, pictures } = drawViews(object, frames, object.pose, at);
    const bottom = Math.max(...pictures.map((picture) => picture.top + picture.high));
    const top = Math.min(...pictures.map((picture) => picture.top));
    const [left, right] = [Math.min(...pictures.map((p) => p.left)), Math.max(...pictures.map((p) => p.left + p.wide))];
    check(bottom - top <= lines * TILE, `${at} is ${bottom - top} pixels from top to bottom; its box is ${lines * TILE}`);
    const half = (columns * TILE) / 2;
    check(-left <= half && right <= half, `${at} reaches ${Math.max(-left, right)} pixels from its middle; its box allows ${half}`);
    const upper = look.hang ? top : bottom - lines * TILE;
    const boxes = pictures.map((picture) => {
      const rows = Array.from({ length: lines * TILE }, (_, y) => Uint8Array.from({ length: columns * TILE }, (_, x) => object.behind?.(x, y) ?? 0));
      picture.rows.forEach((row, y) => row.forEach((colour, x) => colour && (rows[y + picture.top - upper][x + picture.left + half] = colour)));
      return { rows, wide: columns * TILE, high: lines * TILE };
    });
    const map = [];
    for (let row = 0; row < lines; row++) {
      for (let column = 0; column < columns; column++) {
        const key = boxes.map((box) => tileAt(box, column * TILE, row * TILE)).join("");
        if (!pool.has(key)) pool.set(key, pool.size);
        map.push(BACK_FIRST + first + pool.get(key));
      }
    }
    const looks = new Set(boxes.map((box) => box.rows.map((row) => row.join("")).join())).size;
    return { name: object.name, columns, lines, map, boxes, looks, look };
  });
  const problems = pool.size > set.most.tiles ? [`${where}: ${pool.size} tiles; its budget is ${set.most.tiles}`] : [];
  if (frames > 1 && made.every(({ looks }) => looks === 1)) problems.push(`${where}: all ${frames} frames look the same`);
  const length = TILE * TILE;
  banks.forEach((bank, frame) => {
    for (const [key, i] of pool) if (i < set.most.tiles) tileBytes(key.slice(frame * length, (frame + 1) * length)).copy(bank, (first + i) * TILE_BYTES);
  });
  return { name: set.name, frames, tiles: pool.size, most: set.most, objects: made, problems, bytes: Buffer.concat(banks) };
}

function poolBytes(pool, room) {
  const out = Buffer.alloc(room * TILE_BYTES);
  for (const [key, i] of pool.tiles) if (i < room) tileBytes(key).copy(out, i * TILE_BYTES);
  return out;
}

const bytesLine = (list) => `    .byte ${list.map((n) => (typeof n === "number" ? `$${(n & 0xff).toString(16).padStart(2, "0")}` : n)).join(",")}`;

function spriteSource(sprite, banks, table) {
  const id = symbol(sprite.name);
  const all = sprite.bands.flat();
  const places = all.flatMap((band) => band.sprites.map(({ x }) => x));
  const left = Math.max(0, -Math.min(...places));
  const reach = Math.max(...sprite.bands.flatMap((bands) => bands.map((_, i) => Math.max(leanShift(sprite.lean, i), -leanShift(-sprite.lean, i)))));
  const span = left + Math.max(...places) + TILE + reach;
  const drop = Math.max(0, ...all.map((band) => band.top + TILE));
  const tall = drop + 1 - Math.min(...all.map((band) => band.top));
  check(span < 256 && tall < 240, `sprite ${sprite.name} is too large for the screen`);
  const group = banks.get(table ? "all" : sprite.group);
  const firstTile = table ? table.first : (sprite.slot - FIRST_SLOT) * BANK_TILES;
  const lists = new Map();
  const views = sprite.bands.map((bands, view) => {
    const pool = group.pools[sprite.placed[view]];
    const lines = [bytesLine([spriteCount(bands)])];
    for (const band of bands) {
      const list = band.sprites.flatMap(({ x, key }, i) => {
        const { tile, flips } = pool.find(key);
        return [x + left, firstTile + tile, flips | (i === band.sprites.length - 1 ? LAST_IN_BAND : 0)];
      });
      if (list.length) lines.push(bytesLine([band.top - 1 - drop, ...list]));
    }
    lines.push(bytesLine([0]));
    const text = lines.join("\n");
    if (!lists.has(text)) lists.set(text, `${id}_${view}`);
    const bank = table ? 0 : `CHR_SPR_STACK_${constant(sprite.group)}+${sprite.placed[view]}`;
    return `    .byte ${bank},<${lists.get(text)},>${lists.get(text)}`;
  });
  return [
    `_stk_${id}:`,
    bytesLine([table ? 0 : sprite.slot, left, reach, 256 - span, drop, tall]),
    ...views,
    ...[...lists].flatMap(([text, label]) => [`${label}:`, text]),
  ].join("\n");
}

function spriteHeader({ name, views, sides, lean, turns }) {
  const [id, big] = [symbol(name), constant(name)];
  const lines = [`extern const unsigned char stk_${id}[];`, `#define STK_${big}_VIEWS ${views}`, `#define STK_${big}_LEAN ${lean}`];
  if (turns && views > 1) {
    const step = 256 / (views * sides);
    const angle = `(unsigned char)((angle) + ${step / 2})`;
    lines.push(`#define STK_${big}_VIEW(angle) (${angle} / ${step}${sides > 1 ? ` & ${views - 1}` : ""})`);
  }
  return lines.join("\n");
}

/** Bakes the game's art/stacks.mjs, or returns null when it has none. */
export async function bakeStacks(root) {
  const path = join(root, STACKS);
  if (!existsSync(path)) return null;
  const banked = existsSync(join(root, "assets", "chr"));
  const { default: source } = await import(pathToFileURL(path));
  const { sprites = [], backs = [], table, segment = "RODATA" } = source ?? {};
  const live = readLive(source?.live);
  check(live || sprites.length + backs.length > 0, `${STACKS} has no sprites, no backs and nothing live`);
  check(banked || backs.length === 0, "a turning background needs tile banks: use the nes-mmc3 template");
  check(banked || !sprites.length || (Number.isInteger(table?.first) && Number.isInteger(table?.tiles) && table.first + table.tiles <= 256), `${STACKS} needs table: { first, tiles }, the sprite tiles the stacks may use`);
  const names = [...sprites, ...backs].map(({ name }) => name);
  const twice = names.find((name, i) => names.indexOf(name) !== i);
  check(twice === undefined, `two stacks are named ${twice}`);

  const bakedSprites = sprites.map(bakeSprite);
  const bakedBacks = backs.map((set) => bakeBack(set, root));
  const { banks, problems: full } = packBanks(bakedSprites, banked ? null : table);
  const problems = [...bakedSprites, ...bakedBacks].flatMap((made) => made.problems).concat(full, live?.problems ?? []);
  return { sprites: bakedSprites, backs: bakedBacks, banks, problems, table: banked ? null : table, banked, segment, live };
}

export function stackSheets({ banks, backs, live }) {
  const of = (name, bytes) => ({ name, bytes });
  return [
    ...(live ? liveSheets(live) : []),
    ...[...banks].map(([name, { pools }]) => of(`spr-stack-${name}`, Buffer.concat(pools.map((pool) => poolBytes(pool, BANK_TILES))))),
    ...backs.map((set) => of(`bg-stack-${set.name}`, set.bytes)),
  ];
}

/** Puts the baked tiles into a sprite sheet's own tiles, where art/stacks.mjs says they go. */
export function placeTiles({ banks, table, sprites }, tiles, where) {
  if (!sprites.length) return;
  const room = tiles.subarray(table.first * TILE_BYTES, (table.first + table.tiles) * TILE_BYTES);
  check(!room.some(Boolean), `${where}: tiles ${table.first} to ${table.first + table.tiles - 1} must be empty; the stacks go there`);
  poolBytes(banks.get("all").pools[0], table.tiles).copy(room);
}

export function stackSource({ sprites, backs, banks, table, banked, segment, live }) {
  const exports = [
    ...sprites.map(({ name }) => `_stk_${symbol(name)}`),
    ...backs.flatMap((set) => set.objects.map(({ name }) => `_stk_${symbol(set.name)}_${symbol(name)}`)),
    ...(live ? liveExports(live) : []),
  ];
  const maps = backs.flatMap((set) =>
    set.objects.map(({ name, columns, map }) => {
      const rows = Array.from({ length: map.length / columns }, (_, row) => bytesLine(map.slice(row * columns, (row + 1) * columns)));
      return [`_stk_${symbol(set.name)}_${symbol(name)}:`, ...rows].join("\n");
    }),
  );
  return [
    ...(banked ? ['.include "chr.inc"'] : []),
    ...exports.map((name) => `.export ${name}`),
    `.segment "${segment}"`,
    ...sprites.map((sprite) => spriteSource(sprite, banks, table)),
    ...maps,
    ...(live ? [liveSource(live)] : []),
    "",
  ].join("\n");
}

export function stackHeader({ sprites, backs, live }) {
  const maps = backs.flatMap((set) => [
    `#define STK_${constant(set.name)}_FRAMES ${set.frames}`,
    ...set.objects.flatMap(({ name, columns, lines }) => {
      const id = `${symbol(set.name)}_${symbol(name)}`;
      return [`extern const unsigned char stk_${id}[];`, `#define STK_${id.toUpperCase()}_COLUMNS ${columns}`, `#define STK_${id.toUpperCase()}_ROWS ${lines}`];
    }),
  ]);
  return ["#ifndef STACKS_H", "#define STACKS_H", ...sprites.map(spriteHeader), ...maps, ...(live ? [liveHeader(live)] : []), "#endif", ""].join("\n");
}

export function stackSummary({ sprites, backs }) {
  return [
    ...sprites.map(({ name, views, facts, most }) => `Stack ${name}: ${views} views, ${facts.tiles} tiles (of ${most.tiles}), at most ${facts.sprites} sprites (of ${most.sprites}) and ${facts.line} on a line (of ${most.line})`),
    ...backs.map(({ name, frames, tiles, most }) => `Stack ${name}: ${frames} background banks, ${tiles} tiles in each (of ${most.tiles})`),
  ];
}
