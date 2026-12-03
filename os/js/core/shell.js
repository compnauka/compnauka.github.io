/* Віконце — оболонка: робочий стіл, шпалери, панель задач, меню програм, годинник, сповіщення. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr, locale } = VOS.i18n;
  const { el, $, fs, bus, settings } = VOS;

  const WALLPAPERS = {
    dawn: { name: tr('Світанок'), light: true, css: 'radial-gradient(55% 50% at 12% 18%, #ffd6a5 0, transparent 70%), radial-gradient(50% 45% at 88% 22%, #bde0fe 0, transparent 70%), radial-gradient(65% 55% at 70% 100%, #c3fae8 0, transparent 70%), radial-gradient(45% 40% at 20% 95%, #ffc9de 0, transparent 70%), linear-gradient(160deg, #fff4e6, #e7f5ff)' },
    bubbles: { name: tr('Бульбашки'), css: 'radial-gradient(circle at 20% 30%, rgba(255,255,255,.35) 0 60px, transparent 61px), radial-gradient(circle at 75% 20%, rgba(255,255,255,.25) 0 90px, transparent 91px), radial-gradient(circle at 60% 75%, rgba(255,255,255,.3) 0 50px, transparent 51px), radial-gradient(circle at 90% 85%, rgba(255,255,255,.2) 0 120px, transparent 121px), linear-gradient(135deg, #38d9a9, #3bc9db)' },
    ukraine: { name: tr('Поле'), css: 'radial-gradient(circle at 20% 22%, #fff 0 3%, transparent 3.5%), radial-gradient(circle at 24% 20%, #fff 0 4%, transparent 4.5%), radial-gradient(circle at 28% 23%, #fff 0 3%, transparent 3.5%), linear-gradient(#4aa3ff 0 55%, #ffd43b 55% 100%)' },
    sky: { name: tr('Небо'), light: true, css: 'linear-gradient(160deg, #a5d8ff 0%, #d0bfff 55%, #ffd6e7 100%)' },
    sunset: { name: tr('Захід сонця'), css: 'radial-gradient(circle at 50% 78%, #fff3bf 0 6%, #ffd43b 6.5% 9%, transparent 9.5%), linear-gradient(#5f3dc4 0%, #e64980 45%, #ff922b 75%, #2b8a3e 75.5%, #2f9e44 100%)' },
    ocean: { name: tr('Океан'), css: 'radial-gradient(140% 40% at 50% 100%, #0b7285 0 45%, transparent 45.5%), repeating-radial-gradient(ellipse at 50% 140%, #1c7ed6 0 18px, #228be6 18px 36px), linear-gradient(#74c0fc, #1971c2)' },
    space: { name: tr('Космос'), css: 'radial-gradient(circle at 75% 30%, #ffa94d 0 6%, #e8590c 6.5% 7.5%, transparent 8%), radial-gradient(1.5px 1.5px at 10% 20%, #fff 50%, transparent), radial-gradient(1.5px 1.5px at 30% 70%, #fff 50%, transparent), radial-gradient(2px 2px at 55% 15%, #fff 50%, transparent), radial-gradient(1.5px 1.5px at 85% 80%, #fff 50%, transparent), radial-gradient(2px 2px at 65% 55%, #fff 50%, transparent), radial-gradient(1.5px 1.5px at 20% 90%, #fff 50%, transparent), radial-gradient(ellipse at 30% 40%, #3b2a7a, #120c2e 70%)' },
    candy: { name: tr('Цукерка'), light: true, css: 'repeating-linear-gradient(45deg, #ffe3ef 0 28px, #fff0f6 28px 56px)' },
    forest: { name: tr('Ліс'), css: 'radial-gradient(60px 120px at 10% 100%, #2b8a3e 98%, transparent), radial-gradient(70px 150px at 25% 100%, #2f9e44 98%, transparent), radial-gradient(60px 110px at 45% 100%, #2b8a3e 98%, transparent), radial-gradient(80px 160px at 70% 100%, #37b24d 98%, transparent), radial-gradient(60px 120px at 90% 100%, #2b8a3e 98%, transparent), linear-gradient(#d3f9d8, #8ce99a)' },
    mint: { name: tr('М\'ята'), light: true, css: '#63e6be' },
    lemon: { name: tr('Лимон'), light: true, css: '#ffe066' },
    berry: { name: tr('Ягідка'), css: '#da77f2' },
    night: { name: tr('Ніч'), css: '#1e293b' },
  };

  let deskIcons, taskList, startMenu, startBtn, clockBtn, calendarEl = null;
  const compactDesktop = matchMedia('(max-width: 700px), (max-height: 480px), (pointer: coarse) and (max-width: 1440px)');
  const desktopLayouts = [
    ['free', tr('Довільно')], ['grid', tr('За сіткою')], ['auto', tr('Автоматично')],
  ];

  /* ---------- Сповіщення ---------- */
  function toast(msg, icon = 'info', ms = 3200) {
    const box = $('#toasts');
    const t = el('div.toast', { role: 'status' }, el('span.toast-ico', VOS.ico(icon)), el('span', msg));
    box.append(t);
    setTimeout(() => {
      t.classList.add('hide');
      setTimeout(() => t.remove(), 300);
    }, ms);
  }

  /* ---------- Вигляд ---------- */
  function applyLook() {
    const wp = WALLPAPERS[settings.get('wallpaper')] || WALLPAPERS.dawn;
    $('#desktop').style.background = wp.css;
    document.body.classList.toggle('wp-light', !!wp.light);
    document.body.classList.toggle('theme-dark', settings.get('theme') === 'dark');
    document.body.dataset.icons = settings.get('iconSize');
  }

  /* ---------- Робочий стіл ---------- */
  const desktopLayout = () => compactDesktop.matches ? 'auto' : settings.get('desktopLayout');
  const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const iconRect = (item) => ({ x: item.offsetLeft, y: item.offsetTop, w: item.offsetWidth, h: item.offsetHeight });
  const snap = (value, origin, step) => origin + Math.round((value - origin) / step) * step;

  function desktopGrid() {
    const style = getComputedStyle(deskIcons);
    return {
      left: parseFloat(style.paddingLeft), top: parseFloat(style.paddingTop),
      right: deskIcons.clientWidth - parseFloat(style.paddingRight),
      bottom: deskIcons.clientHeight - parseFloat(style.paddingBottom),
      stepX: parseFloat(style.getPropertyValue('--cell-w')) + parseFloat(style.columnGap),
      stepY: parseFloat(style.getPropertyValue('--cell-h')) + parseFloat(style.rowGap),
    };
  }

  function layoutDesktopIcons() {
    const items = [...deskIcons.querySelectorAll(':scope > .item')];
    items.forEach((item) => {
      item.style.removeProperty('--desk-x');
      item.style.removeProperty('--desk-y');
    });
    const mode = desktopLayout();
    if (mode === 'auto' || !items.length || !deskIcons.clientWidth) return;
    const grid = desktopGrid();
    const actions = deskIcons.querySelector('.bg-actions');
    const occupied = actions ? [iconRect(actions)] : [];
    const icons = items.map((item) => ({ item, home: iconRect(item), saved: fs.get(item.dataset.id)?.desktopPosition }));
    const placements = [];
    const place = (entry, rect) => {
      if (rect.x < grid.left || rect.y < grid.top || rect.x + rect.w > grid.right || rect.y + rect.h > grid.bottom
          || occupied.some((other) => overlaps(rect, other))) return false;
      occupied.push(rect);
      placements.push([entry, rect]);
      return true;
    };
    const unplaced = icons.filter((entry) => {
      const { home, saved } = entry;
      if (!Number.isFinite(saved?.x) || !Number.isFinite(saved?.y)) return true;
      const x = mode === 'grid' ? snap(saved.x, grid.left, grid.stepX) : saved.x;
      const y = mode === 'grid' ? snap(saved.y, grid.top, grid.stepY) : saved.y;
      return !place(entry, { ...home, x, y });
    });
    for (const entry of unplaced) {
      const { home } = entry;
      if (place(entry, home)) continue;
      let found = false;
      for (let x = grid.left; x + home.w <= grid.right && !found; x += grid.stepX) {
        for (let y = grid.top; y + home.h <= grid.bottom && !found; y += grid.stepY) {
          found = place(entry, { ...home, x, y });
        }
      }
      if (!found) return;
    }
    for (const [{ item, home }, { x, y }] of placements) {
      item.style.setProperty('--desk-x', (x - home.x) + 'px');
      item.style.setProperty('--desk-y', (y - home.y) + 'px');
    }
  }

  function repositionDesktopIcons(ids, dx, dy) {
    const mode = desktopLayout();
    if (mode === 'auto') return;
    const grid = desktopGrid();
    const items = [...deskIcons.querySelectorAll(':scope > .item, :scope > .bg-actions')];
    const selected = new Set(ids);
    const moving = [];
    const occupied = [];
    for (const item of items) {
      const id = item.dataset.id;
      const rect = iconRect(item);
      if (selected.has(id)) moving.push({ id, ...rect });
      else occupied.push(rect);
    }
    if (!moving.length) return;
    const left = grid.left - Math.min(...moving.map(({ x }) => x));
    const top = grid.top - Math.min(...moving.map(({ y }) => y));
    const right = grid.right - Math.max(...moving.map(({ x, w }) => x + w));
    const bottom = grid.bottom - Math.max(...moving.map(({ y, h }) => y + h));
    const unitX = mode === 'grid' ? grid.stepX : 1;
    const unitY = mode === 'grid' ? grid.stepY : 1;
    const minX = Math.ceil(left / unitX), maxX = Math.floor(right / unitX);
    const minY = Math.ceil(top / unitY), maxY = Math.floor(bottom / unitY);
    if (minX > maxX || minY > maxY) return;
    const xOffset = VOS.clamp(Math.round(dx / unitX), minX, maxX) * unitX;
    const yOffset = VOS.clamp(Math.round(dy / unitY), minY, maxY) * unitY;
    if (!xOffset && !yOffset) return;
    const positions = moving.map((icon) => ({ ...icon, x: icon.x + xOffset, y: icon.y + yOffset }));
    if (positions.some((rect) => occupied.some((other) => overlaps(rect, other)))) {
      return;
    }
    fs.positionDesktop(positions);
  }

  function desktopViewMenu() {
    const option = (key, value, label) => {
      const checked = settings.get(key) === value;
      return { label, icon: checked ? 'check' : null, checked, action: () => settings.set(key, value) };
    };
    return { label: tr('Вигляд'), icon: 'list', submenu: [
      option('iconSize', 's', tr('Малі значки')),
      option('iconSize', 'm', tr('Середні значки')),
      option('iconSize', 'l', tr('Великі значки')),
      { sep: true },
      ...desktopLayouts.map(([value, label]) => option('desktopLayout', value, label)),
    ] };
  }

  function renderDesktop() {
    const selection = VOS.ui.selectedIds(deskIcons);
    const focus = !!document.activeElement?.closest('.item') && deskIcons.contains(document.activeElement);
    const actions = deskIcons.querySelector('.bg-actions');
    deskIcons.innerHTML = '';
    fs.children('desktop').forEach((n) => deskIcons.append(VOS.ui.renderItem(n)));
    if (actions) deskIcons.append(actions);
    layoutDesktopIcons();
    const selected = selection.filter((id) => fs.get(id)?.parent === 'desktop');
    VOS.ui.selectItems(deskIcons, selected, { focus, announce: false });
    if (focus && !selected.length) deskIcons.focus();
  }

  /* ---------- Панель задач ---------- */
  function addTask(win) {
    const b = el('button.task-btn', { type: 'button', title: win.title, 'aria-label': win.title, dataset: { win: win.id, app: win.app, hint: 'task-' + win.app } },
      el('span.task-ico', { style: { '--task-icon-color': VOS.apps.get(win.app)?.color || '' } }, VOS.ico(win.icon)), el('span.task-title', win.title));
    b.classList.toggle('active', VOS.wm.activeId() === win.id);
    b.classList.toggle('min', win.minimized);
    b.addEventListener('click', () => {
      const w = VOS.wm.get(win.id);
      if (!w) return;
      closeStart();
      if (w.minimized) { VOS.wm.restore(w.id); bus.emit('taskbar:switch', { winId: w.id, app: w.app }); }
      else if (VOS.wm.activeId() === w.id) VOS.wm.minimize(w.id);
      else { VOS.wm.focus(w.id); bus.emit('taskbar:switch', { winId: w.id, app: w.app }); }
    });
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const w = VOS.wm.get(win.id);
      if (!w) return;
      const big = w.maximized || w.snapped;
      // Це меню рятує вікно, яке «втекло» за край екрана: «Розгорнути» повертає його на видноту
      VOS.ui.menu(e.clientX, e.clientY - 10, [
        { label: w.minimized ? tr('Показати') : tr('Згорнути'), icon: w.minimized ? 'arrow-up' : 'minus', hint: 'task-minimize', action: () => (w.minimized ? VOS.wm.restore(w.id) : VOS.wm.minimize(w.id)) },
        w.resizable && !VOS.isCompact() ? {
          label: big ? tr('Відновити') : tr('Розгорнути'), icon: big ? 'squares' : 'square', hint: big ? 'task-restore' : 'task-maximize',
          action: () => {
            if (w.minimized) VOS.wm.restore(w.id);
            if (big) VOS.wm.restore(w.id); else VOS.wm.maximize(w.id);
            VOS.wm.focus(w.id);
          },
        } : null,
        { label: tr('Закрити вікно'), icon: 'x', danger: true, hint: 'task-close', action: () => VOS.wm.close(w.id) },
        { sep: true },
        VOS.explain.appItem(w.app),
      ], { target: 'taskbar-button', app: w.app, winId: w.id });
    });
    taskList.append(b);
    b.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], 160);
  }

  function taskBtn(id) { return taskList.querySelector('[data-win="' + id + '"]'); }

  function highlightTask(winId) {
    taskList.querySelectorAll('.task-btn').forEach((b) => b.classList.toggle('active', b.dataset.win === winId));
  }

  function bindTaskbar() {
    bus.on('win:open', ({ winId }) => addTask(VOS.wm.get(winId)));
    bus.on('win:close', ({ winId }) => { const b = taskBtn(winId); if (b) b.remove(); });
    bus.on('win:title', ({ winId, title }) => {
      const b = taskBtn(winId);
      if (!b) return;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.querySelector('.task-title').textContent = title;
    });
    bus.on('win:focus', ({ winId }) => highlightTask(winId));
    bus.on('win:icon', ({ winId, icon }) => { const b = taskBtn(winId); if (b) b.querySelector('.task-ico').replaceChildren(VOS.ico(icon)); });
    bus.on('win:minimize', ({ winId }) => {
      taskBtn(winId)?.classList.add('min');
      highlightTask(VOS.wm.activeId());
    });
    bus.on('win:unminimize', ({ winId }) => {
      taskBtn(winId)?.classList.remove('min');
      highlightTask(VOS.wm.activeId());
    });

    $('#show-desktop').addEventListener('click', () => {
      closeStart();
      VOS.wm.minimizeAll();
      bus.emit('desktop:show', {});
    });
  }

  /* ---------- Годинник і календар ---------- */
  const MONTHS = [tr('Січень'), tr('Лютий'), tr('Березень'), tr('Квітень'), tr('Травень'), tr('Червень'), tr('Липень'), tr('Серпень'), tr('Вересень'), tr('Жовтень'), tr('Листопад'), tr('Грудень')];
  function tick() {
    const d = new Date();
    clockBtn.querySelector('.clock-time').textContent = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    clockBtn.querySelector('.clock-date').textContent = d.toLocaleDateString(locale);
    clockBtn.title = d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function toggleCalendar() {
    if (calendarEl) { calendarEl.remove(); calendarEl = null; return; }
    closeStart();
    const today = new Date();
    let y = today.getFullYear(), m = today.getMonth();
    calendarEl = el('div.calendar.popup', { role: 'dialog', 'aria-label': tr('Календар') });
    const monthLabel = el('strong', { 'aria-live': 'polite' });
    const grid = el('div.cal-grid');
    const weekdays = [tr('Пн'), tr('Вт'), tr('Ср'), tr('Чт'), tr('Пт'), tr('Сб'), tr('Нд')]
      .map((d, i) => el('div.cal-dow' + (i > 4 ? '.we' : ''), d));
    function renderMonth() {
      monthLabel.textContent = MONTHS[m] + ' ' + y;
      const first = (new Date(y, m, 1).getDay() + 6) % 7;
      const days = new Date(y, m + 1, 0).getDate();
      const cells = Array.from({ length: 6 * 7 }, (_, i) => {
        const d = i - first + 1;
        if (d < 1 || d > days) return el('div.cal-day', { 'aria-hidden': 'true' }, '\u00a0');
        const isToday = d === today.getDate() && m === today.getMonth() && y === today.getFullYear();
        return el('div.cal-day' + (isToday ? '.today' : '') + (i % 7 > 4 ? '.we' : ''), String(d));
      });
      grid.replaceChildren(...weekdays, ...cells);
    }
    function changeMonth(offset) {
      m += offset;
      if (m < 0) { m = 11; y--; }
      if (m > 11) { m = 0; y++; }
      renderMonth();
    }
    const head = el('div.cal-head',
      el('button.btn-icon', { type: 'button', 'aria-label': tr('Попередній місяць'), on: { click: () => changeMonth(-1) } }, VOS.icon('chevron-left')),
      monthLabel,
      el('button.btn-icon', { type: 'button', 'aria-label': tr('Наступний місяць'), on: { click: () => changeMonth(1) } }, VOS.icon('chevron-right')));
    calendarEl.append(
      el('div.cal-big', today.toLocaleDateString(locale, { weekday: 'long' }), el('br'), el('b', today.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }))),
      head, grid);
    renderMonth();
    document.body.append(calendarEl);
    bus.emit('calendar:open', {});
    setTimeout(() => document.addEventListener('pointerdown', function off(e) {
      if (calendarEl && !calendarEl.contains(e.target) && !clockBtn.contains(e.target)) { calendarEl.remove(); calendarEl = null; }
      if (!calendarEl) document.removeEventListener('pointerdown', off, true);
    }, true), 0);
  }

  /* ---------- Кишеня (буфер обміну) ---------- */
  let pocketBtn, pocketSlot, pocketOp, pocketPop = null, pocketThumbShown = null;
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function pocketThumb(n) {
    return el('span.pocket-thumb', VOS.ui.renderIcon(n, 'pk-ico'));
  }

  /** Старий значок «виштовхується» з кишені: видно, що вміщається лише одна річ. */
  function popOut(node) {
    if (!node) return;
    if (reducedMotion() || !node.animate) { node.remove(); return; }
    node.style.zIndex = '2';
    node.animate([{ transform: 'translateY(0) scale(1)', opacity: 1 }, { transform: 'translateY(-22px) scale(.55) rotate(-12deg)', opacity: 0 }], { duration: 320, easing: 'ease-out' }).onfinish = () => node.remove();
  }

  function flyToPocket(id, thumb) {
    const reveal = () => { thumb.classList.remove('pk-wait'); if (!reducedMotion() && thumb.animate) thumb.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.18)', offset: .6 }, { transform: 'scale(1)' }], 220); };
    const items = [...document.querySelectorAll('.item[data-id="' + id + '"]')].filter((i) => i.offsetParent !== null || i.getClientRects().length);
    const src = items.length ? (items.find((i) => i.classList.contains('selected')) || items[items.length - 1]).querySelector('.item-ico') : null;
    if (reducedMotion() || !src || !src.animate) { reveal(); return; }
    const a = src.getBoundingClientRect();
    const b = pocketBtn.querySelector('.pocket-ico').getBoundingClientRect();
    const n = fs.get(id);
    if (!n || !a.width) { reveal(); return; }
    const fly = VOS.ui.renderIcon(n, 'pk-fly');
    Object.assign(fly.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
    document.body.append(fly);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    const k = Math.min(1, 22 / a.width);
    const anim = fly.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * .5}px, ${dy * .5 - 40}px) scale(${(1 + k) / 2})`, opacity: 1, offset: .55 },
      { transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: .9 },
    ], { duration: 450, easing: 'cubic-bezier(.4,0,.6,1)' });
    anim.onfinish = anim.oncancel = () => { fly.remove(); reveal(); };
  }

  const opText = (op) => (op === 'cut' ? tr('Вирізано') : tr('Скопійовано'));
  const pocketNodes = (clip) => (clip?.ids || []).map((id) => fs.get(id)).filter((node) => node && (!fs.isInTrash(node.id) || (clip.op === 'cut' && node.parent === 'trash')));
  const pocketLabel = (nodes) => nodes.length > 1 ? tr('Об’єктів: ') + nodes.length : nodes[0]?.name;

  /** Оновлює вигляд кишені. animate=true — коли щойно скопіювали щось нове. */
  function updatePocket(animate) {
    const clip = VOS.ui.clipboard;
    const nodes = pocketNodes(clip);
    const n = nodes[nodes.length - 1];
    const label = pocketLabel(nodes);
    const old = pocketThumbShown;
    pocketBtn.classList.toggle('full', !!n);
    pocketBtn.dataset.op = n ? clip.op : '';
    pocketOp.hidden = !n;
    pocketOp.replaceChildren(n ? VOS.icon(clip.op === 'cut' ? 'scissors' : 'copy') : '');
    pocketBtn.title = n ? tr('Кишеня: ') + label + ' (' + opText(clip.op).toLowerCase() + ')' : tr('Кишеня порожня');
    pocketBtn.setAttribute('aria-label', n ? tr('Кишеня: ') + label + ', ' + opText(clip.op).toLowerCase() : tr('Кишеня порожня'));
    if (!n) { old?.remove(); pocketThumbShown = null; }
    else if (animate) {
      if (old) popOut(old);
      const t = pocketThumb(n);
      pocketThumbShown = t;
      t.classList.add('pk-wait');
      pocketSlot.append(t);
      flyToPocket(n.id, t);
    } else {
      pocketThumbShown = pocketThumb(n);
      if (old) old.replaceWith(pocketThumbShown);
      else pocketSlot.append(pocketThumbShown);
    }
    if (pocketPop) renderPocketPop();
  }

  function renderPocketPop() {
    const clip = VOS.ui.clipboard;
    const nodes = pocketNodes(clip);
    const n = nodes[nodes.length - 1];
    pocketPop.innerHTML = '';
    if (!n) {
      pocketPop.append(el('div.pocket-empty', VOS.icon('pocket', 36), el('p', tr('Кишеня порожня. Скопіюй файл (Ctrl+C), і він з\'явиться тут.'))));
      return;
    }
    pocketPop.append(
      el('div.pocket-now', el('span.pocket-big', VOS.ui.renderIcon(n, 'pk-ico')),
        el('div.pocket-info', el('b', tr('У кишені: ') + pocketLabel(nodes)), el('span.pocket-op-text', VOS.icon(clip.op === 'cut' ? 'scissors' : 'copy'), ' ' + opText(clip.op)))),
      el('p.pocket-note', tr('Відкрий потрібну папку і вибери «Дії» → «Вставити» або натисни Ctrl+V.')),
      el('button.btn.pocket-clear', { type: 'button', on: { click: () => VOS.ui.clearClipboard() } }, VOS.icon('x'), tr(' Очистити кишеню')));
  }

  function closePocketPop() {
    if (!pocketPop) return;
    pocketPop.remove();
    pocketPop = null;
    pocketBtn.classList.remove('active');
    pocketBtn.setAttribute('aria-expanded', 'false');
  }

  function togglePocketPop() {
    if (pocketPop) { closePocketPop(); return; }
    closeStart();
    if (calendarEl) { calendarEl.remove(); calendarEl = null; }
    pocketPop = el('div.pocket-pop.popup', { role: 'dialog', 'aria-label': tr('Кишеня') });
    renderPocketPop();
    document.body.append(pocketPop);
    pocketBtn.classList.add('active');
    pocketBtn.setAttribute('aria-expanded', 'true');
    bus.emit('pocket:open', {});
    setTimeout(() => document.addEventListener('pointerdown', function off(e) {
      if (pocketPop && !pocketPop.contains(e.target) && !pocketBtn.contains(e.target)) closePocketPop();
      if (!pocketPop) document.removeEventListener('pointerdown', off, true);
    }, true), 0);
  }

  function initPocket() {
    pocketBtn = $('#pocket-btn');
    pocketSlot = pocketBtn.querySelector('.pocket-slot');
    pocketOp = pocketBtn.querySelector('.pocket-op');
    updatePocket(false);
    pocketBtn.addEventListener('click', togglePocketPop);
    pocketBtn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      VOS.ui.menu(e.clientX, e.clientY - 10, [
        { label: tr('Очистити кишеню'), icon: 'x', disabled: !VOS.ui.clipboard, action: () => VOS.ui.clearClipboard() },
        ...VOS.explain.sepAndItem(() => ({ ...VOS.explain.kind('pocket') })),
      ], { target: 'pocket' });
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pocketPop) { closePocketPop(); pocketBtn.focus(); } });
    bus.on('clipboard:change', (d) => updatePocket(!!(d && d.op)));
    bus.on('fs:change', () => {
      const clip = VOS.ui.clipboard;
      if (clip && !pocketNodes(clip).length) VOS.ui.clearClipboard();
      else if (clip) updatePocket(false);
    });
  }

  /* ---------- Меню програм (у Windows — «Пуск») ---------- */
  const QUICK_APPS = ['explorer', 'notepad', 'paint', 'calculator', 'browser'];

  function appButton(a, cls = 'start-app') {
    return el('button.' + cls, { type: 'button', dataset: { app: a.id, hint: 'start-' + a.id }, title: a.desc || a.name, on: { click: () => { closeStart(); VOS.apps.launch(a.id); } } },
      el('span.app-tile.sm', { style: { '--tile': a.color || '#64748b' } }, VOS.icon(a.icon)), el('span.start-app-name', a.name));
  }

  function appRow(app) {
    const shortcut = el('button.start-shortcut', {
      type: 'button', title: tr('Створити ярлик на робочому столі'),
      'aria-label': tr('Створити ярлик на робочому столі: ') + app.name,
      on: { click: () => {
        fs.ensureDesktopAppLink(app.id);
        closeStart();
        startBtn.focus();
      } },
    }, VOS.icon('link'));
    return el('div.start-app-row', appButton(app), shortcut);
  }

  function openStart() {
    if (calendarEl) { calendarEl.remove(); calendarEl = null; }
    const p = VOS.session.profile;
    startMenu.innerHTML = '';
    const search = el('input.start-search', { type: 'search', placeholder: tr('Пошук програм…'), 'aria-label': tr('Пошук програм'), autocomplete: 'off', dataset: { hint: 'start-search' } });
    const body = el('div.start-body');
    const renderHome = () => {
      body.innerHTML = '';
      const pinned = el('div.start-pinned');
      QUICK_APPS.map(VOS.apps.get).filter(Boolean).forEach((a) => pinned.append(appButton(a, 'start-tile')));
      const groups = el('div.start-groups');
      body.append(el('h3.start-h', tr('Швидкий доступ')), pinned, el('h3.start-h', tr('Усі програми')), groups);
      VOS.apps.CATEGORIES.forEach((c) => {
        const apps = VOS.apps.list(c.id).filter((app) => app.id !== 'missions');
        if (!apps.length) return;
        const summary = el('summary', el('span.start-cat-icon', VOS.icon(c.icon)),
          el('span.start-cat-name', c.name), VOS.icon('chevron-right', undefined, 'start-cat-arrow'));
        groups.append(el('details.start-cat', { name: 'start-groups' }, summary, el('div.start-group-apps', apps.map(appRow))));
      });
      body.scrollTop = 0;
    };
    const renderSearch = (q) => {
      body.innerHTML = '';
      const words = q.toLocaleLowerCase(locale).split(/\s+/);
      const res = VOS.apps.list().filter((app) => {
        const category = VOS.apps.CATEGORIES.find((group) => group.id === app.category);
        const text = [app.name, app.sourceName, app.desc, category?.name].join(' ').toLocaleLowerCase(locale);
        return words.every((word) => text.includes(word));
      });
      body.append(el('h3.start-h', tr('Знайдено: ') + res.length));
      if (!res.length) body.append(el('p.start-empty', tr('Нічого не знайдено. Спробуй інше слово.')));
      res.forEach((a) => body.append(appRow(a)));
      body.scrollTop = 0;
    };
    search.addEventListener('input', () => {
      const q = search.value.trim();
      if (q) { renderSearch(q); bus.emit('start:search', { q }); } else renderHome();
    });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        const first = body.querySelector('.start-app, .start-tile');
        if (first) first.click();
      }
    });
    renderHome();

    const powerBtn = el('button.start-power', { type: 'button', title: tr('Вимкнення'), 'aria-label': tr('Вимкнення'), dataset: { hint: 'power' } }, VOS.icon('power'));
    powerBtn.addEventListener('click', (e) => {
      const r = powerBtn.getBoundingClientRect();
      VOS.ui.menu(r.left, r.top - 150, [
        { label: tr('Вимкнути'), icon: 'power', hint: 'power-off', action: () => VOS.session.powerOff() },
        { label: tr('Перезавантажити'), icon: 'refresh', action: () => VOS.session.restart() },
        ...(!VOS.store.temporary ? [{ label: tr('Вийти'), icon: 'user', action: () => VOS.session.signOut() }] : []),
      ], { target: 'power' });
      e.stopPropagation();
    });
    startMenu.append(
      el('div.start-top', el('span.start-avatar', VOS.icons.avatar(p.avatar)), el('div.start-user', el('b', p.name)), powerBtn),
      el('label.start-search-wrap', VOS.icon('search'), search),
      body,
      el('div.start-bottom',
        el('button.start-link', { type: 'button', dataset: { hint: 'start-missions' }, on: { click: () => { closeStart(); VOS.apps.launch('missions'); } } }, VOS.icon('star'), ' ', VOS.apps.name('missions')),
        el('button.start-link', { type: 'button', on: { click: () => { closeStart(); VOS.apps.launch('explorer', { folder: 'docs' }); } } }, VOS.icon('books'), tr(' Документи')),
        el('button.start-link', { type: 'button', on: { click: () => { closeStart(); VOS.apps.launch('settings'); } } }, VOS.icon('settings'), tr(' Налаштування')),
        el('button.start-link', { type: 'button', on: { click: () => { closeStart(); VOS.apps.launch('help'); } } }, VOS.icon('help'), tr(' Довідка')))
    );
    startMenu.classList.add('open');
    startBtn.classList.add('active');
    startBtn.setAttribute('aria-expanded', 'true');
    if (!VOS.isCompact() && matchMedia('(pointer: fine)').matches) setTimeout(() => search.focus(), 50);
    bus.emit('start:open', {});
  }

  function closeStart() {
    if (!startMenu.classList.contains('open')) return;
    startMenu.classList.remove('open');
    startBtn.classList.remove('active');
    startBtn.setAttribute('aria-expanded', 'false');
    bus.emit('start:close', {});
  }
  const toggleStart = () => (startMenu.classList.contains('open') ? closeStart() : openStart());

  /* ---------- Ініціалізація ---------- */
  function init() {
    deskIcons = $('#desk-icons');
    taskList = $('#task-list');
    startMenu = $('#start-menu');
    startBtn = $('#start-btn');
    clockBtn = $('#clock');

    VOS.ui.bindItems(deskIcons, {
      folder: () => 'desktop',
      reposition: repositionDesktopIcons,
      extraBgMenu: () => [
        desktopViewMenu(),
        { label: tr('Змінити шпалери…'), icon: 'palette', hint: 'bg-wallpaper', action: () => VOS.apps.launch('settings', { page: 'look' }) },
        { label: tr('Налаштування'), icon: 'settings', action: () => VOS.apps.launch('settings') },
      ],
    });
    VOS.transfer.bindDrop(deskIcons, () => 'desktop');
    bus.on('fs:change', ({ parents, reset }) => {
      if (reset || parents.includes('desktop') || parents.includes('trash')) renderDesktop();
    });
    bus.on('clipboard:change', renderDesktop);
    bus.on('settings:change', ({ key }) => {
      applyLook();
      if (key === 'iconSize' || key === 'desktopLayout') layoutDesktopIcons();
    });
    bus.on('settings:showExt', renderDesktop);
    new ResizeObserver(layoutDesktopIcons).observe(deskIcons);
    compactDesktop.addEventListener('change', layoutDesktopIcons);
    initPocket();

    startBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleStart(); });
    startBtn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      VOS.ui.menu(e.clientX, e.clientY - 10, [
        { label: tr('Відкрити меню'), icon: 'logo', action: () => { if (!startMenu.classList.contains('open')) toggleStart(); } },
      ], { target: 'start-button' });
    });
    $('#taskbar').addEventListener('contextmenu', (e) => {
      e.preventDefault();
      VOS.ui.menu(e.clientX, e.clientY - 10, [
        { label: tr('Показати робочий стіл'), icon: 'monitor', action: () => { closeStart(); VOS.wm.minimizeAll(); bus.emit('desktop:show', {}); } },
      ], { target: 'taskbar' });
    });
    document.addEventListener('pointerdown', (e) => {
      if (startMenu.classList.contains('open') && !startMenu.contains(e.target) && !startBtn.contains(e.target) && !e.target.closest('.ctx-menu')) closeStart();
    });
    document.addEventListener('keydown', (e) => {
      if (!document.body.classList.contains('session')) return;
      if (e.key === 'Escape' && startMenu.classList.contains('open')) closeStart();
      if (e.key === 'Escape' && e.ctrlKey) { e.preventDefault(); toggleStart(); }
    });
    clockBtn.addEventListener('click', toggleCalendar);
    bindTaskbar();
    tick();
    setInterval(tick, 10000);

    bus.on('store:full', () => toast(tr('Пам\'ять переповнена! Видали непотрібні малюнки й очисти кошик.'), 'alert', 6000));
  }

  function start() {
    applyLook();
    renderDesktop();
    taskList.innerHTML = '';
  }

  VOS.shell = { init, start, renderDesktop, applyLook, openStart, closeStart, toast, WALLPAPERS, desktopLayouts };
  VOS.toast = toast;
})();
