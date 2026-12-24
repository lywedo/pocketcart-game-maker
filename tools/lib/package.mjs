// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
// Checks a game's game.json and pictures by docs/PACKAGE.md and builds the package that games.json carries.

import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { PngError, pngInfo, readPixels } from "./png.mjs";
import { hashes } from "./project.mjs";

export const PACKAGE = 1;
export const MANIFEST = "game.json";
export const COVER = "assets/cover.png";
export const COVER_RULE = { width: 960, height: 512, maxBytes: 262144 };
export const SHOT_RULE = { width: 256, height: 240, maxBytes: 65536 };
export const MAX_PACKAGE_BYTES = 16384;
export const PLACEHOLDER_AUTHOR = "your-name";
const TEMPLATE_TITLES = ["PocketCart Template", "PocketCart 模板"];
export const COLOUR = /^#[0-9A-F]{6}$/;
export const YEAR = /^\d{4}$/;
export const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SHA256 = /^[0-9a-f]{64}$/;

const LICENCE = "GPL-3.0-only";
const CAPABILITIES = ["haptics", "effects", "two-players"];
const MATERIALS = ["glossy", "matte", "metallic", "translucent", "frosted"];
const BOARDS = ["green", "blue", "red", "black", "purple"];
const SHELL_ORDER = ["color", "material", "board"];
const GITHUB_USER = /^(?!-)[A-Za-z0-9-]{1,39}(?<!-)$/;
const EFFECT_ORDER = ["kind", "color", "ms", "strength"];
const EFFECT_KINDS = {
  flash: { needed: [], optional: ["color", "ms", "strength"], ms: [50, 400] },
  shake: { needed: [], optional: ["ms", "strength"], ms: [50, 1000] },
  pulse: { needed: [], optional: ["color", "ms", "strength"], ms: [100, 3000] },
  tint: { needed: ["color"], optional: ["strength"] },
  dim: { needed: [], optional: ["strength"] },
  burst: { needed: [], optional: ["color", "ms", "strength"], ms: [300, 3000] },
  clear: { needed: [], optional: [] },
};
const NEEDED_LANGUAGES = ["en", "zh"];
const MAX_LANGUAGES = 8;
const LANGUAGE = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/;
const VERSION = /^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/;
const SHOT_NAME = /^[a-z0-9-]+$/;
const MEMORY_CODE = /^[0-9A-F]{4}(?:\?[0-9A-F]{2})?:[0-9A-F]{2}$/;
const GAME_GENIE_CODE = /^(?:[APZLGITYEOXUKSVN]{6}|[APZLGITYEOXUKSVN]{8})$/;
const RAM_END = 0x0800;
const ROM_START = 0x8000;
const CUE = /^[1-9]\d{0,2}$/;
const UNSAFE = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const MAX_TEXT = 60;
const MAX_CONTROLS = 16;
const MAX_CHEATS = 16;
const MAX_CODE_LINES = 8;
const MAX_CHEAT_ID = 24;
const MAX_SCREENSHOTS = 4;
const MAX_CUE = 127;
const MAX_CUES = 32;
const MAX_PULSES = 8;
const MAX_PULSE_MS = 1000;
const MAX_PATTERN_MS = 2000;
const MAX_AUTHORS = 8;
const MAX_AUTHOR_NAME = 40;
const MAX_EFFECTS = 32;
const MAX_STRENGTH = 3;

const SHARED_NEEDED = ["version", "license", "title", "tagline", "description", "controls", "capabilities", "cheats"];
const MANIFEST_KEYS = {
  needed: ["package", ...SHARED_NEEDED],
  optional: ["author", "authors", "year", "shellColor", "shell", "haptics", "effects", "screenshots"],
};
const PACKAGE_KEYS = {
  needed: ["v", ...SHARED_NEEDED, "cover"],
  optional: ["haptics", "effects", "authors", "shell", "screenshots"],
};
const PACKAGE_ORDER = ["v", ...SHARED_NEEDED, "haptics", "effects", "authors", "shell", "cover", "screenshots"];

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isWhole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const number = (n) => n.toLocaleString("en-US");

