/* Автотест місій Віконця: проходить кожну місію так, як її пройшла б дитина, що слухається підказок.
   На кожному кроці тест бере ціль підказки (VOS.missions.hintTarget()) і натискає її:
   значок — подвійне клацання (або права кнопка, якщо так сказано в тексті кроку), порожнє місце — права кнопка,
   решта — звичайне натискання. Де треба ввести текст, намалювати чи перетягнути вікно, діє власний сценарій кроку.
   Якщо крок не зараховано за кілька спроб, тест повідомляє, де саме зупинився. */
(function () {
  'use strict';
  const frame = document.getElementById('os');
  const logEl = document.getElementById('log');
  const summary = document.getElementById('summary');
  const only = new URLSearchParams(location.search).get('only')?.split(',').filter(Boolean);
  const MAX_ATTEMPTS = 10;
  let w, d, VOS;
  const completed = new Set();

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  function log(text, cls = 'info') {
    const line = document.createElement('div');
    line.className = cls;
    line.textContent = text;
    logEl.append(line);
    line.scrollIntoView({ block: 'end' });
  }
  async function until(check, ms = 3000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { const value = check(); if (value) return value; } catch { /* ще не готово */ }
      await sleep(40);
    }
    return null;
  }

  /* ---------- Дії мишкою ---------- */
  const q = (sel) => [...d.querySelectorAll(sel)].find((node) => node.getClientRects().length) || null;
  const need = (sel) => { const node = q(sel); if (!node) throw new Error('не знайдено ' + sel); return node; };
  function center(node) { const r = node.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function pointer(node, type, x, y, button = 0) {
    node.dispatchEvent(new w.PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button,
      buttons: type === 'pointerup' ? 0 : button === 2 ? 2 : 1, pointerId: 1, pointerType: 'mouse', isPrimary: true,
    }));
  }
  function mouse(node, type, x, y, button = 0, detail = 1) {
    node.dispatchEvent(new w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button, detail }));
  }
  function dblclick(node) {
    const { x, y } = center(node);
    pointer(node, 'pointerdown', x, y); pointer(node, 'pointerup', x, y);
    pointer(node, 'pointerdown', x, y); pointer(node, 'pointerup', x, y);
    mouse(node, 'dblclick', x, y, 0, 2);
  }
  function rightClick(node, x, y) {
    if (x == null) ({ x, y } = center(node));
    pointer(node, 'pointerdown', x, y, 2); pointer(node, 'pointerup', x, y, 2);
    mouse(node, 'contextmenu', x, y, 2);
  }
  async function drag(node, from, to, steps = 8) {
    pointer(node, 'pointerdown', from.x, from.y);
    for (let i = 1; i <= steps; i++) {
      pointer(node, 'pointermove', from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps);
      await sleep(10);
    }
    pointer(node, 'pointerup', to.x, to.y);
  }
  function type(node, value) {
    node.focus();
    node.value = value;
    node.dispatchEvent(new w.Event('input', { bubbles: true }));
  }

  /* ---------- Спільні сценарії ---------- */
  const state = () => VOS.missions.active.ctx.state;
  const titlebar = (app) => need('.win[data-app="' + app + '"] .win-titlebar');
  const unique = (stem) => stem + ' ' + Date.now().toString(36);

  async function saveTo(folder, name) {
    const picker = await until(() => q('.file-picker'));
    if (!picker) throw new Error('не відкрилося вікно збереження');
    picker.querySelector('.fp-place[data-id="' + folder + '"]').click();
    await sleep(60);
    type(picker.querySelector('.fp-name-row input'), name);
    [...picker.querySelectorAll('.dialog-foot .btn-primary')].pop().click();
    if (!await until(() => !q('.file-picker'))) throw new Error('вікно збереження не закрилося');
  }

  async function renameItem(itemSelector, name) {
    let input = await until(() => q('.rename-input'), 600);
    if (!input) {
      rightClick(need(itemSelector));
      (await until(() => q('[data-hint="rename"]'))).click();
      input = await until(() => q('.rename-input'));
    }
    input.value = name;
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
    input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  }

  async function strokes(count) {
    const overlay = need('.win.active[data-app="paint"] .pt-overlay');
    const { x, y } = center(overlay);
    for (let i = 0; i < count; i++) {
      await drag(overlay, { x: x - 60, y: y - 30 + i * 20 }, { x: x + 60, y: y - 20 + i * 20 });
      await sleep(30);
    }
  }

  function calcKey(label) {
    return [...d.querySelectorAll('.win[data-app="calculator"] .calc-key')].find((key) => key.textContent.trim() === label);
  }

  /** Хрестик завислого вікна відкриває діалог; натискаємо в ньому потрібну кнопку. */
  async function closeFrozen(buttonSelector) {
    // Саме зависле вікно місії: попереднє може ще зникати з екрана (анімація закриття).
    const win = VOS.wm.get(VOS.missions.active?.ctx.state.win);
    (win?.el.querySelector('.win-close') || need('.win[data-app="notepad"] .win-close')).click();
    const dialog = await until(() => q('.dialog:not(.file-picker)'));
    if (!dialog) throw new Error('не з’явився діалог завислої програми');
    dialog.querySelector('.dialog-foot ' + buttonSelector).click();
  }

  const moveAll =(pairs) => pairs.forEach(([id, folder]) => VOS.fs.move(id, folder));

  async function openViaPicker() {
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      const picked = q('.file-picker .fp-item.selected');
      if (picked) { [...q('.file-picker').querySelectorAll('.dialog-foot .btn-primary')].pop().click(); return; }
      await generic();
      await sleep(120);
    }
  }

  /* Власні сценарії кроків: «місія:номер кроку». Виконуються на першій спробі, далі тест іде за підказками. */
  const ACTIONS = {
    'start:2': () => ['2', '+', '3', '='].forEach((label) => calcKey(label).click()),
    'drag:1': () => { const bar = titlebar('calculator'); const p = center(bar); return drag(bar, p, { x: p.x + 80, y: p.y + 50 }); },
    'drag:2': () => { const h = need('.win[data-app="calculator"] .rs-se'); const p = center(h); return drag(h, p, { x: p.x + 40, y: p.y + 30 }); },
    'drag:3': () => {
      const bar = titlebar('calculator');
      const p = center(bar);
      return drag(bar, p, { x: d.getElementById('windows').getBoundingClientRect().left + 1, y: p.y });
    },
    'folder:1': () => renameItem('#desk-icons .item[data-id="' + state().folder + '"]', state().folderName),
    'notepad:1': () => type(need('.win.active[data-app="notepad"] .np-text'), 'Я люблю читати казки.'),
    'notepad:2': () => { need('.win.active[data-app="notepad"] [data-hint="np-savebtn"]').click(); return saveTo('docs', unique('Тест') + '.txt'); },
    'paint:1': () => strokes(3),
    'paint:2': () => { need('.win.active[data-app="paint"] [data-hint="pt-savebtn"]').click(); return saveTo('pics', unique('Тест') + '.png'); },
    'trash:0': () => rightClick(VOS.missions.hintTarget()),
    'trash:3': () => rightClick(VOS.missions.hintTarget()),
    'order:0': () => VOS.fs.move(state().file, state().folder),
    'sort-by-type:1': () => moveAll(state().files),
    'sort-by-topic:1': () => moveAll(state().files),
    'sort-by-year:1': () => moveAll(state().files),
    'search:1': () => type(need('[data-hint="start-search"]'), 'Пензлик'),
    'look:1': () => need('.win[data-app="settings"] .wp-grid button:not([aria-checked="true"])').click(),
    'find-file:1': () => type(need('.win.active[data-app="explorer"] [data-hint="ex-search"]'), 'зірка'),
    'unzip:1': async () => {
      dblclick(need('#desk-icons .item[data-id="' + state().folder + '"]'));
      const item = await until(() => [...d.querySelectorAll('.win.active[data-app="explorer"] .item')]
        .find((node) => node.textContent.includes('Зображення')));
      dblclick(item);
    },
    'exhibition:1': () => strokes(1),
    'exhibition:2': () => { need('.win.active[data-app="paint"] [data-hint="pt-savebtn"]').click(); return saveTo('pics', state().cardName + '.png'); },
    'exhibition:5': () => type(need('.win.active[data-app="explorer"] [data-hint="ex-search"]'), state().cardName),
    'organize-and-save:1': () => renameItem('.win[data-app="explorer"] .item[data-id="' + state().file + '"]', state().filename),
    'organize-and-save:2': () => moveAll([[state().file, state().docs], [state().notes, state().docs], [state().picture, state().pics]]),
    'organize-and-save:3': () => type(need('.win.active[data-app="explorer"] [data-hint="ex-search"]'), VOS.fs.baseName(state().filename)),
    'organize-and-save:5': () => {
      const text = need('.win.active[data-app="notepad"] .np-text');
      type(text, text.value + ' Ми бачили качок у ставку.');
      need('.win.active[data-app="notepad"] [data-hint="np-savebtn"]').click();
    },
    'organize-and-save:7': openViaPicker,
    'oops-frozen:0': () => { const body = need('.win[data-app="notepad"] .win-body'); const { x, y } = center(body); pointer(body, 'pointerdown', x, y); pointer(body, 'pointerup', x, y); },
    'oops-frozen:1': () => closeFrozen('.btn-primary'),
    'oops-frozen:2': () => closeFrozen('.btn-danger'),
    'oops-offscreen:0': () => rightClick(need('.task-btn[data-app="notepad"]')),
    'oops-lost-file:1': () => type(need('.win.active[data-app="explorer"] [data-hint="ex-search"]'), 'борщ'),
    'web-source:1': () => {
      const form = need('.win.active[data-app="browser"] .br-search');
      type(form.querySelector('input'), 'паролі');
      form.requestSubmit();
    },
  };

  // Кроки, де звичайне натискання не допоможе: сценарій повторюється на кожній спробі.
  const REPEAT = new Set(['drag:1', 'drag:2', 'drag:3', 'paint:1', 'exhibition:1',
    'find-file:1', 'exhibition:5', 'organize-and-save:3', 'oops-lost-file:1', 'organize-and-save:7', 'oops-frozen:0']);

  /** Один крок «за підказкою». */
  async function generic() {
    const dialog = q('.dialog:not(.file-picker)');
    if (dialog) {
      const button = dialog.querySelector('.dialog-foot .btn-danger') || dialog.querySelector('.dialog-foot .btn-primary');
      log('    діалог: ' + dialog.querySelector('.dialog-body')?.textContent.trim().slice(0, 80));
      button?.click();
      return;
    }
    const target = VOS.missions.hintTarget();
    if (!target) throw new Error('підказка не знайшла видимого елемента');
    const text = d.querySelector('#helper .hp-say.big')?.textContent || '';
    if (target.matches('.item')) {
      if (/правою/.test(text)) rightClick(target); else dblclick(target);
    } else if (target.matches('.ex-items, #desk-icons')) {
      const r = target.getBoundingClientRect();
      rightClick(target, r.right - 14, r.bottom - 14);
    } else {
      target.click();
    }
  }

  /** Що бачить тест у момент збою: ціль підказки, що лежить над нею, які вікна відкриті. */
  function diagnose() {
    const target = VOS.missions.hintTarget();
    let over = '';
    if (target) {
      const { x, y } = center(target);
      const hit = d.elementFromPoint(x, y);
      if (hit && !target.contains(hit)) over = '; над ціллю лежить ' + hit.tagName.toLowerCase() + '.' + [...hit.classList].join('.');
    }
    const wins = VOS.wm.list().map((win) => win.app + (win.maximized ? '[max]' : win.snapped ? '[' + win.snapped + ']' : win.minimized ? '[min]' : '')).join(', ');
    return '\n    ціль: ' + (target ? target.tagName.toLowerCase() + '.' + [...target.classList].join('.') : 'немає') + over + '; вікна: ' + (wins || 'немає');
  }

  async function runMission(mission) {
    if (VOS.missions.active?.m.id !== mission.id && !VOS.missions.start(mission.id)) throw new Error('місія не запустилася');
    const label = mission.title + ' (' + mission.id + ')';
    while (VOS.missions.active?.m.id === mission.id) {
      const index = VOS.missions.active.step;
      const text = d.querySelector('#helper .hp-say.big')?.textContent || '';
      let advanced = false;
      for (let attempt = 0; attempt < MAX_ATTEMPTS && !advanced; attempt++) {
        // Дитина не діє в ту саму мить, коли вікно з'являється: даємо анімаціям завершитися.
        if (attempt === 0) await sleep(250);
        const key = mission.id + ':' + index;
        const custom = (attempt === 0 || REPEAT.has(key)) && ACTIONS[key];
        if (custom) await custom(); else await generic();
        advanced = !!await until(() => VOS.missions.active?.m.id !== mission.id || VOS.missions.active.step !== index, 700);
      }
      if (!advanced) throw new Error('крок ' + (index + 1) + ' «' + text + '» не зараховано' + diagnose());
    }
    if (!completed.has(mission.id)) throw new Error('місію не зараховано');
    log('✓ ' + label, 'pass');
  }

  async function tidy() {
    VOS.ui.closeMenu();
    VOS.shell.closeStart();
    for (const close of d.querySelectorAll('.dialog-head button')) close.click();
    await VOS.wm.closeAll(true);
    await sleep(100);
  }

  /* Урок формату v2 з двома власними завданнями (див. MISSION-FORMAT.md): перевіряє компілятор умов і підказок. */
  const CUSTOM_LESSON = {
    v: 2, title: 'Автотест власних завдань', ids: ['custom-1', 'custom-2'],
    custom: [
      {
        title: 'Казка на своє місце', icon: 'folder-open',
        items: [
          { key: 'class', type: 'folder', parent: 'desktop', name: 'Наш клас' },
          { key: 'tale', type: 'file', parent: 'desktop', name: 'Казка.txt', content: 'Жили-були дід та баба.' },
        ],
        steps: [
          { text: 'Перетягни «{name:tale}» у папку «{name:class}».', goal: { type: 'fileIn', item: 'tale', folder: 'class' } },
          { text: 'Відкрий папку «{name:class}».', goal: { type: 'folderOpen', folder: 'class' } },
          { text: 'Відкрий казку.', goal: { type: 'fileOpened', item: 'tale' } },
          { text: 'Скопіюй казку на робочий стіл.', goal: { type: 'copiedTo', item: 'tale', folder: 'desktop' } },
        ],
      },
      {
        title: 'Лист і Кошик', icon: 'trash',
        items: [{ key: 'note', type: 'file', parent: 'desktop', name: 'Нотатка.txt', content: 'Привіт!' }],
        steps: [
          { text: 'Перейменуй «{name:note}» на «Мій лист.txt».', goal: { type: 'renamed', item: 'note', name: 'Мій лист.txt' } },
          { text: 'Клацни правою кнопкою на листі й вибери «Видалити».', goal: { type: 'inTrash', item: 'note' } },
          { text: 'Відкрий «Кошик».', goal: { type: 'folderOpen', folder: 'trash' } },
          { text: 'Клацни правою кнопкою на листі й вибери «Відновити».', goal: { type: 'restored', item: 'note' } },
          { text: 'Створи на робочому столі нову папку.', goal: { type: 'folderCreated', in: 'desktop' } },
          { text: 'Знайди в «Документах» щось пошуком: напиши «звіт».', goal: { type: 'searched', query: 'звіт' } },
        ],
      },
    ],
  };
  Object.assign(ACTIONS, {
    // Регресія: перша копія зроблена завчасно й видалена — правильна повторна копія на кроці 4 має зарахуватися.
    'custom-1:0': () => {
      VOS.fs.trash(VOS.fs.copy(state()['item:tale'], 'desktop').id);
      VOS.fs.move(state()['item:tale'], state()['item:class']);
    },
    'custom-1:3': () => VOS.fs.copy(state()['item:tale'], 'desktop'),
    'custom-2:0': () => renameItem('#desk-icons .item[data-id="' + state()['item:note'] + '"]', 'Мій лист.txt'),
    'custom-2:4': () => VOS.fs.createFolder('desktop', 'Скринька'),
    'custom-2:5': async () => {
      VOS.apps.launch('explorer', { folder: 'docs' });
      type(await until(() => q('.win.active[data-app="explorer"] [data-hint="ex-search"]')), 'звіт');
    },
  });

  function base64url(text) {
    let binary = '';
    for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  /** Відкриває Віконце в iframe й починає урок; повертає id тимчасового профілю. */
  async function openSession(hash = '') {
    // Інший запит щоразу: зміна лише хеша не перезавантажила б сторінку.
    frame.src = new URL('../?lang=uk&run=' + Date.now() + hash, location.href).href;
    await new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
    w = frame.contentWindow;
    d = w.document;
    VOS = w.VOS;
    if (w.matchMedia('(pointer: coarse)').matches) log('Увага: сенсорний екран — тест розрахований на мишку.', 'fail');
    if (!await until(() => !d.getElementById('login').hidden, 5000)) throw new Error('не з’явився екран входу');
    d.getElementById('login-form').requestSubmit();
    if (!await until(() => VOS.session.profile && d.body.classList.contains('session'), 5000)) throw new Error('не відкрився робочий стіл');
    VOS.settings.set('sounds', false);
    VOS.bus.on('mission:done', ({ id }) => completed.add(id));
    return VOS.session.profile.id;
  }

  async function cleanup(profileId) {
    try {
      if (VOS.session.profile) await VOS.fs.flush();
      await VOS.db.clearProfile(profileId);
      VOS.store.removeProfileData(profileId);
      localStorage.removeItem('vikontse.classroom');
    } catch (error) { log('Не вдалося прибрати тимчасовий урок: ' + error.message, 'fail'); }
  }

  async function runList(missions, score, beforeEach) {
    for (const mission of missions) {
      try {
        await tidy();
        if (beforeEach) await beforeEach(mission);
        await runMission(mission);
        score.passed++;
      } catch (error) {
        score.failed++;
        log('✗ ' + mission.title + ' (' + mission.id + '): ' + error.message, 'fail');
        VOS.missions.stop();
      }
    }
  }

  /** Окремі сценарії, коли дитина діє не за порядком кроків. */
  async function edgeCases(score) {
    const label = 'Завислий Блокнот закрито одразу (oops-frozen)';
    try {
      await tidy();
      completed.delete('oops-frozen');
      if (!VOS.missions.start('oops-frozen')) throw new Error('місія не запустилася');
      await sleep(250);
      await closeFrozen('.btn-danger');
      if (!await until(() => completed.has('oops-frozen'), 2000)) throw new Error('місія зависла на кроці ' + ((VOS.missions.active?.step ?? -1) + 1));
      score.passed++;
      log('✓ ' + label, 'pass');
    } catch (error) {
      score.failed++;
      log('✗ ' + label + ': ' + error.message, 'fail');
      VOS.missions.stop();
    }
  }

  async function run() {
    logEl.textContent = '';
    summary.textContent = '';
    if (localStorage.getItem('vikontse.classroom')) {
      summary.textContent = 'У цьому браузері вже триває урок Віконця. Завершіть його або відкрийте тест в іншому профілі браузера.';
      summary.className = 'fail';
      return;
    }
    const keep = new URLSearchParams(location.search).has('keep');
    const score = { passed: 0, failed: 0 };
    const builtIn = !only || only.some((id) => id !== 'custom');
    if (builtIn) {
      const profileId = await openSession();
      const missions = VOS.missions.available().filter((m) => !only || only.includes(m.id));
      // Вимкнення завершує сеанс, тому ця місія — остання.
      missions.sort((a, b) => (a.id === 'shutdown') - (b.id === 'shutdown'));
      const last = missions.at(-1)?.id === 'shutdown' ? missions.splice(-1) : [];
      await runList(missions, score);
      if (!only || only.includes('oops-frozen')) await edgeCases(score);
      await runList(last, score);
      if (keep) { window.testResult = score; return; }
      await cleanup(profileId);
    }
    if (!only || only.includes('custom')) {
      log('— Урок за посиланням (формат v2) —');
      const profileId = await openSession('#lesson2=' + base64url(JSON.stringify(CUSTOM_LESSON)));
      const missions = CUSTOM_LESSON.ids.map((id) => VOS.MISSIONS.find((m) => m.id === id));
      if (missions.some((m) => !m)) throw new Error('урок за посиланням не зареєстрував власні завдання');
      // Урок відкривається через Меню → Завдання, а наступні етапи — кнопкою «Далі».
      await runList(missions, score, async (mission) => {
        if (VOS.missions.active?.m.id === mission.id) return;
        if (d.getElementById('helper').hidden) {
          need('#start-btn').click();
          need('#start-menu [data-hint="start-missions"]').click();
        }
        const advance = await until(() => q('#helper .hp-actions .btn-primary'));
        if (!advance) throw new Error('кнопка етапу уроку не з’явилася');
        advance.click();
        if (!await until(() => VOS.missions.active?.m.id === mission.id)) throw new Error('етап уроку не відкрився');
      });
      // Регресія: дії підготовки завдань (setup створює папки) не є відкриттями дитини.
      const credited = VOS.discoveries.found().map((x) => x.id);
      if (credited.includes('folder')) { score.failed++; log('✗ Підготовка завдання зарахувала відкриття: ' + credited.join(', '), 'fail'); }
      else { score.passed++; log('✓ Підготовка завдань не дає відкриттів', 'pass'); }
      if (!keep) await cleanup(profileId);
    }
    summary.textContent = 'Пройдено: ' + score.passed + ', з помилками: ' + score.failed + '.';
    summary.className = score.failed ? 'fail' : 'pass';
    window.testResult = score;
  }

  document.getElementById('run').addEventListener('click', () => run().catch((error) => {
    summary.textContent = 'Тест зупинився: ' + error.message;
    summary.className = 'fail';
    window.testResult = { error: error.message };
  }));
  if (new URLSearchParams(location.search).has('autorun')) document.getElementById('run').click();
})();
