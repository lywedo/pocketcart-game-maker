// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.

// Read by pc_far_screen(). $01-$7F: that many plain bytes follow. $80+k-1, count, k bytes: those k bytes
// repeated until count bytes are out, where k is 1 to 32 and count 0 means 256. $A0+n-1, one byte: n bytes
// counting up from that byte. $00 ends the screen.

const REPEAT = 0x80;
const COUNT_UP = 0xa0;
const LONGEST_PLAIN = 127;
const LONGEST_REPEAT = 256;
const LONGEST_COUNT_UP = 96;
const WIDEST_PATTERN = 32;

export function packScreen(bytes) {
  const end = bytes.length;
  const cost = new Array(end + 1).fill(Infinity);
  const token = new Array(end);
  cost[end] = 1;
  for (let at = end - 1; at >= 0; at--) {
    const left = end - at;
    const offer = (count, head, width) => {
      const size = cost[at + count] + head.length + width;
      if (size < cost[at]) {
        cost[at] = size;
        token[at] = { count, head, width };
      }
    };
    for (let n = 1; n <= Math.min(left, LONGEST_PLAIN); n++) offer(n, [n], n);
    for (let n = 1; n <= Math.min(left, LONGEST_COUNT_UP); n++) {
      if (bytes[at + n - 1] !== ((bytes[at] + n - 1) & 0xff)) break;
      offer(n, [COUNT_UP + n - 1], 1);
    }
    for (let width = 1; width <= Math.min(left, WIDEST_PATTERN); width++) {
      for (let n = width; n <= Math.min(left, LONGEST_REPEAT); n++) {
        if (bytes[at + n - 1] !== bytes[at + ((n - 1) % width)]) break;
        offer(n, [REPEAT + width - 1, n & 0xff], width);
      }
    }
  }
  const out = [];
  for (let at = 0; at < end; at += token[at].count) {
    out.push(...token[at].head, ...bytes.slice(at, at + token[at].width));
  }
  out.push(0);
  return out;
}
