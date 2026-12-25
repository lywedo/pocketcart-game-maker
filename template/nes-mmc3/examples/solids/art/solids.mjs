// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.

import { solid } from "../../../tools/stack-shapes.mjs";

const bothHalves = (rows) => rows.map((row) => row + [...row].reverse().join(""));

const WHEEL = ["..kkkk..", ".kwwwwk.", "kwwkkwwk", "kwkwwkwk", "kwkwwkwk", "kwwkkwwk", ".kwwwwk.", "..kkkk.."];
const SIGN = bothHalves(["wwwwwwwww", "wwwwwwwkw", "wkkkkkkkk", "wwbbbbbbb", "wwwbbbbbb", "wwwwbbbbb", "wwwwwkkkk"]);
export const cart = solid(30, 22, 32)
  .front(0, WHEEL, 2, { x: -6, y: 8 })
  .front(0, WHEEL, 2, { x: 6, y: 8 })
  .front(0, WHEEL, 2, { x: -6, y: -6 })
  .front(0, WHEEL, 2, { x: 6, y: -6 })
  .box(4, 2, 20, 12, "k")
  .box(6, 8, 22, 13, "b")
  .front(7, SIGN, 1, { y: 7.5 })
  .box(14, 2, 24, 16, "w")
  .box(16, 9, 2, 2, "k", { x: 9, y: 5 })
  .box(16, 9, 2, 2, "k", { x: -9, y: 5 })
  .box(16, 9, 20, 2, "b", { y: -5 })
  .box(16, 4, 6, 6, "k", { x: -4, y: 2 })
  .box(20, 1, 4, 4, "w", { x: -4, y: 2 })
  .box(25, 2, 26, 20, "w")
  .taper(27, 5, [24, 18], [14, 8], "r");

const FACE = bothHalves(["kkkkkk", "kwwwkk", "kwwwkk", "kwwwkk", "kkkkkk", "kkkwww", "kkkkkk"]);
const walker = (step) =>
  solid(20, 20, 27)
    .box(step > 0 ? 2 : 0, 5, 5, 6, "k", { x: -4, y: 2 * step })
    .box(step < 0 ? 2 : 0, 5, 5, 6, "k", { x: 4, y: -2 * step })
    .box(5, 7, 10, 8, "b")
    .box(7, 3, 4, 1, "w", { y: 4.5 })
    .box(6, 6, 18, 4, "k")
    .box(12, 11, 16, 14, "b")
    .front(14, FACE, 1, { y: 8 })
    .box(23, 2, 2, 2, "k")
    .box(25, 2, 4, 4, "w");
export const robot = [walker(0), walker(1), walker(-1)];

const LID = ["kkkkkkkkkkkkkk", "kbbbbbbbbbbbbk", "kbkbbbbbbbbkbk", "kbbkbbbbbbkbbk", "kbbbkbbbbkbbbk", "kbbbbkbbkbbbbk", "kbbbbbkkbbbbbk"];
export const crate = solid(14, 14, 14).box(0, 14, 14, 14, "b").front(0, [...LID, ...LID.toReversed()], 7).around().slices(13, [[...LID, ...LID.toReversed()]]).slices(0, [[...LID, ...LID.toReversed()]]);

export const beast = solid(44, 44, 46)
  .ellipse(4, 26, 32, 24, "b", { y: -4 })
  .ellipse(8, 20, 40, 10, "k", { y: -9 })
  .ellipse(0, 5, 24, 26, "b", { y: 5 })
  .box(5, 2, 18, 18, "k", { y: 7 })
  .box(5, 4, 3, 3, "w", { x: -9, y: 16 })
  .box(5, 4, 3, 3, "w", { x: 9, y: 16 })
  .ellipse(11, 10, 24, 26, "b", { y: 6 })
  .box(8, 3, 3, 2, "w", { x: -5, y: 18 })
  .box(8, 3, 3, 2, "w", { y: 18 })
  .box(8, 3, 3, 2, "w", { x: 5, y: 18 })
  .box(18, 2, 3, 2, "k", { x: -4, y: 18 })
  .box(18, 2, 3, 2, "k", { x: 4, y: 18 })
  .ellipse(21, 7, 10, 8, "w", { x: -9, y: 7 })
  .ellipse(21, 7, 10, 8, "w", { x: 9, y: 7 })
  .box(22, 4, 3, 2, "k", { x: -8, y: 11 })
  .box(22, 4, 3, 2, "k", { x: 8, y: 11 })
  .ellipse(28, 3, 12, 9, "k", { x: -9, y: 6 })
  .ellipse(28, 3, 12, 9, "k", { x: 9, y: 6 })
  .taper(28, 16, [9, 9], [2, 2], "w", { x: -12, y: -4, round: true })
  .taper(28, 16, [9, 9], [2, 2], "w", { x: 12, y: -4, round: true });

const INKS = { b: [1, 2, 2], w: [2, 3, 3], k: 1, r: [1, 2, 2] };
export const LOOKS = {
  cart: { inks: INKS, round: "r", colours: [0x06, 0x16, 0x37] },
  robot: { inks: INKS, tilt: 0.4, colours: [0x0c, 0x21, 0x30] },
  crate: { inks: { b: [1, 2, 3], k: [1, 1, 2] }, colours: [0x07, 0x17, 0x27] },
  beast: { inks: { b: [1, 2, 3], w: [2, 3, 3], k: 1 }, round: "bw", tilt: 0.4, colours: [0x0b, 0x1a, 0x39] },
};