export function textProblem(value, what, { max = MAX_TEXT, lines = 1 } = {}) {
  if (typeof value !== "string" || value.trim() !== value) return `${what} must be text with no spaces at either end`;
  if (value.length === 0 || value.length > max) return `${what} must be 1 to ${max} characters; it has ${value.length}`;
  const parts = lines > 1 ? value.split("\n") : [value];
  if (parts.length > lines) return `${what} must be at most ${lines} lines; it has ${parts.length}`;
  if (parts.some((part) => UNSAFE.test(part))) {
    return `${what} must not hold control characters${lines > 1 ? " other than \\n" : " or line breaks"}`;
  }
  return null;
}

function keyProblems(value, { needed, optional = [] }, what) {
  return [
    ...needed.filter((key) => !Object.hasOwn(value, key)).map((key) => `${what} needs "${key}"`),
    ...Object.keys(value)
      .filter((key) => !needed.includes(key) && !optional.includes(key))
      .map((key) => `${what} has a key docs/PACKAGE.md does not list: ${key}`),
  ];
}

function localizedProblems(value, what, max, lines = 1) {
  if (!isObject(value)) return [`${what} must hold one text per language, like { "en": "...", "zh": "..." }`];
  const out = NEEDED_LANGUAGES.filter((lang) => !Object.hasOwn(value, lang)).map((lang) => `${what} needs "${lang}"`);
  const languages = Object.keys(value);
  if (languages.length > MAX_LANGUAGES) out.push(`${what} may have at most ${MAX_LANGUAGES} languages`);
  for (const lang of languages) {
    if (!LANGUAGE.test(lang)) out.push(`${what} has "${lang}", which is not a language tag like ja or pt-BR`);
    else out.push(textProblem(value[lang], `${what} (${lang})`, { max, lines }));
  }
  return out.filter(Boolean);
}

function rowsProblems(value, what, max, row) {
  if (!Array.isArray(value) || value.length < 1 || value.length > max) return [`${what} must be a list of 1 to ${max}`];
  return value.flatMap((item, i) => {
    const name = `${what} ${i + 1}`;
    return isObject(item) ? row(item, name) : [`${name} must be an object`];
  });
}

function textFields(item, name, rules) {
  return Object.entries(rules)
    .filter(([key]) => Object.hasOwn(item, key))
    .flatMap(([key, max]) => localizedProblems(item[key], `${name} ${key}`, max));
}

const controlProblems = (item, name) => [
  ...keyProblems(item, { needed: ["input", "action"] }, name),
  ...textFields(item, name, { input: 24, action: 60 }),
];

function codeProblems(code, name) {
  if (!Array.isArray(code) || code.length < 1 || code.length > MAX_CODE_LINES) {
    return [`${name} code must be a list of 1 to ${MAX_CODE_LINES} lines`];
  }
  const isMemory = (line) => typeof line === "string" && MEMORY_CODE.test(line);
  const isGenie = (line) => typeof line === "string" && GAME_GENIE_CODE.test(line);
  const out = code.map((line) => {
    if (isMemory(line)) return addressProblem(line, name);
    if (isGenie(line)) return null;
    return (
      `${name} code ${JSON.stringify(line)} must be AAAA:VV or AAAA?CC:VV in capital hexadecimal, ` +
      "or a Game Genie code of 6 or 8 capital letters"
    );
  });
  if (code.some(isMemory) && code.some(isGenie)) {
    out.push(`${name} code mixes RAM or ROM codes with Game Genie codes; use one form for every line of a cheat`);
  }
  return out.filter(Boolean);
}

function addressProblem(line, name) {
  const address = parseInt(line.slice(0, 4), 16);
  if (address >= ROM_START) return null;
  if (address >= RAM_END) {
    return `${name} code "${line}" has an address PocketCart cannot change; use RAM below $0800 or ROM from $8000 up`;
  }
  if (!line.includes("?")) return null;
  return `${name} code "${line}" has a compare byte on a RAM address; only ROM codes, from $8000 up, may have one`;
}

