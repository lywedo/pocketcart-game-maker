// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Opens PocketCart in the container's browser and waits for its test interface.

import { INTERFACE } from "./gates.mjs";

export const DEFAULT_URL = "https://game.lywedo.com/";
// The container was built from hosts like these, so one that answers shows that the network is fine.
const OTHER_SITES = ["https://registry.npmjs.org/", "https://deb.debian.org/", "https://github.com/"];
const LOAD_MS = 60000;
const INTERFACE_MS = 30000;
const PROBE_MS = 10000;
const LOCAL = /^(?:localhost|127\.\d+\.\d+\.\d+|\[::1\])$/;

export class SiteError extends Error {}

export const siteUrl = () => process.env.POCKETCART_URL || DEFAULT_URL;

const firstLine = (error) => String(error?.message ?? error).split("\n")[0].replace(/^page\.\w+: /, "");

async function answers(url) {
  try {
    const reply = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(PROBE_MS) });
    return reply.status < 500;
  } catch {
    return false;
  }
}

function parsed(url) {
  try {
    const address = new URL(url);
    return address.protocol === "http:" || address.protocol === "https:" ? address : null;
  } catch {
    return null;
  }
}

const isDefault = (url) => parsed(url)?.origin === new URL(DEFAULT_URL).origin;

async function noAnswer(url, error) {
  const cause = `(the browser said: ${firstLine(error)})`;
  const { hostname } = parsed(url);
  if (LOCAL.test(hostname)) {
    return new SiteError(
      `nothing answers at ${url} ${cause}. The address in POCKETCART_URL points at this machine: start that PocketCart first, or unset POCKETCART_URL to use ${DEFAULT_URL}. On macOS write host.docker.internal instead of ${hostname}.`,
    );
  }
  const online = (await Promise.all([...(isDefault(url) ? [] : [DEFAULT_URL]), ...OTHER_SITES].map(answers))).some(Boolean);
  if (!online) {
    return new SiteError(
      `${url} cannot be reached, and neither can any other site, so it is the network ${cause}. Check this machine's internet connection, VPN and proxy, then run this again.`,
    );
  }
  if (!isDefault(url)) {
    return new SiteError(
      `${url} cannot be reached, but the network works, so it is the address in POCKETCART_URL (or --url) ${cause}. Correct it, or unset POCKETCART_URL to use ${DEFAULT_URL}.`,
    );
  }
  return new SiteError(
    `${url} cannot be reached, but other sites can, so it is the site, or something that blocks it here ${cause}. Try it in your own browser; if it opens there, look at this machine's VPN or firewall, otherwise wait and run this again.`,
  );
}

function wrongPage(url, detail) {
  if (isDefault(url)) {
    return new SiteError(
      `${url} answered, but ${detail}. It is the site, not this machine: wait a few minutes and run this again.`,
    );
  }
  return new SiteError(
    `${url} answered, but ${detail}. Check the address in POCKETCART_URL (or --url), or unset it to use ${DEFAULT_URL}.`,
  );
}

/** Opens PocketCart in a page and returns what it says of itself; a SiteError names the likely cause and the fix. */
export async function visitSite(page, url) {
  if (!parsed(url)) {
    throw new SiteError(
      `"${url}" is not a web address. Correct POCKETCART_URL (it must start with https:// or http://), or unset it to use ${DEFAULT_URL}.`,
    );
  }
  let reply;
  try {
    reply = await page.goto(url, { waitUntil: "load", timeout: LOAD_MS });
  } catch (e) {
    throw await noAnswer(url, e);
  }
  if (reply && reply.status() >= 400) throw wrongPage(url, `with an error page (HTTP ${reply.status()})`);
  try {
    await page.waitForFunction(() => typeof window.pocketcartTest?.open === "function", null, { timeout: INTERFACE_MS });
  } catch (e) {
    throw wrongPage(url, `the page has no PocketCart test interface (${firstLine(e)})`);
  }
  const site = await page.evaluate(() => ({
    version: window.pocketcartTest.version,
    build: window.pocketcartTest.build ?? "unknown",
  }));
  if (site.version !== INTERFACE) {
    throw new SiteError(
      `${url} speaks test interface ${site.version}; this tool speaks ${INTERFACE}. Update this repo with git pull.`,
    );
  }
  return { url, ...site };
}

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
    const site = await visitSite(page, url);
    return { page, site, label, browserVersion: browser.version(), close: () => browser.close() };
  } catch (e) {
    await browser.close();
    throw e;
  }
}
