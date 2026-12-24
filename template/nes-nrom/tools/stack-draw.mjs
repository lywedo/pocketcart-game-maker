// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Draws a stack of slices as a flat picture, seen from in front and above, lit from one side.

import { StackError } from "./stack-shapes.mjs";

export const FULL_TURN = 64;
const QUARTER = FULL_TURN / 4;
// Written out, so that every machine turns a slice by the same numbers and every build gives the same bytes.
const SINES = [
  0, 0.0980171403295606, 0.195090322016128, 0.290284677254462, 0.38268343236509, 0.471396736825998, 0.555570233019602,
  0.634393284163645, 0.707106781186548, 0.773010453362737, 0.831469612302545, 0.881921264348355, 0.923879532511287,
  0.956940335732209, 0.98078528040323, 0.995184726672197, 1,
];
const RAYS = 3;
const LIGHTS = { left: [-0.55, 0.36, 0.75], right: [0.55, 0.36, 0.75], front: [0, 0.6, 0.8] };
const BRIGHT_FROM = 0.68;
const MIDDLE_FROM = 0.08;
const TOP_IS_LIGHTER = 0.12;
const SEAM = 3;
const ROUNDING = 3;
const LEAN_UNIT = 128;
const DARK = 0;
const MIDDLE = 1;
const BRIGHT = 2;

export const isTone = (tone) => Number.isInteger(tone) && tone >= 0 && tone <= 3;

function sine(turn) {
  const at = ((turn % FULL_TURN) + FULL_TURN) % FULL_TURN;
  const part = at % QUARTER;
  const size = Math.floor(at / QUARTER) % 2 ? SINES[QUARTER - part] : SINES[part];
  return at < FULL_TURN / 2 ? size : -size;
}

function march(solid, from, step) {
  const size = [solid.wide, solid.deep, solid.high];
  let enter = 0;
  let leave = Infinity;
  let face = null;
  for (let axis = 0; axis < 3; axis++) {
    if (step[axis] === 0) {
      if (from[axis] < 0 || from[axis] >= size[axis]) return null;
      continue;
    }
    const a = -from[axis] / step[axis];
    const b = (size[axis] - from[axis]) / step[axis];
    if (Math.min(a, b) > enter) {
      enter = Math.min(a, b);
      face = axis;
    }
    leave = Math.min(leave, Math.max(a, b));
  }
  if (enter >= leave) return null;
  const cell = size.map((most, axis) => Math.min(most - 1, Math.max(0, Math.floor(from[axis] + step[axis] * enter))));
  const next = step.map((d, axis) => (d === 0 ? Infinity : (cell[axis] + (d > 0 ? 1 : 0) - from[axis]) / d));
  for (let at = enter; ; ) {
    const ink = solid.cells[(cell[2] * solid.deep + cell[1]) * solid.wide + cell[0]];
    if (ink) return { ink, cell, face, at };
    face = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    at = next[face];
    cell[face] += step[face] > 0 ? 1 : -1;
    if (cell[face] < 0 || cell[face] >= size[face]) return null;
    next[face] += 1 / Math.abs(step[face]);
  }
}

function roundNormal(solid, [x, y, z]) {
  const sum = [0, 0, 0];
  for (let dz = -ROUNDING; dz <= ROUNDING; dz++) {
    for (let dy = -ROUNDING; dy <= ROUNDING; dy++) {
      for (let dx = -ROUNDING; dx <= ROUNDING; dx++) {
        if ((dx || dy || dz) && !solid.get(x + dx, y + dy, z + dz)) {
          const near = 1 / (dx * dx + dy * dy + dz * dz);
          sum[0] += dx * near;
          sum[1] += dy * near;
          sum[2] += dz * near;
        }
      }
    }
  }
  const length = Math.sqrt(sum[0] ** 2 + sum[1] ** 2 + sum[2] ** 2);
  return length < 0.01 ? null : sum.map((part) => part / length);
}

function toneOf(solid, look, hit, spot, step, light) {
  const { tones, round } = look.inks.get(hit.ink);
  if (tones[DARK] === tones[BRIGHT] && tones[DARK] === tones[MIDDLE]) return MIDDLE;
  const flat = [0, 0, 0];
  flat[hit.face ?? 2] = -Math.sign(step[hit.face ?? 2]);
  const normal = (round && roundNormal(solid, hit.cell)) || flat;
  const facing = normal[0] * light[0] + normal[1] * light[1] + normal[2] * light[2];
  const lit = facing + (round ? TOP_IS_LIGHTER * (spot[2] / solid.high - 0.5) : 0);
  const tone = lit > BRIGHT_FROM ? BRIGHT : lit > MIDDLE_FROM ? MIDDLE : DARK;
  if (tone === DARK || !look.shadows) return tone;
  const off = round ? 1.8 : 0.6;
  return march(solid, spot.map((at, axis) => at + normal[axis] * off), light) ? tone - 1 : tone;
}

