/* Віконце — «Машина часу»: точки відновлення файлової системи.
   Знімок = повна копія вузлів (з умістом). Лежить в IndexedDB (таблиця 'snapshots'), у режимі
   попереднього перегляду — лише в пам'яті. Зірочки за завдання й налаштування не чіпаємо. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr } = VOS.i18n;
  const { el, bus, store } = VOS;

  const MAX = 3; // автоматична точка + найновіші ручні
  let memory = []; // знімки для режиму перегляду (store.temporary)
  let memoryN = 0;

  const usesMemory = () => !!store.temporary;
  const usable = () => usesMemory() || (VOS.fs.backend === 'idb' && 'indexedDB' in window);

  async function list() {
    if (!usable()) throw new Error('unavailable');
    if (usesMemory()) return memory.slice();
    return VOS.db.listSnapshots(store.profileId);
  }

  /** Зберігає поточний стан; зайві ручні точки (найстаріші) видаляє. */
  async function save({ auto = false, label } = {}) {
    const existing = await list();
    const rec = {
      n: existing.reduce((m, r) => Math.max(m, r.n), 0) + 1,
      ts: Date.now(),
      label: label || tr('Моя точка'),
      auto,
      nodes: VOS.fs.snapshot(),
    };
    rec.count = rec.nodes.filter((n) => n.type === 'file').length;
    const all = [...existing, rec];
    const autos = all.filter((r) => r.auto).length;
    const manual = all.filter((r) => !r.auto).sort((a, b) => a.n - b.n);
    const drop = manual.slice(0, Math.max(0, manual.length - (MAX - autos)));
    if (usesMemory()) {
      memory = all.filter((r) => !drop.includes(r));
    } else {
      await VOS.db.saveSnapshot(store.profileId, rec, drop.map((r) => r.key));
    }
    bus.emit('timemachine:save', { n: rec.n });
    return rec;
  }

  /** Повертає файли до точки rec. */
  async function restore(rec, keepWindow) {
    if (VOS.missions?.active) VOS.missions.stop();
    for (const win of VOS.wm.list()) {
      if (win.id !== keepWindow) await win.close(true);
    }
    await VOS.fs.restoreSnapshot(rec.nodes);
    bus.emit('timemachine:restore', { ts: rec.ts });
  }

  // Перша точка — на початку уроку (не в режимі перегляду вчителя)
  bus.on('session:start', async () => {
    if (store.temporary || !usable()) return;
    try {
      const existing = await list();
      if (!existing.length) await save({ auto: true, label: tr('Початковий стан') });
    } catch (e) { console.warn('[timemachine]', e); }
  });

  function launch() {
    const body = el('div.tm-body');
    const feedback = el('p.set-note', { role: 'status', hidden: true });
    const root = el('div.app-timemachine', feedback, body);

    async function render() {
      body.innerHTML = '';
      if (!usable()) {
        body.append(el('p.set-note', VOS.icon('alert'), ' ', tr('Точки відновлення недоступні в цьому браузері.')));
        return;
      }
      let recs;
      try { recs = (await list()).sort((a, b) => b.n - a.n); }
      catch (e) {
        body.append(el('p.set-note', VOS.icon('alert'), ' ', tr('Не вдалося прочитати збережені точки.')));
        return;
      }
      const saveBtn = el('button.btn.btn-primary', { type: 'button' }, VOS.icon('save'), ' ', tr('Створити точку відновлення'));
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        try {
          await save();
        } catch (e) {
          console.error(e);
          VOS.dialog.error(tr('Не вдалося створити точку відновлення. Перевір вільне місце.'));
        }
        if (root.isConnected) render();
      });
      body.append(saveBtn);
      if (!recs.length) body.append(el('p.set-note', tr('Точок відновлення ще немає.')));
      const ul = el('ul.tm-list');
      recs.forEach((rec) => {
        const btn = el('button.btn', { type: 'button' }, VOS.icon('refresh'), ' ', tr('Відновити'));
        btn.addEventListener('click', async () => {
          const yes = await VOS.dialog.confirm(
            tr('Відновити файли станом на {date}? Пізніші зміни у файлах буде втрачено, відкриті програми закриються.', { date: VOS.fmtDate(rec.ts) }),
            { title: tr('Відновлення файлів'), okText: tr('Відновити'), danger: true, icon: 'alert' });
          if (!yes) return;
          btn.disabled = true;
          try {
            await restore(rec, win.id);
            feedback.hidden = false;
            feedback.textContent = tr('Файли відновлено станом на {date}.', { date: VOS.fmtDate(rec.ts) });
          } catch (e) {
            console.error(e);
            VOS.dialog.error(tr('Не вдалося повернути файли. Спробуй ще раз.'));
          } finally {
            btn.disabled = false;
          }
        });
        ul.append(el('li.tm-item',
          el('span.tm-info', el('b', rec.auto ? tr('Початковий стан') : rec.label), el('small', VOS.fmtDate(rec.ts) + ' · ' + rec.count + ' ' + VOS.plural(rec.count, tr('файл'), tr('файли'), tr('файлів')))),
          btn));
      });
      body.append(ul);
    }

    const win = VOS.wm.open({
      app: 'timemachine', singleton: 'timemachine', title: tr('Точки відновлення'), icon: 'clock', content: root, width: 480, height: 460, minWidth: 320, minHeight: 300,
      onReopen: () => render(),
    });
    render();
    return win;
  }

  VOS.apps.register({ id: 'timemachine', name: 'Точки відновлення', icon: 'clock', color: '#7950f2', category: 'computer', hidden: true, launch });
  VOS.timemachine = { list, save, restore };
})();
