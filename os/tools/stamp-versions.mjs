// Проставляє ?v=<хеш вмісту> для кожного локального css/js в os/index.html.
// Браузер бере новий файл лише тоді, коли змінюється адреса, тому версія — це хеш самого файла.
// Запуск: node os/tools/stamp-versions.mjs [--check]
//   --check  нічого не змінює, лише повертає код 1, якщо якась версія застаріла.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const indexPath = join(root, 'index.html');
const check = process.argv.includes('--check');

const html = readFileSync(indexPath, 'utf8');
const stale = [];
const next = html.replace(/(\s(?:src|href)=")((?:css|js)\/[^"?]+\.(?:css|js))(?:\?v=[^"]*)?"/g, (whole, attr, path) => {
  const hash = createHash('sha256').update(readFileSync(join(root, path))).digest('hex').slice(0, 10);
  const stamped = attr + path + '?v=' + hash + '"';
  if (stamped !== whole) stale.push(path);
  return stamped;
});

if (check) {
  if (stale.length) {
    console.error('Застарілі версії в os/index.html:\n  ' + stale.join('\n  '));
    process.exit(1);
  }
} else if (next !== html) {
  writeFileSync(indexPath, next);
  console.log('os/index.html: оновлено версії для ' + stale.length + ' файлів.');
}
