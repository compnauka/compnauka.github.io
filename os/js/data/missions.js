/* Віконце — перелік навчальних завдань.
   Кожен крок: text і touchText — інструкції, tip — порада, hint — що підсвітити (селектор, масив або функція),
   check(type, data, ctx) — виконання за подією; ready(ctx) — вже виконано за станом.
   resumeStep(step, state, hasDraft) — крок після перезавантаження з урахуванням відновленої чернетки. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr } = VOS.i18n;
  const fs = () => VOS.fs;

  const deskItem = (pred) => () => {
    const n = fs().children('desktop').find(pred);
    return n ? document.querySelector('#desk-icons .item[data-id="' + n.id + '"]') : null;
  };
  const deskLink = (app) => deskItem((n) => n.type === 'link' && n.app === app);
  const itemHint = (key, area = '#desk-icons') => (ctx) => area + ' .item[data-id="' + ctx.state[key] + '"]';
  const fileInFiles = itemHint('file', '.win[data-app="explorer"]');
  const itemActions = (item) => (ctx) => item(ctx) + ' [data-hint="item-actions"]';
  const nameOf = (ctx, key) => fs().get(ctx.state[key])?.name || ctx.state[key + 'Name'] || '';
  const startApp = (app) => ['[data-hint="start-' + app + '"]', '#start-btn'];
  const winOf = (app, sel) => '.win.active[data-app="' + app + '"] ' + sel;
  // Як на справжньому комп'ютері: мишкою — права кнопка на самому значку, пальцем — кнопка «Дії» (або утримання).
  const touchMQ = window.matchMedia('(pointer: coarse)');
  const menuOn = (item) => (ctx) => touchMQ.matches ? itemActions(item)(ctx) : item(ctx);
  const bgMenuIn = (area, button) => () => touchMQ.matches ? button : area;
  const desktopMenu = bgMenuIn('#desk-icons', '[data-hint="desktop-actions"]');
  const explorerMenu = bgMenuIn(winOf('explorer', '.ex-items'), winOf('explorer', '[data-hint="explorer-actions"]'));
  // recorded: false — текст кроку змінено після запису озвучення; до нового запису звучить голос браузера.
  const opened = (app) => (t, d) => (t === 'win:open' || t === 'win:focus') && d.app === app;
  const closed = (app) => (t, d) => t === 'win:close' && d.app === app;
  const nameIs = (n, name) => n && n.name.toLocaleLowerCase('uk').trim() === name.toLocaleLowerCase('uk');
  const inFolder = (id, folder) => fs().get(id)?.parent === folder;
  const folderIsOpen = (folder) => !!folder && VOS.wm.byApp('explorer').some((win) => !win.minimized && win.explorer?.folder === folder);
  const clipboardHas = (id) => VOS.ui.clipboard?.op === 'copy' && VOS.ui.clipboard.ids.includes(id);
  const captureCopy = (t, d, state, folder) => {
    if (t === 'fs:copy' && d.source.id === state.file && d.node.parent === folder) state.copied = d.node.id;
  };
  const copiedTo = (state, folder) => !!state.copied && inFolder(state.copied, folder);
  const trackedWindow = (event) => (t, d, { state }) => t === event && d.winId === state.win;

  const resumeSavedFile = (folder, nextStep) => (step, state, hasDraft) => {
    if (step >= 3 && inFolder(state.file, folder)) return nextStep;
    if (hasDraft && step < 3) return step;
    delete state.draws;
    return 0;
  };

  function practiceFile(ctx, name, content) {
    const file = fs().createFile('desktop', name, content);
    ctx.state.file = file.id;
    ctx.state.fileName = file.name;
  }

  function savedIn(app, folder) {
    return (t, d, ctx) => {
      if (t !== app + ':save' || d.node.parent !== folder || d.winId !== ctx.state.win) return false;
      ctx.state.file = d.node.id;
      ctx.state.fileName = d.node.name;
      return true;
    };
  }
  const wrongSave = (app, folder) => (t, d, { state }) => t === app + ':save' && d.winId === state.win && d.node.parent !== folder
    ? tr('Файл збережено в іншій папці. Скористайся «Зберегти як…» і вибери папку з інструкції.') : '';

  const openedFile = (t, d, ctx) => t === 'file:open' && d.fileId === ctx.state.file;
  const openedFolder = (folder) => (t, d) => t === 'explorer:open' && d.folder === folder;
  const fileAction = (event) => (t, d, ctx) => t === event && d.node?.id === ctx.state.file;
  const newWindow = (app, allowFocus = false) => (t, d, ctx) => {
    if ((t !== 'win:open' && (!allowFocus || t !== 'win:focus')) || d.app !== app) return false;
    ctx.state.win = d.winId;
    return true;
  };
  const closedWindow = (t, d, ctx) => t === 'win:close' && d.winId === ctx.state.win;

  const place = (folder) => ['.win.active [data-hint="place-' + folder + '"]', deskLink('explorer')];
  const openImages = { text: tr('Відкрий «Комп\'ютер», тоді вибери «Малюнки».'), hint: place('pics'), ready: () => folderIsOpen('pics'), check: openedFolder('pics') };
  const searchBox = winOf('explorer', '[data-hint="ex-search"]');
  const revealFileHint = (ctx) => winOf('explorer', '[data-id="' + ctx.state.file + '"] [data-hint="ex-reveal"]');
  const foundFile = (t, d, ctx) => t === 'explorer:reveal' && d.fileId === ctx.state.file;
  const fileStem = (ctx) => fs().baseName(nameOf(ctx, 'file'));

  function searchImages(t, d, ctx) {
    if (t !== 'explorer:search' || d.folder !== 'pics') return false;
    const query = d.query.trim().normalize('NFC').toLocaleLowerCase('uk');
    return query.length >= Math.min(2, fileStem(ctx).length) && nameOf(ctx, 'file').normalize('NFC').toLocaleLowerCase('uk').includes(query);
  }

  function journeySorting(state) {
    return sortingResult({ folder: state.folder, destinations: [state.docs, state.pics],
      files: [[state.file, state.docs], [state.notes, state.docs], [state.picture, state.pics]] });
  }

  function journeyEdited(state) {
    const content = fs().get(state.file)?.content.trim();
    return !!content && content.startsWith(state.original) && content.length > state.original.length;
  }

  function practicePicture() {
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
  }

  function sortingResult(state) {
    const vfs = fs();
    const folder = vfs.get(state.folder);
    const foldersReady = folder && !vfs.isInTrash(folder.id)
      && state.destinations.every((id) => vfs.get(id)?.parent === folder.id);
    let count = 0;
    let misplaced = false;
    let missing = !foldersReady;
    for (const [id, destination] of state.files) {
      const file = vfs.get(id);
      if (!file || vfs.isInTrash(id)) missing = true;
      else if (foldersReady && file.parent === destination) count++;
      else if (file.parent !== state.folder) misplaced = true;
    }
    return { count, misplaced, missing };
  }

  function sortingMission({ id, title, desc, folders, files, instruction }) {
    return {
      id, icon: 'folder-open', title, desc,
      setup: ({ state }) => {
        const samples = files.map(([name, folder, content]) => [name, folder, typeof content === 'function' ? content() : content]);
        const root = fs().createFolder('desktop', title);
        state.folder = root.id;
        state.folderName = root.name;
        state.destinations = folders.map((name) => fs().createFolder(root.id, name).id);
        state.files = samples.map(([name, folder, content]) => [fs().createFile(root.id, name, content).id, state.destinations[folder]]);
      },
      steps: [
        {
          text: (ctx) => tr('Відкрий на робочому столі папку «') + nameOf(ctx, 'folder') + '».',
          hint: [itemHint('folder'), itemHint('folder', '.win.active[data-app="explorer"]'), '#show-desktop'],
          ready: ({ state }) => folderIsOpen(state.folder),
          check: (t, d, { state }) => t === 'explorer:open' && d.folder === state.folder,
        },
        {
          text: instruction,
          tip: tr('Перетягни файл на папку. Або в «Діях» файла обери «Вирізати», а в «Діях» папки — «Вставити сюди».'),
          hint: winOf('explorer', '.ex-items'),
          status: ({ state }) => {
            const { count, misplaced, missing } = sortingResult(state);
            const progress = tr('Файлів на місці: ') + count + tr(' з ') + state.files.length + '.';
            const help = missing ? tr(' Перевір Кошик або натисни «Спочатку», щоб отримати новий набір.')
              : misplaced ? tr(' Перевір файли, які ти вже перемістив.') : '';
            return progress + help;
          },
          ready: ({ state }) => sortingResult(state).count === state.files.length,
        },
      ],
    };
  }

  VOS.MISSIONS = [
    {
      id: 'start', icon: 'menu', title: tr('Привіт, «Меню»!'), desc: tr('Відкриваємо програму через «Меню».'),
      steps: [
        { text: tr('Натисни кнопку «Меню» у лівому нижньому куті екрана.'), hint: '#start-btn', check: (t) => t === 'start:open' },
        { text: tr('Знайди в меню «Калькулятор» і натисни на нього.'), tip: tr('Він є серед «Закріплених» програм.'), hint: startApp('calculator'), check: opened('calculator') },
        { text: tr('Порахуй щось. Наприклад, натисни 2, плюс, 3 і «дорівнює».'), hint: '.win[data-app="calculator"] .calc-key.eq', check: (t) => t === 'calc:result' },
        { text: tr('Закрий вікно кнопкою з хрестиком у правому верхньому куті вікна.'), hint: '.win[data-app="calculator"] .win-close', check: closed('calculator') },
      ],
    },
    {
      id: 'buttons', icon: 'window', title: tr('Чарівні кнопки вікна'), desc: tr('Згортаємо, розгортаємо й закриваємо вікно.'),
      steps: [
        { text: tr('Відкрий «Блокнот» зі значка на робочому столі.'), hint: [deskLink('notepad'), '#start-btn'], check: newWindow('notepad', true) },
        { text: tr('Згорни вікно кнопкою з рисочкою. Воно сховається на панель задач.'), hint: winOf('notepad', '.win-min'), check: trackedWindow('win:minimize') },
        { text: tr('Поверни вікно: натисни на його кнопку на панелі задач унизу.'), hint: '.task-btn.min[data-app="notepad"]', check: trackedWindow('win:unminimize') },
        { text: tr('Розгорни вікно на весь екран кнопкою з квадратиком.'), hint: winOf('notepad', '.win-max'), skipCompact: true, check: trackedWindow('win:maximize') },
        { text: tr('Поверни звичайний розмір кнопкою з двома квадратиками.'), hint: winOf('notepad', '.win-max'), skipCompact: true, check: trackedWindow('win:restore') },
        { text: tr('Закрий вікно кнопкою з хрестиком.'), hint: '.win[data-app="notepad"] .win-close', check: closedWindow },
      ],
    },
    {
      id: 'drag', icon: 'hand', title: tr('Вікна-мандрівники'), desc: tr('Розміщуємо вікно на екрані або повертаємо його з панелі задач.'),
      steps: [
        { text: tr('Відкрий «Калькулятор» (через «Меню» або робочий стіл).'), hint: [deskLink('calculator'), '#start-btn'], check: newWindow('calculator', true) },
        { text: tr('Перетягни Калькулятор за заголовок в інше місце.'), hint: winOf('calculator', '.win-titlebar'), skipCompact: true, check: trackedWindow('win:move') },
        { text: tr('Зміни розмір вікна: потягни за його правий нижній кут.'), hint: winOf('calculator', '.rs-se'), skipCompact: true, check: trackedWindow('win:resize') },
        { text: tr('Перетягни вікно за заголовок до самого лівого краю екрана — воно займе половину екрана.'), hint: winOf('calculator', '.win-titlebar'), skipCompact: true, check: (t, d, { state }) => t === 'win:snap' && d.winId === state.win && d.side === 'left' },
        { text: tr('Згорни Калькулятор кнопкою з рисочкою.'), hint: winOf('calculator', '.win-min'), compactOnly: true, check: trackedWindow('win:minimize') },
        { text: tr('Поверни Калькулятор кнопкою на панелі задач.'), hint: '.task-btn.min[data-app="calculator"]', compactOnly: true, check: trackedWindow('win:unminimize') },
        { text: tr('Закрий вікно.'), hint: winOf('calculator', '.win-close'), check: closedWindow },
      ],
    },
    {
      id: 'folder', icon: 'folder', title: tr('Моя перша папка'), desc: tr('Створюємо й перейменовуємо папку.'),
      setup: (ctx) => { ctx.state.folderName = fs().uniqueName('desktop', tr('Мої роботи')); },
      resumeStep: (step, state) => fs().get(state.folder) ? Math.min(step, 2) : 0,
      steps: [
        {
          text: tr('Клацни правою кнопкою на робочому столі. Обери «Створити», а потім «Папку».'),
          touchText: tr('На робочому столі натисни «Дії», потім «Створити» й «Папку».'),
          hint: ['[data-hint="create-folder"]', '[data-hint="create"]', desktopMenu],
          check: (t, d, ctx) => {
            if (t !== 'fs:create' || d.node.type !== 'folder' || d.node.parent !== 'desktop') return false;
            ctx.state.folder = d.node.id;
            return true;
          },
        },
        {
          text: (ctx) => tr('Напиши назву «') + ctx.state.folderName + tr('» і натисни Enter.'),
          touchText: (ctx) => tr('Напиши назву «') + ctx.state.folderName + tr('» і торкнися будь-де поруч (або натисни Enter).'),
          tip: tr('Якщо поле назви закрилося, відкрий дії папки й обери «Перейменувати».'),
          hint: ['[data-hint="rename"]', itemHint('folder')],
          ready: ({ state }) => inFolder(state.folder, 'desktop') && nameIs(fs().get(state.folder), state.folderName),
        },
        {
          text: (ctx) => tr('Відкрий папку «') + ctx.state.folderName + '».',
          hint: itemHint('folder'),
          check: (t, d, ctx) => {
            if (t !== 'explorer:open' || d.folder !== ctx.state.folder) return false;
            ctx.state.win = d.winId;
            return true;
          },
        },
        { text: tr('Закрий вікно папки.'), hint: winOf('explorer', '.win-close'), check: closedWindow },
      ],
    },
    {
      id: 'notepad', icon: 'notebook', title: tr('Пишемо в Блокноті'), desc: tr('Пишемо текст і зберігаємо його у файл.'),
      resumeStep: resumeSavedFile('docs', 4),
      steps: [
        { text: tr('Відкрий «Блокнот».'), hint: [deskLink('notepad'), '#start-btn'], check: newWindow('notepad') },
        { text: tr('Напиши, що тобі подобається робити.'), hint: winOf('notepad', '.np-text'), check: (t, d, ctx) => t === 'notepad:input' && d.winId === ctx.state.win && d.length >= 5 },
        { text: tr('Натисни «Зберегти». Напиши нову назву й збережи файл у «Документах».'), tip: tr('Якщо зберіг не туди, відкрий «Файл» → «Зберегти як…».'), hint: ['.file-picker [data-id="docs"]', winOf('notepad', '[data-hint="np-savebtn"]')], check: savedIn('notepad', 'docs'), feedback: wrongSave('notepad', 'docs') },
        { text: tr('Закрий Блокнот.'), hint: winOf('notepad', '.win-close'), check: closedWindow },
        { text: tr('Відкрий «Комп\'ютер», а тоді папку «Документи».'), hint: ['.win[data-app="explorer"] [data-hint="place-docs"]', deskLink('explorer')], ready: () => folderIsOpen('docs'), check: openedFolder('docs') },
        { text: (ctx) => tr('Відкрий свій файл «') + nameOf(ctx, 'file') + '».', hint: fileInFiles, check: openedFile },
      ],
    },
    {
      id: 'paint', icon: 'palette', title: tr('Маленький художник'), desc: tr('Малюємо й зберігаємо малюнок.'),
      resumeStep: resumeSavedFile('pics', 4),
      steps: [
        { text: tr('Відкрий програму «Малюнок».'), hint: [deskLink('paint'), '#start-btn'], check: newWindow('paint') },
        { text: tr('Зроби щонайменше три штрихи. Можеш змінювати колір і інструмент.'), hint: winOf('paint', '.pt-palette'), check: (t, d, ctx) => t === 'paint:draw' && d.winId === ctx.state.win && (ctx.state.draws = (ctx.state.draws || 0) + 1) >= 3 },
        { text: tr('Натисни «Зберегти». Напиши нову назву й збережи файл у «Малюнках».'), hint: ['.file-picker .btn-primary', winOf('paint', '[data-hint="pt-savebtn"]')], check: savedIn('paint', 'pics'), feedback: wrongSave('paint', 'pics') },
        { text: tr('Закрий «Малюнок».'), hint: winOf('paint', '.win-close'), check: closedWindow },
        { text: tr('Відкрий «Комп\'ютер», а тоді папку «Малюнки».'), hint: ['.win[data-app="explorer"] [data-hint="place-pics"]', deskLink('explorer')], ready: () => folderIsOpen('pics'), check: openedFolder('pics') },
        { text: (ctx) => tr('Відкрий свій малюнок «') + nameOf(ctx, 'file') + '».', hint: fileInFiles, check: openedFile },
      ],
    },
    {
      id: 'trash', icon: 'trash', title: tr('Кошик'), desc: tr('Відновлюємо файл із кошика й видаляємо його назавжди.'),
      setup: (ctx) => practiceFile(ctx, tr('Тренування — Кошик.txt'), tr('Цей навчальний файл можна видалити.')),
      resumeStep: (step) => step === 2 ? 1 : step,
      steps: [
        {
          text: (ctx) => tr('Перетягни файл «') + nameOf(ctx, 'file') + tr('» на «Кошик».'),
          touchText: (ctx) => tr('Біля файла «') + nameOf(ctx, 'file') + tr('» натисни «Дії» → «Видалити».'),
          hint: ['[data-hint="delete"]', menuOn(itemHint('file')), itemHint('file')],
          check: fileAction('fs:trash'),
        },
        { text: tr('Відкрий «Кошик» на робочому столі.'), hint: deskItem((n) => n.id === 'link-trash'), ready: () => folderIsOpen('trash'), check: openedFolder('trash') },
        {
          text: (ctx) => tr('Клацни правою кнопкою мишки на «{name}» і вибери «Відновити».', { name: nameOf(ctx, 'file') }),
          touchText: (ctx) => tr('Утримуй палець на «{name}», доки з’являться дії, і вибери «Відновити».', { name: nameOf(ctx, 'file') }),
          tip: tr('Якщо не виходить, біля файла є кнопка «Дії».'),
          recorded: false,
          hint: ['[data-hint="restore"]', menuOn(fileInFiles), fileInFiles],
          ready: ({ state }) => inFolder(state.file, 'desktop'), check: fileAction('fs:restore'),
        },
        {
          text: (ctx) => tr('Знову видали зі столу файл «') + nameOf(ctx, 'file') + '».',
          tip: tr('Перетягни його на «Кошик» або виділи й натисни клавішу Delete.'),
          hint: ['[data-hint="delete"]', menuOn(itemHint('file')), itemHint('file')],
          check: fileAction('fs:trash'),
        },
        {
          text: (ctx) => tr('У «Кошику» клацни правою кнопкою на «{name}» й обери «Видалити назавжди».', { name: nameOf(ctx, 'file') }),
          touchText: (ctx) => tr('У «Кошику» утримуй палець на «{name}» й обери «Видалити назавжди».', { name: nameOf(ctx, 'file') }),
          tip: tr('Підтвердь видалення лише цього тренувального файла.'),
          recorded: false,
          hint: ['[data-hint="delete-forever"]', menuOn(fileInFiles), fileInFiles, deskItem((n) => n.id === 'link-trash')],
          check: fileAction('fs:delete'),
        },
      ],
    },
    {
      id: 'order', icon: 'folder-open', title: tr('Порядок на столі'), desc: tr('Перекладаємо файл у папку.'),
      setup: (ctx) => {
        const folder = fs().createFolder('desktop', tr('Тренування — Навчання'));
        ctx.state.folder = folder.id;
        ctx.state.folderName = folder.name;
        practiceFile(ctx, tr('Тренування — Казка.txt'), tr('Жили-були дід та баба, і була в них курочка Ряба…'));
      },
      steps: [
        {
          text: (ctx) => tr('Перетягни «') + nameOf(ctx, 'file') + tr('» на папку «') + nameOf(ctx, 'folder') + '».',
          touchText: (ctx) => tr('Утримуй палець на «{file}» і вибери «Вирізати». Потім утримуй палець на папці «{folder}» і вибери «Вставити сюди».', { file: nameOf(ctx, 'file'), folder: nameOf(ctx, 'folder') }),
          tip: tr('Ще один спосіб: виділи файл, натисни Ctrl+X, відкрий папку й натисни Ctrl+V.'),
          recorded: false,
          hint: (ctx) => {
            const item = VOS.ui.clipboard?.op === 'cut' && VOS.ui.clipboard.id === ctx.state.file ? itemHint('folder') : itemHint('file');
            return touchMQ.matches ? itemActions(item)(ctx) : item(ctx);
          },
          ready: ({ state }) => inFolder(state.file, state.folder),
        },
        { text: (ctx) => tr('Відкрий папку «') + nameOf(ctx, 'folder') + '».', hint: itemHint('folder'), ready: ({ state }) => folderIsOpen(state.folder) },
        { text: tr('Відкрий казку і прочитай її.'), hint: fileInFiles, check: openedFile },
      ],
    },
    sortingMission({
      id: 'sort-by-type', title: tr('Файли за типом'), desc: tr('Розкладаємо тексти, таблиці й малюнки.'),
      folders: [tr('Тексти'), tr('Таблиці'), tr('Малюнки')],
      files: [
        [tr('Розклад.txt'), 0, tr('У понеділок читаємо, у вівторок малюємо.')],
        [tr('Книжки.csv'), 1, tr('Назва,Кількість\nКазки,4\nВірші,3')],
        [tr('Нічна зірка.png'), 2, practicePicture],
        [tr('План виставки.txt'), 0, tr('Підготуємо роботи й запросимо гостей.')],
        [tr('Матеріали.csv'), 1, tr('Матеріал,Кількість\nПапір,12\nОлівці,6')],
        [tr('Запрошення.txt'), 0, tr('Запрошуємо на виставку шкільних робіт!')],
      ],
      instruction: tr('Розклади файли за розширенням. Тексти .txt — у «Тексти», таблиці .csv — у «Таблиці», малюнки .png — у «Малюнки».'),
    }),
    sortingMission({
      id: 'sort-by-topic', title: tr('Файли за темою'), desc: tr('Розділяємо матеріали екскурсії та спортивного дня.'),
      folders: [tr('Екскурсія'), tr('Спортивний день')],
      files: [
        [tr('Маршрут.txt'), 0, tr('Зустрінемося біля школи й підемо до музею.')],
        [tr('Естафета.txt'), 1, tr('Передавай естафетну паличку наступному учаснику команди.')],
        [tr('Що взяти.txt'), 0, tr('Для походу в музей знадобляться блокнот і олівець.')],
        [tr('Результати.csv'), 1, tr('Команда,Бали\nСині,5\nЗелені,4')],
        [tr('Зупинки.csv'), 0, tr('Місце,Час\nШкола,09:00\nМузей,10:00')],
        [tr('Розминка.txt'), 1, tr('Перед змаганнями зробимо кілька вправ.')],
      ],
      instruction: tr('Перемісти матеріали про музей у «Екскурсію», а матеріали про змагання — у «Спортивний день». Якщо назва не підказує тему, відкрий файл і прочитай його.'),
    }),
    sortingMission({
      id: 'sort-by-year', title: tr('Файли за роком'), desc: tr('Знаходимо рік у назві файла й розкладаємо роботи.'),
      folders: ['2025', '2026'],
      files: [
        [tr('План_2026.txt'), 1, tr('План виставки на 2026 рік.')],
        [tr('Зірка_2025.png'), 0, practicePicture],
        [tr('Учасники_2026.csv'), 1, tr('Робота,Клас\nМалюнок,3\nЛистівка,4')],
        [tr('Відгуки_2025.txt'), 0, tr('Гостям сподобалися наші малюнки.')],
        [tr('Експонати_2025.csv'), 0, tr('Робота,Кількість\nЛистівка,3\nМалюнок,8')],
        [tr('Звіт_2026.txt'), 1, tr('Ми підготували виставку шкільних робіт.')],
      ],
      instruction: tr('Знайди рік у назві кожного файла. Роботи за 2025 рік поклади в «2025», роботи за 2026 рік — у «2026».'),
    }),
    {
      id: 'copy', icon: 'copy', title: tr('Копіюємо файл'), desc: tr('Робимо копію файлу в іншій папці.'),
      setup: (ctx) => practiceFile(ctx, tr('Тренування — Розклад.txt'), tr('Понеділок: читання, математика, малювання\nВівторок: письмо, природа, фізкультура')),
      observe: (t, d, { state }) => captureCopy(t, d, state, 'docs'),
      steps: [
        {
          text: (ctx) => tr('Клацни правою кнопкою на «{name}» і вибери «Копіювати».', { name: nameOf(ctx, 'file') }),
          touchText: (ctx) => tr('Утримуй палець на «{name}» і вибери «Копіювати».', { name: nameOf(ctx, 'file') }),
          tip: tr('Швидкий спосіб: виділи файл і натисни Ctrl+C.'),
          recorded: false,
          hint: ['[data-hint="copy"]', menuOn(itemHint('file')), itemHint('file')],
          ready: ({ state }) => clipboardHas(state.file) || copiedTo(state, 'docs'),
        },
        { text: tr('Відкрий «Комп\'ютер», а в ньому — папку «Документи».'), hint: ['.win[data-app="explorer"] [data-hint="place-docs"]', deskLink('explorer')], ready: ({ state }) => folderIsOpen('docs') || copiedTo(state, 'docs') },
        {
          text: tr('Клацни правою кнопкою на порожньому місці в «Документах» і вибери «Вставити».'),
          touchText: tr('У «Документах» утримуй палець на порожньому місці й вибери «Вставити».'),
          tip: tr('Швидкий спосіб: клацни в папці й натисни Ctrl+V.'),
          recorded: false,
          hint: ['[data-hint="paste"]', explorerMenu], ready: ({ state }) => copiedTo(state, 'docs') && inFolder(state.file, 'desktop'), status: ({ state }) => clipboardHas(state.file) ? '' : tr('Скопіюй початковий файл ще раз, а потім встав у «Документи».'),
        },
      ],
    },
    {
      id: 'multi', icon: 'windows', title: tr('Багато вікон'), desc: tr('Перемикаємося між програмами.'),
      steps: [
        { text: tr('Відкрий «Калькулятор».'), hint: [deskLink('calculator'), '#start-btn'], check: opened('calculator') },
        { text: tr('Тепер відкрий «Блокнот». Калькулятор сховається позаду.'), hint: [deskLink('notepad'), '#start-btn'], check: opened('notepad') },
        { text: tr('Перейди до Калькулятора: натисни його кнопку на панелі задач.'), hint: '.task-btn[data-app="calculator"]', check: (t, d) => (t === 'taskbar:switch' || t === 'win:focus') && d.app === 'calculator' },
        { text: tr('Сховай усі вікна кнопкою «Згорнути все» в правому нижньому куті.'), hint: '#show-desktop', check: (t) => t === 'desktop:show' },
      ],
    },
    {
      id: 'search', icon: 'search', title: tr('Шукаємо програму'), desc: tr('Знаходимо програму пошуком.'),
      steps: [
        { text: tr('Відкрий «Меню».'), hint: '#start-btn', check: (t) => t === 'start:open' },
        { text: tr('Почни писати в полі пошуку слово «Пензлик».'), hint: '[data-hint="start-search"]', check: (t, d) => t === 'start:search' && d.q.toLocaleLowerCase('uk').includes(tr('пенз')) },
        { text: tr('Запусти знайдену програму «Пензлик».'), hint: startApp('penslyk'), check: opened('penslyk') },
        { text: tr('У знайденій програмі закрий вікно кнопкою з хрестиком.'), hint: '.win[data-app="penslyk"] .win-close', check: closed('penslyk') },
      ],
    },
    {
      id: 'look', icon: 'palette', title: tr('Мій робочий стіл'), desc: tr('Налаштовуємо шпалери й значки.'),
      steps: [
        {
          text: tr('Клацни правою кнопкою на порожньому місці робочого столу й вибери «Змінити шпалери…».'),
          touchText: tr('Утримуй палець на порожньому місці робочого столу й вибери «Змінити шпалери…».'),
          tip: tr('Або відкрий «Меню» → «Налаштування».'),
          recorded: false,
          hint: ['[data-hint="bg-wallpaper"]', desktopMenu], check: opened('settings'),
        },
        { text: tr('Вибери шпалери, які тобі подобаються.'), hint: '.win[data-app="settings"] .wp-grid', check: (t) => t === 'settings:wallpaper' },
        { text: tr('Відкрий розділ «Значки й мишка».'), hint: '[data-hint="set-mouse"]', check: (t, d) => t === 'settings:page' && d.page === 'mouse' },
        { text: tr('Зміни розмір значків на робочому столі.'), hint: '.win[data-app="settings"] [data-hint="icons-l"]', check: (t) => t === 'settings:iconSize' },
      ],
    },
    {
      id: 'shutdown', icon: 'power', title: tr('Правильне вимкнення'), desc: tr('Вимикаємо комп\'ютер через «Меню».'),
      steps: [
        { text: tr('Відкрий «Меню».'), hint: '#start-btn', check: (t) => t === 'start:open' },
        { text: tr('Натисни круглу кнопку вимкнення вгорі меню.'), hint: '[data-hint="power"]', check: (t, d) => t === 'ui:menu' && d.target === 'power' },
        { text: tr('Вибери «Вимкнути».'), hint: '[data-hint="power-off"]', check: (t) => t === 'power:off' },
      ],
    },
    {
      id: 'find-file', icon: 'search', title: tr('Де мій малюнок?'), desc: tr('Знаходимо файл за назвою й відкриваємо його папку.'),
      setup: (ctx) => {
        const folder = fs().createFolder('pics', tr('Тренування — Небо'));
        const file = fs().createFile(folder.id, tr('Нічна зірка.png'), practicePicture());
        ctx.state.folder = folder.id;
        ctx.state.folderName = folder.name;
        ctx.state.file = file.id;
        ctx.state.fileName = file.name;
      },
      steps: [
        openImages,
        { text: tr('У полі пошуку файлів напиши «зірка».'), hint: searchBox, check: searchImages, feedback: (t, d) => t === 'explorer:search' && d.folder !== 'pics' ? tr('Спочатку відкрий «Малюнки», а тоді шукай у цій папці.') : '' },
        { text: (ctx) => tr('Біля «Нічна зірка.png» з папки «') + nameOf(ctx, 'folder') + tr('» натисни «Відкрити папку».'), hint: revealFileHint, check: foundFile, feedback: (t, d, { state }) => t === 'file:open' && d.fileId === state.file ? tr('Ти відкрив малюнок. Повернися до результатів і натисни «Відкрити папку».') : '' },
        { text: tr('Відкрий виділений малюнок.'), hint: fileInFiles, check: openedFile },
      ],
    },
    {
      id: 'shortcut', icon: 'link', title: tr('Швидка стежка до папки'), desc: tr('Створюємо ярлик і перевіряємо, де лишився оригінал.'),
      resumeStep: (step) => step < 2 ? 0 : step,
      setup: (ctx) => {
        const folder = fs().createFolder('docs', tr('Тренування — Екскурсія'));
        fs().createFile(folder.id, tr('Маршрут.txt'), tr('Стартуємо біля школи, ідемо до бібліотеки й повертаємося через парк.'));
        ctx.state.folder = folder.id;
        ctx.state.folderName = folder.name;
      },
      observe: (t, d, { state }) => { if (t === 'fs:shortcut' && d.targetId === state.folder) state.shortcut = d.node.id; },
      steps: [
        { text: tr('Відкрий «Комп\'ютер», тоді вибери «Документи».'), hint: place('docs'), ready: () => folderIsOpen('docs'), check: openedFolder('docs') },
        {
          text: (ctx) => tr('Клацни правою кнопкою на «{name}» й створи ярлик на робочому столі.', { name: nameOf(ctx, 'folder') }),
          touchText: (ctx) => tr('Утримуй палець на «{name}» й створи ярлик на робочому столі.', { name: nameOf(ctx, 'folder') }),
          recorded: false,
          hint: ['[data-hint="create-shortcut"]', menuOn(itemHint('folder', '.win[data-app="explorer"]'))],
          ready: ({ state }) => !!state.shortcut && inFolder(state.shortcut, 'desktop'),
        },
        { text: tr('Покажи робочий стіл кнопкою «Згорнути все». Відкрий новий значок зі стрілочкою.'), hint: [itemHint('shortcut'), '#show-desktop'], check: (t, d, ctx) => t === 'file:shortcut-open' && d.id === ctx.state.shortcut && d.targetId === ctx.state.folder },
        { text: tr('Знову покажи робочий стіл. Клацни правою кнопкою на ярлику й обери «Видалити».'), touchText: tr('Знову покажи робочий стіл. Утримуй палець на ярлику й обери «Видалити».'), recorded: false, hint: ['[data-hint="delete"]', menuOn(itemHint('shortcut')), '#show-desktop'], check: (t, d, ctx) => t === 'fs:trash' && d.node.id === ctx.state.shortcut },
        { text: (ctx) => tr('Повернися в «Документи» й відкрий папку «') + nameOf(ctx, 'folder') + tr('». Оригінал на місці!'), hint: [itemHint('folder', '.win.active[data-app="explorer"]'), ...place('docs')], check: (t, d, ctx) => t === 'explorer:open' && d.folder === ctx.state.folder && fs().isInTrash(ctx.state.shortcut) },
      ],
    },
    {
      id: 'unzip', icon: 'archive', title: tr('Що в архіві?'), desc: tr('Розпаковуємо ZIP і відкриваємо малюнок із набору.'),
      resumeStep: (step, state) => step && fs().get(state.folder) ? 1 : 0,
      setup: (ctx) => {
        const picture = practicePicture().split(',')[1];
        const archive = VOS.transfer.createPracticeZip('desktop', tr('Тренування — Небо.zip'), [
          { path: tr('Підказка.txt'), content: tr('У папці «Зображення» є нічна зірка.') },
          { path: tr('Зображення/Нічна зірка.png'), bytes: Uint8Array.from(atob(picture), (ch) => ch.charCodeAt(0)) },
        ]);
        ctx.state.archive = archive.id;
        ctx.state.archiveName = archive.name;
        ctx.state.folderName = fs().baseName(archive.name);
      },
      steps: [
        {
          text: (ctx) => tr('На робочому столі клацни правою кнопкою на «{name}» й обери «Розпакувати».', { name: nameOf(ctx, 'archive') }),
          touchText: (ctx) => tr('На робочому столі утримуй палець на «{name}» й обери «Розпакувати».', { name: nameOf(ctx, 'archive') }),
          recorded: false,
          hint: ['[data-hint="extract-zip"]', menuOn(itemHint('archive')), '#show-desktop'],
          check: (t, d, ctx) => {
            if (t !== 'fs:extract' || d.fileId !== ctx.state.archive) return false;
            ctx.state.folder = d.folderId;
            return true;
          },
        },
        {
          text: (ctx) => tr('У розпакованій папці «') + nameOf(ctx, 'folder') + tr('» відкрий «Зображення».'),
          hint: [itemHint('folder'), winOf('explorer', '.ex-items')],
          check: (t, d, ctx) => {
            if (t !== 'explorer:open' || fs().get(d.folder)?.parent !== ctx.state.folder) return false;
            const file = fs().findByName(d.folder, tr('Нічна зірка.png'));
            if (!file) return false;
            ctx.state.file = file.id;
            return true;
          },
        },
        { text: tr('Відкрий «Нічна зірка.png».'), hint: fileInFiles, check: openedFile },
      ],
    },
    {
      id: 'exhibition', icon: 'palette', title: tr('Готуємо виставку'), desc: tr('Створюємо листівку, знаходимо файл і додаємо копію до виставки.'),
      resumeStep: resumeSavedFile('pics', 4),
      setup: (ctx) => {
        const folder = fs().createFolder('docs', tr('Виставка'));
        ctx.state.folder = folder.id;
        ctx.state.folderName = folder.name;
        ctx.state.cardName = fs().baseName(fs().uniqueName('pics', tr('Листівка.png')));
        ctx.state.fileName = ctx.state.cardName + '.png';
      },
      observe: (t, d, { state }) => {
        if (t === 'fs:copy' && d.source.parent === 'pics') captureCopy(t, d, state, state.folder);
      },
      steps: [
        { text: tr('Відкрий «Малюнок».'), hint: [deskLink('paint'), ...startApp('paint')], check: newWindow('paint') },
        { text: tr('Намалюй листівку для шкільної виставки.'), hint: winOf('paint', 'canvas'), check: (t, d, ctx) => t === 'paint:draw' && d.winId === ctx.state.win },
        { text: (ctx) => tr('Збережи малюнок у «Малюнках». Назви його «') + ctx.state.cardName + '».', hint: ['.file-picker .btn-primary', winOf('paint', '[data-hint="pt-savebtn"]')], check: savedIn('paint', 'pics'), feedback: wrongSave('paint', 'pics') },
        { text: tr('Закрий «Малюнок».'), hint: winOf('paint', '.win-close'), check: closedWindow },
        openImages,
        { text: (ctx) => tr('Знайди листівку через пошук. Введи «') + fileStem(ctx) + tr('» або частину назви.'), hint: searchBox, check: searchImages },
        { text: tr('Біля своєї листівки в результатах натисни «Відкрити папку».'), hint: revealFileHint, check: foundFile },
        { text: (ctx) => tr('Клацни правою кнопкою на «{name}» й обери «Копіювати».', { name: nameOf(ctx, 'file') }), touchText: (ctx) => tr('Утримуй палець на «{name}» й обери «Копіювати».', { name: nameOf(ctx, 'file') }), recorded: false, hint: ['[data-hint="copy"]', menuOn(fileInFiles), fileInFiles], ready: ({ state }) => clipboardHas(state.file) || copiedTo(state, state.folder) },
        { text: (ctx) => tr('У «Документах» відкрий папку «') + nameOf(ctx, 'folder') + '».', hint: [itemHint('folder', '.win.active[data-app="explorer"]'), ...place('docs')], ready: ({ state }) => folderIsOpen(state.folder) || copiedTo(state, state.folder) },
        {
          text: tr('Клацни правою кнопкою на порожньому місці в папці й вибери «Вставити». У папці виставки має з’явитися копія.'),
          touchText: tr('Утримуй палець на порожньому місці в папці й вибери «Вставити». У папці виставки має з’явитися копія.'),
          recorded: false,
          hint: ['[data-hint="paste"]', explorerMenu],
          ready: ({ state }) => copiedTo(state, state.folder) && inFolder(state.file, 'pics'),
        },
      ],
    },
    {
      id: 'organize-and-save', icon: 'folder-open', title: tr('Відкрий, упорядкуй і збережи'),
      desc: tr('Сортуємо навчальні файли, доповнюємо текст і відкриваємо його знову.'),
      resumeStep: (step, state, hasDraft) => {
        if (step >= 6 && journeyEdited(state)) return 7;
        return step === 5 && hasDraft ? step : 0;
      },
      setup: ({ state }) => {
        const folder = fs().createFolder('desktop', tr('Тренування — Подорож'));
        const docs = fs().createFolder(folder.id, tr('Документи'));
        const pics = fs().createFolder(folder.id, tr('Малюнки'));
        state.folder = folder.id;
        state.docs = docs.id;
        state.pics = pics.id;
        state.original = tr('Наша подорож почалася біля школи.');
        state.file = fs().createFile(folder.id, '01.txt', state.original).id;
        state.notes = fs().createFile(folder.id, tr('Маршрут.txt'), tr('Від школи до парку.')).id;
        state.picture = fs().createFile(folder.id, tr('Нічна зірка.png'), practicePicture()).id;
        state.filename = tr('Подорож.txt');
      },
      steps: [
        { text: (ctx) => tr('Відкрий на робочому столі папку «') + nameOf(ctx, 'folder') + '».', hint: itemHint('folder'), check: (t, d, ctx) => t === 'explorer:open' && d.folder === ctx.state.folder },
        {
          text: ({ state }) => tr('Заміни назву 01 на «') + fs().baseName(state.filename) + tr('». Залиш розширення .txt.'),
          tip: tr('Виділи файл і натисни F2 або клацни на ньому правою кнопкою й обери «Перейменувати».'),
          hint: ['[data-hint="rename"]', menuOn(fileInFiles), fileInFiles],
          ready: ({ state }) => nameIs(fs().get(state.file), state.filename) && !fs().isInTrash(state.file),
          feedback: (t, d, { state }) => t === 'fs:move' && d.node.id === state.file
            ? tr('Можна спочатку перемістити файл. Перейменуй його в тій папці, де він зараз.')
            : t === 'fs:rename' && d.node.id === state.file ? tr('Перевір нову назву й залиш розширення .txt.') : '',
        },
        {
          text: tr('Перемісти обидва тексти в «Документи», а малюнок — у «Малюнки».'),
          tip: tr('Можеш перемістити файли по одному через «Вирізати» й «Вставити».'),
          hint: winOf('explorer', '.ex-items'),
          ready: ({ state }) => journeySorting(state).count === 3 && nameIs(fs().get(state.file), state.filename),
          status: ({ state }) => {
            const { count, misplaced, missing } = journeySorting(state);
            const text = tr('Файлів на місці: ') + count + tr(' з ') + '3.';
            if (missing) return text + tr(' Перевір Кошик або натисни «Спочатку», щоб отримати новий набір.');
            if (!nameIs(fs().get(state.file), state.filename)) return text + ' ' + tr('Перевір нову назву й залиш розширення .txt.');
            return misplaced ? text + tr(' Перевір файли, які ти вже перемістив.') : text;
          },
          feedback: () => '',
        },
        {
          text: ({ state }) => tr('У полі пошуку введи «') + fs().baseName(state.filename) + '».',
          hint: searchBox,
          check: (t, d, { state }) => {
            if (t !== 'explorer:search' || ![state.folder, state.docs].includes(d.folder)) return false;
            const query = d.query.trim().toLocaleLowerCase('uk');
            return query.length >= 2 && state.filename.toLocaleLowerCase('uk').includes(query);
          },
          feedback: (t, d, { state }) => t === 'explorer:search' && ![state.folder, state.docs].includes(d.folder)
            ? tr('Шукай у папці завдання або в її «Документах».') : '',
        },
        {
          text: tr('Відкрий знайдений текст у Блокноті.'),
          hint: (ctx) => winOf('explorer', '[data-id="' + ctx.state.file + '"] .ex-result-open'),
          check: (t, d, { state }) => {
            if (d.fileId !== state.file || (t !== 'notepad:open' && !(t === 'file:open' && d.app === 'notepad'))) return false;
            state.win = d.winId;
            return true;
          },
        },
        {
          text: tr('Допиши одне речення та натисни «Зберегти».'),
          hint: [winOf('notepad', '[data-hint="np-savebtn"]'), winOf('notepad', '.np-text')],
          ready: ({ state }) => journeyEdited(state),
          feedback: (t, d, { state }) => t === 'notepad:save' && d.winId === state.win
            ? tr('Залиш початковий текст, допиши до нього речення та збережи в тому самому файлі.') : '',
        },
        { text: tr('Закрий Блокнот.'), hint: winOf('notepad', '.win-close'), check: closedWindow },
        {
          text: tr('Знову запусти Блокнот. У меню «Файл» натисни «Відкрити». На «Робочому столі» знайди папку завдання, відкрий її «Документи» й обери свій текст.'),
          hint: [
            (ctx) => '.file-picker .fp-item[data-id="' + ctx.state.file + '"]',
            (ctx) => '.file-picker .fp-item[data-id="' + ctx.state.docs + '"]',
            (ctx) => '.file-picker .fp-item[data-id="' + ctx.state.folder + '"]',
            '.file-picker .fp-place[data-id="desktop"]', '[data-hint="np-open"]',
            winOf('notepad', '[data-hint="np-file"]'), deskLink('notepad'), ...startApp('notepad'),
          ],
          check: (t, d, { state }) => d.fileId === state.file && d.winId !== state.win
            && (t === 'notepad:open' || (t === 'file:open' && d.app === 'notepad'))
            && nameIs(fs().get(state.file), state.filename) && journeySorting(state).count === 3 && journeyEdited(state),
          feedback: (t, d, { state }) => (t === 'notepad:open' || t === 'file:open') && d.fileId === state.file
            ? tr('Ще раз перевір назву, розташування всіх трьох файлів і збережений текст. Потім відкрий текст знову.') : '',
        },
      ],
    },
    {
      id: 'web-source', icon: 'search', title: tr('Пошук у Шукарику'),
      desc: tr('Вводимо пошуковий запит і повертаємося на початкову сторінку.'),
      steps: [
        { text: tr('Через «Меню» відкрий «Браузер».'), hint: startApp('browser'), check: newWindow('browser', true) },
        {
          text: tr('У полі пошуку напиши «паролі» й натисни «Шукати».'),
          hint: winOf('browser', '.br-search'),
          check: (t, d, ctx) => t === 'browser:navigate' && d.pageId === 'search' && d.winId === ctx.state.win
            && d.query?.trim().toLocaleLowerCase('uk') === tr('паролі'),
          feedback: (t, d, { state }) => t === 'browser:navigate' && d.pageId === 'search' && d.winId === state.win
            ? tr('Введи в пошуку слово «паролі».') : '',
        },
        {
          text: tr('Переглянь результати й повернися на початкову сторінку кнопкою «Назад» або «Початкова сторінка».'),
          hint: winOf('browser', '[data-hint="browser-home"]'),
          check: (t, d, ctx) => t === 'browser:navigate' && d.pageId === 'home' && d.winId === ctx.state.win,
        },
      ],
    },
    /* ---------- «Халепи»: розпізнаємо прості проблеми з програмами й виправляємо їх ---------- */
    {
      id: 'oops-frozen', icon: 'alert', title: tr('Програма зависла'),
      desc: tr('Блокнот не відповідає. Дізнаємось, що робити із завислою програмою.'),
      setup: (ctx) => startFrozenNotepad(ctx.state),
      // Після перезавантаження сторінки завислого вікна вже немає — готуємо нове
      resumeStep: (step, state) => {
        if (VOS.wm.get(state.win)?.frozen) return step;
        startFrozenNotepad(state);
        return 0;
      },
      steps: [
        {
          text: tr('Блокнот завис і не відповідає. Клацни всередині вікна й подивись, чи він реагує.'),
          touchText: tr('Блокнот завис і не відповідає. Торкнись вікна всередині й подивись, чи він реагує.'),
          recorded: false,
          hint: '.win[data-app="notepad"] .win-body',
          check: (t, d, { state }) => (t === 'win:frozen-click' || t === 'win:wait') && d.winId === state.win,
          ready: waitingGone,
        },
        {
          text: tr('Вікно мовчить, а в заголовку з\'явилось «не відповідає». Натисни хрестик — комп\'ютер спитає, що робити. Вибери «Зачекати».'),
          recorded: false,
          hint: ['.dialog .btn-primary', '.win[data-app="notepad"] .win-close'],
          tip: tr('Спершу варто трохи зачекати: іноді програма сама відвисає.'),
          check: (t, d, { state }) => t === 'win:wait' && d.winId === state.win,
          ready: waitingGone,
        },
        {
          text: tr('Минуло трохи часу, а Блокнот усе ще не відповідає. Знову натисни хрестик і вибери «Закрити програму». На справжньому комп\'ютері це те саме вікно. Якщо й воно не допомагає — відкрий «Диспетчер завдань» (Ctrl+Shift+Esc) або поклич дорослого.'),
          recorded: false,
          hint: ['.dialog .btn-danger', '.win[data-app="notepad"] .win-close'],
          tip: tr('На справжньому комп\'ютері завислу програму закривають так само. Якщо не виходить — «Диспетчер завдань» (Ctrl+Shift+Esc) або допомога дорослого.'),
          check: closedWindow,
          ready: waitingGone, // дитина могла закрити програму ще на першому кроці
        },
      ],
    },
    {
      id: 'oops-offscreen', icon: 'window', title: tr('Вікно втекло'),
      desc: tr('Вікно сховалося за краєм екрана. Повертаємо його через панель задач.'),
      desktopOnly: true,
      setup: (ctx) => startStrayNotepad(ctx.state),
      resumeStep: (step, state) => {
        if (VOS.wm.get(state.win)) return step;
        startStrayNotepad(state);
        return 0;
      },
      steps: [
        {
          text: tr('Блокнот «втік» за край екрана — біля правого краю видно лише вузьку смужку. Клацни правою кнопкою на кнопці «Блокнот» на панелі задач унизу.'),
          touchText: tr('Блокнот «втік» за край екрана — біля правого краю видно лише вузьку смужку. Утримуй палець на кнопці «Блокнот» на панелі задач унизу.'),
          recorded: false,
          hint: [(ctx) => '.task-btn[data-win="' + ctx.state.win + '"]', '.task-btn[data-app="notepad"]'],
          ready: strayMaximized,
          check: (t, d, { state }) => (t === 'ui:menu' && d.target === 'taskbar-button' && d.winId === state.win)
            || (t === 'win:maximize' && d.winId === state.win),
        },
        {
          text: tr('У меню вибери «Розгорнути» — вікно займе весь екран і знову буде видно.'),
          recorded: false,
          hint: ['[data-hint="task-maximize"]', (ctx) => '.task-btn[data-win="' + ctx.state.win + '"]'],
          ready: strayMaximized,
          check: (t, d, { state }) => t === 'win:maximize' && d.winId === state.win,
        },
        {
          text: tr('Тепер поверни звичайний розмір кнопкою з двома квадратиками. Вікно стане посеред екрана.'),
          recorded: false,
          hint: '.win[data-app="notepad"] .win-max',
          skipCompact: true,
          check: trackedWindow('win:restore'),
        },
        {
          text: tr('Закрий Блокнот. Запам\'ятай: коли вікно втекло, клацни правою кнопкою на його кнопці на панелі задач і вибери «Розгорнути». На справжньому комп\'ютері є і швидкий спосіб — клавіші Win + ↑.'),
          recorded: false,
          hint: '.win[data-app="notepad"] .win-close',
          tip: tr('Права кнопка на кнопці вікна внизу — і «Розгорнути». На справжньому комп\'ютері це працює так само.'),
          check: closedWindow,
        },
      ],
    },
    {
      id: 'oops-lost-icon', icon: 'trash', title: tr('Зник значок'),
      desc: tr('Значок Блокнота зник з робочого столу. Шукаємо його в кошику.'),
      setup: (ctx) => {
        const vfs = fs();
        const isLink = (n) => n.type === 'link' && n.app === 'notepad' && !n.args && !n.targetId;
        // Нічого не знищуємо: значок лише потрапляє до кошика, звідки його завжди можна відновити
        const link = vfs.children('desktop').find(isLink)
          || vfs.children('trash').find(isLink)
          || vfs.ensureDesktopAppLink('notepad');
        if (link.parent === 'desktop') vfs.trash(link.id);
        ctx.state.link = link.id;
        ctx.state.linkName = link.name;
      },
      steps: [
        {
          text: tr('Значок «Блокнот» зник з робочого столу! Але програма нікуди не поділася. Відкрий «Меню» і запусти «Блокнот» звідти.'),
          recorded: false,
          hint: startApp('notepad'),
          check: newWindow('notepad', true),
        },
        {
          text: tr('Блокнот працює! Значок — лише ярлик, а програма на місці. Закрий Блокнот.'),
          recorded: false,
          hint: winOf('notepad', '.win-close'),
          ready: ({ state }) => !VOS.wm.get(state.win),
          check: closedWindow,
        },
        {
          text: tr('Куди подівся значок? Видалені значки потрапляють до «Кошика». Відкрий його на робочому столі.'),
          recorded: false,
          hint: [deskItem((n) => n.id === 'link-trash'), '#show-desktop', ...place('trash')],
          ready: () => folderIsOpen('trash'),
          check: openedFolder('trash'),
        },
        {
          text: (ctx) => tr('Клацни правою кнопкою на «{name}» й обери «Відновити». Значок повернеться на робочий стіл.', { name: nameOf(ctx, 'link') }),
          touchText: (ctx) => tr('Утримуй палець на «{name}» й обери «Відновити». Значок повернеться на робочий стіл.', { name: nameOf(ctx, 'link') }),
          recorded: false,
          hint: ['[data-hint="restore"]', menuOn(itemHint('link', '.win[data-app="explorer"]')), itemHint('link', '.win[data-app="explorer"]')],
          tip: tr('На справжньому комп\'ютері так само: видалений значок лежить у «Кошику», доки його не очистили. Відновлюй — і значок повернеться.'),
          ready: ({ state }) => !!fs().get(state.link) && !fs().isInTrash(state.link),
          check: (t, d, { state }) => t === 'fs:restore' && d.node.id === state.link,
        },
      ],
    },
    {
      id: 'oops-lost-file', icon: 'search', title: tr('Куди подівся файл?'),
      desc: tr('Файл загубився глибоко в папках. Знаходимо його за частиною назви.'),
      setup: (ctx) => {
        const outer = fs().createFolder('docs', tr('Тренування — Старе'));
        const inner = fs().createFolder(outer.id, tr('Різне'));
        const file = fs().createFile(inner.id, tr('Рецепт борщу.txt'), tr('Буряк, капуста, морква, картопля й трохи терпіння.'));
        ctx.state.folder = inner.id;
        ctx.state.folderName = inner.name;
        ctx.state.file = file.id;
        ctx.state.fileName = file.name;
      },
      steps: [
        {
          text: tr('Десь у «Документах» загубився файл «Рецепт борщу». Не відкривай усі папки підряд — скористаймось пошуком. Відкрий «Комп\'ютер».'),
          recorded: false,
          hint: [deskLink('explorer'), ...startApp('explorer'), '#show-desktop'],
          ready: () => VOS.wm.byApp('explorer').some((win) => !win.minimized),
          check: newWindow('explorer', true),
        },
        {
          text: tr('У полі пошуку файлів напиши частину назви: «борщ».'),
          recorded: false,
          hint: searchBox,
          check: (t, d, ctx) => {
            if (t !== 'explorer:search') return false;
            const query = d.query.trim().normalize('NFC').toLocaleLowerCase('uk');
            return query.length >= 3 && nameOf(ctx, 'file').normalize('NFC').toLocaleLowerCase('uk').includes(query)
              && fs().ancestors(ctx.state.file).some((n) => n.id === d.folder);
          },
        },
        {
          text: tr('Пошук знайшов файл і показав, де він лежить. Біля «Рецепт борщу.txt» натисни «Відкрити папку».'),
          recorded: false,
          hint: revealFileHint,
          check: foundFile,
          feedback: (t, d, { state }) => t === 'file:open' && d.fileId === state.file ? tr('Ти відкрив файл. Повернися до результатів і натисни «Відкрити папку».') : '',
        },
        {
          text: tr('Ось де він лежав! Відкрий виділений файл. На справжньому комп\'ютері є пошук у «Провіднику» — він так само шукає за частиною назви.'),
          recorded: false,
          hint: fileInFiles,
          tip: tr('Не пам\'ятаєш, де файл? Шукай за частиною назви в полі пошуку — це швидше, ніж відкривати всі папки.'),
          check: openedFile,
        },
      ],
    },
  ];

  /* ---------- Допоміжне для «Халеп» ---------- */
  function startFrozenNotepad(state) {
    const win = VOS.apps.launch('notepad');
    if (!win) throw new Error('notepad');
    state.win = win.id;
    VOS.wm.freeze(win.id);
  }

  function startStrayNotepad(state) {
    const win = VOS.apps.launch('notepad');
    if (!win) throw new Error('notepad');
    state.win = win.id;
    VOS.wm.stray(win.id);
  }

  function waitingGone({ state }) { return !VOS.wm.get(state.win); }
  function strayMaximized({ state }) { return !!VOS.wm.get(state.win)?.maximized; }
})();
