// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.
// Slices for stacked objects. docs/SPRITE-STACKING.md in pocketcart-game-maker describes every shape.

export class StackError extends Error {}

const RUB_OUT = ".";
const KEEP = "_";
const LARGEST = 128;

function inkCode(ink) {
  if (typeof ink !== "string" || !/^[!-~]$/.test(ink)) throw new StackError(`an ink is one character, not ${JSON.stringify(ink)}`);
  return ink === RUB_OUT ? 0 : ink.charCodeAt(0);
}

function textRows(text) {
  const rows = Array.isArray(text) ? text : text.split("\n").map((row) => row.trim()).filter(Boolean);
  if (rows.length === 0) throw new StackError("a text grid needs at least one row");
  const uneven = rows.find((row) => row.length !== rows[0].length);
  if (uneven !== undefined) throw new StackError(`the rows of a text grid must be equally long: "${rows[0]}" and "${uneven}" are not`);
  return rows;
}

const firstCell = (room, size, move) => Math.floor((room - size) / 2 + move);

class Solid {
  constructor(wide, deep, high) {
    for (const size of [wide, deep, high]) {
      if (!Number.isInteger(size) || size < 1 || size > LARGEST) {
        throw new StackError(`a solid is 1 to ${LARGEST} cells each way, not ${wide} by ${deep} by ${high}`);
      }
    }
    Object.assign(this, { wide, deep, high, cells: new Uint8Array(wide * deep * high) });
  }

  holds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.wide && y < this.deep && z < this.high;
  }

  get(x, y, z) {
    return this.holds(x, y, z) ? this.cells[(z * this.deep + y) * this.wide + x] : 0;
  }

  set(x, y, z, code) {
    if (this.holds(x, y, z)) this.cells[(z * this.deep + y) * this.wide + x] = code;
  }

  fill(z, high, ink, { x: moveX = 0, y: moveY = 0 } = {}, inside) {
    const code = inkCode(ink);
    for (let up = 0; up < high; up++) {
      for (let y = 0; y < this.deep; y++) {
        for (let x = 0; x < this.wide; x++) {
          const fromMiddle = [x + 0.5 - this.wide / 2 - moveX, y + 0.5 - this.deep / 2 - moveY];
          if (inside(...fromMiddle, up)) this.set(x, y, z + up, code);
        }
      }
    }
    return this;
  }

  box(z, high, wide, deep, ink, at) {
    return this.taper(z, high, [wide, deep], [wide, deep], ink, at);
  }

  ellipse(z, high, wide, deep, ink, at) {
    return this.taper(z, high, [wide, deep], [wide, deep], ink, { ...at, round: true });
  }

  lathe(z, widths, ink, at) {
    return this.fill(z, widths.length, ink, at, (x, y, up) => 4 * (x * x + y * y) <= widths[up] ** 2);
  }

  taper(z, high, from, to, ink, at = {}) {
    return this.fill(z, high, ink, at, (x, y, up) => {
      const t = high > 1 ? up / (high - 1) : 0;
      const wide = (from[0] + (to[0] - from[0]) * t) / 2;
      const deep = (from[1] + (to[1] - from[1]) * t) / 2;
      if (wide <= 0 || deep <= 0) return false;
      return at.round ? (x / wide) ** 2 + (y / deep) ** 2 <= 1 : x >= -wide && x < wide && y >= -deep && y < deep;
    });
  }

  extrude(z, high, text, { x: moveX = 0, y: moveY = 0 } = {}) {
    const rows = textRows(text);
    const left = firstCell(this.wide, rows[0].length, moveX);
    const back = firstCell(this.deep, rows.length, moveY);
    for (let up = 0; up < high; up++) {
      rows.forEach((row, y) => [...row].forEach((ink, x) => ink !== KEEP && this.set(left + x, back + y, z + up, inkCode(ink))));
    }
    return this;
  }

  slices(z, list, at) {
    list.forEach((text, up) => this.extrude(z + up, 1, text, at));
    return this;
  }

  front(z, text, thick = 1, { x: moveX = 0, y: face = this.deep / 2 } = {}) {
    const rows = textRows(text);
    const left = firstCell(this.wide, rows[0].length, moveX);
    const near = Math.ceil(this.deep / 2 + face) - 1;
    rows.forEach((row, down) => {
      [...row].forEach((ink, x) => {
        if (ink === KEEP) return;
        for (let y = 0; y < thick; y++) this.set(left + x, near - y, z + rows.length - 1 - down, inkCode(ink));
      });
    });
    return this;
  }

  hollow(z, high, wall = 1) {
    const reach = Array.from({ length: 2 * wall + 1 }, (_, i) => i - wall);
    for (let up = z; up < z + high; up++) {
      const inner = [];
      for (let y = 0; y < this.deep; y++) {
        for (let x = 0; x < this.wide; x++) {
          if (reach.every((by) => reach.every((bx) => this.get(x + bx, y + by, up)))) inner.push([x, y]);
        }
      }
      for (const [x, y] of inner) this.set(x, y, up, 0);
    }
    return this;
  }

  mirror() {
    for (let z = 0; z < this.high; z++) {
      for (let y = 0; y < this.deep; y++) {
        for (let x = 0; x < this.wide >> 1; x++) this.set(this.wide - 1 - x, y, z, this.get(x, y, z));
      }
    }
    return this;
  }

  around() {
    const last = this.wide - 1;
    if (this.wide !== this.deep) throw new StackError(`around() needs a solid as deep as it is wide, not ${this.wide} by ${this.deep}`);
    for (let z = 0; z < this.high; z++) {
      for (let y = this.deep >> 1; y < this.deep; y++) {
        for (let x = last - y; x < y; x++) {
          const code = this.get(x, y, z);
          this.set(last - y, x, z, code);
          this.set(last - x, last - y, z, code);
          this.set(y, last - x, z, code);
        }
      }
    }
    return this;
  }

  repaint(z, high, from, to) {
    const [old, code] = [inkCode(from), inkCode(to)];
    const slice = this.wide * this.deep;
    const end = Math.min((z + high) * slice, this.cells.length);
    for (let i = z * slice; i < end; i++) if (this.cells[i] === old) this.cells[i] = code;
    return this;
  }
}

export const solid = (wide, deep, high) => new Solid(wide, deep, high);
