// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { chromium } from "playwright-core";
import { onPath } from "./find.mjs";

const PROGRAMS = ["chromium", "chromium-browser", "google-chrome-stable", "google-chrome"];
const HELP = "Run the tools through ./pcart, whose container has Chromium (see README.md).";

export class BrowserError extends Error {}

export async function openBrowser() {
  const program = process.env.CHROMIUM_PATH ?? onPath(PROGRAMS);
  if (!program) throw new BrowserError(`no Chromium was found. ${HELP}`);
  const args = ["--disable-dev-shm-usage"];
  if (process.env.PCART_NO_SANDBOX === "1") args.push("--no-sandbox");
  try {
    return { browser: await chromium.launch({ executablePath: program, args }), label: program };
  } catch (e) {
    throw new BrowserError(`${program} did not start: ${String(e?.message ?? e).split("\n")[0]}. ${HELP}`);
  }
}
