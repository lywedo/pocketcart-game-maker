// Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.

import { parseArgs } from "../lib/args.mjs";
import { ModError, hex, num, openProject, range, resultsOf } from "../lib/project.mjs";
import { keptShots, needShots } from "./bench.mjs";

const RAM = 0x800;
const MOST = 48;
const OPS = {
  "=": (a, b) => a === b,
  "==": (a, b) => a === b,
  "!=": (a, b) => a !== b,
  "<": (a, b) => a < b,
  ">": (a, b) => a > b,
  "<=": (a, b) => a <= b,
  ">=": (a, b) => a >= b,
};
const HELP = 'a condition is "run/shot < run/shot", "run/shot = 3" or "run/shot - run/shot = 1"; the operators are = != < > <= >=';

function condition(text, marks) {
  const words = text.trim().split(/\s+/);
  const used = [];
  const side = (word) => {
    if (marks.has(word)) {
      used.push(word);
      const { ram } = marks.get(word);
      return (address) => ram[address];
    }
    if (word.includes("/")) throw new ModError(`"${word}" is not a shot that play kept. The shots are: ${[...marks.keys()].join(", ")}`);
    const value = num(word, "condition");
    return () => value;
  };
  if (words.length === 5 && words[1] === "-") {
    const [a, b, c] = [side(words[0]), side(words[2]), side(words[4])];
    const op = OPS[words[3]];
    if (!op) throw new ModError(`"${text}": ${HELP}`);
    return { used, test: (address) => op(a(address) - b(address), c(address)) };
  }
  if (words.length !== 3 || !OPS[words[1]]) throw new ModError(`"${text}": ${HELP}`);
  const [a, b] = [side(words[0]), side(words[2])];
  return { used, test: (address) => OPS[words[1]](a(address), b(address)) };
}

export async function run(argv) {
  const args = parseArgs(argv, { values: ["--show", "--trial"], flags: ["--patched"] });
  if (args._.length < 1) throw Object.assign(new ModError("give the project folder"), { usage: true });
  const project = openProject(args._[0]);
  const marks = keptShots(project, resultsOf(args));
  needShots(marks);

  if (args.show) {
    const [first, last] = range(args.show, "--show");
    if (last >= RAM) throw new ModError("console RAM is $0000 to $07FF");
    const addresses = Array.from({ length: Math.min(last - first + 1, 16) }, (_, i) => first + i);
    console.log(`${"shot".padEnd(28)} ${"frame".padStart(6)}  ${addresses.map((a) => `$${hex(a, 4)}`).join(" ")}`);
    for (const [name, { frame, ram }] of marks) console.log(`${name.padEnd(28)} ${String(frame).padStart(6)}  ${addresses.map((a) => `  ${hex(ram[a])} `).join(" ")}`);
    return 0;
  }

  if (args._.length < 2) throw Object.assign(new ModError(`give at least one condition; ${HELP}`), { usage: true });
  const conditions = args._.slice(1).map((text) => condition(text, marks));
  const columns = [...new Set(conditions.flatMap((c) => c.used))];
  const hits = [];
  for (let address = 0; address < RAM; address++) if (conditions.every((c) => c.test(address))) hits.push(address);
  console.log(`${hits.length} of ${RAM} addresses fit.`);
  if (hits.length === 0) return 1;
  console.log(`address  ${columns.map((c) => c.padStart(Math.max(c.length, 4))).join("  ")}`);
  for (const address of hits.slice(0, MOST)) {
    console.log(`$${hex(address, 4)}    ${columns.map((c) => hex(marks.get(c).ram[address]).padStart(Math.max(c.length, 4))).join("  ")}`);
  }
  if (hits.length > MOST) console.log(`... and ${hits.length - MOST} more. Add a condition to narrow it down.`);
  return 0;
}
