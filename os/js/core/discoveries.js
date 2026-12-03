/* Віконце — «Мої відкриття»: тихо помічаємо перші самостійні дії дитини у вільному дослідженні. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr } = VOS.i18n;
  const { el, bus, store } = VOS;

  /** Таблиця відкриттів: кожне спирається лише на реальну подію шини. */
  const DISCOVERIES = [
    { id: 'minimize', icon: 'minus', title: tr('Згорнути вікно'), text: tr('Вікно згорнуто — воно сховалося на панель задач. На справжньому комп\'ютері так само: вікно нікуди не зникло, його можна повернути.'), match: (t) => t === 'win:minimize' },
    { id: 'maximize', icon: 'square', title: tr('Вікно на весь екран'), text: tr('Вікно розгорнуто на весь екран. На справжньому комп\'ютері так робиться, щоб було видно більше.'), match: (t) => t === 'win:maximize' },
    { id: 'snap', icon: 'layout', title: tr('Вікно до краю'), text: tr('Вікно притулено до половини екрана. На справжньому комп\'ютері так зручно мати поруч два вікна.'), match: (t) => t === 'win:snap' },
    { id: 'resize', icon: 'resize', title: tr('Змінити розмір вікна'), text: tr('Розмір вікна змінено: для цього тягнуть за край. На справжньому комп\'ютері це роблять мишею так само.'), match: (t) => t === 'win:resize' },
    { id: 'restore', icon: 'restore', title: tr('Повернути з Кошика'), text: tr('Файл повернено з Кошика. На справжньому комп\'ютері видалені файли теж спершу лежать у Кошику.'), match: (t) => t === 'fs:restore' },
    { id: 'empty', icon: 'trash-x', title: tr('Очистити Кошик'), text: tr('Кошик очищено. На справжньому комп\'ютері після цього файли зникають назавжди, тож перш ніж очищати, перевір, що там.'), match: (t) => t === 'fs:empty' },
    { id: 'rename', icon: 'pencil', title: tr('Нова назва'), text: tr('Файл або папку перейменовано. На справжньому комп\'ютері назву можна змінити будь-коли.'), match: (t) => t === 'fs:rename' },
    { id: 'folder', icon: 'folder-plus', title: tr('Нова папка'), text: tr('Папку створено. На справжньому комп\'ютері в папках наводять лад, як у шафі з полицями.'), match: (t, d) => t === 'fs:create' && d?.node?.type === 'folder' },
    { id: 'copy', icon: 'copy', title: tr('Копія файла'), text: tr('Копію зроблено. На справжньому комп\'ютері оригінал залишається на місці, а поруч з\'являється його близнюк.'), match: (t) => t === 'fs:copy' },
    { id: 'move', icon: 'folder-open', title: tr('Перенести файл'), text: tr('Файл перенесено в іншу папку. На справжньому комп\'ютері його можна перетягнути мишею.'), match: (t) => t === 'fs:move' },
    { id: 'shortcut', icon: 'link', title: tr('Ярлик'), text: tr('Ярлик створено. На справжньому комп\'ютері це швидкий шлях до файла чи програми, а сам файл лишається на місці.'), match: (t) => t === 'fs:shortcut' },
    { id: 'undo', icon: 'undo', title: tr('Скасувати дію'), text: tr('Останню дію скасовано. На справжньому комп\'ютері для цього є кнопка «Скасувати» або Ctrl+Z.'), match: (t) => t === 'fs:undo' },
    { id: 'extract', icon: 'archive', title: tr('Розпакувати архів'), text: tr('Архів розпаковано. На справжньому комп\'ютері так дістають файли зі стиснутого zip.'), match: (t) => t === 'fs:extract' },
    { id: 'search', icon: 'search', title: tr('Знайти файл'), text: tr('Файл шукають за назвою. На справжньому комп\'ютері пошук допомагає, коли файлів дуже багато.'), match: (t) => t === 'explorer:search' },
    { id: 'menu-search', icon: 'sparkles', title: tr('Пошук у Меню'), text: tr('Програму шукають у Меню. На справжньому комп\'ютері можна просто почати друкувати її назву.'), match: (t) => t === 'start:search' },
    { id: 'explain', icon: 'help', title: tr('Що це?'), text: tr('Пояснення показано. На справжньому комп\'ютері теж є підказки — головне не соромитися питати.'), match: (t) => t === 'explain:show' },
    { id: 'wallpaper', icon: 'palette', title: tr('Нові шпалери'), text: tr('Шпалери змінено. На справжньому комп\'ютері робочий стіл можна зробити таким, як подобається.'), match: (t) => t === 'settings:wallpaper' },
    { id: 'pocket', icon: 'pocket', title: tr('Кишеня'), text: tr('Кишеня відкрита — там усе, що скопійовано. На справжньому комп\'ютері це буфер обміну: він тримає скопійоване, щоб вставити.'), match: (t) => t === 'pocket:open' },
    { id: 'calendar', icon: 'calendar', title: tr('Календар'), text: tr('Календар відкрито. На справжньому комп\'ютері його видно, якщо натиснути на годинник.'), match: (t) => t === 'calendar:open' },
    { id: 'save', icon: 'save', title: tr('Зберегти роботу'), text: tr('Роботу збережено. На справжньому комп\'ютері зберігати треба, щоб файл не пропав.'), match: (t) => t === 'notepad:save' || t === 'paint:save' },
    { id: 'switch', icon: 'windows', title: tr('Перемкнути вікно'), text: tr('Вікно перемкнуто на панелі задач. На справжньому комп\'ютері так переходять між відкритими програмами.'), match: (t) => t === 'taskbar:switch' },
  ];

  const total = DISCOVERIES.length;
  const foundMap = () => store.get('discoveries', {}) || {};
  const found = () => DISCOVERIES.filter((d) => foundMap()[d.id]);
  const count = () => found().length;

  function onEvent(data, type) {
    if (VOS.missions?.active || VOS.missions?.preparing || VOS.drafts?.restoring || !VOS.session?.profile) return;
    if (type === 'discovery:found' || type.startsWith('mission:')) return;
    const map = foundMap();
    const hit = DISCOVERIES.find((d) => !map[d.id] && d.match(type, data || {}));
    if (!hit) return;
    map[hit.id] = Date.now();
    store.set('discoveries', map);
    bus.emit('discovery:found', { id: hit.id });
  }

  /** Розділ для панелі Совеня й програми «Завдання». */
  /** Знайдені відкриття — картками; незнайдені не захаращують панель: лише лічильник і запрошення шукати. */
  function panelSection() {
    const map = foundMap();
    const text = el('p.disc-text', { role: 'status', hidden: true });
    const grid = el('div.disc-grid');
    const found = DISCOVERIES.filter((d) => map[d.id]);
    found.forEach((d) => {
      const card = el('button.disc-card.found', { type: 'button', 'aria-label': d.title },
        el('span.disc-ico', VOS.icon(d.icon, 28)), el('b', d.title));
      const show = () => { text.hidden = false; text.textContent = d.text; };
      card.addEventListener('click', show);
      card.addEventListener('focus', show);
      grid.append(card);
    });
    const left = total - found.length;
    const invite = left
      ? el('p.disc-left', VOS.icon('search'), ' ', found.length
        ? tr('Ще не знайдено: {n}. Досліджуй Віконце!', { n: left })
        : tr('Тут з’являтимуться твої відкриття. Досліджуй Віконце: відкривай вікна, створюй папки, шукай файли!'))
      : el('p.disc-left', VOS.icon('st-star'), ' ', tr('Усі відкриття знайдено — ось це дослідження!'));
    return el('section.disc-section',
      el('h3', tr('Відкриття цього уроку: {n} з {total}', { n: found.length, total })), found.length ? grid : null, text, invite);
  }

  bus.on('*', onEvent);

  VOS.discoveries = { list: () => DISCOVERIES, found, count, total, panelSection };
})();
