// Fails when an interface string has no Arabic translation, or when the Arabic
// dictionary carries entries nothing uses any more.
//
//   npm run i18n:check
//
// Message ids are the English strings passed to t("…"). Strings that reach t()
// through a variable (navigation labels, status names, table labels) are listed
// in source as plain string literals, so every string literal in src/ that is a
// key of the dictionary counts as used.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(tsx?|mts)$/.test(entry.name) ? [path] : [];
  });
}

const unescape = (s) => {
  try {
    return JSON.parse(`"${s}"`);
  } catch {
    return s; // a regex or other literal that is not a JSON string; never a message id
  }
};

const dictionaryFile = join(root, "i18n", "ar.ts");
const dictionary = readFileSync(dictionaryFile, "utf8");
const arKeys = new Set();
for (const m of dictionary.matchAll(/^\s+"((?:[^"\\]|\\.)*)":/gm)) arKeys.add(unescape(m[1]));
for (const m of dictionary.matchAll(/^\s+([A-Za-z][A-Za-z0-9]*):/gm)) arKeys.add(m[1]);

const called = new Map(); // message -> first location
const literals = new Set();
for (const file of files(root)) {
  if (file === dictionaryFile) continue;
  const source = readFileSync(file, "utf8");
  for (const m of source.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)) {
    const message = unescape(m[1]);
    if (!called.has(message)) {
      const line = source.slice(0, m.index).split("\n").length;
      called.set(message, `${relative(root, file)}:${line}`);
    }
  }
  for (const m of source.matchAll(/"((?:[^"\\]|\\.)*)"/g)) literals.add(unescape(m[1]));
}

const missing = [...called].filter(([message]) => !arKeys.has(message));
const unused = [...arKeys].filter((key) => !called.has(key) && !literals.has(key));

for (const [message, where] of missing) console.error(`missing Arabic translation: ${JSON.stringify(message)} (${where})`);
for (const key of unused) console.error(`unused Arabic entry: ${JSON.stringify(key)}`);

if (missing.length || unused.length) process.exit(1);
console.log(`i18n: ${called.size} messages called with t(), ${arKeys.size} Arabic entries, all consistent.`);
