// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Reads the live solids behind a ROM's tile graphics, as the templates' tools/solid-pack.mjs writes them.

import { RomError } from "./ines.mjs";

export const SOLIDS_MARKER = "PCART-SOLID-1";
const LINK_MARKER = "PCART-LINK-1";
const LINK_MAPPERS = [0, 4];
const HEADER_BYTES = 20;
const LENGTH_AT = 16;
const LIMITS = { channels: 32, inks: 14, side: 128, cells: 12_000_000 };
const REPEAT_SLICE = 15;
const LONG_RUN = 15;
const BANK_BYTES = 1024;
const TILE_BYTES = 16;
const BANK_TILES = [64, 128];
const PART_OF_BACKGROUND = 0x11;

function damaged(why) {
  throw new RomError(`the live solids behind the tile graphics are damaged: ${why}`);
}

/** The runs of a packed pose, as [ink, length] pairs; the ink 15 stands for the slice before it. */
function* runsOf(packed) {
  for (let at = 0; at < packed.length; at++) {
    const [ink, short] = [packed[at] % 16, packed[at] >> 4];
    if (short < LONG_RUN) {
      yield [ink, short + 1];
    } else {
      if (++at === packed.length) damaged("a run has no length");
      yield [ink, packed[at] + LONG_RUN + 1];
    }
  }
}

export function unpackCells(packed, slice, count) {
  const cells = [];
  for (const [ink, length] of runsOf(packed)) {
    if (cells.length + length * (ink === REPEAT_SLICE ? slice : 1) > count) damaged("a pose is larger than it says");
    if (ink !== REPEAT_SLICE) {
      for (let i = 0; i < length; i++) cells.push(ink);
      continue;
    }
    if (cells.length === 0 || cells.length % slice) damaged("a repeated slice is out of place");
    const last = cells.slice(-slice);
    for (let i = 0; i < length; i++) for (const cell of last) cells.push(cell);
  }
  if (cells.length < count) damaged("a pose is smaller than it says");
  return Uint8Array.from(cells);
}

function readChannel(next, chrBytes) {
  const [type, first, columns, rows, standX, standY, count] = next(7);
  const banks = [...next(count)];
  const part = type === PART_OF_BACKGROUND;
  const kind = part ? 1 : type;
  const tiles = columns * rows;
  if (kind > 1 || !tiles || !count) damaged("a channel is empty or of an unknown kind");
  const end = (kind === 0 ? first % BANK_TILES[0] : first) + tiles;
  if (end > BANK_TILES[kind]) damaged("a channel is larger than its bank");
  if (banks.some((bank) => bank * BANK_BYTES + end * TILE_BYTES > chrBytes)) damaged("a channel writes outside the tile graphics");
  if (kind === 1 && banks.some((bank) => bank % 2)) damaged("a background channel starts at an odd bank");
  return { kind, part, first, columns, rows, standX, standY, banks };
}

function readPose(next, inks, budget) {
  const [wide, deep, high, low, up] = next(5);
  if (Math.min(wide, deep, high) < 1 || Math.max(wide, deep, high) > LIMITS.side) damaged(`a side is not 1 to ${LIMITS.side} cells`);
  budget.cells -= wide * deep * high;
  if (budget.cells < 0) damaged("there are too many cells in all");
  const cells = unpackCells(next(low + 256 * up), wide * deep, wide * deep * high);
  if (cells.some((ink) => ink > inks)) damaged("a cell has no ink");
  return { wide, deep, high, cells };
}

function readModel(next, budget) {
  const [flags, light, tiltLow, tiltUp, riseLow, riseUp, pivot, left, drop, inkCount] = next(10);
  const [tilt, rise] = [tiltLow / 256 + tiltUp, riseLow / 256 + riseUp];
  if (tilt < 0.1 || tilt > 1 || rise === 0 || rise > 4) damaged("a model cannot be seen at its tilt and rise");
  if (inkCount === 0 || inkCount > LIMITS.inks) damaged("a model has too many inks or none");
  const tones = [...next(inkCount)];
  const [poseCount] = next(1);
  if (poseCount === 0) damaged("a model has no pose");
  const poses = Array.from({ length: poseCount }, () => readPose(next, inkCount, budget));
  return { flags, light, tilt, rise, pivot, left, drop, tones, poses };
}

/** `section` must be the whole of what follows the tile graphics, `chrBytes` long. */
export function readSolids(section, chrBytes) {
  if (section.length < HEADER_BYTES) damaged("they end too early");
  const bytes = Buffer.from(section);
  if (bytes.toString("latin1", 0, SOLIDS_MARKER.length) !== SOLIDS_MARKER) damaged("they do not start with their marker");
  const [channelCount, modelCount, zero] = bytes.subarray(SOLIDS_MARKER.length, LENGTH_AT);
  const length = bytes.readUIntLE(LENGTH_AT, 3);
  if (zero || bytes[HEADER_BYTES - 1]) damaged("a reserved byte is not zero");
  if (length !== bytes.length) damaged(`they say ${length} bytes, the file has ${bytes.length}`);
  if (channelCount === 0 || channelCount > LIMITS.channels || modelCount === 0) damaged("there are no channels or models, or too many");

  let at = HEADER_BYTES;
  const next = (count) => {
    if (at + count > bytes.length) damaged("they end too early");
    at += count;
    return bytes.subarray(at - count, at);
  };
  const budget = { cells: LIMITS.cells };
  const channels = Array.from({ length: channelCount }, () => readChannel(next, chrBytes));
  const models = Array.from({ length: modelCount }, () => readModel(next, budget));
  if (at !== bytes.length) damaged("bytes are left over");
  return { channels, models };
}

/** Throws RomError unless the file ends with its tile graphics, or with live solids that PocketCart can read. */
export function checkTail(bytes, rom) {
  if (rom.extra === 0) return;
  const section = Buffer.from(bytes.subarray(rom.chrStart + rom.chrSize));
  if (section.toString("latin1", 0, SOLIDS_MARKER.length) !== SOLIDS_MARKER) {
    throw new RomError(`${rom.extra} bytes follow the ROM data, and they are not live solids`);
  }
  if (!LINK_MAPPERS.includes(rom.mapper) || rom.chrSize === 0 || !Buffer.from(bytes).includes(LINK_MARKER)) {
    damaged("PocketCart reads them only for mapper 0 or 4 with tile graphics and the PocketCart Link marker");
  }
  readSolids(section, rom.chrSize);
}
