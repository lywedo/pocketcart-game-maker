// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.

import { solid } from "../../../tools/stack-shapes.mjs";
import { TOWERS } from "./town.mjs";

const lantern = solid(18, 18, 28)
  .box(0, 3, 2, 2, "r")
  .box(3, 2, 10, 10, "k")
  .front(5, [
    "kkkkkkkkkkkk",
    "kppppkkppppk",
    "kppppkkppppk",
    "kppppkkppppk",
    "kppppkkppppk",
    "kppppkkppppk",
    "kkkkkkkkkkkk",
    "kppppkkppppk",
    "kppppkkppppk",
    "kppppkkppppk",
    "kppppkkppppk",
    "kppppkkppppk",
    "kkkkkkkkkkkk",
  ], 6, { y: 6 })
  .around()
  .taper(18, 5, [16, 16], [6, 6], "r")
  .box(23, 2, 4, 4, "k")
  .box(25, 3, 2, 2, "k");

const post = solid(8, 8, 50)
  .box(0, 3, 8, 8, "w")
  .box(3, 33, 4, 4, "w")
  .box(36, 2, 8, 8, "k")
  .box(38, 6, 6, 6, "g")
  .taper(44, 3, [8, 8], [4, 4], "k")
  .box(47, 3, 2, 2, "k");

const crate = solid(14, 14, 13)
  .front(0, [
    "kkkkkkkkkkkkkk",
    "kkkkkkkkkkkkkk",
    "kkwwwwwwwkkkkk",
    "kkwwwwwwkkkwkk",
    "kkwwwwwkkkwwkk",
    "kkwwwwkkkwwwkk",
    "kkwwwkkkwwwwkk",
    "kkwwkkkwwwwwkk",
    "kkwkkkwwwwwwkk",
    "kkkkkwwwwwwwkk",
    "kkkkwwwwwwwwkk",
    "kkkkkkkkkkkkkk",
    "kkkkkkkkkkkkkk",
  ], 7)
  .around()
  .box(12, 1, 10, 10, "w");

const robot = (step) =>
  solid(18, 18, 25)
    .box(step > 0 ? 1 : 0, 4, 4, 6, "b", { x: -3, y: step * 2 })
    .box(step < 0 ? 1 : 0, 4, 4, 6, "b", { x: 3, y: -step * 2 })
    .box(4, 6, 8, 7, "c")
    .box(6, 3, 4, 1, "f", { y: 3.5 })
    .box(12, 5, 16, 4, "b")
    .box(10, 10, 14, 12, "c")
    .front(11, [
      "bbbbbbbbbb",
      "bffbbbbffb",
      "bffbbbbffb",
      "bbbbbbbbbb",
      "bbbbbbbbbb",
    ], 1, { y: 6 })
    .box(20, 3, 2, 2, "b")
    .box(23, 2, 2, 2, "f");

const STEPS = [1, -1];
const WAYS = 8;

const bothHalves = (rows) => rows.map((row) => row + [...row].reverse().join(""));
const BOWL = bothHalves([
  "kkkkkkkkkkkk",
  "krrrrrrrrrrr",
  "krrrrrffrrrf",
  "krrrrffrrrff",
  "krrrrrffrrrf",
  "krrrrrrrrrrr",
  "krffffffffff",
  "krffffffffff",
  "krrfffffffff",
  "krrrffffffff",
  "krrrrrffffff",
  "krrrrrrrrrrr",
  "kkkkkkkkkkkk",
]);
const sign = solid(26, 26, 28)
  .box(0, 15, 3, 3, "r")
  .front(14, BOWL, 4, { y: 2 });

const tower = ({ wide, floors }) => {
  const wall = Array.from({ length: floors * 6 + 2 }, (_, row) => {
    const lit = row % 6 >= 2 && row % 6 <= 4 && row > 2;
    return Array.from({ length: wide }, (_, x) => (lit && x % 5 >= 2 && x % 5 <= 3 && x < wide - 1 ? "g" : "w")).join("");
  });
  return solid(wide, wide, wall.length)
    .front(0, wall, wide >> 1)
    .around()
    .box(wall.length - 1, 1, wide - 2, wide - 2, "t");
};

const TOWN_FRAMES = 16;
const CAMERA_STEP = 4;
const fromMiddle = (tower, frame) => (tower.column + tower.columns / 2) * 8 - frame * CAMERA_STEP - 128;

export default {
  sprites: [
    {
      name: "lantern", solid: lantern, views: 8, sides: 4, lean: 16, hang: true, slot: 3,
      inks: { r: [1, 2, 3], k: [1, 1, 2], p: [2, 3, 3] }, round: "r", shadows: false,
      colours: [0x06, 0x16, 0x38],
      most: { tiles: 64, sprites: 10, line: 3, box: [32, 40] },
    },
    {
      name: "post", solid: post, lean: 16, slot: 4, bank: "yard", shadows: false,
      inks: { w: [1, 2, 2], k: [1, 1, 2], g: 3 },
      colours: [0x07, 0x17, 0x38],
      most: { tiles: 8, sprites: 8, line: 1, box: [24, 56] },
    },
    {
      name: "crate", solid: crate, views: 4, sides: 4, slot: 4, bank: "yard",
      inks: { w: [1, 2, 2], k: [2, 3, 3] },
      colours: [0x07, 0x17, 0x38],
      most: { tiles: 48, sprites: 9, line: 3, box: [24, 24] },
    },
    {
      name: "robot", views: STEPS.length * WAYS, slot: 5, tilt: 0.4,
      pose: (view) => ({ solid: robot(STEPS[view >> 3]), turn: (view % WAYS) * (64 / WAYS) }),
      inks: { b: 1, c: [1, 2, 3], f: 3 },
      colours: [0x0c, 0x2c, 0x30],
      most: { tiles: 64, sprites: 10, line: 3, box: [24, 40] },
    },
  ],
  backs: [
    {
      name: "town", frames: TOWN_FRAMES, most: { tiles: 128 },
      objects: TOWERS.map((one) => ({
        name: one.name, solid: tower(one), box: [one.columns, one.rows],
        inks: { w: [1, 2, 2], t: 1, g: 3 },
        colours: [0x0c, 0x1c, 0x38],
        pose: (frame) => ({ turn: -Math.round(fromMiddle(one, frame) / 20), lean: Math.round(fromMiddle(one, frame) / 8) }),
      })),
    },
    {
      name: "shop", frames: 8, most: { tiles: 32 },
      objects: [
        {
          name: "sign", solid: sign, box: [4, 5],
          inks: { k: [2, 3, 3], r: [1, 2, 2], f: 3 },
          colours: [0x06, 0x16, 0x38],
          pose: (frame) => ({ turn: frame * 4 }),
        },
      ],
    },
  ],
};
