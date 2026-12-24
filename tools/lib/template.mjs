// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// The starting points for a game: each folder under template/ is one.

import { cpSync, existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SHELF = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "template");
const LEFT_BEHIND = new Set(["build", "examples", "out"]);
export const DEFAULT_TEMPLATE = "nes-nrom";
export const PLACEHOLDER = "pocketcart-template";
export const TEMPLATES = readdirSync(SHELF, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

export const templateFolder = (name) => join(SHELF, name);

/** Copies a template without its examples and what its builds and tests wrote. */
export function copyTemplate(name, target) {
  const from = templateFolder(name);
  cpSync(from, target, {
    recursive: true,
    filter: (path) => !path.slice(from.length).split(sep).some((part) => LEFT_BEHIND.has(part)),
  });
}

/** The template a game came from, told by the names of its cfg/ files; the default one when none fits. */
export function templateOf(folder) {
  const uses = (name) => {
    const cfg = join(templateFolder(name), "cfg");
    return existsSync(cfg) && readdirSync(cfg).some((file) => existsSync(join(folder, "cfg", file)));
  };
  const others = TEMPLATES.filter((name) => name !== DEFAULT_TEMPLATE);
  return others.find(uses) ?? DEFAULT_TEMPLATE;
}