function cheatProblems(item, name) {
  const out = keyProblems(item, { needed: ["id", "name", "description", "code"] }, name);
  const okId = typeof item.id === "string" && item.id.length <= MAX_CHEAT_ID && NAME.test(item.id);
  if (Object.hasOwn(item, "id") && !okId) {
    out.push(
      `${name} id must be lower-case letters and digits in words joined by single dashes, at most ${MAX_CHEAT_ID}`,
    );
  }
  out.push(...textFields(item, name, { name: 40, description: 160 }));
  if (Object.hasOwn(item, "code")) out.push(...codeProblems(item.code, name));
  return out;
}

function repeated(values) {
  return [...new Set(values.filter((value, i) => values.indexOf(value) !== i))];
}

function capabilityProblems(value) {
  if (!Array.isArray(value)) return [`capabilities must be a list; write [] if the game uses none`];
  return [
    ...value
      .filter((token) => !CAPABILITIES.includes(token))
      .map((token) => `capabilities names ${JSON.stringify(token)}; the known ones are ${CAPABILITIES.join(", ")}`),
    ...repeated(value).map((token) => `capabilities lists ${JSON.stringify(token)} twice`),
  ];
}

function hapticProblems(value) {
  if (!isObject(value)) return ['haptics must map cue codes to patterns, like { "6": [10, 30, 10] }'];
  const out = [];
  if (Object.keys(value).length > MAX_CUES) out.push(`haptics may hold at most ${MAX_CUES} cues`);
  for (const [cue, pattern] of Object.entries(value)) {
    if (!CUE.test(cue) || Number(cue) > MAX_CUE) {
      out.push(`haptics has "${cue}"; a cue code is a decimal number from 1 to ${MAX_CUE}`);
    } else if (!Array.isArray(pattern) || pattern.length < 1 || pattern.length > MAX_PULSES) {
      out.push(`haptics cue ${cue} must be a list of 1 to ${MAX_PULSES} times`);
    } else if (!pattern.every((ms) => isWhole(ms, 1, MAX_PULSE_MS))) {
      out.push(`haptics cue ${cue}: each time must be a whole number of milliseconds from 1 to ${MAX_PULSE_MS}`);
    } else if (pattern.reduce((sum, ms) => sum + ms, 0) > MAX_PATTERN_MS) {
      out.push(`haptics cue ${cue} lasts more than ${MAX_PATTERN_MS} ms in total`);
    }
  }
  return out;
}

const isColour = (value) => typeof value === "string" && COLOUR.test(value);

function effectProblems(item, name) {
  if (!isObject(item)) return [`${name} must be an object, like { "kind": "pulse", "color": "#FF8A00" }`];
  if (typeof item.kind !== "string" || !Object.hasOwn(EFFECT_KINDS, item.kind)) {
    return [`${name} kind must be one of ${Object.keys(EFFECT_KINDS).join(", ")}`];
  }
  const rule = EFFECT_KINDS[item.kind];
  const out = [];
  for (const key of Object.keys(item)) {
    if (key === "kind" || rule.needed.includes(key) || rule.optional.includes(key)) continue;
    const known = EFFECT_ORDER.includes(key);
    out.push(known ? `${name}: a ${item.kind} takes no ${key}` : `${name} has a key docs/PACKAGE.md does not list: ${key}`);
  }
  for (const key of rule.needed) if (!Object.hasOwn(item, key)) out.push(`${name}: a ${item.kind} needs "${key}"`);
  if (Object.hasOwn(item, "color") && !isColour(item.color)) {
    out.push(`${name} color must look like #1A2B3C, in capitals`);
  }
  if (rule.ms && Object.hasOwn(item, "ms") && !isWhole(item.ms, ...rule.ms)) {
    out.push(`${name} ms must be a whole number from ${rule.ms[0]} to ${rule.ms[1]} for a ${item.kind}`);
  }
  if (Object.hasOwn(item, "strength") && !isWhole(item.strength, 1, MAX_STRENGTH)) {
    out.push(`${name} strength must be 1 to ${MAX_STRENGTH}`);
  }
  return out;
}

