// Перевірка js/core/missionspec.js у мінімальному фальшивому window.VOS (без залежностей).
// Запуск: node tools/check-missionspec.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const code = readFileSync(join(root, 'js/core/missionspec.js'), 'utf8');

function load() {
  const tr = (s, p = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m));
  const apps = new Set(['notepad', 'paint', 'calculator', 'explorer']);
  const VOS = {
    i18n: { tr },
    apps: { get: (id) => (apps.has(id) ? { id } : null) },
    fs: { get: () => null, label: (n) => n.name },
    MISSIONS: [{ id: 'folder', title: 'f', steps: [] }, { id: 'copy', title: 'c', steps: [] }],
  };
  new Function('window', code)({ VOS, matchMedia: () => ({ matches: false }) });
  return VOS;
}

const VOS = load();
const S = VOS.missionSpec;
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
const clone = (v) => JSON.parse(JSON.stringify(v));

const example = {
  title: 'Казка на своє місце',
  desc: 'Перекладаємо казку в папку класу.',
  icon: 'folder-open',
  items: [
    { key: 'class', type: 'folder', parent: 'desktop', name: 'Наш клас' },
    { key: 'tale', type: 'file', parent: 'desktop', name: 'Казка.txt', content: 'Жили-були…' },
    { key: 'pic', type: 'picture', parent: 'class', name: 'Зірка.png' },
  ],
  steps: [
    { text: 'Перетягни «Казка.txt» у папку «Наш клас».', goal: { type: 'fileIn', item: 'tale', folder: 'class' } },
    { text: 'Відкрий папку «Наш клас».', goal: { type: 'folderOpen', folder: 'class' } },
    { text: 'Відкрий казку.', goal: { type: 'fileOpened', item: 'tale' }, tip: 'Двічі клацни на файлі.' },
  ],
};

const bad = (label, mutate, spec = example) => {
  const copy = clone(spec);
  mutate(copy);
  const errors = [];
  ok(S.validate(copy, errors) === null, label + ': має бути відхилено');
  ok(errors.length > 0 && errors.every((e) => typeof e === 'string' && e), label + ': потрібні тексти помилок');
};

// 1. Приклад з MISSION-FORMAT.md
{
  const errors = [];
  const v = S.validate(example, errors);
  ok(v && errors.length === 0, 'приклад валідний');
  ok(Object.isFrozen(v) && Object.isFrozen(v.steps[0].goal), 'результат заморожений');
  ok(v !== example, 'це копія');
  ok(JSON.stringify(S.validate(v)) === JSON.stringify(v), 'нормалізація ідемпотентна');
}

// 2. Недійсні варіанти
bad('невідоме поле завдання', (s) => { s.extra = 1; });
bad('невідоме поле кроку', (s) => { s.steps[0].foo = 1; });
bad('невідоме поле умови', (s) => { s.steps[0].goal.bar = 1; });
bad('невідомий ключ', (s) => { s.steps[0].goal.item = 'nope'; });
bad('{name:} з невідомим ключем', (s) => { s.steps[0].text = 'Відкрий {name:ghost}'; });
bad('забагато об’єктів', (s) => { s.items = Array.from({ length: 13 }, (_, i) => ({ key: 'k' + i, type: 'folder', parent: 'desktop', name: 'П' + i })); });
bad('забагато кроків', (s) => { s.steps = Array.from({ length: 9 }, () => clone(s.steps[0])); });
bad('поганий розширення файла', (s) => { s.items[1].name = 'Казка.exe'; });
bad('розширення картинки', (s) => { s.items[2].name = 'Зірка.jpg'; });
bad('недозволений символ у назві', (s) => { s.items[0].name = 'a/b'; });
bad('керівний символ у тексті', (s) => { s.steps[0].text = 'Привіт\u0007'; });
bad('bidi-символ у назві', (s) => { s.title = 'A‮B'; });
bad('невідома умова', (s) => { s.steps[0].goal = { type: 'teleport' }; });
bad('$last без створення', (s) => { s.steps[0].goal.item = '$last'; });
bad('невідома програма', (s) => { s.steps[0].goal = { type: 'appOpen', app: 'doom' }; });
bad('подія не з білого списку', (s) => { s.steps[0].goal = { type: 'event', name: 'fs:delete' }; });
bad('батько — не папка', (s) => { s.items[2].parent = 'tale'; });
bad('батько оголошений пізніше', (s) => { s.items.unshift({ key: 'early', type: 'folder', parent: 'late', name: 'Ранній' }); s.items.push({ key: 'late', type: 'folder', parent: 'desktop', name: 'Пізній' }); });
bad('дублікат ключа', (s) => { s.items[1].key = 'class'; });
bad('надто довгий текст', (s) => { s.steps[0].text = 'я'.repeat(201); });
bad('порожній список кроків', (s) => { s.steps = []; });
bad('вміст у картинці', (s) => { s.items[2].content = 'x'; });
bad('fileOpened для папки', (s) => { s.steps[2].goal.item = 'class'; });

