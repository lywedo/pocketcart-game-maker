// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Packs the live solids of art/stacks.mjs behind the tile graphics, where PocketCart's solid chip finds them.

import { StackError } from "./stack-shapes.mjs";

const MARKER = "PCART-SOLID-1";
const HEADER_BYTES = 20;
const BANK_BYTES = 1024;
const BANK_TILES = 64;
const TILE_BYTES = 16;
const TILE = 8;
const FIRST_SLOT = 2;
const LAST_SLOT = 5;
const MOST_CHANNELS = 32;
const MOST_INKS = 14;
const REPEAT_SLICE = 15;
const FULL_SIZE = 128;
const TURNS = 64;
const TUMBLES = 96;
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
// src/stack.h has SOLID_YAW, solid_draw() and so on.
const TAKEN = ["channel", "model", "pose", "yaw", "tip", "roll", "size", "tall", "light", "shade", "crumble", "layer", "ready", "draw"];
const LIGHTS = ["left", "right", "front"];
const LOOK = { tilt: 0.5, rise: 1, light: "left", outline: 0, seams: true, shadows: true, hang: false, round: "", second: "", pivot: null };
const MODEL_OPTIONS = ["name", "solid", "poses", "inks", "colours", "colours2", "size", "tumbles", "most", ...Object.keys(LOOK)];
const CHANNEL_OPTIONS = ["slot", "first", "tiles", "sheet", "page", "pages", "replaces", "box", "stand", "part"];
const PART = 0x10;

const symbol = (name) => name.replaceAll("-", "_");
const constant = (name) => symbol(name).toUpperCase();
const whole = (n, from, to) => Number.isInteger(n) && n >= from && n <= to;
const word = (n) => [n & 0xff, n >> 8];

function check(ok, message) {
  if (!ok) throw new StackError(message);
}

function checkOptions(object, options, where) {
  const odd = Object.keys(object).find((key) => !options.includes(key));
  check(odd === undefined, `${where} does not know "${odd}"; it knows ${options.join(", ")}`);
}

export function packCells(cells, slice) {
  const out = [];
  const token = (ink, run) => (run > 15 ? out.push(0xf0 | ink, run - 16) : out.push(((run - 1) << 4) | ink));
  const sameAsLast = (at) => at > 0 && cells.subarray(at, at + slice).every((c, i) => c === cells[at - slice + i]);
  for (let at = 0; at < cells.length; ) {
    let repeats = 0;
    while (at % slice === 0 && at + repeats * slice < cells.length && repeats < 271 && sameAsLast(at + repeats * slice)) repeats++;
    if (repeats) {
      token(REPEAT_SLICE, repeats);
      at += repeats * slice;
      continue;
    }
    const end = at + slice - (at % slice);
    let run = 1;
    while (at + run < end && run < 271 && cells[at + run] === cells[at]) run++;
    token(cells[at], run);
    at += run;
  }
  return Uint8Array.from(out);
}

function readModel(model) {
  const where = `live solid ${model.name}`;
  check(NAME.test(model.name ?? ""), `every live solid needs a name of lower-case letters, digits and dashes, not ${JSON.stringify(model.name)}`);
  check(!TAKEN.includes(model.name), `${where}: src/stack.h uses that name itself; choose another`);
  checkOptions(model, MODEL_OPTIONS, where);
  const look = { ...LOOK, ...Object.fromEntries(Object.keys(LOOK).filter((key) => model[key] !== undefined).map((key) => [key, model[key]])) };
  check(look.tilt >= 0.2 && look.tilt <= 1, `${where}: tilt is from 0.2 (seen from the side) to 1 (seen from above), not ${look.tilt}`);
  check(look.rise > 0 && look.rise <= 4, `${where}: rise is how many lines one slice stands above the last, up to 4, not ${look.rise}`);
  check(LIGHTS.includes(look.light), `${where}: light is "left", "right" or "front", not ${JSON.stringify(look.light)}`);
  check(whole(look.outline, 0, 3), `${where}: outline is a colour from 1 to 3, or 0 for none, not ${JSON.stringify(look.outline)}`);
  const poses = model.poses ?? [model.solid];
  check(Array.isArray(poses) && whole(poses.length, 1, 255), `${where} needs a solid, or a list of poses`);
  const inks = Object.entries(model.inks ?? {});
  check(inks.length >= 1 && inks.length <= MOST_INKS, `${where} needs from 1 to ${MOST_INKS} inks`);
  const codes = new Map([[0, 0]]);
  const tones = inks.map(([ink, colours], i) => {
    const list = Array.isArray(colours) ? colours : [colours, colours, colours];
    check(ink.length === 1 && list.length === 3 && list.every((c) => whole(c, 0, 3)), `${where}: ink "${ink}" needs one colour from 0 to 3, or three: in shade, lit, brightest`);
    codes.set(ink.charCodeAt(0), i + 1);
    return list[0] | (list[1] << 2) | (list[2] << 4) | (look.round.includes(ink) ? 0x40 : 0) | (look.second.includes(ink) ? 0x80 : 0);
  });
  const packed = poses.map((solid, i) => {
    check(solid?.cells instanceof Uint8Array, `${where}: pose ${i} is not a solid from tools/stack-shapes.mjs`);
    const cells = solid.cells.map((code) => {
      check(codes.has(code), `${where}: its slices use "${String.fromCharCode(code)}", which inks does not name`);
      return codes.get(code);
    });
    check(cells.some(Boolean), `${where}: pose ${i} is empty`);
    const bytes = packCells(cells, solid.wide * solid.deep);
    check(bytes.length < 65536, `${where}: pose ${i} is too detailed to pack`);
    return { solid, bytes };
  });
  const [small, large] = model.size ?? [FULL_SIZE, FULL_SIZE];
  check(whole(small, 16, 255) && whole(large, small, 255), `${where}: size is [smallest, largest], from 16 to 255, where ${FULL_SIZE} is the size it was made`);
  const highest = Math.max(...poses.map((solid) => solid.high));
  const pivot = look.pivot ?? Math.round(highest / 2);
  check(whole(pivot, 0, 255), `${where}: pivot is a whole number of slices from the ground`);
  return { name: model.name, look: { ...look, pivot }, tones, packed, large: large / FULL_SIZE, tumbles: model.tumbles === true, most: model.most };
}