function effectsProblems(value) {
  if (!isObject(value)) return ['effects must map effect codes to effects, like { "16": { "kind": "pulse" } }'];
  const out = [];
  if (Object.keys(value).length > MAX_EFFECTS) out.push(`effects may hold at most ${MAX_EFFECTS} codes`);
  for (const [code, item] of Object.entries(value)) {
    if (!CUE.test(code) || Number(code) > MAX_CUE) {
      out.push(`effects has "${code}"; an effect code is a decimal number from 1 to ${MAX_CUE}`);
    } else {
      out.push(...effectProblems(item, `effects ${code}`));
    }
  }
  return out;
}

function shellProblems(value) {
  if (!isObject(value) || Object.keys(value).length === 0) {
    return [`shell must be an object with at least one of ${SHELL_ORDER.join(", ")}`];
  }
  const out = keyProblems(value, { needed: [], optional: SHELL_ORDER }, "shell");
  if (Object.hasOwn(value, "color") && !isColour(value.color)) {
    out.push("shell color must look like #1A2B3C, in capitals");
  }
  for (const [key, known] of [["material", MATERIALS], ["board", BOARDS]]) {
    if (Object.hasOwn(value, key) && !known.includes(value[key])) {
      out.push(`shell ${key} must be one of ${known.join(", ")}`);
    }
  }
  return out;
}

const authorProblems = (item, name) => {
  const out = keyProblems(item, { needed: ["name"], optional: ["github"] }, name);
  if (Object.hasOwn(item, "name")) out.push(textProblem(item.name, `${name} name`, { max: MAX_AUTHOR_NAME }));
  if (Object.hasOwn(item, "github") && githubProblem(item.github)) out.push(`${name} ${githubProblem(item.github)}`);
  return out.filter(Boolean);
};

export function githubProblem(value) {
  if (typeof value === "string" && GITHUB_USER.test(value)) return null;
  return "github must be a GitHub user name: 1 to 39 letters, digits and dashes, with no dash at either end";
}

export const authorNameProblem = (value, what) => textProblem(value, what, { max: MAX_AUTHOR_NAME });

export const joinedAuthors = (authors) => authors.map((author) => author.name).join(", ");

/** The one-line credit an entry carries: the old single string, or the authors' names. */
export const creditOf = (manifest) => (manifest.authors ? joinedAuthors(manifest.authors) : manifest.author);

/** The cartridge colour an entry carries, from either place a manifest may give it. */
export const shellColourOf = (manifest) => manifest.shell?.color ?? manifest.shellColor;

/** The rules game.json and the package in games.json have in common. */
function sharedProblems(value) {
  const out = [];
  const check = (key, problems) => {
    if (Object.hasOwn(value, key)) out.push(...problems(value[key]));
  };
  check("version", (v) =>
    typeof v === "string" && VERSION.test(v)
      ? []
      : ['version must look like "1.0" or "1.0.0", each part 1 to 3 digits'],
  );
  check("license", (v) => (v === LICENCE ? [] : [`license must be "${LICENCE}", the licence of the games repo`]));
  check("title", (v) => localizedProblems(v, "title", MAX_TEXT));
  check("tagline", (v) => localizedProblems(v, "tagline", 80));
  check("description", (v) => localizedProblems(v, "description", 600, 8));
  check("controls", (v) => rowsProblems(v, "controls", MAX_CONTROLS, controlProblems));
  check("capabilities", capabilityProblems);
  check("cheats", (v) => {
    const problems = rowsProblems(v, "cheats", MAX_CHEATS, cheatProblems);
    const ids = Array.isArray(v) ? v.map((cheat) => cheat?.id).filter((id) => typeof id === "string") : [];
    return [...problems, ...repeated(ids).map((id) => `two cheats have the id ${id}`)];
  });
  check("haptics", hapticProblems);
  if (Object.hasOwn(value, "haptics") && Array.isArray(value.capabilities) && !value.capabilities.includes("haptics")) {
    out.push('a game with a haptics table must list "haptics" in capabilities');
  }
  check("effects", effectsProblems);
  if (Object.hasOwn(value, "effects") && Array.isArray(value.capabilities) && !value.capabilities.includes("effects")) {
    out.push('a game with an effects table must list "effects" in capabilities');
  }
  check("authors", (v) => rowsProblems(v, "authors", MAX_AUTHORS, authorProblems));
  check("shell", shellProblems);
  return out;
}

