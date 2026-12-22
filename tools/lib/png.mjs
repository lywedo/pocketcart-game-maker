// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Reads PNG files and writes palette ones with Node's standard library only.

import { readFileSync, writeFileSync } from "node:fs";
import { crc32, deflateSync, inflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const INDEXED = 3;
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export class PngError extends Error {}

function* chunks(data) {
  let at = SIGNATURE.length;
  while (at + 8 <= data.length) {
    const length = data.readUInt32BE(at);
    yield [data.toString("latin1", at + 4, at + 8), data.subarray(at + 8, at + 8 + length)];
    at += 12 + length;
  }
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function unfilter(raw, stride, height, step = 1) {
  const rows = [];
  let prev = new Uint8Array(stride);
  let at = 0;
  for (let y = 0; y < height; y++) {
    const kind = raw[at];
    const line = Uint8Array.from(raw.subarray(at + 1, at + 1 + stride));
    at += 1 + stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= step ? line[i - step] : 0;
      const up = prev[i];
      const corner = i >= step ? prev[i - step] : 0;
      if (kind === 1) line[i] += left;
      else if (kind === 2) line[i] += up;
      else if (kind === 3) line[i] += (left + up) >> 1;
      else if (kind === 4) line[i] += paeth(left, up, corner);
      else if (kind !== 0) throw new PngError(`unknown row filter ${kind}`);
    }
    rows.push(line);
    prev = line;
  }
  return rows;
}

export function readIndexed(path) {
  const data = readFileSync(path);
  if (!data.subarray(0, SIGNATURE.length).equals(SIGNATURE)) throw new PngError(`${path} is not a PNG file`);
  let header = null;
  const packed = [];
  for (const [kind, body] of chunks(data)) {
    if (kind === "IHDR") header = body;
    else if (kind === "IDAT") packed.push(body);
  }
  if (!header || header.length < 13) throw new PngError(`${path} has no header`);
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const depth = header[8];
  if (header[9] !== INDEXED) throw new PngError(`${path} must be saved as an indexed (palette) PNG, not true colour or greyscale`);
  if (header[12]) throw new PngError(`${path} must not be interlaced`);
  const stride = (width * depth + 7) >> 3;
  let raw;
  try {
    raw = inflateSync(Buffer.concat(packed));
  } catch {
    throw new PngError(`${path} is damaged: its picture data cannot be unpacked`);
  }
  if (raw.length < height * (stride + 1)) throw new PngError(`${path} is damaged: its picture data is cut short`);
  const mask = (1 << depth) - 1;
  const rows = unfilter(raw, stride, height).map((line) => {
    const row = new Uint8Array(width);
    for (let x = 0; x < width; x++) {
      const bit = x * depth;
      row[x] = (line[bit >> 3] >> (8 - depth - (bit & 7))) & mask;
    }
    return row;
  });
  return { width, height, rows };
}

export function pngInfo(data) {
  const starts = data.length >= 33 && data.subarray(0, SIGNATURE.length).equals(SIGNATURE);
  if (!starts || data.toString("latin1", 12, 16) !== "IHDR") throw new PngError("is not a PNG file");
  return {
    width: data.readUInt32BE(16),
    height: data.readUInt32BE(20),
    depth: data[24],
    colour: data[25],
    interlaced: data[28] !== 0,
  };
}

/** Rows of 0xRRGGBB numbers from an 8-bit PNG of any colour type; transparency is ignored. */
export function readPixels(data) {
  const { width, height, depth, colour, interlaced } = pngInfo(data);
  const channels = CHANNELS[colour];
  if (!channels || depth !== 8 || interlaced) throw new PngError("must be 8 bits a channel and not interlaced");
  const packed = [];
  let palette = null;
  for (const [kind, body] of chunks(data)) {
    if (kind === "PLTE") palette = body;
    else if (kind === "IDAT") packed.push(body);
  }
  if (colour === INDEXED && !palette) throw new PngError("is damaged: it has no palette");
  const stride = width * channels;
  const size = height * (stride + 1);
  let raw;
  try {
    raw = inflateSync(Buffer.concat(packed), { maxOutputLength: size });
  } catch {
    throw new PngError("is damaged: its picture data cannot be unpacked");
  }
  if (raw.length < size) throw new PngError("is damaged: its picture data is cut short");
  const rgb = (bytes, at) => (bytes[at] << 16) | (bytes[at + 1] << 8) | bytes[at + 2];
  return unfilter(raw, stride, height, channels).map((line) =>
    Uint32Array.from({ length: width }, (_, x) => {
      if (colour === INDEXED) return rgb(palette, line[x] * 3);
      return channels >= 3 ? rgb(line, x * channels) : line[x * channels] * 0x010101;
    }),
  );
}

function chunk(kind, body) {
  const named = Buffer.concat([Buffer.from(kind, "latin1"), body]);
  const out = Buffer.alloc(named.length + 8);
  out.writeUInt32BE(body.length, 0);
  named.copy(out, 4);
  out.writeUInt32BE(crc32(named), named.length + 4);
  return out;
}

/** `rows` holds one palette index per pixel; `palette` is a list of [red, green, blue]. */
export function writeIndexed(path, rows, palette) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(rows[0].length, 0);
  header.writeUInt32BE(rows.length, 4);
  header[8] = 8;
  header[9] = INDEXED;
  const raw = Buffer.concat(rows.map((row) => Buffer.from([0, ...row])));
  writeFileSync(
    path,
    Buffer.concat([
      SIGNATURE,
      chunk("IHDR", header),
      chunk("PLTE", Buffer.from(palette.flat())),
      chunk("IDAT", deflateSync(raw, { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}