function outerCells({ wide, deep, high, cells }, only) {
  const slice = wide * deep;
  const out = [];
  for (let z = 0, i = 0; z < high; z++) {
    for (let y = 0; y < deep; y++) {
      for (let x = 0; x < wide; x++, i++) {
        if (!cells[i] || (only && !only.includes(String.fromCharCode(cells[i])))) continue;
        const inside = x > 0 && y > 0 && z > 0 && x < wide - 1 && y < deep - 1 && z < high - 1;
        if (inside && cells[i - 1] && cells[i + 1] && cells[i - wide] && cells[i + wide] && cells[i - slice] && cells[i + slice]) continue;
        out.push(x + 0.5 - wide / 2, y + 0.5 - deep / 2, z + 0.5);
      }
    }
  }
  return out;
}

const turned = (a, b, turn) => [a * Math.cos(turn) - b * Math.sin(turn), a * Math.sin(turn) + b * Math.cos(turn)];

/** The outline only, a little too wide rather than too narrow: enough to know the room that a solid needs. */
function outline(points, { look, large }, solid, [yaw, tip, roll]) {
  const reach = Math.ceil((Math.hypot(solid.wide, solid.deep) / 2 + solid.high) * large) + 3;
  const wide = 2 * reach;
  const high = Math.ceil(reach * (look.rise + look.tilt)) * 2;
  const seen = new Uint8Array(wide * high);
  const middle = high >> 1;
  const turnAt = look.hang ? solid.high : Math.min(look.pivot, solid.high);
  const lift = look.hang ? 0 : turnAt * large;
  const half = 0.5 * large;
  const rim = look.outline ? 1 : 0;
  const flat = half * Math.SQRT2;
  const tall = half * (look.rise + look.tilt * (tip || roll ? Math.SQRT2 : 1));
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 3) {
    const [x1, y1] = turned(points[i], points[i + 1], yaw);
    const [z2, y2] = turned(points[i + 2] - turnAt, y1, tip);
    const [z3, x3] = turned(z2, x1, roll);
    const across = x3 * large;
    const down = y2 * large * look.tilt - (z3 * large + lift) * look.rise;
    const [left, right] = [Math.floor(across - flat + 0.2) - rim, Math.ceil(across + flat - 0.2) + rim];
    const [top, bottom] = [Math.floor(down - tall + 0.2) - rim, Math.ceil(down + tall - 0.2) + rim];
    box = [Math.min(box[0], left), Math.min(box[1], top), Math.max(box[2], right), Math.max(box[3], bottom)];
    for (let y = top; y < bottom; y++) {
      const row = (y + middle) * wide + reach;
      if (y + middle >= 0 && y + middle < high) seen.fill(1, row + left, row + right);
    }
  }
  return { seen, wide, reach, middle, box };
}