function creditProblems(manifest) {
  const single = Object.hasOwn(manifest, "author");
  const several = Object.hasOwn(manifest, "authors");
  if (!single && !several) return [`${MANIFEST} needs "authors", like [{ "name": "Mei" }]`];
  const out = single ? [textProblem(manifest.author, "author")].filter(Boolean) : [];
  const list = Array.isArray(manifest.authors) ? manifest.authors.filter(isObject) : [];
  if (several && rowsProblems(manifest.authors, "authors", MAX_AUTHORS, authorProblems).length === 0) {
    const joined = joinedAuthors(list);
    if (joined.length > MAX_TEXT) {
      out.push(`the authors' names joined by ", " must fit in ${MAX_TEXT} characters; they take ${joined.length}`);
    }
    if (single && manifest.author !== joined) out.push(`author must equal the names in authors: "${joined}"`);
  }
  const names = [manifest.author, ...list.flatMap(({ name, github }) => [name, github])];
  if (names.some((name) => typeof name === "string" && name.trim().toLowerCase() === PLACEHOLDER_AUTHOR)) {
    out.push(`the author is still the template's, "${PLACEHOLDER_AUTHOR}": put the maker's own name in ${MANIFEST}`);
  }
  return out;
}

export function manifestProblems(manifest) {
  if (!isObject(manifest)) return [`${MANIFEST} must hold an object`];
  const out = keyProblems(manifest, MANIFEST_KEYS, MANIFEST);
  const check = (key, bad, message) => {
    if (Object.hasOwn(manifest, key) && bad(manifest[key])) out.push(message);
  };
  check("package", (v) => v !== PACKAGE, `package must be ${PACKAGE}`);
  out.push(...creditProblems(manifest));
  check("year", (v) => typeof v !== "string" || !YEAR.test(v), 'year must be four digits in quotes, like "2026"');
  check("shellColor", (v) => !isColour(v), "shellColor must look like #1A2B3C, in capitals");
  check(
    "shellColor",
    (v) => isObject(manifest.shell) && Object.hasOwn(manifest.shell, "color") && manifest.shell.color !== v,
    "shellColor and shell color must be the same; keep only shell",
  );
  check(
    "screenshots",
    (v) =>
      !Array.isArray(v) || v.length > MAX_SCREENSHOTS || !v.every((s) => typeof s === "string" && SHOT_NAME.test(s)),
    `screenshots must be a list of at most ${MAX_SCREENSHOTS} picture names from test/out/, without .png`,
  );
  out.push(...sharedProblems(manifest));
  const left = isObject(manifest.title)
    ? TEMPLATE_TITLES.find((title) => Object.values(manifest.title).includes(title))
    : null;
  if (left) out.push(`title is still the template's, "${left}": rewrite ${MANIFEST} for this game`);
  return out;
}

function pictureProblems(value, file, rule) {
  if (!isObject(value)) return [`${file} must be described by an object`];
  const out = keyProblems(value, { needed: ["file", "size", "sha256", "width", "height"] }, file);
  if (value.file !== file) out.push(`the picture ${JSON.stringify(value.file)} must be named ${file}`);
  if (!isWhole(value.size, 1, rule.maxBytes)) out.push(`${file} size must be 1 to ${number(rule.maxBytes)} bytes`);
  if (typeof value.sha256 !== "string" || !SHA256.test(value.sha256))
    out.push(`${file} sha256 must be 64 lower-case hex digits`);
  if (value.width !== rule.width || value.height !== rule.height)
    out.push(`${file} must be ${rule.width} by ${rule.height}`);
  return out;
}

function sizeProblems(pkg) {
  const bytes = Buffer.byteLength(JSON.stringify(pkg));
  if (bytes <= MAX_PACKAGE_BYTES) return [];
  return [`the package is ${number(bytes)} bytes; the limit is ${number(MAX_PACKAGE_BYTES)}, so shorten its text`];
}

