/* Віконце — Малюнок (простий графічний редактор, .png). */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr } = VOS.i18n;
  const { el, fs, bus } = VOS;

  const W = 800, H = 520;
  const ZOOM_LEVELS = [.25, .5, .75, 1, 1.5, 2, 3];
  const COLORS = ['#000000', '#868e96', '#ffffff', '#e03131', '#f76707', '#ffd43b', '#2f9e44', '#94d82d', '#1971c2', '#4dabf7', '#7048e8', '#e64980', '#8d5524', '#ffc9a8'];
  const TOOLS = [
    { id: 'pen', icon: 'pencil', name: tr('Олівець') },
    { id: 'brush', icon: 'brush', name: tr('Пензель') },
    { id: 'eraser', icon: 'eraser', name: tr('Гумка') },
    { id: 'fill', icon: 'bucket', name: tr('Заливка') },
    { id: 'picker', icon: 'eyedropper', name: tr('Піпетка') },
    { id: 'stamp', icon: 'star', name: tr('Наліпка') },
  ];
  const SHAPES = [
    { id: 'line', icon: 'line', name: tr('Лінія') },
    { id: 'rect', icon: 'rect', name: tr('Прямокутник') },
    { id: 'ellipse', icon: 'circle', name: tr('Овал') },
  ];
  // Наліпки — власні SVG-малюнки (однакові на всіх пристроях), на полотно ставляться як зображення
  const STAMPS = ['st-star', 'st-heart', 'st-flower', 'st-sun', 'st-rainbow', 'av-cat', 'av-dog', 'st-butterfly', 'st-apple', 'st-car', 'st-house', 'st-balloon'];
  const stampImgs = {};
  function stampImage(name) {
    if (!stampImgs[name]) { const img = new Image(); img.src = VOS.icons.dataUrl(name, 128); stampImgs[name] = img; }
    return stampImgs[name];
  }
  const SIZES = [3, 8, 16, 28];

  function hexToRgba(hex) {
    const v = parseInt(hex.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255, 255];
  }

  function floodFill(ctx, x, y, hex) {
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const idx = (x, y) => (y * W + x) * 4;
    const start = idx(x, y);
    const target = [d[start], d[start + 1], d[start + 2], d[start + 3]];
    const fill = hexToRgba(hex);
    const tol = 40;
    const same = (i) => Math.abs(d[i] - target[0]) <= tol && Math.abs(d[i + 1] - target[1]) <= tol && Math.abs(d[i + 2] - target[2]) <= tol && Math.abs(d[i + 3] - target[3]) <= tol;
    if (fill.every((v, i) => Math.abs(v - target[i]) <= 2)) return;
    const seen = new Uint8Array(W * H);
    const stack = [[x, y]];
    while (stack.length) {
      let [cx, cy] = stack.pop();
      while (cx >= 0 && same(idx(cx, cy)) && !seen[cy * W + cx]) cx--;
      cx++;
      let up = false, down = false;
      while (cx < W && same(idx(cx, cy)) && !seen[cy * W + cx]) {
        const i = idx(cx, cy);
        d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; d[i + 3] = 255;
        seen[cy * W + cx] = 1;
        if (cy > 0) {
          const u = same(idx(cx, cy - 1)) && !seen[(cy - 1) * W + cx];
          if (u && !up) { stack.push([cx, cy - 1]); up = true; } else if (!u) up = false;
        }
        if (cy < H - 1) {
          const dn = same(idx(cx, cy + 1)) && !seen[(cy + 1) * W + cx];
          if (dn && !down) { stack.push([cx, cy + 1]); down = true; } else if (!dn) down = false;
        }
        cx++;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function launch(args) {
    let fileId = null, dirty = !!args.draft, revision = 0;
    let recovery = args.draft;
    let saveDraft;
    let tool = 'brush', color = '#e03131', size = SIZES[1], stamp = STAMPS[0];
    let zoom = null, previousTool = tool, panning = false;
    const undo = [], redo = [];

    const canvas = el('canvas.pt-canvas', { width: W, height: H, 'aria-label': tr('Полотно для малювання') });
    const overlay = el('canvas.pt-overlay', { width: W, height: H, 'aria-hidden': 'true' });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const octx = overlay.getContext('2d');
    const clear = () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H); };
    clear();

    const snapshot = () => { undo.push(ctx.getImageData(0, 0, W, H)); if (undo.length > 25) undo.shift(); redo.length = 0; };
    const markDirty = () => { recovery = null; revision++; dirty = true; refreshTitle(); saveDraft?.(); };

    // Панель інструментів
    const toolButton = (t) => el('button.pt-tool', { type: 'button', title: t.name, 'aria-label': t.name, dataset: { tool: t.id, hint: 'pt-' + t.id } }, VOS.icon(t.icon));
    const toolsBox = el('div.pt-tools', TOOLS.map(toolButton));
    const shapesBox = el('div.pt-shapes', SHAPES.map(toolButton));
    const sizesSelect = el('select.pt-size-select', { 'aria-label': tr('Товщина') }, SIZES.map((s) => el('option', { value: String(s) }, s + ' px')));
    const palette = el('div.pt-palette');
    COLORS.forEach((c) => palette.append(el('button.pt-color', { type: 'button', title: c, 'aria-label': tr('Колір ') + c, style: { background: c }, dataset: { color: c } })));
    const custom = el('input.pt-custom', { type: 'color', value: color, title: tr('Свій колір'), 'aria-label': tr('Свій колір') });
    STAMPS.forEach(stampImage);
    const stampsBox = el('div.pt-stamps', { hidden: true, role: 'group', 'aria-label': tr('Наліпки') });
    const stampNames = ['Зірка', 'Серце', 'Квітка', 'Сонце', 'Веселка', 'Кіт', 'Пес', 'Метелик', 'Яблуко', 'Автомобіль', 'Будинок', 'Повітряна кулька'];
    STAMPS.forEach((s, i) => stampsBox.append(el('button.pt-stamp', { type: 'button', title: tr(stampNames[i]), 'aria-label': tr(stampNames[i]), dataset: { stamp: s } }, VOS.icon(s))));

    function syncUI() {
      const press = (b, active) => { b.classList.toggle('active', active); b.setAttribute('aria-pressed', active); };
      toolbar.querySelectorAll('.pt-tool').forEach((b) => press(b, b.dataset.tool === tool));
      palette.querySelectorAll('.pt-color').forEach((b) => press(b, b.dataset.color === color));
      stampsBox.querySelectorAll('.pt-stamp').forEach((b) => press(b, b.dataset.stamp === stamp));
      sizesSelect.value = String(size);
      custom.value = color;
      stampsBox.hidden = tool !== 'stamp';
      canvasWrap.dataset.tool = panning ? 'pan' : tool;
      press(panButton, panning);
      press(fitButton, zoom === null);
      zoomLabel.textContent = zoom === null ? tr('Усе полотно') : Math.round(zoom * 100) + '%';
    }
    function selectTool(next) {
      if (next === 'picker' && tool !== 'picker') previousTool = tool;
      tool = next;
      panning = false;
      syncUI();
    }
    function selectColor(value) {
      color = value;
      if (tool === 'eraser' || tool === 'picker') selectTool('brush');
      else syncUI();
    }
    const group = (label, ...children) => el('div.pt-group', { role: 'group', 'aria-label': label }, el('span.pt-group-label', { 'aria-hidden': 'true' }, label), children);
    const toolbar = el('div.pt-toolbar', group(tr('Інструменти'), toolsBox), group(tr('Фігури'), shapesBox),
      group(tr('Товщина'), sizesSelect), group(tr('Кольори'), el('div.pt-colors', custom, palette)));
    toolbar.addEventListener('click', (e) => { const b = e.target.closest('.pt-tool'); if (b) selectTool(b.dataset.tool); });
    sizesSelect.addEventListener('change', () => { size = +sizesSelect.value; });
    palette.addEventListener('click', (e) => { const b = e.target.closest('.pt-color'); if (b) selectColor(b.dataset.color); });
    custom.addEventListener('input', () => selectColor(custom.value));
    stampsBox.addEventListener('click', (e) => { const b = e.target.closest('.pt-stamp'); if (b) { stamp = b.dataset.stamp; syncUI(); } });

    const stage = el('div.pt-stage', canvas, overlay);
    const canvasWrap = el('div.pt-canvas-wrap', el('div.pt-workspace', stage));
    const zoomLabel = el('span.pt-zoom-value', { 'aria-live': 'polite' });
    const zoomButton = (icon, label, click) => el('button.pt-view-btn', { type: 'button', title: label, 'aria-label': label, on: { click } }, VOS.icon(icon));
    const fitButton = zoomButton('resize', tr('Вмістити полотно'), () => setZoom(null));
    const panButton = zoomButton('hand', tr('Рука'), () => { panning = !panning; syncUI(); });
    const status = el('div.pt-status',
      el('span.pt-dimensions', `${W} × ${H} px`),
      el('div.pt-view', { role: 'group', 'aria-label': tr('Масштаб') }, panButton, fitButton,
        zoomButton('minus', tr('Зменшити масштаб'), () => stepZoom(-1)), zoomLabel,
        zoomButton('plus', tr('Збільшити масштаб'), () => stepZoom(1))));

    function setZoom(next) {
      const before = stage.getBoundingClientRect(), wrapBefore = canvasWrap.getBoundingClientRect();
      const left = (canvasWrap.clientWidth / 2 - (before.left - wrapBefore.left)) / (before.width || 1);
      const top = (canvasWrap.clientHeight / 2 - (before.top - wrapBefore.top)) / (before.height || 1);
      zoom = next;
      if (next === null) stage.style.removeProperty('--pt-zoom-width');
      else stage.style.setProperty('--pt-zoom-width', W * next + 'px');
      const stageBounds = stage.getBoundingClientRect(), wrapBounds = canvasWrap.getBoundingClientRect();
      canvasWrap.scrollLeft += stageBounds.left - wrapBounds.left + left * stageBounds.width - canvasWrap.clientWidth / 2;
      canvasWrap.scrollTop += stageBounds.top - wrapBounds.top + top * stageBounds.height - canvasWrap.clientHeight / 2;
      syncUI();
    }
    function stepZoom(direction) {
      const scale = zoom ?? stage.getBoundingClientRect().width / W;
      const next = direction > 0 ? ZOOM_LEVELS.find((level) => level > scale) : ZOOM_LEVELS.findLast((level) => level < scale);
      if (next !== undefined) setZoom(next);
    }

    // Малювання
    const pos = (e, round = Math.round) => {
      const r = canvas.getBoundingClientRect();
      return [round(((e.clientX - r.left) / r.width) * W), round(((e.clientY - r.top) / r.height) * H)];
    };
    let drawing = null;
    const capture = (e) => { try { overlay.setPointerCapture(e.pointerId); } catch (error) { /* синтетична подія */ } };
    function stroke(c, from, to, col, w) {
      c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(from[0], from[1]); c.lineTo(to[0], to[1]); c.stroke();
    }
    function shape(c, gesture) {
      const { start: a, last: b, tool, color, size } = gesture;
      c.strokeStyle = color; c.lineWidth = Math.max(2, size / 2); c.lineCap = 'round';
      c.beginPath();
      if (tool === 'line') { c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
      else if (tool === 'rect') c.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      else if (tool === 'ellipse') c.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, Math.PI * 2);
      c.stroke();
    }
    overlay.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.isPrimary === false || drawing || recovery) return;
      e.preventDefault();
      root.focus({ preventScroll: true });
      const p = pos(e);
      if (panning) {
        drawing = { pointer: e.pointerId, pan: true, x: e.clientX, y: e.clientY, left: canvasWrap.scrollLeft, top: canvasWrap.scrollTop };
        canvasWrap.classList.add('pt-dragging');
        capture(e);
        return;
      }
      if (tool === 'picker') {
        const [x, y] = pos(e, Math.floor);
        const pixel = ctx.getImageData(VOS.clamp(x, 0, W - 1), VOS.clamp(y, 0, H - 1), 1, 1).data;
        color = '#' + Array.from(pixel.slice(0, 3), (component) => component.toString(16).padStart(2, '0')).join('');
        selectTool(previousTool === 'eraser' ? 'brush' : previousTool);
        return;
      }
      if (tool === 'fill') {
        snapshot();
        floodFill(ctx, VOS.clamp(p[0], 0, W - 1), VOS.clamp(p[1], 0, H - 1), color);
        markDirty();
        bus.emit('paint:draw', { tool, winId: win.id });
        return;
      }
      if (tool === 'stamp') {
        const img = stampImage(stamp);
        const d = size * 3.5 + 30;
        const beforeLoad = loadVersion;
        const put = () => {
          if (loadVersion !== beforeLoad || !root.isConnected) return;
          snapshot();
          ctx.drawImage(img, p[0] - d / 2, p[1] - d / 2, d, d);
          markDirty();
          bus.emit('paint:draw', { tool: 'stamp', winId: win.id });
        };
        if (img.complete && img.naturalWidth) put(); else img.addEventListener('load', put, { once: true });
        return;
      }
      capture(e);
      const width = { pen: Math.max(1, size / 3), eraser: size * 1.6, brush: size }[tool];
      drawing = { pointer: e.pointerId, start: p, last: p, tool, color: tool === 'eraser' ? '#ffffff' : color, size, width };
      if (width) {
        snapshot();
        stroke(ctx, p, [p[0] + 0.1, p[1]], drawing.color, width);
        markDirty();
      }
    });
    function move(e) {
      if (drawing?.pointer !== e.pointerId) return;
      if (drawing.pan) {
        canvasWrap.scrollLeft = drawing.left + drawing.x - e.clientX;
        canvasWrap.scrollTop = drawing.top + drawing.y - e.clientY;
        return;
      }
      const p = pos(e);
      if (drawing.width) {
        if (p[0] === drawing.last[0] && p[1] === drawing.last[1]) return;
        stroke(ctx, drawing.last, p, drawing.color, drawing.width);
        revision++;
        saveDraft?.();
      } else {
        octx.clearRect(0, 0, W, H);
        shape(octx, { ...drawing, last: p });
      }
      drawing.last = p;
    }
    function end(cancel = false) {
      if (!drawing) return;
      const gesture = drawing;
      drawing = null;
      if (gesture.pan) {
        canvasWrap.classList.remove('pt-dragging');
        return;
      }
      if (!gesture.width) {
        octx.clearRect(0, 0, W, H);
        if (cancel || (gesture.start[0] === gesture.last[0] && gesture.start[1] === gesture.last[1])) return;
        snapshot();
        shape(ctx, gesture);
      }
      markDirty();
      bus.emit('paint:draw', { tool: gesture.tool, winId: win.id });
    }
    overlay.addEventListener('pointermove', move);
    overlay.addEventListener('pointerup', (e) => { if (drawing?.pointer === e.pointerId) { move(e); end(); } });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      overlay.addEventListener(type, (e) => { if (drawing?.pointer === e.pointerId) end(true); });
    }

    function doUndo() { end(true); if (!undo.length) return; redo.push(ctx.getImageData(0, 0, W, H)); ctx.putImageData(undo.pop(), 0, 0); markDirty(); }
    function doRedo() { end(true); if (!redo.length) return; undo.push(ctx.getImageData(0, 0, W, H)); ctx.putImageData(redo.pop(), 0, 0); markDirty(); }

    // Файли
    const refreshTitle = () => {
      const n = fileId && fs.get(fileId);
      win.setTitle((dirty ? '• ' : '') + (n ? n.name : tr('Безіменний')) + tr(' — Малюнок'));
    };
    let loadVersion = 0;
    function loadImage(id, draft) {
      const n = fs.get(id);
      if (!draft && !n?.content) return;
      const version = ++loadVersion;
      const beforeLoad = revision;
      const img = new Image();
      img.onload = () => {
        if (loadVersion !== version || beforeLoad !== revision) return;
        recovery = null;
        clear();
        const k = Math.min(W / img.width, H / img.height, 1);
        const w = img.width * k, h = img.height * k;
        ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
        fileId = n?.type === 'file' && !fs.isInTrash(id) ? id : null;
        dirty = !!draft && (!fileId || draft.content !== n.content);
        undo.length = redo.length = 0;
        refreshTitle();
        if (!dirty) saveDraft?.(true);
      };
      img.onerror = () => {
        if (!draft || loadVersion !== version) return;
        VOS.dialog.error(tr('Не вдалося відкрити малюнок.'));
      };
      img.src = draft?.content || n.content;
    }
    let savePromise = null;
    function save(as) {
      if (savePromise) return savePromise;
      const pending = saveNow(as);
      savePromise = pending;
      return pending.finally(() => { if (savePromise === pending) savePromise = null; });
    }

    async function saveNow(as) {
      if (recovery) return false;
      const saveVersion = revision;
      const data = canvas.toDataURL('image/png');
      const n = fileId && fs.get(fileId);
      if (!as && n && !fs.isInTrash(fileId)) {
        try { fs.write(fileId, data); }
        catch (e) { VOS.dialog.error(e.message); return false; }
      }
      else {
        const r = await VOS.dialog.saveAs({ ext: 'png', name: n ? n.name : tr('Мій малюнок.png'), folder: n ? n.parent : 'pics', defaultFolder: 'pics', title: tr('Зберегти малюнок') });
        if (!r) return false;
        try {
          if (r.replaceId) { fs.write(r.replaceId, data); fileId = r.replaceId; }
          else fileId = fs.createFile(r.folder, r.name, data).id;
        } catch (e) { VOS.dialog.error(e.message); return false; }
      }
      try { await fs.flush(); }
      catch (e) { markDirty(); VOS.dialog.error(tr('Не вдалося зберегти малюнок. Перевір вільне місце й спробуй ще раз.')); return false; }
      const savedNode = fs.get(fileId);
      if (!savedNode) { markDirty(); VOS.dialog.error(tr('Файл зник під час збереження. Збережи малюнок як новий файл.')); return false; }
      dirty = revision !== saveVersion;
      refreshTitle();
      saveDraft?.(true);
      VOS.toast(tr('Малюнок збережено: ') + savedNode.name, 'save');
      bus.emit('paint:save', { node: savedNode, winId: win.id });
      return true;
    }
    async function confirmDiscard() {
      end(true);
      while (true) {
        if (savePromise) await savePromise;
        if (!dirty) return true;
        const r = await VOS.dialog.choice(tr('Зберегти зміни в малюнку?'), [
          { label: tr('Зберегти'), value: 'save', primary: true }, { label: tr('Не зберігати'), value: 'no', danger: true }, { label: tr('Скасувати'), value: 'cancel' },
        ], { title: tr('Малюнок'), icon: 'palette' });
        if (r === 'save') { if (!(await save(false))) return false; continue; }
        return r === 'no';
      }
    }

    async function newImage() {
      if (!(await confirmDiscard())) return;
      loadVersion++;
      recovery = null;
      snapshot();
      clear();
      fileId = null;
      dirty = false;
      refreshTitle();
      saveDraft?.(true);
    }
    async function openImage() {
      if (!(await confirmDiscard())) return;
      const id = await VOS.dialog.openFile({ exts: ['png', 'jpg', 'jpeg'], folder: 'pics', title: tr('Відкрити малюнок') });
      if (id) loadImage(id);
    }
    const bar = VOS.ui.menubar([
      { label: tr('Файл'), hint: 'pt-file', items: () => [
        { label: tr('Створити'), icon: 'file-text', action: newImage },
        { label: tr('Відкрити…'), icon: 'folder-open', shortcut: 'Ctrl+O', action: openImage },
        { label: tr('Зберегти'), icon: 'save', shortcut: 'Ctrl+S', hint: 'pt-save', action: () => save(false) },
        { label: tr('Зберегти як…'), icon: 'save', shortcut: 'Ctrl+Shift+S', action: () => save(true) },
        { sep: true },
        { label: tr('Закрити'), icon: 'x', action: () => win.close() },
      ] },
      { label: tr('Правка'), items: [
        { label: tr('Скасувати'), icon: 'undo', shortcut: 'Ctrl+Z', action: doUndo },
        { label: tr('Повторити'), icon: 'redo', shortcut: 'Ctrl+Y', action: doRedo },
        { sep: true },
        { label: tr('Очистити все'), icon: 'trash-x', danger: true, action: () => { end(true); snapshot(); clear(); markDirty(); } },
      ] },
    ]);
    const quick = el('div.np-quick',
      el('button.tb-btn.wide', { type: 'button', title: tr('Зберегти (Ctrl+S)'), dataset: { hint: 'pt-savebtn' }, on: { click: () => save(false) } }, VOS.icon('save'), el('span.tb-label', tr(' Зберегти'))),
      el('button.tb-btn', { type: 'button', title: tr('Скасувати (Ctrl+Z)'), 'aria-label': tr('Скасувати'), on: { click: doUndo } }, VOS.icon('undo')),
      el('button.tb-btn', { type: 'button', title: tr('Повторити (Ctrl+Y)'), 'aria-label': tr('Повторити'), on: { click: doRedo } }, VOS.icon('redo')));

    const root = el('div.app-paint', { tabindex: '0' },
      el('div.np-bars', bar, quick),
      toolbar, stampsBox, canvasWrap, status);
    root.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey) return;
      const c = e.ctrlKey || e.metaKey;
      if (!c && e.key === 'Escape' && (drawing || panning || tool === 'picker')) {
        e.preventDefault();
        end(true);
        selectTool(tool === 'picker' ? previousTool : tool);
        return;
      }
      if (!c) return;
      const actions = { KeyZ: e.shiftKey ? doRedo : doUndo, KeyY: doRedo, KeyS: () => save(e.shiftKey), KeyO: openImage };
      const action = actions[e.code];
      if (action) { e.preventDefault(); if (!e.repeat) action(); }
    });

    const win = VOS.wm.open({ app: 'paint', title: tr('Безіменний — Малюнок'), icon: 'palette', content: root, width: 860, height: 620, minWidth: 340, minHeight: 300, beforeClose: () => confirmDiscard() });
    saveDraft = VOS.drafts?.track(win, args.draft, () => recovery || (dirty ? {
      fileId, name: (fs.get(fileId)?.name || args.draft?.name || tr('Мій малюнок.png')).replace(/\.[^.]+$/, '.png'),
      content: canvas.toDataURL('image/png'),
    } : null));
    syncUI();
    if (args.draft) { refreshTitle(); loadImage(args.draft.fileId, args.draft); }
    else if (args.file) loadImage(args.file);
    else refreshTitle();
    return win;
  }

  VOS.apps.register({ id: 'paint', name: 'Малюнок', icon: 'palette', color: '#f06595', category: 'draw', desc: tr('Малюй і зберігай малюнки'), launch });
})();