function count({ seen, wide, reach, middle, box: [left, top, right, bottom] }) {
  let best = { line: Infinity, sprites: Infinity };
  for (let phase = 0; phase < TILE; phase++) {
    let [line, sprites] = [0, 0];
    for (let band = top - phase; band < bottom; band += TILE) {
      let inBand = 0;
      for (let x = left; x < right; x++) {
        let filled = false;
        for (let y = Math.max(top, band); y < Math.min(bottom, band + TILE); y++) filled ||= seen[(y + middle) * wide + reach + x] === 1;
        if (!filled) continue;
        inBand++;
        x += TILE - 1;
      }
      line = Math.max(line, inBand);
      sprites += inBand;
    }
    if (line < best.line || (line === best.line && sprites < best.sprites)) best = { line, sprites };
  }
  return best;
}

/** The most room the solid takes, over all its poses and every way it may stand. */
function measure(model) {
  const all = { left: 0, right: 0, top: 0, bottom: 0, line: 0, sprites: 0, second: 0 };
  const full = 2 * Math.PI;
  const ways = model.tumbles
    ? Array.from({ length: TUMBLES }, (_, i) => [(i * 0.618034 * full) % full, (i * 0.754878 * full) % full, (i * 0.56984 * full) % full])
    : Array.from({ length: TURNS }, (_, i) => [(i * full) / TURNS, 0, 0]);
  for (const { solid } of model.packed) {
    const points = outerCells(solid);
    const second = model.look.second ? outerCells(solid, model.look.second) : [];
    for (const way of ways) {
      if (second.length) all.second = Math.max(all.second, count(outline(second, model, solid, way)).sprites);
      const shape = outline(points, model, solid, way);
      const { line, sprites } = count(shape);
      all.left = Math.max(all.left, -shape.box[0]);
      all.right = Math.max(all.right, shape.box[2]);
      all.top = Math.max(all.top, -shape.box[1]);
      all.bottom = Math.max(all.bottom, shape.box[3]);
      all.line = Math.max(all.line, line);
      all.sprites = Math.max(all.sprites, sprites);
    }
  }
  return all;
}

function readChannel(name, channel) {
  const where = `live channel ${name}`;
  check(NAME.test(name), `${where}: a name uses lower-case letters, digits and dashes`);
  checkOptions(channel, CHANNEL_OPTIONS, where);
  const { slot, first = 0, box } = channel;
  if (box) {
    const [columns, rows] = box;
    check(whole(columns, 1, 32) && whole(rows, 1, 30) && whole(first, 0, 127) && first + columns * rows <= 128, `${where}: its box and first tile must fit the 128 tiles of a background bank`);
    check(channel.sheet, `${where} needs sheet, the background tiles that it writes over`);
    const [x, y] = channel.stand ?? [columns * 4, rows * TILE];
    check(whole(x, 0, 255) && whole(y, 0, 255), `${where}: stand is the pixel of the box where the solid stands`);
    return { name, kind: 1, part: channel.part === true, first, columns, rows, stand: [x, y], sheets: [channel.sheet].flat(), pages: channel.pages ?? [channel.page ?? 0], replaces: channel.replaces === true };
  }
  check(!channel.part && !Array.isArray(channel.sheet), `${where}: only a background channel, with a box, can have part or a list of sheets`);
  check(whole(slot, FIRST_SLOT, LAST_SLOT), `${where}: slot is a sprite slot, ${FIRST_SLOT} to ${LAST_SLOT}, not ${slot}`);
  check(whole(first, 0, 63) && whole(channel.tiles, 1, BANK_TILES - first), `${where}: first and tiles must fit the ${BANK_TILES} tiles of a bank`);
  const sheets = [channel.sheet ?? `spr-live-${slot}`];
  return { name, kind: 0, slot, first, columns: channel.tiles, rows: 1, stand: [0, 0], sheets, pages: [channel.page ?? 0], replaces: channel.replaces === true, own: !channel.sheet };
}

/** Reads `live` in art/stacks.mjs; null when there is none. */
export function readLive(live) {
  if (!live) return null;
  checkOptions(live, ["channels", "models"], "live");
  const channels = Object.entries(live.channels ?? {}).map(([name, channel]) => readChannel(name, channel));
  check(channels.length >= 1 && channels.length <= MOST_CHANNELS, `live needs from 1 to ${MOST_CHANNELS} channels`);
  const models = (live.models ?? []).map(readModel);
  check(whole(models.length, 1, 255), "live needs from 1 to 255 models");
  const twice = models.find(({ name }, i) => models.findIndex((other) => other.name === name) !== i);
  check(!twice, `two live solids are named ${twice?.name}`);
  const problems = [];
  for (const model of models) {
    model.room = measure(model);
    const { left, right, top, bottom, line, sprites } = model.room;
    const over = (what, got, most) => most !== undefined && got > most && problems.push(`live solid ${model.name}: ${got} ${what}; its budget is ${most}`);
    over("sprites", sprites, model.most?.sprites);
    over("sprites on one line", line, model.most?.line);
    over("pixels across", left + right, model.most?.box?.[0]);
    over("pixels from top to bottom", top + bottom, model.most?.box?.[1]);
    check(left + right < 256 && top + bottom < 240, `live solid ${model.name} is too large for the screen`);
  }
  return { channels, models, problems };
}

