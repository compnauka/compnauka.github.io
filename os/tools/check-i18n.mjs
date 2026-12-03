#!/usr/bin/env node
// Перевірка перекладів: шукає в js/**/*.js виклики tr('…') з українським текстом,
// яких немає серед ключів EN у js/core/i18n.js. Без залежностей.
// Використання: node tools/check-i18n.mjs [--all]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JS_DIR = path.join(ROOT, 'js');
const SHOW_ALL = process.argv.includes('--all');

// Рекурсивний обхід усіх .js файлів
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

// Розбір JS-рядка з екрануванням (\' \" \\ \n \uXXXX тощо)
function unescapeJs(raw, quote) {
  try { return new Function('return ' + quote + raw + quote)(); } catch { return null; }
}

// Ключі EN: беремо текст об'єкта `const EN = {…}` і обчислюємо його ізольовано
function loadEnKeys() {
  const src = fs.readFileSync(path.join(JS_DIR, 'core', 'i18n.js'), 'utf8');
  const start = src.indexOf('const EN = {');
  if (start < 0) throw new Error('Не знайдено const EN у i18n.js');
  const open = src.indexOf('{', start);
  let depth = 0, i = open, q = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') q = c;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) break;
  }
  const obj = new Function('return (' + src.slice(open, i + 1) + ')')();
  return new Set(Object.keys(obj));
}

// Перший аргумент tr('…') / tr("…") — лише простий рядковий літерал
const TR_RE = /\btr\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")/g;
const CYR = /[А-Яа-яІіЇїЄєҐґ]/;

const en = loadEnKeys();
const report = new Map(); // файл -> [{key, missing}]
let missingTotal = 0;

for (const file of walk(JS_DIR)) {
  const src = fs.readFileSync(file, 'utf8');
  const seen = new Set();
  let m;
  while ((m = TR_RE.exec(src))) {
    // Пропускаємо приклади в коментарях (рядок починається з //, /*, * або містить /** чи //)
    const lineStart = src.lastIndexOf('\n', m.index) + 1;
    if (/^\s*(\/\/|\/\*|\*)|\/\*\*|\/\/ /.test(src.slice(lineStart, m.index))) continue;
    const quote = m[1] !== undefined ? "'" : '"';
    const key = unescapeJs(m[1] ?? m[2], quote);
    if (key == null || !CYR.test(key) || seen.has(key)) continue;
    seen.add(key);
    const missing = !en.has(key);
    if (missing) missingTotal++;
    if (missing || SHOW_ALL) {
      const rel = path.relative(ROOT, file).replace(/\\/g, '/');
      if (!report.has(rel)) report.set(rel, []);
      report.get(rel).push({ key, missing });
    }
  }
}

// --json: машинний вивід { файл: [відсутні ключі] } для допоміжних скриптів
if (process.argv.includes('--json')) {
  const o = {};
  for (const [file, items] of report) o[file] = items.filter((x) => x.missing).map((x) => x.key);
  console.log(JSON.stringify(o));
  process.exit(missingTotal ? 1 : 0);
}

for (const [file, items] of report) {
  console.log(`\n${file} (${items.length})`);
  for (const { key, missing } of items) console.log(`  ${SHOW_ALL ? (missing ? '✗ ' : '✓ ') : ''}${key}`);
}
console.log(`\nВідсутніх перекладів: ${missingTotal}`);
process.exit(missingTotal ? 1 : 0);
