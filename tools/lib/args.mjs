// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { ModError } from "./project.mjs";

/** Splits a command line into plain words (`_`) and the named options; `lists` take commas and may repeat. */
export function parseArgs(argv, { values = [], flags = [], lists = [] } = {}) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const key = arg.slice(2);
    if (flags.includes(arg)) {
      out[key] = true;
    } else if (values.includes(arg) || lists.includes(arg)) {
      const value = argv[++i];
      if (value === undefined) throw new ModError(`${arg} needs a value`);
      if (lists.includes(arg)) (out[key] ??= []).push(...value.split(",").filter(Boolean));
      else out[key] = value;
    } else if (arg.startsWith("--")) {
      throw new ModError(`unknown option ${arg}`);
    } else {
      out._.push(arg);
    }
  }
  return out;
}
