// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.

// Read by pc_far_screen(). $01-$7F: that many plain bytes follow. $80+k-1, count, k bytes: those k bytes
// repeated until count bytes are out, where count 0 means 256. $00 ends the screen.

const PATTERNS = [1, 2, 3, 4, 6, 8, 16, 32];
const LONGEST_PLAIN = 127;
const LONGEST_REPEAT = 256;

export function packScreen(bytes) {
  const out = [];
  let plain = [];
  const flush = () => {
    for (let at = 0; at < plain.length; at += LONGEST_PLAIN) {
      const part = plain.slice(at, at + LONGEST_PLAIN);
      out.push(part.length, ...part);
    }
    plain = [];
  };
  let at = 0;
  while (at < bytes.length) {
    let best = { gain: 1 };
    for (const width of PATTERNS.filter((k) => at + k <= bytes.length)) {
      let count = width;
      while (at + count < bytes.length && count < LONGEST_REPEAT && bytes[at + count] === bytes[at + (count % width)]) count++;
      const gain = count - width - 2;
      if (gain > best.gain) best = { gain, width, count };
    }
    if (best.count) {
      flush();
      out.push(0x7f + best.width, best.count & 0xff, ...bytes.slice(at, at + best.width));
      at += best.count;
    } else {
      plain.push(bytes[at++]);
    }
  }
  flush();
  out.push(0);
  return out;
}