// 3. $last: правильне й неправильне використання
{
  const withLast = clone(example);
  withLast.steps.unshift({ text: 'Створи папку «Нова» на столі.', goal: { type: 'folderCreated', in: 'desktop', name: 'Нова' } });
  withLast.steps.push({ text: 'Перетягни казку в {name:$last}.', goal: { type: 'fileIn', item: 'tale', folder: '$last' } });
  ok(S.validate(withLast, []) !== null, '$last після folderCreated дозволений');
  const wrongKind = clone(example);
  wrongKind.steps.unshift({ text: 'Збережи текст.', goal: { type: 'textSaved', in: 'docs' } });
  wrongKind.steps.push({ text: 'Папка.', goal: { type: 'fileIn', item: 'tale', folder: '$last' } });
  ok(S.validate(wrongKind, []) === null, '$last як папка після textSaved — відхилено');
}

// 4. HTML-подібний текст — це просто текст
{
  const html = clone(example);
  html.steps[0].text = 'Натисни <b>ОК</b> & <script>alert(1)</script>';
  const v = S.validate(html, []);
  ok(v && v.steps[0].text === html.steps[0].text, 'html лишається простим текстом');
}

// 5. validateLesson
const lesson = {
  v: 2, title: 'Порядок у класі', ids: ['folder', 'custom-1', 'copy'], custom: [example],
};
{
  const errors = [];
  const v = S.validateLesson(lesson, errors);
  ok(v && !errors.length && Object.isFrozen(v), 'урок валідний');
  ok(v.custom.length === 1 && v.ids.length === 3, 'урок збережено');
}
const badLesson = (label, mutate) => {
  const copy = clone(lesson);
  mutate(copy);
  const errors = [];
  ok(S.validateLesson(copy, errors) === null && errors.length > 0, label + ': урок відхилено');
};
badLesson('понад 4 етапи', (l) => { l.ids = ['folder', 'custom-1', 'copy', 'folder2', 'x']; });
badLesson('власне завдання не використано', (l) => { l.ids = ['folder', 'copy']; });
badLesson('custom-2 без опису', (l) => { l.ids.push('custom-2'); });
badLesson('невідомий вбудований id', (l) => { l.ids.push('nope'); });
badLesson('дублікати id', (l) => { l.ids = ['custom-1', 'custom-1']; });
badLesson('довга назва уроку', (l) => { l.title = 'я'.repeat(61); });
badLesson('керівний символ у назві', (l) => { l.title = 'a\nb'; });
badLesson('понад 2 власних', (l) => { l.custom = [example, example, example]; l.ids = ['custom-1', 'custom-2', 'custom-3']; });
badLesson('невалідне власне завдання', (l) => { l.custom[0].steps[0].goal.type = 'x'; });
badLesson('зайве поле уроку', (l) => { l.extra = 1; });
badLesson('v != 2', (l) => { l.v = 1; });
{
  const noCustom = { v: 2, title: 'Лише вбудовані', ids: ['folder'] };
  const v = S.validateLesson(noCustom, []);
  ok(v && Array.isArray(v.custom) && v.custom.length === 0, 'урок без custom нормалізується до []');
  ok(S.validateLesson({ v: 2, title: 'X', ids: ['custom-1'] }, []) === null, 'custom-1 без custom — відхилено');
}