/** Blank banks for the channels that name no sheet of their own. */
export function liveSheets({ channels }) {
  const names = new Set(channels.filter(({ own }) => own).flatMap(({ sheets }) => sheets));
  return [...names].map((name) => ({ name, bytes: Buffer.alloc(BANK_BYTES) }));
}

/** Where each channel writes, once the build has given every sheet its bank. */
function bankNumbers(channel, bankOf) {
  const where = `live channel ${channel.name}`;
  return channel.sheets.flatMap((sheet) => {
    const at = bankOf(sheet);
    check(at !== undefined, `${where}: there is no tile sheet named ${sheet}`);
    const banks = channel.pages.map((page) => at + page);
    const odd = banks.find((bank) => channel.kind === 1 && bank % 2);
    check(odd === undefined, `${where}: a background is two banks of 1 KB and starts at an even one, but this page of ${sheet} is bank ${odd}`);
    return banks;
  });
}

function modelBytes({ look, tones, packed, room }) {
  const flags = (look.seams ? 1 : 0) | (look.shadows ? 2 : 0) | (look.hang ? 4 : 0) | (look.outline << 4);
  const drop = room.bottom + TILE;
  return [
    flags, LIGHTS.indexOf(look.light), ...word(Math.round(look.tilt * 256)), ...word(Math.round(look.rise * 256)),
    look.pivot, room.left, drop, tones.length, ...tones, packed.length,
    ...packed.flatMap(({ solid, bytes }) => [solid.wide, solid.deep, solid.high, ...word(bytes.length), ...bytes]),
  ];
}

export function liveSection({ channels, models }, bankOf, tiles) {
  const records = channels.flatMap((channel) => {
    const banks = bankNumbers(channel, bankOf);
    const count = channel.columns * channel.rows;
    for (const bank of banks) {
      const from = bank * BANK_BYTES + channel.first * TILE_BYTES;
      const under = tiles.subarray(from, from + count * TILE_BYTES);
      check(channel.replaces || channel.kind === 1 || !under.some(Boolean), `live channel ${channel.name}: its tiles in ${channel.sheets} are in use; choose empty ones, or say replaces: true`);
    }
    const first = channel.kind === 0 ? (channel.slot - FIRST_SLOT) * BANK_TILES + channel.first : channel.first;
    return [channel.kind | (channel.part ? PART : 0), first, channel.columns, channel.rows, ...channel.stand, banks.length, ...banks];
  });
  const body = [...records, ...models.flatMap(modelBytes)];
  const length = HEADER_BYTES + body.length;
  return Buffer.from([...Buffer.from(MARKER), channels.length, models.length, 0, length & 0xff, (length >> 8) & 0xff, (length >> 16) & 0xff, 0, ...body]);
}

const bytesLine = (list) => `    .byte ${list.map((n) => `$${(n & 0xff).toString(16).padStart(2, "0")}`).join(",")}`;

// The same six bytes that a baked object starts with, so that one routine draws both.
export function liveSource({ models }) {
  return models
    .map(({ name, room }, i) => {
      const drop = room.bottom + TILE;
      return `_solid_${symbol(name)}:\n${bytesLine([i + 1, room.left, 0, 256 - (room.left + room.right + TILE), drop, drop + 1 + room.top + TILE])}`;
    })
    .join("\n");
}

export const liveExports = ({ models }) => models.map(({ name }) => `_solid_${symbol(name)}`);

export function liveHeader({ channels, models }) {
  return [
    ...channels.map(({ name }, i) => `#define LIVE_${constant(name)} ${i}`),
    ...models.flatMap(({ name }, i) => [`#define SOLID_${constant(name)} ${i + 1}`, `extern const unsigned char solid_${symbol(name)}[];`]),
  ].join("\n");
}

export function liveSummary({ models }, bytes) {
  return [
    ...models.map(({ name, packed, room }) => `Live solid ${name}: ${packed.length} pose${packed.length > 1 ? "s" : ""}, at most ${room.sprites} sprites${room.second ? ` (${room.second} more for the second colours)` : ""}, ${room.line} on a line, ${room.left + room.right} by ${room.top + room.bottom} pixels`),
    `Live solids: ${bytes} bytes behind the tile graphics`,
  ];
}