/** What is wrong with the "package" of one games.json entry. */
export function packageProblems(pkg) {
  if (!isObject(pkg)) return ["package must be an object"];
  const out = keyProblems(pkg, PACKAGE_KEYS, "package");
  const known = Object.keys(pkg).filter((key) => PACKAGE_ORDER.includes(key));
  if (known.join() !== PACKAGE_ORDER.filter((key) => known.includes(key)).join()) {
    out.push(`package keys must come in this order: ${PACKAGE_ORDER.join(", ")}`);
  }
  if (Object.hasOwn(pkg, "v") && pkg.v !== PACKAGE) out.push(`package v must be ${PACKAGE}`);
  out.push(...sharedProblems(pkg));
  if (Object.hasOwn(pkg, "cover")) out.push(...pictureProblems(pkg.cover, "cover.png", COVER_RULE));
  if (Object.hasOwn(pkg, "screenshots")) {
    const shots = pkg.screenshots;
    if (!Array.isArray(shots) || shots.length < 1 || shots.length > MAX_SCREENSHOTS) {
      out.push(`package screenshots must be a list of 1 to ${MAX_SCREENSHOTS}, or left out`);
    } else {
      out.push(...shots.flatMap((shot, i) => pictureProblems(shot, shotFile(i), SHOT_RULE)));
    }
  }
  return [...out, ...sizeProblems(pkg)];
}

export const shotFile = (index) => `shot-${index + 1}.png`;

export function pictureFacts(bytes, file) {
  const { width, height } = pngInfo(bytes);
  const { size, sha256 } = hashes(bytes);
  return { file, size, sha256, width, height };
}

/** Reads one picture of the game folder; `facts` is null when anything about it is wrong. */
function readPicture(folder, from, to, rule, whenMissing) {
  const path = join(folder, from);
  if (!existsSync(path) || !statSync(path).isFile())
    return { problems: [`${from} is missing: ${whenMissing}`], facts: null };
  const bytes = readFileSync(path);
  const problems = [];
  if (bytes.length > rule.maxBytes) {
    problems.push(`${from} is ${number(bytes.length)} bytes; the limit is ${number(rule.maxBytes)}`);
  }
  try {
    const { width, height, depth, interlaced } = pngInfo(bytes);
    if (width !== rule.width || height !== rule.height) {
      problems.push(`${from} is ${width} by ${height}; it must be ${rule.width} by ${rule.height}`);
    }
    if (depth !== 8) problems.push(`${from} has ${depth} bits a channel; save it with 8`);
    if (interlaced) problems.push(`${from} is interlaced; save it without interlacing`);
    if (problems.length === 0) readPixels(bytes);
  } catch (e) {
    if (!(e instanceof PngError)) throw e;
    problems.push(`${from} ${e.message}`);
  }
  return { problems, facts: problems.length ? null : pictureFacts(bytes, to), bytes };
}

function inOrder(text) {
  const rest = Object.keys(text).filter((lang) => !NEEDED_LANGUAGES.includes(lang));
  return Object.fromEntries([...NEEDED_LANGUAGES, ...rest].map((lang) => [lang, text[lang]]));
}

const pick = (value, keys) =>
  Object.fromEntries(keys.filter((key) => Object.hasOwn(value, key)).map((key) => [key, value[key]]));

function extras({ haptics, effects, authors, shell }) {
  const out = {};
  if (haptics && Object.keys(haptics).length) out.haptics = haptics;
  if (effects && Object.keys(effects).length) {
    out.effects = Object.fromEntries(Object.entries(effects).map(([code, item]) => [code, pick(item, EFFECT_ORDER)]));
  }
  if (authors) out.authors = authors.map((author) => pick(author, ["name", "github"]));
  if (shell) out.shell = pick(shell, SHELL_ORDER);
  return out;
}

function buildPackage(manifest, cover, shots) {
  const { version, license, title, tagline, description, controls, capabilities, cheats } = manifest;
  return {
    v: PACKAGE,
    version,
    license,
    title: inOrder(title),
    tagline: inOrder(tagline),
    description: inOrder(description),
    controls: controls.map(({ input, action }) => ({ input: inOrder(input), action: inOrder(action) })),
    capabilities,
    cheats: cheats.map((cheat) => ({
      id: cheat.id,
      name: inOrder(cheat.name),
      description: inOrder(cheat.description),
      code: cheat.code,
    })),
    ...extras(manifest),
    cover,
    ...(shots.length ? { screenshots: shots } : {}),
  };
}

