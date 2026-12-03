/* Віконце — власні завдання вчителя (формат v2, див. MISSION-FORMAT.md).
   Чистий JSON без коду: тут він перевіряється (validate/validateLesson) і компілюється
   у звичайний об'єкт завдання для рушія missions.js (compile/register).
   validate/validateLesson/compile/register не торкаються файлової системи: вона потрібна лише
   всередині setup/ready/check/hint під час виконання завдання. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr } = VOS.i18n;
  const fs = () => VOS.fs;

  const LIMITS = {
    title: 60, desc: 200, items: 12, steps: 8, ids: 4, custom: 2,
    name: 40, key: 20, content: 2000, text: 200, tip: 200, query: 60, encoded: 6000,
  };
  const BUILTIN_FOLDERS = ['desktop', 'docs', 'pics', 'trash'];
  const PARENT_FOLDERS = ['desktop', 'docs', 'pics'];
  const EVENTS = ['start:open', 'desktop:show', 'win:minimize', 'win:maximize', 'taskbar:switch', 'power:off'];
  const FILE_EXT = { file: ['txt', 'csv'], picture: ['png'] };
  const DEFAULT_ICON = 'folder-open';

  const CTRL = /[\u0000-\u001f\u007f‪-‮⁦-⁩]/;
  const CTRL_CONTENT = /[\u0000-\u0008\u000b-\u001f\u007f‪-‮⁦-⁩]/; // у вмісті файла можна \n і \t
  const BAD_NAME = /[\\/:*?"<>|]/;
  const KEY_RE = /^[A-Za-z0-9]{1,20}$/;
  const PLACEHOLDER = /\{name:([^{}]*)\}/g;

  /* ---------- Опис для конструктора уроку ---------- */
  const ITEM_TYPES = [
    { type: 'folder', label: tr('Папка'), fields: [
      { name: 'key', kind: 'text', label: tr('Ключ (латиницею)') },
      { name: 'parent', kind: 'folder', label: tr('Де лежить') },
      { name: 'name', kind: 'text', label: tr('Назва'), max: LIMITS.name },
    ] },
    { type: 'file', label: tr('Текстовий файл'), fields: [
      { name: 'key', kind: 'text', label: tr('Ключ (латиницею)') },
      { name: 'parent', kind: 'folder', label: tr('Де лежить') },
      { name: 'name', kind: 'text', label: tr('Назва (.txt або .csv)'), max: LIMITS.name },
      { name: 'content', kind: 'text', label: tr('Текст у файлі'), max: LIMITS.content, optional: true },
    ] },
    { type: 'picture', label: tr('Малюнок'), fields: [
      { name: 'key', kind: 'text', label: tr('Ключ (латиницею)') },
      { name: 'parent', kind: 'folder', label: tr('Де лежить') },
      { name: 'name', kind: 'text', label: tr('Назва (.png)'), max: LIMITS.name },
    ] },
  ];

  const GOALS = [
    { type: 'appOpen', label: tr('Відкрити програму'), fields: [
      { name: 'app', kind: 'app', label: tr('Програма') },
    ] },
    { type: 'folderOpen', label: tr('Відкрити папку'), fields: [
      { name: 'folder', kind: 'folder', label: tr('Папка') },
    ] },
    { type: 'fileOpened', label: tr('Відкрити файл'), fields: [
      { name: 'item', kind: 'itemOrLast', label: tr('Файл') },
    ] },
    { type: 'fileIn', label: tr('Перемістити в папку'), fields: [
      { name: 'item', kind: 'itemOrLast', label: tr('Що') },
      { name: 'folder', kind: 'folder', label: tr('У яку папку') },
    ] },
    { type: 'renamed', label: tr('Перейменувати'), fields: [
      { name: 'item', kind: 'itemOrLast', label: tr('Що') },
      { name: 'name', kind: 'text', label: tr('Нова назва'), max: LIMITS.name, fileName: true },
    ] },
    { type: 'inTrash', label: tr('Видалити в Кошик'), fields: [
      { name: 'item', kind: 'itemOrLast', label: tr('Що') },
    ] },
    { type: 'restored', label: tr('Відновити з Кошика'), fields: [
      { name: 'item', kind: 'itemOrLast', label: tr('Що') },
    ] },
    { type: 'copiedTo', label: tr('Скопіювати в папку'), fields: [
      { name: 'item', kind: 'itemOrLast', label: tr('Що') },
      { name: 'folder', kind: 'folder', label: tr('У яку папку') },
    ] },
    { type: 'folderCreated', label: tr('Створити папку'), fields: [
      { name: 'in', kind: 'folder', label: tr('Де створити') },
      { name: 'name', kind: 'text', label: tr('Назва'), max: LIMITS.name, fileName: true, optional: true },
    ] },
    { type: 'textSaved', label: tr('Зберегти текст у Блокноті'), fields: [
      { name: 'in', kind: 'folder', label: tr('У яку папку') },
      { name: 'contains', kind: 'text', label: tr('Текст має містити'), max: LIMITS.query, optional: true },
    ] },
    { type: 'searched', label: tr('Знайти пошуком'), fields: [
      { name: 'query', kind: 'text', label: tr('Що шукати'), max: LIMITS.query },
    ] },
    { type: 'event', label: tr('Виконати дію'), fields: [
      { name: 'name', kind: 'event', label: tr('Дія'), options: EVENTS },
    ] },
  ];
  const GOAL_BY_TYPE = new Map(GOALS.map((g) => [g.type, g]));
  const CREATING = { folderCreated: 'folder', textSaved: 'file', copiedTo: null };

  /* ---------- Перевірка ---------- */
  const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));

  function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(deepFreeze);
      Object.freeze(value);
    }
    return value;
  }

  /** Допустимі поля об'єкта: будь-яке інше — помилка. */
  function onlyFields(E, obj, allowed, where) {
    for (const key of Object.keys(obj)) {
      if (!allowed.includes(key)) E('{where}: невідоме поле «{field}».', { where, field: key.slice(0, 30) });
    }
  }

  /** Текстове поле: повертає очищений рядок або null (помилку вже записано). */
  function readText(E, value, where, { min = 1, max, content = false } = {}) {
    if (typeof value !== 'string') { E('{where}: потрібен текст.', { where }); return null; }
    const v = content ? value : value.trim();
    if ((content ? CTRL_CONTENT : CTRL).test(v)) { E('{where}: заборонені керівні символи.', { where }); return null; }
    if (v.length < min) { E('{where}: не може бути порожнім.', { where }); return null; }
    if (v.length > max) { E('{where}: задовго (до {max} символів).', { where, max }); return null; }
    return v;
  }

  function readName(E, value, where, ext) {
    const name = readText(E, value, where, { max: LIMITS.name });
    if (name === null) return null;
    if (BAD_NAME.test(name)) { E('{where}: у назві не можна писати символи \\ / : * ? " < > |', { where }); return null; }
    if (/^\.+$/.test(name)) { E('{where}: назва не може складатися лише з крапок.', { where }); return null; }
    if (ext) {
      const dot = name.lastIndexOf('.');
      const e = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
      if (!ext.includes(e)) { E('{where}: назва має закінчуватися на {ext}.', { where, ext: ext.map((x) => '.' + x).join(' або ') }); return null; }
    }
    return name;
  }

  const hasPlaceholders = (text) => { PLACEHOLDER.lastIndex = 0; return PLACEHOLDER.test(text); };

  /** `{name:key}` у тексті кроку: ключ має бути оголошений, `$last` — лише після створення. */
  function checkPlaceholders(E, text, where, scope) {
    for (const [, ref] of text.matchAll(PLACEHOLDER)) {
      if (BUILTIN_FOLDERS.includes(ref) || scope.items.has(ref) || (ref === '$last' && scope.lastKind !== null)) continue;
      E('{where}: у {name:…} невідомий об’єкт «{ref}».', { where, ref: ref.slice(0, 30) });
    }
  }

  function readFolderRef(E, value, where, scope, { allowTrash = true } = {}) {
    if (typeof value !== 'string') { E('{where}: потрібна папка.', { where }); return null; }
    if (BUILTIN_FOLDERS.includes(value) && (allowTrash || value !== 'trash')) return value;
    if (value === '$last') {
      if (scope.lastKind === 'folder') return value;
      E('{where}: «$last» тут не підходить — перед цим кроком не створюється папка.', { where });
      return null;
    }
    if (scope.items.get(value) === 'folder') return value;
    E('{where}: «{ref}» — це не відома папка.', { where, ref: value.slice(0, 30) });
    return null;
  }

  function readItemRef(E, value, where, scope, goalType) {
    if (typeof value !== 'string') { E('{where}: потрібен об’єкт.', { where }); return null; }
    const kind = value === '$last' ? scope.lastKind : scope.items.get(value);
    if (value === '$last') {
      if (scope.lastKind === null) { E('{where}: «$last» можна писати лише після кроку, що щось створює.', { where }); return null; }
    } else if (kind === undefined) {
      E('{where}: об’єкт «{ref}» не оголошено в items.', { where, ref: value.slice(0, 30) });
      return null;
    }
    if (goalType === 'fileOpened' && kind === 'folder') { E('{where}: тут потрібен файл, а не папка.', { where }); return null; }
    return value;
  }

  function readGoal(E, goal, where, scope) {
    if (!isPlain(goal)) { E('{where}: потрібна умова (goal).', { where }); return null; }
    const def = typeof goal.type === 'string' ? GOAL_BY_TYPE.get(goal.type) : null;
    if (!def) { E('{where}: невідомий тип умови.', { where }); return null; }
    onlyFields(E, goal, ['type', ...def.fields.map((f) => f.name)], where);
    const out = { type: def.type };
    for (const field of def.fields) {
      const w = where + ', ' + field.label;
      const value = goal[field.name];
      if (field.optional && (value === undefined || value === null || value === '')) continue;
      if (value === undefined) { E('{where}: поле обов’язкове.', { where: w }); continue; }
      let v = null;
      if (field.kind === 'app') {
        if (typeof value === 'string' && VOS.apps?.get?.(value)) v = value;
        else E('{where}: невідома програма.', { where: w });
      } else if (field.kind === 'event') {
        if (EVENTS.includes(value)) v = value;
        else E('{where}: подія не з дозволеного списку.', { where: w });
      } else if (field.kind === 'folder') v = readFolderRef(E, value, w, scope, { allowTrash: def.type === 'folderOpen' });
      else if (field.kind === 'item' || field.kind === 'itemOrLast') v = readItemRef(E, value, w, scope, def.type);
      else if (field.fileName) v = readName(E, value, w);
      else v = readText(E, value, w, { max: field.max });
      if (v !== null) out[field.name] = v;
    }
    checkFeasible(E, out, where, scope);
    return out;
  }

  /** Ключ об'єкта для відстеження між кроками: `$last` — це об'єкт конкретного кроку, що створює. */
  const refKey = (ref, scope) => ref === '$last' ? '$last@' + scope.lastStep : ref;

  /** Ловить кроки, які дитина не зможе виконати, хоч поля й правильні. */
  function checkFeasible(E, goal, where, scope) {
    const item = refKey(goal.item, scope);
    const folder = refKey(goal.folder, scope);
    if ((goal.type === 'fileIn' || goal.type === 'copiedTo') && item && folder) {
      // Папку не можна покласти чи скопіювати саму в себе або у свою вкладену папку.
      for (let f = folder; f && !BUILTIN_FOLDERS.includes(f); f = scope.parents.get(f)) {
        if (f === item) { E('{where}: папку не можна покласти саму в себе.', { where }); return; }
      }
      if (goal.type === 'fileIn' && scope.parents.get(item) === folder && !scope.moved.has(item)) {
        E('{where}: об’єкт уже лежить у цій папці — крок зарахується одразу.', { where });
      }
      if (goal.type === 'fileIn') {
        scope.parents.set(item, folder);
        scope.moved.add(item);
      }
    }
    if (goal.type === 'restored' && item && !scope.trashed.has(item)) {
      E('{where}: відновити можна лише те, що раніше потрапило в Кошик. Додайте перед цим крок «inTrash» для цього об’єкта.', { where });
    }
    if (goal.type === 'inTrash' && item) scope.trashed.add(item);
  }

  function readItems(E, items, scope) {
    if (items === undefined) return [];
    if (!Array.isArray(items)) { E('items: потрібен список.'); return []; }
    if (items.length > LIMITS.items) E('Забагато об’єктів на початку (не більше {max}).', { max: LIMITS.items });
    const out = [];
    items.slice(0, LIMITS.items).forEach((item, i) => {
      const where = tr('Об’єкт {n}', { n: i + 1 });
      if (!isPlain(item)) { E('{where}: потрібен опис об’єкта.', { where }); return; }
      const type = item.type;
      if (!FILE_EXT[type] && type !== 'folder') { E('{where}: невідомий тип (folder, file або picture).', { where }); return; }
      onlyFields(E, item, type === 'file' ? ['key', 'type', 'parent', 'name', 'content'] : ['key', 'type', 'parent', 'name'], where);
      let key = null;
      if (typeof item.key === 'string' && KEY_RE.test(item.key) && !BUILTIN_FOLDERS.includes(item.key)) {
        if (scope.items.has(item.key)) E('{where}: ключ «{key}» повторюється.', { where, key: item.key });
        else key = item.key;
      } else E('{where}: ключ — латиниця й цифри, до {max} символів.', { where, max: LIMITS.key });
      let parent = null;
      if (typeof item.parent === 'string' && PARENT_FOLDERS.includes(item.parent)) parent = item.parent;
      else if (typeof item.parent === 'string' && scope.items.get(item.parent) === 'folder') parent = item.parent;
      else E('{where}: папка «parent» має бути desktop, docs, pics або ключем попередньої папки.', { where });
      const name = readName(E, item.name, where + ', ' + tr('назва'), FILE_EXT[type]);
      const normalized = { key, type, parent, name };
      if (type === 'file' && item.content !== undefined && item.content !== null) {
        const content = readText(E, item.content, where + ', ' + tr('текст'), { min: 0, max: LIMITS.content, content: true });
        if (content !== null) normalized.content = content;
      }
      if (key) { scope.items.set(key, type); scope.parents.set(key, parent); }
      out.push(normalized);
    });
    return out;
  }

  function readSteps(E, steps, scope) {
    if (!Array.isArray(steps) || !steps.length) { E('Потрібен хоча б один крок.'); return []; }
    if (steps.length > LIMITS.steps) E('Забагато кроків (не більше {max}).', { max: LIMITS.steps });
    const out = [];
    steps.slice(0, LIMITS.steps).forEach((step, i) => {
      const where = tr('Крок {n}', { n: i + 1 });
      if (!isPlain(step)) { E('{where}: потрібен опис кроку.', { where }); return; }
      onlyFields(E, step, ['text', 'touchText', 'tip', 'goal'], where);
      const normalized = {};
      for (const [field, label, max, required] of [['text', tr('текст'), LIMITS.text, true], ['touchText', tr('текст для дотику'), LIMITS.text, false], ['tip', tr('порада'), LIMITS.tip, false]]) {
        if (!required && (step[field] === undefined || step[field] === null || step[field] === '')) continue;
        const w = where + ', ' + label;
        const v = readText(E, step[field], w, { max });
        if (v === null) continue;
        checkPlaceholders(E, v, w, scope);
        normalized[field] = v;
      }
      const goal = readGoal(E, step.goal, where + ', ' + tr('умова'), scope);
      if (goal) {
        normalized.goal = goal;
        if (goal.type in CREATING) {
          const parent = refKey(goal.folder ?? goal.in, scope);
          scope.lastStep = i;
          scope.parents.set(refKey('$last', scope), parent);
          scope.lastKind = goal.type === 'copiedTo'
            ? (goal.item === '$last' ? scope.lastKind : scope.items.get(goal.item) || 'file')
            : CREATING[goal.type];
        }
      }
      out.push({ text: normalized.text, ...(normalized.touchText ? { touchText: normalized.touchText } : {}), ...(normalized.tip ? { tip: normalized.tip } : {}), goal: normalized.goal });
    });
    return out;
  }

  function validateSpec(spec, errors, label) {
    const start = errors.length;
    const E = (msg, params) => { errors.push((label ? label + ': ' : '') + tr(msg, params)); };
    if (!isPlain(spec)) { E('Очікується опис завдання.'); return null; }
    onlyFields(E, spec, ['title', 'desc', 'icon', 'items', 'steps'], tr('Завдання'));
    const title = readText(E, spec.title, tr('Назва завдання'), { max: LIMITS.title });
    let desc = '';
    if (spec.desc !== undefined && spec.desc !== null && spec.desc !== '') desc = readText(E, spec.desc, tr('Опис завдання'), { max: LIMITS.desc }) ?? '';
    let icon = DEFAULT_ICON;
    if (spec.icon !== undefined && spec.icon !== null) {
      if (typeof spec.icon === 'string' && /^[a-z0-9-]{1,30}$/.test(spec.icon) && VOS.icons?.has?.(spec.icon) !== false) icon = spec.icon;
      else E('Невідомий значок завдання.');
    }
    const scope = { items: new Map(), parents: new Map(), trashed: new Set(), moved: new Set(), lastKind: null, lastStep: null };
    const items = readItems(E, spec.items, scope);
    const steps = readSteps(E, spec.steps, scope);
    if (errors.length !== start) return null;
    return deepFreeze({ title, desc, icon, items, steps });
  }

  /** Перевіряє опис завдання. Повертає заморожену нормалізовану копію або null (тексти помилок — в errors). */
  function validate(spec, errors = []) {
    return validateSpec(spec, errors, '');
  }

  const builtinMissionExists = (id) => !!VOS.MISSIONS?.some((m) => m.id === id && !m.custom);

  /** Перевіряє урок `{ v: 2, title, ids, custom }`. */
  function validateLesson(value, errors = []) {
    const start = errors.length;
    const E = (msg, params) => { errors.push(tr(msg, params)); };
    if (!isPlain(value) || value.v !== 2) { E('Посилання на урок пошкоджене.'); return null; }
    onlyFields(E, value, ['v', 'title', 'ids', 'custom'], tr('Урок'));
    const title = readText(E, value.title, tr('Назва уроку'), { max: LIMITS.title });
    let custom = [];
    if (value.custom !== undefined) {
      if (!Array.isArray(value.custom)) E('Список власних завдань має бути масивом.');
      else if (value.custom.length > LIMITS.custom) E('Власних завдань в уроці не більше {max}.', { max: LIMITS.custom });
      else custom = value.custom.map((spec, i) => validateSpec(spec, errors, tr('Завдання {n}', { n: i + 1 })));
    }
    const ids = [];
    if (!Array.isArray(value.ids) || !value.ids.length || value.ids.length > LIMITS.ids) E('В уроці має бути від 1 до {max} етапів.', { max: LIMITS.ids });
    else {
      const used = new Set();
      for (const id of value.ids) {
        const match = typeof id === 'string' ? /^custom-([1-9]\d*)$/.exec(id) : null;
        if (typeof id !== 'string' || used.has(id)) E('Етапи уроку не повинні повторюватися.');
        else if (match ? Number(match[1]) > custom.length : !builtinMissionExists(id)) E('Невідомий етап уроку «{id}».', { id: String(id).slice(0, 30) });
        else { used.add(id); ids.push(id); }
      }
      custom.forEach((_, i) => { if (!used.has('custom-' + (i + 1))) E('Власне завдання {n} не додано до етапів уроку.', { n: i + 1 }); });
    }
    if (errors.length !== start) return null;
    return deepFreeze({ v: 2, title, ids, custom });
  }

  /* ---------- Компіляція ---------- */
  const NONE = ':not(*)'; // селектор, що нічого не знаходить (рушій підсвічування бере перший видимий)
  const touch = () => !!window.matchMedia?.('(pointer: coarse)').matches;
  const norm = (s) => String(s || '').normalize('NFC').toLocaleLowerCase('uk').trim();
  const nameIs = (n, name) => !!n && norm(n.name) === norm(name);

  const desk = (id) => '#desk-icons .item[data-id="' + id + '"]';
  const exAny = (id) => '.win[data-app="explorer"] .item[data-id="' + id + '"]';
  const exActive = (id) => '.win.active[data-app="explorer"] .item[data-id="' + id + '"]';
  const place = (id) => '.win.active [data-hint="place-' + id + '"]';
  const deskLink = (app) => () => {
    const n = fs().children('desktop').find((x) => x.type === 'link' && x.app === app);
    return n ? document.querySelector(desk(n.id)) : null;
  };
  const trashLink = () => desk('link-trash');
  const startApp = (app) => ['[data-hint="start-' + app + '"]', '#start-btn'];
  const winOf = (app, sel) => '.win.active[data-app="' + app + '"] ' + sel;
  const clipboardHas = (id) => {
    const c = VOS.ui?.clipboard;
    return !!c && (c.id === id || !!c.ids?.includes(id));
  };

  /** Як на справжньому комп'ютері: мишкою — на самому значку, пальцем — кнопка «Дії». */
  const menuOn = (fn) => (ctx) => touch() ? fn(ctx) + ' [data-hint="item-actions"]' : fn(ctx);
  const bgMenu = (area, button) => () => touch() ? button : area;

  const practicePicture = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 160;
    const g = canvas.getContext('2d');
    g.fillStyle = '#233b73';
    g.fillRect(0, 0, 240, 160);
    g.fillStyle = '#ffe89a';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = i * Math.PI / 5 - Math.PI / 2;
      const radius = i % 2 ? 24 : 53;
      g.lineTo(120 + Math.cos(angle) * radius, 80 + Math.sin(angle) * radius);
    }
    g.fill();
    return canvas.toDataURL('image/png');
  };

  /** id об'єкта за посиланням (ключ, вбудована папка або `$last` для кроку з номером lastIdx). */
  const idOf = (state, ref, lastIdx) => BUILTIN_FOLDERS.includes(ref) ? ref
    : ref === '$last' ? state.made?.[lastIdx] : state['item:' + ref];

  function nameOfRef(state, ref, lastIdx) {
    const id = idOf(state, ref, lastIdx);
    const node = id && fs().get(id);
    if (node) return BUILTIN_FOLDERS.includes(ref) ? fs().label(node) : node.name;
    return (!BUILTIN_FOLDERS.includes(ref) && ref !== '$last' && state['name:' + ref]) || '…';
  }

  /** Текст без {name:…} лишається рядком, інакше стає функцією від ctx (назви відомі лише після setup). */
  function template(text, lastIdx) {
    if (!text || !hasPlaceholders(text)) return text;
    return (ctx) => text.replace(PLACEHOLDER, (_, ref) => nameOfRef(ctx.state, ref, lastIdx));
  }

  function compileStep(def, index, lastIdx, matchers) {
    const goal = def.goal;
    const id = (ctx, ref) => idOf(ctx.state, ref, lastIdx);
    const withId = (ref, build) => (ctx) => { const v = id(ctx, ref); return v ? build(v) : NONE; };
    const nodeOf = (ctx, ref) => { const v = id(ctx, ref); return v ? fs().get(v) : null; };
    const alive = (node) => !!node && !fs().isInTrash(node.id);

    // Селектори значка: у вікні «Файли», на робочому столі, у будь-якому вікні «Файли».
    const itemAt = (ref) => [withId(ref, exActive), withId(ref, desk), withId(ref, exAny)];
    const itemMenus = (ref) => itemAt(ref).map(menuOn);
    // Шлях до папки: значок папки або місце в бічній панелі, далі «Комп'ютер».
    const folderAt = (ref) => BUILTIN_FOLDERS.includes(ref)
      ? [place(ref), ref === 'trash' ? trashLink : ref === 'desktop' ? '#desk-icons' : NONE]
      : itemAt(ref);
    const toExplorer = () => [deskLink('explorer'), ...startApp('explorer')];
    const parentPath = (ref) => [
      (ctx) => { const p = nodeOf(ctx, ref)?.parent; return p && fs().isSpecialFolder(p) ? place(p) : NONE; },
      (ctx) => { const p = nodeOf(ctx, ref)?.parent; return p && !fs().isSpecialFolder(p) ? exActive(p) : NONE; },
      (ctx) => { const p = nodeOf(ctx, ref)?.parent; return p && !fs().isSpecialFolder(p) ? desk(p) : NONE; },
    ];
    const folderMenuTargets = (ref) => BUILTIN_FOLDERS.includes(ref) ? folderAt(ref) : itemMenus(ref);

    const step = { text: template(def.text, lastIdx), recorded: false };
    if (def.touchText) step.touchText = template(def.touchText, lastIdx);
    if (def.tip) {
      const tip = template(def.tip, lastIdx);
      // Рушій читає tip як рядок, тому підставляємо назви з поточного завдання у геттері.
      Object.defineProperty(step, 'tip', { enumerable: true, get: () => typeof tip === 'function' ? tip(VOS.missions?.active?.ctx || { state: {} }) : tip });
    }

    switch (goal.type) {
      case 'appOpen':
        step.hint = [deskLink(goal.app), ...startApp(goal.app)];
        step.ready = () => VOS.wm.byApp(goal.app).length > 0;
        step.check = (t, d) => (t === 'win:open' || t === 'win:focus') && d.app === goal.app;
        break;
      case 'folderOpen':
        step.hint = [...(goal.folder === 'trash' ? [trashLink] : []), ...folderAt(goal.folder), ...(BUILTIN_FOLDERS.includes(goal.folder) ? [] : parentPath(goal.folder)), ...toExplorer()];
        step.ready = (ctx) => { const f = id(ctx, goal.folder); return !!f && VOS.wm.byApp('explorer').some((w) => !w.minimized && w.explorer?.folder === f); };
        step.check = (t, d, ctx) => t === 'explorer:open' && !!d.folder && d.folder === id(ctx, goal.folder);
        break;
      case 'fileOpened':
        step.hint = [...itemAt(goal.item), ...parentPath(goal.item), ...toExplorer()];
        step.check = (t, d, ctx) => t === 'file:open' && !!d.fileId && d.fileId === id(ctx, goal.item);
        break;
      case 'fileIn': {
        const cut = (ctx) => { const c = VOS.ui?.clipboard; return c?.op === 'cut' && clipboardHas(id(ctx, goal.item)); };
        step.hint = [
          (ctx) => cut(ctx) ? '[data-hint="paste"]' : '[data-hint="cut"]',
          ...folderMenuTargets(goal.folder).map((h) => (ctx) => cut(ctx) ? (typeof h === 'function' ? h(ctx) : h) : NONE),
          ...itemMenus(goal.item).map((h) => (ctx) => cut(ctx) ? NONE : h(ctx)),
          ...itemAt(goal.item), ...folderAt(goal.folder), ...toExplorer(),
        ];
        step.ready = (ctx) => { const n = nodeOf(ctx, goal.item); return !!n && n.parent === id(ctx, goal.folder); };
        break;
      }
      case 'renamed':
        step.hint = ['[data-hint="rename"]', ...itemMenus(goal.item), ...itemAt(goal.item), ...parentPath(goal.item), ...toExplorer()];
        step.ready = (ctx) => { const n = nodeOf(ctx, goal.item); return alive(n) && nameIs(n, goal.name); };
        break;
      case 'inTrash':
        step.hint = ['[data-hint="delete"]', ...itemMenus(goal.item), ...itemAt(goal.item), ...parentPath(goal.item), trashLink];
        step.ready = (ctx) => { const v = id(ctx, goal.item); return !!v && !!fs().get(v) && fs().isInTrash(v); };
        break;
      case 'restored':
        step.hint = ['[data-hint="restore"]', menuOn(withId(goal.item, exAny)), withId(goal.item, exAny), trashLink];
        step.ready = (ctx) => { const v = id(ctx, goal.item); return !!v && !!ctx.state.trashed?.includes(v) && alive(fs().get(v)); };
        break;
      case 'copiedTo': {
        const copied = (ctx) => clipboardHas(id(ctx, goal.item));
        step.hint = [
          (ctx) => copied(ctx) ? '[data-hint="paste"]' : '[data-hint="copy"]',
          (ctx) => copied(ctx) ? NONE : menuOn(withId(goal.item, exActive))(ctx),
          (ctx) => copied(ctx) ? NONE : menuOn(withId(goal.item, desk))(ctx),
          (ctx) => copied(ctx) ? NONE : menuOn(withId(goal.item, exAny))(ctx),
          (ctx) => copied(ctx) ? bgMenu(winOf('explorer', '.ex-items'), winOf('explorer', '[data-hint="explorer-actions"]'))() : NONE,
          ...folderMenuTargets(goal.folder),
          ...itemAt(goal.item), ...toExplorer(),
        ];
        step.ready = (ctx) => { const n = fs().get(ctx.state.made?.[index]); return alive(n) && n.parent === id(ctx, goal.folder); };
        matchers[index] = (t, d, state) => t === 'fs:copy' && d.source?.id === idOf(state, goal.item, lastIdx) && !!d.node
          && d.node.parent === idOf(state, goal.folder, lastIdx) ? d.node.id : null;
        break;
      }
      case 'folderCreated': {
        const area = goal.in === 'desktop' ? bgMenu('#desk-icons', '[data-hint="desktop-actions"]')
          : bgMenu(winOf('explorer', '.ex-items'), winOf('explorer', '[data-hint="explorer-actions"]'));
        step.hint = ['[data-hint="create-folder"]', '[data-hint="create"]', area,
          ...(goal.in === 'desktop' ? ['#show-desktop'] : [...folderAt(goal.in), ...toExplorer()])];
        step.ready = (ctx) => { const n = fs().get(ctx.state.made?.[index]); return alive(n) && n.parent === id(ctx, goal.in); };
        matchers[index] = (t, d, state) => {
          const n = d.node;
          if (!n || n.type !== 'folder' || n.parent !== idOf(state, goal.in, lastIdx) || state.setup?.includes(n.id)) return null;
          if (t === 'fs:create' && (!goal.name || nameIs(n, goal.name))) return n.id;
          return t === 'fs:rename' && goal.name && nameIs(n, goal.name) ? n.id : null;
        };
        break;
      }
      case 'textSaved':
        step.hint = [(ctx) => { const v = id(ctx, goal.in); return v ? '.file-picker [data-id="' + v + '"]' : NONE; },
          winOf('notepad', '[data-hint="np-savebtn"]'), winOf('notepad', '.np-text'), deskLink('notepad'), ...startApp('notepad')];
        step.ready = (ctx) => { const n = fs().get(ctx.state.made?.[index]); return alive(n) && n.parent === id(ctx, goal.in); };
        matchers[index] = (t, d, state) => {
          const n = d.node;
          if (t !== 'notepad:save' || !n || n.parent !== idOf(state, goal.in, lastIdx) || fs().ext(n.name) !== 'txt' || state.setup?.includes(n.id)) return null;
          return !goal.contains || norm(n.content).includes(norm(goal.contains)) ? n.id : null;
        };
        break;
      case 'searched':
        step.hint = [winOf('explorer', '[data-hint="ex-search"]'), '[data-hint="start-search"]', deskLink('explorer'), '#start-btn'];
        step.check = (t, d) => (t === 'explorer:search' && norm(d.query).includes(norm(goal.query)))
          || (t === 'start:search' && norm(d.q).includes(norm(goal.query)));
        break;
      case 'event':
        step.check = (t) => t === goal.name;
        break;
    }
    return step;
  }

  /** Перетворює перевірений опис на об'єкт завдання для рушія. */
  function compile(spec, id = 'custom-1') {
    const s = validate(spec);
    if (!s) return null;
    const matchers = [];
    let lastIdx = null;
    const steps = s.steps.map((def, i) => {
      const step = compileStep(def, i, lastIdx, matchers);
      if (def.goal.type in CREATING) lastIdx = i;
      return step;
    });

    function setup(ctx) {
      const state = ctx.state;
      state.setup = [];
      state.made = {};
      state.trashed = [];
      for (const item of s.items) {
        const parent = PARENT_FOLDERS.includes(item.parent) ? item.parent : state['item:' + item.parent];
        const name = fs().uniqueName(parent, item.name);
        const node = item.type === 'folder' ? fs().createFolder(parent, name)
          : fs().createFile(parent, name, item.type === 'picture' ? practicePicture() : item.content || '');
        state['item:' + item.key] = node.id;
        state['name:' + item.key] = node.name;
        state.setup.push(node.id);
      }
    }

    function observe(t, d, ctx, currentStep = 0) {
      const state = ctx.state;
      if (t === 'fs:trash' && d.node && !(state.trashed ||= []).includes(d.node.id) && state.trashed.length < 100) state.trashed.push(d.node.id);
      state.made ||= {};
      const taken = Object.values(state.made);
      for (let i = currentStep; i < matchers.length; i++) {
        // Запам'ятований об'єкт ще підходить — лишаємо. Якщо його видалили чи перенесли,
        // зараховуємо нову правильну спробу (напр. другу копію після видаленої першої).
        if (!matchers[i] || (state.made[i] && steps[i].ready(ctx))) continue;
        const found = matchers[i](t, d, state);
        if (found && !taken.includes(found)) {
          state.made[i] = found;
          state.last = found;
          break;
        }
      }
    }

    return { id, custom: true, icon: s.icon, title: s.title, desc: s.desc, setup, observe, resumeStep: (step) => step, steps };
  }

  /** Замінює зареєстровані власні завдання новими (custom-1…N). Можна викликати повторно. */
  function register(customSpecs) {
    const list = VOS.MISSIONS;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].custom) list.splice(i, 1);
    const ids = [];
    (Array.isArray(customSpecs) ? customSpecs : []).slice(0, LIMITS.custom).forEach((spec, i) => {
      const mission = compile(spec, 'custom-' + (i + 1));
      if (!mission) return;
      list.push(mission);
      ids.push(mission.id);
    });
    return ids;
  }

  VOS.missionSpec = { validate, validateLesson, compile, register, GOALS, ITEM_TYPES, LIMITS };
})();