// 6. compile
{
  const m = S.compile(example, 'custom-1');
  ok(m && m.id === 'custom-1' && m.custom === true && m.title === example.title, 'compile: метадані');
  ok(m.steps.length === 3, 'compile: кількість кроків');
  ok(typeof m.setup === 'function' && typeof m.observe === 'function', 'compile: setup/observe');
  ok(m.steps.every((s) => s.recorded === false && Array.isArray(s.hint) === (s.hint !== undefined)), 'compile: recorded:false, hint-и');
  ok(typeof m.steps[0].ready === 'function' && typeof m.steps[2].check === 'function', 'compile: ready/check за таблицею');
  ok(m.steps[2].tip === 'Двічі клацни на файлі.', 'compile: tip');
  ok(S.compile({ ...example, steps: [] }, 'custom-1') === null, 'compile відхиляє невалідне');

  const named = clone(example);
  named.steps[0].text = 'Перетягни {name:tale} у {name:class}.';
  const mn = S.compile(named, 'custom-1');
  ok(typeof mn.steps[0].text === 'function', 'compile: {name:} → функція');
  ok(mn.steps[0].text({ state: { 'item:tale': 'x', 'name:tale': 'Казка (2).txt', 'name:class': 'Клас' } }) === 'Перетягни Казка (2).txt у Клас.', 'compile: підстановка назв');
  ok(typeof m.steps[0].text === 'string', 'compile: текст без {name:} лишається рядком');
}

// 7. register ідемпотентний
{
  const before = VOS.MISSIONS.length;
  const ids1 = S.register([example, example]);
  ok(ids1.join() === 'custom-1,custom-2' && VOS.MISSIONS.length === before + 2, 'register: додано два');
  const ids2 = S.register([example, example]);
  ok(ids2.join() === 'custom-1,custom-2' && VOS.MISSIONS.length === before + 2, 'register: повторно без дублів');
  ok(VOS.MISSIONS.filter((m) => m.custom).length === 2, 'register: лише два власних');
  S.register([]);
  ok(VOS.MISSIONS.length === before && !VOS.MISSIONS.some((m) => m.custom), 'register([]) очищає');
  const sameArray = VOS.MISSIONS;
  S.register([example]);
  ok(VOS.MISSIONS === sameArray, 'register змінює масив на місці');
  S.register([]);
}

// 9. Нездійсненні кроки (знайдено на рев'ю)
{
  const step = (goal) => ({ text: 'Крок', goal });
  const withSteps = (...goals) => (c) => { c.steps = goals.map(step); };
  bad('відновлення без кроку «inTrash»', withSteps({ type: 'restored', item: 'tale' }));
  bad('відновлення іншого об’єкта', withSteps({ type: 'inTrash', item: 'pic' }, { type: 'restored', item: 'tale' }));
  bad('копія в Кошик', withSteps({ type: 'copiedTo', item: 'tale', folder: 'trash' }));
  bad('перенесення в Кошик', withSteps({ type: 'fileIn', item: 'tale', folder: 'trash' }));
  bad('нова папка в Кошику', withSteps({ type: 'folderCreated', in: 'trash' }));
  bad('збереження в Кошик', withSteps({ type: 'textSaved', in: 'trash' }));
  bad('папка сама в себе', withSteps({ type: 'fileIn', item: 'class', folder: 'class' }));
  bad('копія папки у вкладену', (c) => {
    c.items.push({ key: 'inner', type: 'folder', parent: 'class', name: 'Всередині' });
    c.steps = [step({ type: 'copiedTo', item: 'class', folder: 'inner' })];
  });
  bad('перенесення туди, де вже лежить', withSteps({ type: 'fileIn', item: 'pic', folder: 'class' }));
  const fine = (label, ...goals) => {
    const c = clone(example);
    c.steps = goals.map(step);
    const errors = [];
    ok(S.validate(c, errors) && errors.length === 0, label + ': має бути дозволено (' + errors.join('; ') + ')');
  };
  fine('видалити й відновити', { type: 'inTrash', item: 'tale' }, { type: 'restored', item: 'tale' });
  fine('відкрити Кошик', { type: 'folderOpen', folder: 'trash' });
  fine('перенести й повернути', { type: 'fileIn', item: 'tale', folder: 'class' }, { type: 'fileIn', item: 'tale', folder: 'desktop' });
  const nested = clone(example);
  nested.items.push({ key: 'inner', type: 'folder', parent: 'class', name: 'Всередині' });
  nested.steps = [step({ type: 'fileIn', item: 'inner', folder: 'docs' }), step({ type: 'fileIn', item: 'class', folder: 'inner' })];
  ok(S.validate(nested), 'можна перенести батьківську папку в колишню вкладену');
  bad('перенесення в папку, яка стала вкладеною', (c) => {
    c.items.push({ key: 'other', type: 'folder', parent: 'desktop', name: 'Інша' });
    c.steps = [step({ type: 'fileIn', item: 'other', folder: 'class' }), step({ type: 'fileIn', item: 'class', folder: 'other' })];
  });
  bad('нова папка сама в себе', withSteps({ type: 'folderCreated', in: 'desktop' }, { type: 'fileIn', item: '$last', folder: '$last' }));
  fine('створити, видалити, відновити $last', { type: 'folderCreated', in: 'desktop' }, { type: 'inTrash', item: '$last' }, { type: 'restored', item: '$last' });
  bad('відновити інший $last', withSteps({ type: 'folderCreated', in: 'desktop' }, { type: 'inTrash', item: '$last' }, { type: 'folderCreated', in: 'docs' }, { type: 'restored', item: '$last' }));
}

