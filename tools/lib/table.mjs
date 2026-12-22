// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Text tables: which byte a game uses for which character. One "41=A" line per byte.

import { existsSync, readFileSync } from "node:fs";

export class TableError extends Error {}

const ASCII = new Map(Array.from({ length: 95 }, (_, i) => [i + 32, String.fromCharCode(i + 32)]));

function parse(text, name) {
  const table = new Map();
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.startsWith("#")) return;
    const m = /^([0-9A-Fa-f]{2})=(.+)$/.exec(line);
    if (!m) throw new TableError(`${name}, line ${i + 1}: expected a line such as 41=A`);
    table.set(parseInt(m[1], 16), m[2]);
  });
  if (table.size === 0) throw new TableError(`${name} holds no entries`);
  return table;
}

/** `path` is a .tbl file; without one the table is plain ASCII. */
export function loadTable(path) {
  if (path && !existsSync(path)) throw new TableError(`${path} is missing`);
  const byByte = path ? parse(readFileSync(path, "utf8"), path) : ASCII;
  const byText = [...byByte].map(([byte, text]) => [text, byte]).sort((a, b) => b[0].length - a[0].length);
  return {
    encode(text) {
      const out = [];
      let at = 0;
      while (at < text.length) {
        const hit = byText.find(([piece]) => text.startsWith(piece, at));
        if (!hit) throw new TableError(`the table has no byte for "${text[at]}" in "${text}"`);
        out.push(hit[1]);
        at += hit[0].length;
      }
      return Buffer.from(out);
    },
    decode(bytes) {
      return Array.from(bytes, (b) => byByte.get(b) ?? `<${b.toString(16).toUpperCase().padStart(2, "0")}>`).join("");
    },
    knows: (byte) => byByte.has(byte),
  };
}
