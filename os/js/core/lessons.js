/* Віконце — конструктор уроків і посилання для учнів. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr } = VOS.i18n;
  const { el } = VOS;
  const MAX_STAGES = 4;
  const TITLE_LIMIT = 60;
  const PRESETS = [
    { title: tr('Перші кроки'), ids: ['start', 'buttons'] },
    { title: tr('Порядок у файлах'), ids: ['folder', 'order', 'copy'] },
    { title: tr('Сортуємо файли'), ids: ['sort-by-type', 'sort-by-topic', 'sort-by-year'] },
    { title: tr('Відкрий, упорядкуй і збережи'), ids: ['organize-and-save'] },
    { title: tr('Готуємо виставку'), ids: ['exhibition'] },
    { title: tr('Халепи'), ids: ['oops-frozen', 'oops-offscreen', 'oops-lost-icon', 'oops-lost-file'] },
  ];

  const CUSTOM_RE = /^custom-[1-9]\d*$/;
  const MAX_CUSTOM = 2;
  const MAX_ENCODED = 6000;
  const ICONS = [
    ['folder', 'Папка'], ['folder-open', 'Відкрита папка'], ['notebook', 'Блокнот'], ['palette', 'Палітра'],
    ['trash', 'Кошик'], ['copy', 'Копія'], ['search', 'Пошук'], ['star', 'Зірка'],
  ];
  const EVENT_LABELS = {
    'start:open': tr('Відкрити «Меню»'),
    'desktop:show': tr('Показати робочий стіл'),
    'win:minimize': tr('Згорнути вікно'),
    'win:maximize': tr('Розгорнути вікно'),
    'taskbar:switch': tr('Перемкнути вікно на панелі задач'),
    'power:off': tr('Вимкнути комп’ютер'),
  };
  const BASE_FOLDERS = [['desktop', tr('Робочий стіл')], ['docs', tr('Документи')], ['pics', tr('Малюнки')]];

  /* codec:start */
  const CODEC_MAX = 6000;
  function b64urlEncode(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecode(text) {
    if (typeof text !== 'string' || !text || text.length > CODEC_MAX || !/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('bad-lesson');
    let b64 = text.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }
  /* codec:end */

  /** Старий формат (v1): лише вбудовані завдання. */
  function validate(value) {
    if (!value || (value.v !== 1 && value.v !== 2) || typeof value.title !== 'string' || !Array.isArray(value.ids)) return null;
    const title = value.title.trim();
    const ids = value.ids;
    if (!title || title.length > TITLE_LIMIT || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(title)) return null;
    if (!ids.length || ids.length > MAX_STAGES || new Set(ids).size !== ids.length) return null;
    if (!ids.every((id) => !CUSTOM_RE.test(id) && VOS.MISSIONS.some((mission) => mission.id === id))) return null;
    return { v: 1, title, ids: [...ids] };
  }

  function hashParts(url) {
    const parts = {};
    for (const part of url.hash.replace(/^#/, '').split('&')) {
      const eq = part.indexOf('=');
      if (eq > 0) parts[part.slice(0, eq)] = part.slice(eq + 1);
    }
    return parts;
  }

  function read(url) {
    const parts = hashParts(url);
    if (parts.lesson2 !== undefined) {
      try {
        const lesson = VOS.missionSpec.validateLesson(b64urlDecode(parts.lesson2), []);
        if (lesson) {
          VOS.missionSpec.register(lesson.custom || []);
          return { lesson, preview: parts.preview === '1' };
        }
      } catch (e) { /* Пошкоджене або задовге посилання. */ }
      return { lesson: null, preview: false };
    }
    const values = url.searchParams.getAll('lesson');
    const ids = url.searchParams.getAll('mission');
    if (ids.length) {
      const mission = !values.length && ids.length === 1 && VOS.MISSIONS.find((entry) => entry.id === ids[0]);
      return { lesson: mission ? { title: mission.title, ids: [mission.id], single: true } : null, preview: false, single: true };
    }
    if (!values.length) return null;
    if (values.length === 1 && values[0].length <= 400) {
      try {
        const lesson = validate(JSON.parse(values[0]));
        if (lesson) return { lesson, preview: url.searchParams.get('preview') === '1' };
      } catch (e) { /* Пошкоджене або неповне посилання. */ }
    }
    return { lesson: null, preview: false };
  }

  function missionLink(id) {
    const url = new URL(window.location.href);
    url.hash = '';
    url.search = '';
    url.searchParams.set('mission', id);
    return url.href;
  }

  function linkFor(lesson, preview = false) {
    const url = new URL(window.location.href);
    url.hash = '';
    url.search = '';
    if (lesson && (lesson.v === 2 || (lesson.custom && lesson.custom.length))) {
      const spec = VOS.missionSpec.validateLesson(lesson, []);
      if (!spec) return null;
      if (!spec.custom || !spec.custom.length) return linkFor({ v: 1, title: spec.title, ids: spec.ids }, preview);
      const encoded = b64urlEncode(spec);
      if (encoded.length > MAX_ENCODED) return null;
      url.hash = 'lesson2=' + encoded + (preview ? '&preview=1' : '');
      return url.href;
    }
    const spec = validate(lesson);
    if (!spec) return null;
    url.searchParams.set('lesson', JSON.stringify(spec));
    if (preview) url.searchParams.set('preview', '1');
    return url.href;
  }

  const button = (label, action, extra = '') => el('button.btn' + extra, { type: 'button', on: { click: action } }, label);

  /* ---------- Редактор власного завдання ---------- */
  const missionSpec = () => VOS.missionSpec;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const opt = (value, label) => el('option', { value }, label);

  /** Заповнює select варіантами, зберігаючи значення; повертає фактичне значення. */
  function fillSelect(select, options, value, placeholder) {
    select.replaceChildren();
    if (placeholder) select.append(opt('', placeholder));
    for (const [v, label] of options) select.append(opt(v, label));
    select.value = value;
    return select.value;
  }

  function draftFromSpec(spec) {
    const draft = { title: '', desc: '', icon: 'folder', items: [], steps: [], next: 1 };
    if (!spec) {
      draft.steps.push({ text: '', touchText: '', tip: '', type: missionSpec().GOALS[0].type, fields: {} });
      return draft;
    }
    draft.title = spec.title || '';
    draft.desc = spec.desc || '';
    draft.icon = spec.icon || 'folder';
    draft.items = (spec.items || []).map((item) => ({
      key: item.key, type: item.type, name: item.name || '', parent: item.parent || 'desktop', content: item.content || '',
    }));
    for (const item of draft.items) {
      const n = /^i(\d+)$/.exec(item.key);
      if (n) draft.next = Math.max(draft.next, Number(n[1]) + 1);
    }
    draft.steps = (spec.steps || []).map((step) => {
      const { type, ...fields } = step.goal || {};
      return { text: step.text || '', touchText: step.touchText || '', tip: step.tip || '', type, fields };
    });
    return draft;
  }

  function specFromDraft(draft) {
    const spec = { title: draft.title.trim(), icon: draft.icon };
    if (draft.desc.trim()) spec.desc = draft.desc.trim();
    spec.items = draft.items.map((item) => {
      const out = { key: item.key, type: item.type, parent: item.parent, name: item.name.trim() };
      if (item.type === 'file' && item.content) out.content = item.content;
      return out;
    });
    spec.steps = draft.steps.map((step) => {
      const def = missionSpec().GOALS.find((goal) => goal.type === step.type);
      const goal = { type: step.type };
      for (const field of def ? def.fields : []) {
        const value = step.fields[field.name];
        if (value !== undefined && value !== null && String(value).trim() !== '') goal[field.name] = typeof value === 'string' ? value.trim() : value;
      }
      const out = { text: step.text.trim(), goal };
      if (step.touchText && step.touchText.trim()) out.touchText = step.touchText.trim();
      if (step.tip.trim()) out.tip = step.tip.trim();
      return out;
    });
    return spec;
  }

  function taskEditor(initial, { onSave, onCancel }) {
    const L = missionSpec().LIMITS || {};
    const maxItems = L.maxItems || 12;
    const maxSteps = L.maxSteps || 8;
    const draft = draftFromSpec(initial);
    const itemFillers = [];
    const stepFillers = [];
    const root = el('div.lesson-editor', { role: 'group', 'aria-label': tr('Власне завдання') });
    const status = el('div.lesson-errors', { role: 'status' });
    const save = button(tr('Зберегти завдання'), () => {
      const errors = [];
      const spec = missionSpec().validate(specFromDraft(draft), errors);
      if (spec) onSave(spec);
    }, '.btn-primary');
    const cancel = button(tr('Скасувати'), () => onCancel());

    const titleInput = el('input.input', { type: 'text', maxlength: 40, value: draft.title, placeholder: tr('Наприклад, Казка на своє місце'), on: { input: () => { draft.title = titleInput.value; refresh(); } } });
    const descInput = el('input.input', { type: 'text', maxlength: 120, value: draft.desc, on: { input: () => { draft.desc = descInput.value; refresh(); } } });
    const iconSelect = el('select.input', { on: { change: () => { draft.icon = iconSelect.value; refresh(); } } });
    fillSelect(iconSelect, ICONS.map(([v, label]) => [v, tr(label)]), draft.icon);

    /* --- Що підготувати --- */
    const itemsList = el('ul.lesson-rows', { 'aria-label': tr('Що підготувати') });
    const addItem = button(tr('Додати об’єкт'), () => {
      if (draft.items.length >= maxItems) return;
      draft.items.push({ key: 'i' + draft.next++, type: missionSpec().ITEM_TYPES[0].type, name: '', parent: 'desktop', content: '' });
      renderItems();
      refresh();
      itemsList.lastElementChild?.querySelector('input')?.focus();
    }, '.btn-small');

    const itemLabel = (item) => item.name.trim() || tr('Без назви');
    const parentOptions = (index) => [
      ...BASE_FOLDERS,
      ...draft.items.slice(0, index).filter((item) => item.type === 'folder').map((item) => [item.key, itemLabel(item)]),
    ];

    function renderItems() {
      itemFillers.length = 0;
      itemsList.replaceChildren();
      draft.items.forEach((item, index) => {
        const typeSel = el('select.input', { 'aria-label': tr('Тип об’єкта') + ' ' + (index + 1), on: { change: () => {
          item.type = typeSel.value;
          content.hidden = item.type !== 'file';
          refreshAll();
        } } });
        fillSelect(typeSel, missionSpec().ITEM_TYPES.map((t) => [t.type, t.label]), item.type);
        const name = el('input.input', { type: 'text', maxlength: 40, value: item.name, 'aria-label': tr('Назва об’єкта') + ' ' + (index + 1), placeholder: tr('Назва'), on: { input: () => { item.name = name.value; refreshAll(); } } });
        const parent = el('select.input', { 'aria-label': tr('Де лежить') + ': ' + itemLabel(item), on: { change: () => { item.parent = parent.value; refreshAll(); } } });
        itemFillers.push(() => {
          item.parent = fillSelect(parent, parentOptions(index), item.parent) || 'desktop';
          parent.setAttribute('aria-label', tr('Де лежить') + ': ' + itemLabel(item));
        });
        const content = el('textarea.input', { rows: 2, maxlength: 2000, 'aria-label': tr('Текст файла') + ': ' + itemLabel(item), placeholder: tr('Текст у файлі'), hidden: item.type !== 'file', on: { input: () => { item.content = content.value; refresh(); } } });
        content.value = item.content;
        const remove = el('button.btn.lesson-control', { type: 'button', title: tr('Прибрати'), 'aria-label': tr('Прибрати об’єкт') + ' ' + (index + 1), on: { click: () => {
          const gone = item.key;
          draft.items.splice(index, 1);
          for (const other of draft.items) if (other.parent === gone) other.parent = 'desktop';
          for (const step of draft.steps) for (const k of Object.keys(step.fields)) if (step.fields[k] === gone) step.fields[k] = '';
          renderItems();
          renderSteps();
          refresh();
          (itemsList.children[index]?.querySelector('input') || addItem).focus();
        } } }, VOS.icon('x'));
        itemsList.append(el('li.lesson-row', el('div.lesson-row-grid', typeSel, name, parent, remove), content));
      });
      refreshAll();
      addItem.disabled = draft.items.length >= maxItems;
    }

    /* --- Кроки --- */
    const stepsList = el('ol.lesson-rows', { 'aria-label': tr('Кроки') });
    const addStep = button(tr('Додати крок'), () => {
      if (draft.steps.length >= maxSteps) return;
      draft.steps.push({ text: '', touchText: '', tip: '', type: missionSpec().GOALS[0].type, fields: {} });
      renderSteps();
      refresh();
      stepsList.lastElementChild?.querySelector('textarea')?.focus();
    }, '.btn-small');

    // Кошик — лише щоб його відкрити: класти, копіювати чи створювати в ньому не можна.
    const folderOptions = (type) => [
      ...BASE_FOLDERS, ...(type === 'folderOpen' ? [['trash', tr('Кошик')]] : []),
      ...draft.items.filter((item) => item.type === 'folder').map((item) => [item.key, itemLabel(item)]),
    ];
    const itemOptions = () => draft.items.map((item) => [item.key, itemLabel(item)]);

    function fieldControl(step, field, number) {
      const label = tr(field.label) + ' (' + tr('крок') + ' ' + number + ')';
      const set = (value) => { step.fields[field.name] = value; refresh(); };
      if (field.kind === 'text') {
        const input = el('input.input', { type: 'text', maxlength: 200, value: step.fields[field.name] || '', 'aria-label': label, on: { input: () => set(input.value) } });
        return input;
      }
      const select = el('select.input', { 'aria-label': label, on: { change: () => set(select.value) } });
      const fill = () => {
        let options; let placeholder = tr('Оберіть…');
        if (field.kind === 'item') options = itemOptions();
        else if (field.kind === 'folder') options = folderOptions(step.type);
        else if (field.kind === 'itemOrLast') options = [['$last', tr('Те, що учень щойно створив')], ...itemOptions()];
        else if (field.kind === 'app') options = VOS.apps.list().map((app) => [app.id, VOS.apps.name(app.id)]);
        else options = Object.keys(EVENT_LABELS).map((name) => [name, EVENT_LABELS[name]]);
        const current = step.fields[field.name] || '';
        const value = fillSelect(select, options, current, placeholder);
        if (value !== current) step.fields[field.name] = value;
      };
      fill();
      if (field.kind === 'item' || field.kind === 'folder' || field.kind === 'itemOrLast') stepFillers.push(fill);
      return select;
    }

    function renderSteps() {
      stepFillers.length = 0;
      stepsList.replaceChildren();
      draft.steps.forEach((step, index) => {
        const number = index + 1;
        const text = el('textarea.input', { rows: 2, maxlength: 200, 'aria-label': tr('Що зробити учневі') + ' (' + tr('крок') + ' ' + number + ')', placeholder: tr('Що зробити учневі'), on: { input: () => { step.text = text.value; refresh(); } } });
        text.value = step.text;
        const tip = el('input.input', { type: 'text', maxlength: 200, value: step.tip, 'aria-label': tr('Підказка (необов’язково)') + ' (' + tr('крок') + ' ' + number + ')', placeholder: tr('Підказка (необов’язково)'), on: { input: () => { step.tip = tip.value; refresh(); } } });
        const type = el('select.input', { 'aria-label': tr('Що має статися') + ' (' + tr('крок') + ' ' + number + ')', on: { change: () => {
          step.type = type.value;
          step.fields = {};
          renderSteps();
          refresh();
          stepsList.children[index]?.querySelector('select')?.focus();
        } } });
        fillSelect(type, missionSpec().GOALS.map((goal) => [goal.type, tr(goal.label)]), step.type);
        const def = missionSpec().GOALS.find((goal) => goal.type === step.type);
        const fields = (def ? def.fields : []).map((field) => el('label.lesson-sub', el('span', tr(field.label) + (field.optional ? ' ' + tr('(необов’язково)') : '')), fieldControl(step, field, number)));
        const ctl = (icon, title, action, disabled) => el('button.btn.lesson-control', { type: 'button', disabled, title, 'aria-label': title + ': ' + tr('крок') + ' ' + number, on: { click: action } }, VOS.icon(icon));
        const move = (dir) => {
          const t = index + dir;
          [draft.steps[index], draft.steps[t]] = [draft.steps[t], draft.steps[index]];
          renderSteps();
          refresh();
          const buttons = stepsList.children[t].querySelectorAll('.lesson-row-controls button');
          const target = buttons[dir < 0 ? 0 : 1];
          (target.disabled ? stepsList.children[t].querySelector('textarea') : target).focus();
        };
        const controls = el('div.lesson-row-controls',
          ctl('arrow-up', tr('Вище'), () => move(-1), index === 0),
          ctl('chevron-down', tr('Нижче'), () => move(1), index + 1 === draft.steps.length),
          ctl('x', tr('Прибрати крок'), () => {
            draft.steps.splice(index, 1);
            renderSteps();
            refresh();
            (stepsList.children[index]?.querySelector('textarea') || stepsList.lastElementChild?.querySelector('textarea') || addStep).focus();
          }, draft.steps.length <= 1));
        stepsList.append(el('li.lesson-row', text, tip, el('label.lesson-sub', el('span', tr('Що має статися')), type), ...fields, controls));
      });
      addStep.disabled = draft.steps.length >= maxSteps;
    }

    function refreshAll() {
      itemFillers.forEach((fill) => fill());
      stepFillers.forEach((fill) => fill());
      refresh();
    }

    function refresh() {
      const errors = [];
      const spec = missionSpec().validate(specFromDraft(draft), errors);
      save.disabled = !spec;
      status.replaceChildren();
      if (spec) status.append(el('p.lesson-note', tr('Завдання готове до збереження.')));
      else status.append(el('ul', errors.map((message) => el('li', message))));
    }

    root.append(
      el('label.lesson-field', tr('Назва завдання'), titleInput),
      el('label.lesson-field', tr('Короткий опис (необов’язково)'), descInput),
      el('label.lesson-field', tr('Значок'), iconSelect),
      el('div.lesson-field', tr('Що підготувати'),
        el('p.lesson-note', tr('Папки й файли, які з’являться в учня на початку завдання.')), itemsList, el('div', addItem)),
      el('div.lesson-field', tr('Кроки'), stepsList, el('div', addStep)),
      status,
      el('div.lesson-builder-actions', save, cancel));
    renderItems();
    renderSteps();
    refresh();
    return root;
  }

  function builder() {
    const ids = [];
    const custom = [];
    let editing = null;
    const root = el('div.lesson-builder');
    const title = el('input.input', { type: 'text', maxlength: TITLE_LIMIT, autofocus: true, placeholder: tr('Наприклад, Порядок у файлах') });
    const presets = el('div.lesson-presets');
    const select = el('select.input', { 'aria-label': tr('Доступне завдання') });
    const missionOf = (id) => {
      if (CUSTOM_RE.test(id)) {
        const spec = custom[Number(id.slice(7)) - 1];
        return spec ? { id, title: spec.title } : null;
      }
      return VOS.MISSIONS.find((m) => m.id === id) || null;
    };
    const add = button(tr('Додати'), () => {
      if (!select.value || ids.includes(select.value) || ids.length >= MAX_STAGES) return;
      ids.push(select.value);
      render();
      if (add.disabled) list.lastElementChild?.querySelector('button:last-child')?.focus();
      else select.focus();
    });
    const list = el('ol.lesson-stages', { 'aria-label': tr('Порядок завдань') });
    const empty = el('p.lesson-note', tr('Додай від одного до чотирьох завдань.'));
    const device = el('p.lesson-note');
    const field = el('input.input.lesson-link', { type: 'url', readonly: true, 'aria-label': tr('Посилання для учнів') });
    const linkDetails = el('details.lesson-link-details', el('summary', tr('Показати посилання')), field);
    const note = el('p.lesson-note', { role: 'status' });
    const lessonErrors = el('ul.lesson-errors');
    const preview = el('a.btn', { target: '_blank', rel: 'noopener', 'aria-disabled': 'true' }, VOS.icon('eye'), tr(' Переглянути як учень'));
    const copy = button(tr('Копіювати посилання'), async () => {
      if (!field.value) return;
      const href = field.value;
      try {
        await navigator.clipboard.writeText(href);
        if (field.value === href) note.textContent = tr('Посилання скопійовано.');
      } catch (e) {
        if (field.value !== href) return;
        linkDetails.open = true;
        field.focus();
        field.select();
        note.textContent = tr('Посилання виділено. Скопіюй його з поля.');
      }
    }, '.btn-primary');
    preview.addEventListener('click', (e) => { if (!preview.hasAttribute('href')) e.preventDefault(); });
    field.addEventListener('click', () => field.select());
    const share = el('div.lesson-field', el('strong', tr('Посилання для учнів')),
      el('p.lesson-note', tr('Учні відкриють урок через «Меню» → «Завдання».')),
      el('div.lesson-builder-actions', preview, copy), linkDetails);

    /* --- Власні завдання --- */
    const customList = el('ul.lesson-custom-list', { 'aria-label': tr('Власні завдання') });
    const editorHost = el('div.lesson-editor-host');
    const createCustom = button(tr('Створити власне завдання'), () => openEditor(null), '.btn-small');

    function renderCustom() {
      customList.replaceChildren();
      custom.forEach((spec, index) => {
        customList.append(el('li.lesson-stage',
          el('span.lesson-stage-title', spec.title),
          el('div.lesson-controls',
            el('button.btn.btn-small', { type: 'button', 'aria-label': tr('Змінити') + ': ' + spec.title, on: { click: () => openEditor(index) } }, tr('Змінити')),
            el('button.btn.btn-small', { type: 'button', 'aria-label': tr('Видалити') + ': ' + spec.title, on: { click: () => removeCustom(index) } }, tr('Видалити')))));
      });
      createCustom.disabled = custom.length >= MAX_CUSTOM || editing !== null;
    }

    function openEditor(index) {
      editing = index === null ? -1 : index;
      editorHost.replaceChildren(taskEditor(index === null ? null : custom[index], {
        onSave(spec) {
          const wasNew = editing === -1;
          if (wasNew) {
            custom.push(spec);
            if (ids.length < MAX_STAGES) ids.push('custom-' + custom.length);
          } else custom[editing] = spec;
          const at = wasNew ? custom.length - 1 : editing;
          closeEditor();
          render();
          customList.children[at]?.querySelector('button')?.focus();
        },
        onCancel() {
          const at = editing;
          closeEditor();
          renderCustom();
          (at >= 0 && customList.children[at]?.querySelector('button') || createCustom).focus();
        },
      }));
      renderCustom();
      editorHost.querySelector('input')?.focus();
    }

    function closeEditor() {
      editing = null;
      editorHost.replaceChildren();
    }

    function removeCustom(index) {
      if (editing !== null) closeEditor();
      const gone = 'custom-' + (index + 1);
      custom.splice(index, 1);
      const next = ids.filter((id) => id !== gone).map((id) => {
        if (!CUSTOM_RE.test(id)) return id;
        const n = Number(id.slice(7));
        return 'custom-' + (n > index + 1 ? n - 1 : n);
      });
      ids.splice(0, ids.length, ...next);
      render();
      (customList.children[Math.min(index, custom.length - 1)]?.querySelector('button') || createCustom).focus();
    }

    function updateLink() {
      const lesson = { v: 2, title: title.value, ids: [...ids], custom: clone(custom) };
      const errors = [];
      const spec = title.value.trim() && ids.length ? missionSpec().validateLesson(lesson, errors) : null;
      let href = null;
      let previewHref = null;
      let tooLong = 0;
      if (spec) {
        if (spec.custom && spec.custom.length) tooLong = b64urlEncode(spec).length;
        href = tooLong > MAX_ENCODED ? null : linkFor(spec);
        previewHref = href && linkFor(spec, true);
      }
      field.value = href || '';
      share.hidden = !href;
      copy.disabled = !href;
      if (previewHref) preview.setAttribute('href', previewHref);
      else preview.removeAttribute('href');
      preview.setAttribute('aria-disabled', String(!href));
      const desktop = ids.some((id) => VOS.MISSIONS.some((mission) => mission.id === id && mission.desktopOnly));
      device.hidden = !desktop;
      device.textContent = desktop ? tr('На малому екрані завдання для комп’ютера буде пропущено.') : '';
      lessonErrors.replaceChildren(...(spec ? [] : errors.map((message) => el('li', message))));
      if (tooLong > MAX_ENCODED) note.textContent = tr('Урок задовгий для посилання: ') + tooLong + ' / ' + MAX_ENCODED + tr(' символів. Скоротіть тексти або приберіть частину кроків.');
      else note.textContent = href || (errors.length && ids.length && title.value.trim()) ? '' : tr('Для посилання потрібні назва уроку й хоча б одне завдання.');
    }

    function move(index, direction) {
      const target = index + direction;
      [ids[index], ids[target]] = [ids[target], ids[index]];
      render();
      const row = list.children[target];
      const controls = row.querySelectorAll('button');
      if (!controls[direction < 0 ? 0 : 1].disabled) controls[direction < 0 ? 0 : 1].focus();
      else row.focus();
    }

    function render() {
      const selected = select.value;
      select.replaceChildren(el('option', { value: '' }, tr('Обери завдання')));
      for (const mission of VOS.MISSIONS) {
        if (!CUSTOM_RE.test(mission.id) && !ids.includes(mission.id)) {
          select.append(el('option', { value: mission.id }, mission.title + (mission.desktopOnly ? tr(' · комп’ютер') : '')));
        }
      }
      custom.forEach((spec, i) => {
        if (!ids.includes('custom-' + (i + 1))) select.append(el('option', { value: 'custom-' + (i + 1) }, spec.title + tr(' · власне')));
      });
      if (!ids.includes(selected)) select.value = selected;
      select.disabled = ids.length >= MAX_STAGES;
      add.disabled = select.disabled || !select.value;
      empty.hidden = ids.length > 0;
      list.replaceChildren();
      ids.forEach((id, i) => {
        const mission = missionOf(id) || { id, title: id };
        const control = (icon, label, action, disabled = false) => el('button.btn.lesson-control', {
          type: 'button', disabled, 'aria-label': label + ': ' + mission.title, title: label, on: { click: action },
        }, VOS.icon(icon));
        list.append(el('li.lesson-stage', { tabindex: '-1' },
          el('span.lesson-stage-title', mission.title, mission.desktopOnly ? el('small', tr('Для комп’ютера')) : null, CUSTOM_RE.test(id) ? el('small', tr('Власне завдання')) : null),
          el('div.lesson-controls',
            control('arrow-up', tr('Вище'), () => move(i, -1), i === 0),
            control('chevron-down', tr('Нижче'), () => move(i, 1), i + 1 === ids.length),
            control('x', tr('Прибрати з уроку'), () => {
              ids.splice(i, 1);
              render();
              if (list.children[i] || list.lastElementChild) {
                (list.children[i] || list.lastElementChild).querySelector('button:last-child').focus();
              } else select.focus();
            }))));
      });
      renderCustom();
      updateLink();
    }

    for (const preset of PRESETS) {
      const spec = missionSpec().validateLesson({ v: 2, title: preset.title, ids: preset.ids, custom: [] }, []);
      if (!spec) continue;
      presets.append(button(preset.title, () => {
        if (editing !== null) closeEditor();
        custom.length = 0;
        ids.splice(0, ids.length, ...preset.ids);
        title.value = preset.title;
        render();
      }, '.btn-small'));
    }
    title.addEventListener('input', updateLink);
    select.addEventListener('change', () => { add.disabled = !select.value; });
    root.append(
      el('div.lesson-field', tr('Готові добірки'), el('p.lesson-note', tr('Оберіть добірку або створіть урок із власним порядком завдань.')), presets),
      el('label.lesson-field', tr('Назва уроку'), title),
      el('div.lesson-field', tr('Завдання уроку'), el('div.lesson-picker', select, add), empty, list, device),
      el('div.lesson-field', tr('Власні завдання'),
        el('p.lesson-note', tr('Можна створити до двох власних завдань: що підготувати учневі та які кроки виконати.')),
        customList, el('div', createCustom), editorHost),
      lessonErrors,
      share,
      note);
    render();
    return root;
  }

  function openBuilder() {
    return VOS.dialog.modal(({ box, content, foot, close }) => {
      box.parentElement.classList.add('lesson-builder-overlay');
      content.append(builder());
      foot.append(button(tr('Закрити'), () => close()));
    }, { title: tr('Створити урок'), icon: 'books', wide: true, className: 'lesson-builder-dialog' });
  }

  function launch() {
    const [existing] = VOS.wm.byApp('lessons');
    if (existing) {
      if (existing.minimized) VOS.wm.restore(existing.id);
      else VOS.wm.focus(existing.id);
      return existing;
    }
    return VOS.wm.open({ app: 'lessons', title: tr('Створити урок'), icon: 'books', content: builder(), width: 720, height: 640, minWidth: 320, minHeight: 265 });
  }

  const request = read(new URL(window.location.href));
  VOS.lessons = { request, openBuilder, missionLink, linkFor, _codec: { encode: b64urlEncode, decode: b64urlDecode, MAX: CODEC_MAX } };
  VOS.apps.register({ id: 'lessons', name: 'Створити урок', icon: 'books', color: '#0e7490', category: 'computer', hidden: true, desc: tr('Для вчителя: добірка завдань і посилання для учнів'), launch });
})();
