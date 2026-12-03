// Перевірка base64url-кодека посилань на уроки: node tools/check-lesson-link.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'js', 'core', 'lessons.js'), 'utf8');
const m = src.match(/\/\* codec:start \*\/([\s\S]*?)\/\* codec:end \*\//);
assert.ok(m, 'не знайдено блок codec');
const { encode, decode, MAX } = new Function(m[1] + '\nreturn { encode: b64urlEncode, decode: b64urlDecode, MAX: CODEC_MAX };')();

const lesson = { v: 2, title: 'Порядок у класі «Тест»', ids: ['folder', 'custom-1'], custom: [{ title: 'Казка "на місце"', items: [{ key: 'i1', type: 'file', parent: 'desktop', name: 'Казка.txt', content: 'Жили-були, ґанок, їжак, є. \'Лапки\' "подвійні"\n\ слеш' }], steps: [] }] };
const enc = encode(lesson);
assert.match(enc, /^[A-Za-z0-9_-]+$/);
assert.deepEqual(decode(enc), lesson);
assert.throws(() => decode('x'.repeat(MAX + 1)), 'має відхиляти > 6000');
assert.throws(() => decode('a+b/'), 'недопустимі символи');
assert.throws(() => decode(''), 'порожній рядок');
console.log('OK: round-trip', enc.length, 'символів; ліміт', MAX);