/** `turn` is in 64ths, clockwise from above. The result's `left` and `top` count from the ground point, or the hook. */
export function drawSolid(solid, look, { turn = 0, lean = 0 } = {}) {
  if (!Number.isInteger(turn)) throw new StackError(`a turn is a whole number of 64ths, not ${turn}`);
  const [sin, cos] = [sine(turn), sine(turn + QUARTER)];
  const { tilt, rise } = look;
  const shift = (lean * rise) / LEAN_UNIT;
  const pivot = look.hang ? solid.high : 0;
  const reach = Math.sqrt(solid.wide ** 2 + solid.deep ** 2) / 2;
  const half = Math.ceil(reach + Math.abs(shift) * solid.high) + 2;
  const above = Math.ceil(reach * tilt + solid.high * rise) + 2;
  const below = Math.ceil(reach * tilt) + 2;
  const [wide, high] = [2 * half, above + below];

  const along = -rise / tilt;
  const slope = Math.sqrt(1 + along * along);
  const step = [cos * shift + sin * along, -sin * shift + cos * along, -1];
  const sun = LIGHTS[look.light];
  const light = [cos * sun[0] + sin * sun[1], -sin * sun[0] + cos * sun[1], sun[2]];

  const ink = new Uint8Array(wide * high);
  const tone = new Uint8Array(wide * high);
  const near = new Float64Array(wide * high);
  for (let py = 0; py < high; py++) {
    for (let px = 0; px < wide; px++) {
      const votes = new Map();
      let hits = 0;
      for (let ray = 0; ray < RAYS * RAYS; ray++) {
        const sx = px - half + ((ray % RAYS) + 0.5) / RAYS - shift * (solid.high - pivot);
        const sy = (py - above + (Math.floor(ray / RAYS) + 0.5) / RAYS + solid.high * rise) / tilt;
        const from = [solid.wide / 2 + cos * sx + sin * sy, solid.deep / 2 - sin * sx + cos * sy, solid.high];
        const hit = march(solid, from, step);
        if (!hit) continue;
        const spot = from.map((at, axis) => at + step[axis] * hit.at);
        const shade = toneOf(solid, look, hit, spot, step, light);
        const key = hit.ink * 4 + shade;
        const vote = votes.get(key) ?? { count: 0, near: 0 };
        vote.count++;
        vote.near += (spot[2] - (sy + along * hit.at) * along) / slope;
        votes.set(key, vote);
        hits++;
      }
      if (hits * 2 < RAYS * RAYS) continue;
      const [key, vote] = [...votes].reduce((best, one) => (one[1].count > best[1].count ? one : best));
      const at = py * wide + px;
      ink[at] = key >> 2;
      tone[at] = key & 3;
      near[at] = vote.near / vote.count;
    }
  }

  const rows = Array.from({ length: high }, () => new Uint8Array(wide));
  const around = (at) => [at - 1, at + 1, at - wide, at + wide];
  for (let py = 1; py < high - 1; py++) {
    for (let px = 1; px < wide - 1; px++) {
      const at = py * wide + px;
      if (ink[at]) {
        const behind = look.seams && around(at).some((other) => ink[other] && near[other] > near[at] + SEAM);
        rows[py][px] = look.inks.get(ink[at]).tones[Math.max(DARK, tone[at] - (behind ? 1 : 0))];
      } else if (look.outline && around(at).some((other) => ink[other])) {
        rows[py][px] = look.outline;
      }
    }
  }
  return trimmed(rows, -half, Math.round(pivot * rise) - above);
}

function trimmed(rows, left, top) {
  const used = rows.map((row, y) => (row.some(Boolean) ? y : -1)).filter((y) => y >= 0);
  if (used.length === 0) return { left: 0, top: 0, wide: 0, high: 0, rows: [] };
  const [y0, y1] = [used[0], used.at(-1) + 1];
  const columns = rows[0].length;
  let x0 = columns;
  let x1 = 0;
  for (const row of rows) {
    for (let x = 0; x < columns; x++) {
      if (!row[x]) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x + 1);
    }
  }
  return { left: left + x0, top: top + y0, wide: x1 - x0, high: y1 - y0, rows: rows.slice(y0, y1).map((row) => row.slice(x0, x1)) };
}
