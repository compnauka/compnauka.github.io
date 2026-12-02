/* Віконце — реєстр програм і асоціації файлів. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr } = VOS.i18n;
  const registry = new Map();
  const fileHandlers = new Map();

  const CATEGORIES = [
    { id: 'write', name: tr('Тексти'), icon: 'pencil' },
    { id: 'draw', name: tr('Малювання'), icon: 'palette' },
    { id: 'think', name: tr('Числа й схеми'), icon: 'calculator' },
    { id: 'games', name: tr('Ігри'), icon: 'gamepad' },
    { id: 'mouse', name: tr('Мишка'), icon: 'mouse' },
    { id: 'typing', name: tr('Клавіатура'), icon: 'keyboard' },
    { id: 'computer', name: tr('Файли й система'), icon: 'computer' },
  ];

  /** openExts задає розширення, які програма відкриває за замовчуванням. */
  function register(def) {
    if (!def.id || registry.has(def.id)) throw new Error('Invalid or duplicate app id: ' + def.id);
    if (!CATEGORIES.some(category => category.id === def.category)) throw new Error('Unknown category for app: ' + def.id);
    const app = { ...def, sourceName: def.name, name: tr(def.name) };
    const extensions = new Set((def.openExts || []).map(ext => ext.toLowerCase().replace(/^\./, '')));
    for (const ext of extensions) {
      if (!ext || ext === 'zip' || fileHandlers.has(ext)) throw new Error('Invalid or duplicate default file extension for ' + app.id + ': ' + ext);
    }
    if (!app.launch && app.url) {
      app.launch = (args) => {
        const win = VOS.wm.open({
          app: app.id, title: app.name, icon: app.icon, url: app.url,
          width: app.width || 960, height: app.height || 640, minWidth: 320, minHeight: 240,
          singleton: app.singleton === false ? null : app.id,
        });
        if (args && args.file && VOS.bridge) VOS.bridge.feed(win, args.file); // файл з Віконця → у програму сайту
        return win;
      };
    }
    if (typeof app.launch !== 'function') throw new Error('Missing launcher for app: ' + app.id);
    registry.set(app.id, app);
    for (const ext of extensions) fileHandlers.set(ext, app.id);
    return app;
  }

  const get = (id) => registry.get(id) || null;
  const name = (id) => get(id)?.name || tr('Невідома програма');
  const list = (cat) => [...registry.values()].filter((a) => !a.hidden && (!cat || a.category === cat));

  function launch(id, args) {
    const a = get(id);
    if (!a) {
      VOS.dialog.error(tr('Програму не знайдено. Можливо, її видалили.'));
      return null;
    }
    VOS.bus.emit('app:launch', { app: id, args: args || null });
    try {
      return a.launch(args || {});
    } catch (e) {
      console.error(e);
      VOS.dialog.error(tr('Програма «') + a.name + tr('» не змогла запуститися.'));
      return null;
    }
  }


  function openNode(id) {
    const n = VOS.fs.get(id);
    if (!n) return;
    if (VOS.fs.isInTrash(id)) {
      VOS.dialog.alert(tr('Цей об\'єкт лежить у кошику. Щоб відкрити його, спочатку віднови: права кнопка → «Відновити».'), { title: tr('Кошик'), icon: 'trash' });
      return;
    }
    if (n.type === 'folder') return launch('explorer', { folder: id });
    if (n.type === 'link') {
      if (!n.targetId) return launch(n.app, n.args || {});
      const target = VOS.fs.get(n.targetId);
      if (!target || target.type === 'link' || VOS.fs.isInTrash(n.targetId)) {
        VOS.dialog.alert(tr('Не вдалося відкрити ярлик. Перевір, чи оригінал ще існує і чи його немає в кошику.'), { title: tr('Ярлик'), icon: 'link' });
        return;
      }
      const opened = openNode(target.id);
      const report = (result) => {
        if (result) VOS.bus.emit('file:shortcut-open', { id, targetId: target.id });
        return result;
      };
      return opened instanceof Promise ? opened.then(report) : report(opened);
    }
    const ext = VOS.fs.ext(n.name);
    if (ext === 'zip') return VOS.transfer.extractZip(id);
    const app = fileHandlers.get(ext);
    if (app) {
      const win = launch(app, { file: id });
      if (win) VOS.bus.emit('file:open', { fileId: id, app, winId: win.id });
      return win;
    }
    VOS.dialog.alert(tr('Не знаю, якою програмою відкрити файл «') + n.name + '».', { title: tr('Невідомий тип файлу'), icon: 'file-unknown' });
  }

  VOS.apps = { CATEGORIES, register, get, name, list, launch, openNode };
})();
