// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Plays a run on PocketCart and brings back the picture and memory at every shot.

import { existsSync, readdirSync } from "node:fs";
import { holdPlan } from "../lib/gates.mjs";
import { ModError, readJson } from "../lib/project.mjs";

// Runs inside the PocketCart page, so it can use nothing from this file.
async function playInPage({ rom, steps }) {
  const bench = await window.pocketcartTest.open(rom, {});
  const out = { steps: [], crashed: null };
  try {
    for (const step of steps) {
      bench.hold(step.hold2, 2);
      for (const [frames, held] of step.plan) {
        bench.hold(held, 1);
        bench.run(frames);
      }
      const record = { frame: bench.frame, hash: bench.hash() };
      if (step.shot) {
        record.png = await bench.png();
        record.ram = bench.ram();
        record.oam = bench.oam();
      }
      out.steps.push(record);
    }
  } catch (e) {
    out.crashed = e instanceof Error ? e.message : String(e);
  }
  bench.close();
  return out;
}

export async function playRun(page, bytes, run) {
  const steps = run.steps.map((step) => ({ plan: holdPlan(step), hold2: step.hold2 ?? [], shot: Boolean(step.shot) }));
  const result = await page.evaluate(playInPage, { rom: bytes.toString("base64"), steps });
  const shots = [];
  result.steps.forEach((step, i) => {
    const name = run.steps[i].shot;
    if (name && step.png) shots.push({ name, frame: step.frame, hash: step.hash, png: Buffer.from(step.png, "base64"), ram: step.ram, oam: step.oam });
  });
  return { crashed: result.crashed, frames: result.steps.at(-1)?.frame ?? 0, steps: result.steps.map(({ frame, hash }) => ({ frame, hash })), shots };
}

// Runs inside the PocketCart page, so it can use nothing from this file.
async function sheetInPage({ items, across }) {
  const cell = { width: 256, height: 240, label: 18, gap: 6 };
  const columns = Math.min(across, items.length);
  const rows = Math.ceil(items.length / columns);
  const canvas = new OffscreenCanvas(cell.gap + columns * (cell.width + cell.gap), cell.gap + rows * (cell.height + cell.label + cell.gap));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#202020";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = "12px sans-serif";
  ctx.textBaseline = "middle";
  for (let i = 0; i < items.length; i++) {
    const x = cell.gap + (i % columns) * (cell.width + cell.gap);
    const y = cell.gap + Math.floor(i / columns) * (cell.height + cell.label + cell.gap);
    const bytes = Uint8Array.from(atob(items[i].png), (c) => c.charCodeAt(0));
    ctx.drawImage(await createImageBitmap(new Blob([bytes], { type: "image/png" })), x, y);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(items[i].label, x + 2, y + cell.height + cell.label / 2, cell.width - 4);
  }
  const data = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
  let text = "";
  for (const b of data) text += String.fromCharCode(b);
  return btoa(text);
}

/** One picture holding many screens, each `{ label, png }`, so they can be looked over in one go. */
export async function contactSheet(page, items, across = 4) {
  const sheet = await page.evaluate(sheetInPage, { items: items.map(({ label, png }) => ({ label, png: png.toString("base64") })), across });
  return Buffer.from(sheet, "base64");
}

/** Every shot that "play" kept, as { "run/shot": { frame, ram } }. */
export function keptShots(project, base) {
  const dir = project.path(base, "runs");
  const marks = new Map();
  if (!existsSync(dir)) return marks;
  for (const run of readdirSync(dir).sort()) {
    const file = project.path(base, "runs", run, "run.json");
    if (!existsSync(file)) continue;
    for (const shot of readJson(file).shots) marks.set(`${run}/${shot.name}`, { frame: shot.frame, ram: Buffer.from(shot.ram, "hex") });
  }
  return marks;
}

export function needShots(marks) {
  if (marks.size === 0) throw new ModError('no shots have been kept yet; run "pcart-mod.mjs play" first');
}
