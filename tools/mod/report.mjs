// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";
import { parseArgs } from "../lib/args.mjs";
import { shown } from "../lib/gates.mjs";
import { ModError, openProject } from "../lib/project.mjs";
import { SiteError } from "../lib/site.mjs";

const KINDS = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml" };
const WIDTH = 1000;
const STYLE = `
  body { font: 16px/1.5 system-ui, sans-serif; color: #1c1c1c; background: #fff; max-width: 920px; margin: 0 auto; padding: 24px; }
  h1 { font-size: 28px; } h2 { font-size: 21px; margin-top: 40px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
  table { border-collapse: collapse; margin: 12px 0; } th, td { border: 1px solid #ccc; padding: 4px 10px; text-align: left; vertical-align: top; }
  th { background: #f3f3f3; } code { background: #f3f3f3; padding: 1px 4px; border-radius: 3px; font-size: 14px; }
  pre { background: #f3f3f3; padding: 10px; overflow-x: auto; } pre code { padding: 0; }
  img { image-rendering: pixelated; max-width: 100%; height: auto; margin: 4px 6px 4px 0; border: 1px solid #999; vertical-align: top; }
  .diagram { margin: 16px 0; overflow-x: auto; } .diagram svg { max-width: 100%; height: auto; }
  .private { color: #7a4b00; background: #fff4dc; border: 1px solid #e6c98a; padding: 6px 10px; font-size: 14px; }
`;

async function loadTools() {
  try {
    const require = createRequire(import.meta.url);
    const [{ Marked }, browser] = await Promise.all([import("marked"), import("../lib/browser.mjs")]);
    return { Marked, browser, mermaid: join(dirname(require.resolve("mermaid/package.json")), "dist", "mermaid.min.js") };
  } catch (e) {
    if (e?.code !== "ERR_MODULE_NOT_FOUND" && e?.code !== "MODULE_NOT_FOUND") throw e;
    throw new ModError("the report's packages are not installed. Run the tools through ./pcart, whose container has them (see README.md).");
  }
}

// Runs inside a blank browser page that has mermaid loaded.
async function draw(sources) {
  window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "neutral", fontFamily: "sans-serif" });
  const out = [];
  for (let i = 0; i < sources.length; i++) {
    try {
      out.push({ svg: (await window.mermaid.render(`diagram-${i + 1}`, sources[i])).svg });
    } catch (e) {
      out.push({ problem: String(e?.message ?? e).split("\n").slice(0, 4).join(" ") });
    }
  }
  return out;
}

export async function run(argv) {
  const args = parseArgs(argv);
  if (args._.length !== 1) throw Object.assign(new ModError("give the project folder"), { usage: true });
  const project = openProject(args._[0]);
  const source = project.path("ANALYSIS.md");
  if (!existsSync(source)) throw new ModError(`${shown(source)} is missing`);
  const { Marked, browser: tools, mermaid } = await loadTools();

  const diagrams = [];
  const missing = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      code({ text, lang }) {
        if (lang !== "mermaid") return false;
        diagrams.push(text);
        return `<div class="diagram" data-diagram="${diagrams.length - 1}"></div>`;
      },
      image({ href, text }) {
        const file = project.path(decodeURI(href));
        const kind = KINDS[extname(file).toLowerCase()];
        if (/^[a-z]+:/i.test(href) || !kind || !existsSync(file)) {
          missing.push(href);
          return "";
        }
        const alt = text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
        return `<img alt="${alt}" title="${alt}" src="data:${kind};base64,${readFileSync(file).toString("base64")}">`;
      },
    },
  });
  let body = marked.parse(readFileSync(source, "utf8"));
  if (missing.length) throw new ModError(`ANALYSIS.md shows pictures that are not files in the project: ${missing.join(", ")}`);

  let opened;
  try {
    opened = await tools.openBrowser();
  } catch (e) {
    if (!(e instanceof tools.BrowserError)) throw e;
    throw new SiteError(e.message);
  }
  const html = (inner) => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${project.name}: analysis</title><style>${STYLE}</style></head><body>\n<p class="private">Private: made from a game file on this machine. Do not publish this page.</p>\n${inner}\n</body></html>\n`;
  const out = project.path("report.html");
  rmSync(project.path("analysis", "report"), { recursive: true, force: true });
  const pictures = project.folderFor("analysis", "report");
  try {
    const page = await opened.browser.newPage({ viewport: { width: WIDTH, height: 800 } });
    await page.setContent("<!doctype html><html><body></body></html>");
    await page.addScriptTag({ path: mermaid });
    const drawn = await page.evaluate(draw, diagrams);
    const broken = drawn.map((d, i) => (d.problem ? `diagram ${i + 1} (${diagrams[i].split("\n")[0].trim()}): ${d.problem}` : null)).filter(Boolean);
    if (broken.length) throw new ModError(`Mermaid could not draw ${broken.length} of ${diagrams.length} diagrams in ANALYSIS.md:\n  ${broken.join("\n  ")}`);
    body = body.replace(/<div class="diagram" data-diagram="(\d+)"><\/div>/g, (_, i) => `<div class="diagram">${drawn[Number(i)].svg}</div>`);
    writeFileSync(out, html(body));
    await page.setContent(html(body));
    const boxes = await page.locator(".diagram").all();
    for (let i = 0; i < boxes.length; i++) await boxes[i].screenshot({ path: join(pictures, `diagram-${i + 1}.png`) });
  } finally {
    await opened.browser.close();
  }
  console.log(`${shown(out)}: ${diagrams.length} diagram${diagrams.length === 1 ? "" : "s"} drawn. It needs no network and no other file.`);
  if (diagrams.length) console.log(`${shown(pictures)} holds a picture of each diagram as the page shows it. Open each one and check that it reads well.`);
  return 0;
}
