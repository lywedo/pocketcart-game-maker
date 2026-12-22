// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// NES tiles: 16 bytes each, 8 by 8 pixels, four colours.

export const TILE = 16;
export const ACROSS = 16;
export const GREYS = [
  [0, 0, 0],
  [96, 96, 96],
  [176, 176, 176],
  [255, 255, 255],
];

export class TileError extends Error {}

/** A picture, 16 tiles across, of every whole tile in `bytes`. */
export function sheetRows(bytes) {
  const count = Math.floor(bytes.length / TILE);
  const rows = Array.from({ length: Math.ceil(count / ACROSS) * 8 }, () => new Uint8Array(ACROSS * 8));
  for (let t = 0; t < count; t++) {
    const left = (t % ACROSS) * 8;
    const top = Math.floor(t / ACROSS) * 8;
    for (let y = 0; y < 8; y++) {
      const low = bytes[t * TILE + y];
      const high = bytes[t * TILE + 8 + y];
      for (let x = 0; x < 8; x++) rows[top + y][left + x] = ((low >> (7 - x)) & 1) | (((high >> (7 - x)) & 1) << 1);
    }
  }
  return rows;
}

export function sheetBytes({ width, height, rows }, name) {
  if (width !== ACROSS * 8 || height % 8 !== 0) throw new TileError(`${name} must be ${ACROSS * 8} pixels wide and a multiple of 8 tall; it is ${width} by ${height}`);
  const out = Buffer.alloc((height / 8) * ACROSS * TILE);
  for (let t = 0; t < out.length / TILE; t++) {
    const left = (t % ACROSS) * 8;
    const top = Math.floor(t / ACROSS) * 8;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const colour = rows[top + y][left + x];
        if (colour > 3) throw new TileError(`${name} uses palette entry ${colour}; a tile has only entries 0 to 3`);
        out[t * TILE + y] |= (colour & 1) << (7 - x);
        out[t * TILE + 8 + y] |= (colour >> 1) << (7 - x);
      }
    }
  }
  return out;
}

/** One tile from eight strings of eight characters: `.` or `0` to `3`. */
export function tileFromText(lines, name) {
  if (!Array.isArray(lines) || lines.length !== 8 || lines.some((l) => typeof l !== "string" || !/^[.0-3]{8}$/.test(l))) {
    throw new TileError(`${name} must be 8 rows of 8 characters, each one of . 0 1 2 3`);
  }
  const out = Buffer.alloc(TILE);
  lines.forEach((line, y) => {
    for (let x = 0; x < 8; x++) {
      const colour = line[x] === "." ? 0 : Number(line[x]);
      out[y] |= (colour & 1) << (7 - x);
      out[8 + y] |= (colour >> 1) << (7 - x);
    }
  });
  return out;
}

export function tileToText(bytes) {
  return sheetRows(bytes.subarray(0, TILE))
    .slice(0, 8)
    .map((row) => Array.from(row.subarray(0, 8), (c) => (c === 0 ? "." : String(c))).join(""));
}
