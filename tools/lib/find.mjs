// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { statSync } from "node:fs";
import { delimiter, join } from "node:path";

const ENDINGS = process.platform === "win32" ? [".exe", ""] : [""];

export function onPath(names) {
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      for (const ending of ENDINGS) {
        const path = join(dir, name + ending);
        if (statSync(path, { throwIfNoEntry: false })?.isFile()) return path;
      }
    }
  }
  return null;
}
