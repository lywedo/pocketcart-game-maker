// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Writes and applies BPS and IPS patches for two files of the same length.

import { crc32 } from "node:zlib";

const BPS_MAGIC = Buffer.from("BPS1", "latin1");
const IPS_MAGIC = Buffer.from("PATCH", "latin1");
const IPS_END = Buffer.from("EOF", "latin1");
const IPS_END_OFFSET = 0x454f46;
const IPS_LIMIT = 0x1000000;
const IPS_RECORD = 0xffff;
const SOURCE_READ = 0;
const TARGET_READ = 1;
const SHORT_MATCH = 4;

export class PatchError extends Error {}

function number(value) {
  const out = [];
  let left = value;
  for (;;) {
    const low = left & 0x7f;
    left = Math.floor(left / 128);
    if (left === 0) {
      out.push(0x80 | low);
      return out;
    }
    out.push(low);
    left--;
  }
}

/** Runs of bytes that differ, with matches shorter than SHORT_MATCH folded in so the patch stays small. */
function differences(source, target) {
  const runs = [];
  let at = 0;
  while (at < target.length) {
    if (source[at] === target[at]) {
      at++;
      continue;
    }
    let end = at + 1;
    let same = 0;
    while (end < target.length && same < SHORT_MATCH) {
      same = source[end] === target[end] ? same + 1 : 0;
      end++;
    }
    end -= same;
    runs.push([at, end]);
    at = end;
  }
  return runs;
}

function sameLength(source, target) {
  if (source.length !== target.length) throw new PatchError(`the two files differ in length (${source.length} and ${target.length} bytes); this tool does not grow or shrink a ROM`);
}

export function makeBps(source, target) {
  sameLength(source, target);
  const body = [...BPS_MAGIC, ...number(source.length), ...number(target.length), ...number(0)];
  const action = (kind, length) => body.push(...number(((length - 1) << 2) | kind));
  let at = 0;
  for (const [from, to] of differences(source, target)) {
    if (from > at) action(SOURCE_READ, from - at);
    action(TARGET_READ, to - from);
    for (let i = from; i < to; i++) body.push(target[i]);
    at = to;
  }
  if (at < target.length) action(SOURCE_READ, target.length - at);
  const out = Buffer.alloc(body.length + 12);
  Buffer.from(body).copy(out);
  out.writeUInt32LE(crc32(source), body.length);
  out.writeUInt32LE(crc32(target), body.length + 4);
  out.writeUInt32LE(crc32(out.subarray(0, body.length + 8)), body.length + 8);
  return out;
}

export function applyBps(source, patch) {
  if (patch.length < 16 || !patch.subarray(0, 4).equals(BPS_MAGIC)) throw new PatchError("not a BPS patch");
  if (crc32(patch.subarray(0, patch.length - 4)) !== patch.readUInt32LE(patch.length - 4)) throw new PatchError("the BPS patch is damaged");
  if (crc32(source) !== patch.readUInt32LE(patch.length - 12)) throw new PatchError("the BPS patch was made for a different file");
  let at = 4;
  const read = () => {
    let value = 0;
    let shift = 1;
    for (;;) {
      const b = patch[at++];
      value += (b & 0x7f) * shift;
      if (b & 0x80) return value;
      shift *= 128;
      value += shift;
    }
  };
  const sourceSize = read();
  const target = Buffer.alloc(read());
  const notes = read();
  at += notes;
  if (sourceSize !== source.length) throw new PatchError("the BPS patch was made for a file of another length");
  let out = 0;
  let sourceAt = 0;
  let targetAt = 0;
  const signed = () => {
    const v = read();
    return v & 1 ? -(v >> 1) : v >> 1;
  };
  while (at < patch.length - 12) {
    const word = read();
    let length = Math.floor(word / 4) + 1;
    const kind = word & 3;
    if (kind === SOURCE_READ) {
      source.copy(target, out, out, out + length);
      out += length;
    } else if (kind === TARGET_READ) {
      patch.copy(target, out, at, at + length);
      at += length;
      out += length;
    } else if (kind === 2) {
      sourceAt += signed();
      source.copy(target, out, sourceAt, sourceAt + length);
      sourceAt += length;
      out += length;
    } else {
      targetAt += signed();
      while (length--) target[out++] = target[targetAt++];
    }
  }
  if (crc32(target) !== patch.readUInt32LE(patch.length - 8)) throw new PatchError("the BPS patch did not produce the file it promises");
  return target;
}

export function makeIps(source, target) {
  sameLength(source, target);
  if (target.length > IPS_LIMIT) throw new PatchError("the file is too large for an IPS patch");
  const parts = [IPS_MAGIC];
  for (const [from, to] of differences(source, target)) {
    let at = from;
    while (at < to) {
      // A record that started at the offset spelling "EOF" would read as the end of the patch.
      const start = at === IPS_END_OFFSET ? at - 1 : at;
      const length = Math.min(IPS_RECORD, to - start);
      const head = Buffer.alloc(5);
      head.writeUIntBE(start, 0, 3);
      head.writeUInt16BE(length, 3);
      parts.push(head, target.subarray(start, start + length));
      at = start + length;
    }
  }
  parts.push(IPS_END);
  return Buffer.concat(parts);
}

export function applyIps(source, patch) {
  if (!patch.subarray(0, 5).equals(IPS_MAGIC)) throw new PatchError("not an IPS patch");
  const target = Buffer.from(source);
  let at = 5;
  for (;;) {
    if (at + 3 > patch.length) throw new PatchError("the IPS patch is cut short");
    const offset = patch.readUIntBE(at, 3);
    at += 3;
    if (offset === IPS_END_OFFSET) return target;
    let length = patch.readUInt16BE(at);
    at += 2;
    if (length === 0) {
      length = patch.readUInt16BE(at);
      target.fill(patch[at + 2], offset, offset + length);
      at += 3;
    } else {
      patch.copy(target, offset, at, at + length);
      at += length;
    }
  }
}
