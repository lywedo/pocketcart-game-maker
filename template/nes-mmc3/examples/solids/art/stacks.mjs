// Copyright (c) 2026 lywedo. GNU General Public License, version 3 only; see LICENSE.

import { LOOKS, beast, cart, crate, robot } from "./solids.mjs";

const WAYS = 8;
const quarterTurns = (view) => ({ turn: view * (64 / WAYS) });

export default {
  // What another emulator shows: ready-made views.
  sprites: [
    { name: "cart", solid: cart, ...LOOKS.cart, views: WAYS, slot: 2, pose: quarterTurns, most: { tiles: 200, sprites: 24, line: 5, box: [40, 48] } },
    { name: "robot", solid: robot[0], ...LOOKS.robot, views: WAYS, slot: 3, pose: quarterTurns, most: { tiles: 128, sprites: 14, line: 4, box: [28, 40] } },
    { name: "crate", solid: crate, ...LOOKS.crate, views: 4, sides: 4, slot: 4, most: { tiles: 64, sprites: 12, line: 3, box: [24, 24] } },
  ],
  // What PocketCart shows: the solids themselves.
  live: {
    channels: {
      cart: { slot: 2, tiles: 32 },
      robot: { slot: 3, tiles: 20 },
      crate: { slot: 4, tiles: 16 },
      beast: { sheet: "bg-yard", page: 2, first: 0, box: [8, 8], stand: [32, 55] },
    },
    models: [
      { name: "cart", solid: cart, ...LOOKS.cart, most: { sprites: 28, line: 6 } },
      { name: "robot", poses: robot, ...LOOKS.robot, most: { sprites: 16, line: 4 } },
      { name: "crate", solid: crate, ...LOOKS.crate, size: [64, 128], tumbles: true, most: { sprites: 16, line: 4 } },
      { name: "beast", solid: beast, ...LOOKS.beast, most: { box: [62, 64] } },
    ],
  },
};
