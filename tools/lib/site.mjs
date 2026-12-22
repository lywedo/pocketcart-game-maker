// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Opens PocketCart in the container's browser and waits for its test interface.

import { INTERFACE } from "./gates.mjs";

export const DEFAULT_URL = "https://game.lywedo.com/";

export class SiteError extends Error {}

export const siteUrl = () => process.env.POCKETCART_URL ?? DEFAULT_URL;

export async function openSite(url) {
  let tools;
  try {
    tools = await import("./browser.mjs");
  } catch (e) {
    if (e?.code !== "ERR_MODULE_NOT_FOUND") throw e;
    throw new SiteError("the browser driver is not installed. Run the tools through ./pcart, whose container has it (see README.md).");
  }
  let opened;
  try {
    opened = await tools.openBrowser();
  } catch (e) {
    if (!(e instanceof tools.BrowserError)) throw e;
    throw new SiteError(e.message);
  }
  const { browser, label } = opened;
  try {
    const context = await browser.newContext({ serviceWorkers: "block" });
    const page = await context.newPage();
    try {
      await page.goto(url, { waitUntil: "load", timeout: 60000 });
      await page.waitForFunction(() => typeof window.pocketcartTest?.open === "function", null, { timeout: 30000 });
    } catch {
      throw new SiteError(`${url} did not offer the PocketCart test interface. This tool only tests on PocketCart.`);
    }
    const site = await page.evaluate(() => ({ version: window.pocketcartTest.version, build: window.pocketcartTest.build ?? "unknown" }));
    if (site.version !== INTERFACE) throw new SiteError(`${url} speaks test interface ${site.version}; this tool speaks ${INTERFACE}`);
    return { page, site: { url, ...site }, label, browserVersion: browser.version(), close: () => browser.close() };
  } catch (e) {
    await browser.close();
    throw e;
  }
}