// 10. Повторна правильна копія після видаленої першої
{
  const nodes = new Map();
  const add = (id, parent) => { const n = { id, parent, name: id }; nodes.set(id, n); return n; };
  VOS.fs = { get: (id) => nodes.get(id) || null, isInTrash: (id) => nodes.get(id)?.parent === 'trash', label: (n) => n.name };
  const spec = clone(example);
  const copyStep = step2({ type: 'copiedTo', item: 'tale', folder: 'class' });
  spec.steps = [copyStep, step2({ type: 'event', name: 'start:open' }), copyStep];
  function step2(goal) { return { text: 'Скопіюй', goal }; }
  const m = S.compile(spec, 'custom-1');
  const ctx = { state: { 'item:tale': 'tale', 'item:class': 'class', made: {}, trashed: [] } };
  const tale = add('tale', 'desktop');
  add('class', 'desktop');
  const first = add('copy1', 'class');
  m.observe('fs:copy', { node: first, source: tale }, ctx);
  ok(m.steps[0].ready(ctx), 'перша копія зарахована');
  first.parent = 'trash';
  ok(!m.steps[0].ready(ctx), 'копію видалено — крок не виконано');
  const second = add('copy2', 'class');
  m.observe('fs:copy', { node: second, source: tale }, ctx);
  ok(ctx.state.made[0] === 'copy2' && m.steps[0].ready(ctx), 'друга копія зарахована');
  const third = add('copy3', 'class');
  m.observe('fs:copy', { node: third, source: tale }, ctx);
  ok(ctx.state.made[0] === 'copy2', 'доки копія на місці — її не підміняємо');
  second.parent = 'trash';
  const fourth = add('copy4', 'class');
  m.observe('fs:copy', { node: fourth, source: tale }, ctx, 2);
  ok(ctx.state.made[0] === 'copy2' && m.steps[2].ready(ctx), 'завершений крок не перехоплює копію');
  VOS.fs = { get: () => null, label: (n) => n.name };
}

// 8. Метадані для конструктора
ok(S.GOALS.length === 12 && S.GOALS.every((g) => g.type && g.label && g.fields.every((f) => f.name && f.kind && f.label)), 'GOALS: опис');
ok(S.ITEM_TYPES.length === 3 && S.LIMITS.steps === 8 && S.LIMITS.items === 12, 'ITEM_TYPES/LIMITS');

console.log('Перевірено тверджень: ' + passed + '. Усе гаразд.');