/** `pkg` is null unless everything is sound; `pictures` holds the bytes that belong in release/. */
export function loadPackage(folder) {
  const nothing = { manifest: null, pkg: null, pictures: [] };
  const cover = readPicture(
    folder,
    COVER,
    "cover.png",
    COVER_RULE,
    "draw one, or make a plain one with make-cover.mjs",
  );
  const path = join(folder, MANIFEST);
  if (!existsSync(path)) {
    return { ...nothing, problems: [`${MANIFEST} is missing: write it by docs/PACKAGE.md`, ...cover.problems] };
  }
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    return { ...nothing, problems: [`${MANIFEST} is not valid JSON: ${e.message}`, ...cover.problems] };
  }
  const problems = manifestProblems(manifest);
  const named = Array.isArray(manifest?.screenshots) ? manifest.screenshots.slice(0, MAX_SCREENSHOTS) : [];
  const shots = named
    .filter((name) => typeof name === "string" && SHOT_NAME.test(name))
    .map((name, i) => {
      const from = `test/out/${name}.png`;
      return readPicture(folder, from, shotFile(i), SHOT_RULE, "run pcart-check, or correct screenshots in game.json");
    });
  problems.push(...cover.problems, ...shots.flatMap((shot) => shot.problems));
  if (problems.length) return { ...nothing, problems };
  const pkg = buildPackage(
    manifest,
    cover.facts,
    shots.map((shot) => shot.facts),
  );
  const oversize = sizeProblems(pkg);
  if (oversize.length) return { ...nothing, problems: oversize };
  return {
    manifest,
    pkg,
    pictures: [cover, ...shots].map(({ facts, bytes }) => ({ file: facts.file, bytes })),
    problems: [],
  };
}

/** What the test report fails to show about the cheats and capabilities the package claims. */
export function proofProblems(report, pkg) {
  const runs = Array.isArray(report.runs) ? report.runs : [];
  if (runs.length === 0 || runs.some((run) => !Array.isArray(run?.haptics))) {
    return ["test/out/report.json does not record haptic cues for every run: run pcart-check again"];
  }
  const out = [];
  const used = runs.flatMap((run) => (Array.isArray(run.cheats) ? run.cheats : []));
  for (const { id, code } of pkg.cheats) {
    const uses = used.filter((cheat) => cheat?.id === id);
    if (uses.length === 0) {
      out.push(`no run in the test report uses the cheat ${id}: list it under "cheats" in a run of test/gates.json`);
    } else if (!uses.some((cheat) => JSON.stringify(cheat.code) === JSON.stringify(code))) {
      out.push(`the test report used another code for the cheat ${id} than ${MANIFEST} gives: run pcart-check again`);
    }
  }
  const cues = runs.reduce((sum, run) => sum + run.haptics.length, 0);
  const claimed = pkg.capabilities.includes("haptics");
  if (claimed && cues === 0) out.push('capabilities lists "haptics", but the test report shows no haptic cue');
  if (!claimed && cues > 0)
    out.push(`the test report shows haptic cues (${cues} in all), so capabilities must list "haptics"`);
  out.push(...effectProofProblems(runs, pkg.capabilities.includes("effects")));
  return out;
}

function effectProofProblems(runs, claimed) {
  // A report from a site older than Link 3 has no fx; that is sound for a game that claims no effects.
  if (claimed && runs.some((run) => !Array.isArray(run.fx))) {
    return [
      "test/out/report.json does not record panel effects for every run: run pcart-check again on a PocketCart with Link 3",
    ];
  }
  const sent = runs.reduce((sum, run) => sum + (Array.isArray(run.fx) ? run.fx.length : 0), 0);
  if (claimed && sent === 0) return ['capabilities lists "effects", but the test report shows no panel effect'];
  if (!claimed && sent > 0) {
    return [`the test report shows panel effects (${sent} in all), so capabilities must list "effects"`];
  }
  return [];
}
