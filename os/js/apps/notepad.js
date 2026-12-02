/* Віконце — Блокнот (.txt). */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr } = VOS.i18n;
  const { el, fs, bus } = VOS;

  const normalizeText = (text) => text.replace(/\r\n?/g, '\n');
  const literalPattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function launch(args) {
    let fileId = null;
    let saved = '';
    let fontSize = 18;

    const ta = el('textarea.np-text', { wrap: 'soft', spellcheck: true, lang: VOS.i18n.lang, 'aria-label': tr('Текст'), placeholder: tr('Пиши тут…') });
    const status = el('div.np-status');
    const position = el('span');
    const counts = el('span');
    const zoom = el('span');
    status.append(position, counts, zoom);
    const updatePosition = () => {
      const caret = ta.selectionDirection === 'backward' ? ta.selectionStart : ta.selectionEnd;
      const before = ta.value.slice(0, caret);
      const line = before.split('\n').length;
      const column = [...before.slice(before.lastIndexOf('\n') + 1)].length + 1;
      position.textContent = tr('Рядок: ') + line + tr(' · Стовпець: ') + column;
    };
    const updateStatus = () => {
      const t = ta.value;
      const words = (t.match(/[\p{L}\p{N}'’ʼ-]+/gu) || []).length;
      counts.textContent = tr('Символів: ') + [...t].length + tr(' · Слів: ') + words;
      zoom.textContent = tr('Шрифт: ') + fontSize;
      updatePosition();
    };
    const isDirty = () => ta.value !== saved;
    const title = () => {
      const n = fileId && fs.get(fileId);
      return (isDirty() ? '• ' : '') + (n ? n.name : tr('Безіменний')) + tr(' — Блокнот');
    };
    const refresh = () => { win.setTitle(title()); updateStatus(); };
    let saveDraft;

    function load(id) {
      const n = fs.get(id);
      if (!n) return;
      fileId = id;
      saved = ta.value = normalizeText(n.content || '');
      ta.setSelectionRange(0, 0);
      panelMessage.textContent = '';
      refresh();
      saveDraft?.(true);
    }

    let savePromise = null;
    function save(as) {
      if (savePromise) return savePromise;
      const pending = saveNow(as);
      savePromise = pending;
      return pending.finally(() => { if (savePromise === pending) savePromise = null; });
    }

    async function saveNow(as) {
      let content;
      const n = fileId && fs.get(fileId);
      if (!as && n && !fs.isInTrash(fileId)) {
        content = ta.value;
        try { fs.write(fileId, content); }
        catch (e) { VOS.dialog.error(e.message); return false; }
      } else {
        const r = await VOS.dialog.saveAs({ ext: 'txt', name: n ? n.name : tr('Мій текст.txt'), folder: n ? n.parent : 'docs', title: tr('Зберегти текст') });
        if (!r) return false;
        content = ta.value;
        try {
          if (r.replaceId) { fs.write(r.replaceId, content); fileId = r.replaceId; }
          else fileId = fs.createFile(r.folder, r.name, content).id;
        } catch (e) { VOS.dialog.error(e.message); return false; }
      }
      try { await fs.flush(); }
      catch (e) { VOS.dialog.error(tr('Не вдалося зберегти файл. Перевір вільне місце й спробуй ще раз.')); return false; }
      const savedNode = fs.get(fileId);
      if (!savedNode) { VOS.dialog.error(tr('Файл зник під час збереження. Збережи текст як новий файл.')); return false; }
      saved = content;
      refresh();
      saveDraft?.(true);
      VOS.toast(tr('Збережено: ') + savedNode.name, 'save');
      bus.emit('notepad:save', { node: savedNode, winId: win.id });
      return true;
    }

    async function confirmDiscard() {
      while (true) {
        if (savePromise) await savePromise;
        if (!isDirty()) return true;
        const r = await VOS.dialog.choice(tr('Зберегти зміни в тексті «') + ((fileId && fs.get(fileId)) ? fs.get(fileId).name : tr('Безіменний')) + '»?',
          [{ label: tr('Зберегти'), value: 'save', primary: true }, { label: tr('Не зберігати'), value: 'no', danger: true }, { label: tr('Скасувати'), value: 'cancel' }],
          { title: tr('Блокнот'), icon: 'notebook' });
        if (r === 'save') { if (!(await save(false))) return false; continue; }
        return r === 'no';
      }
    }

    let changingDocument = false;
    async function changeDocument(open) {
      if (changingDocument) return;
      changingDocument = true;
      try {
        if (!(await confirmDiscard())) return;
        if (open) {
          const id = await VOS.dialog.openFile({ exts: ['txt'], folder: fs.get(fileId)?.parent || 'docs', title: tr('Відкрити текст') });
          if (!id || !fs.get(id)) return;
          load(id);
          bus.emit('notepad:open', { fileId: id, winId: win.id });
        } else {
          fileId = null;
          saved = ta.value = '';
          panelMessage.textContent = '';
          refresh();
          saveDraft?.(true);
        }
        ta.focus();
      } finally {
        changingDocument = false;
      }
    }

    function editText(start, end, text) {
      ta.focus();
      ta.setSelectionRange(start, end);
      if (text ? document.execCommand('insertText', false, text) : document.execCommand('delete')) return;
      ta.setRangeText(text, start, end, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }

    const clip = async (cmd) => {
      ta.focus();
      if (cmd === 'paste') {
        try {
          const text = await navigator.clipboard.readText();
          if (text && document.activeElement === ta) editText(ta.selectionStart, ta.selectionEnd, text);
        }
        catch (e) { VOS.toast(tr('Щоб вставити, натисни Ctrl+V'), 'keyboard'); }
      } else document.execCommand(cmd);
    };

    const setFont = (s) => { fontSize = VOS.clamp(s, 12, 48); ta.style.fontSize = fontSize + 'px'; updateStatus(); };
    const toggleWrap = () => {
      ta.wrap = ta.wrap === 'off' ? 'soft' : 'off';
      ta.classList.toggle('nowrap', ta.wrap === 'off');
      if (ta.wrap === 'soft') ta.scrollLeft = 0;
      ta.focus();
    };

    const panelMessage = el('div.np-message', { role: 'status' });
    const searchInput = el('input.input', { type: 'text', 'aria-label': tr('Знайти'), placeholder: tr('Знайти'), autocomplete: 'off' });
    const replaceInput = el('input.input', { type: 'text', 'aria-label': tr('Замінити на'), placeholder: tr('Замінити на'), autocomplete: 'off' });
    const lineInput = el('input.input', { type: 'text', inputmode: 'numeric', 'aria-label': tr('Номер рядка'), placeholder: tr('Номер рядка') });
    const matchCase = el('input', { type: 'checkbox' });
    const panelButton = (label, action, icon, shortcut) => el('button.btn.btn-small' + (icon ? '.btn-icon' : ''), {
      type: 'button', 'aria-label': label, title: shortcut ? label + ' (' + shortcut + ')' : label, on: { click: action },
    }, icon ? VOS.icon(icon) : label);
    const searchRow = el('div.np-panel-row',
      searchInput,
      panelButton(tr('Попередній збіг'), () => find(true), 'arrow-up', 'Shift+F3'),
      panelButton(tr('Наступний збіг'), () => find(), 'arrow-down', 'F3'),
      el('label.np-match-case', matchCase, tr('Враховувати регістр')));
    const replaceRow = el('div.np-panel-row',
      replaceInput,
      panelButton(tr('Замінити'), () => replace(false)),
      panelButton(tr('Замінити все'), () => replace(true)));
    const lineRow = el('div.np-panel-row', lineInput, panelButton(tr('Перейти'), goToLine));
    const panel = el('div.np-panel', { hidden: true, role: 'group', 'aria-label': tr('Пошук у тексті') },
      el('div.np-panel-controls', searchRow, replaceRow, lineRow, panelMessage),
      el('button.btn.btn-icon', { type: 'button', 'aria-label': tr('Закрити панель'), title: tr('Закрити панель'), on: { click: hidePanel } }, VOS.icon('x')));

    function showPanel(mode) {
      const selection = ta.value.slice(ta.selectionStart, ta.selectionEnd);
      if (panel.hidden && selection && !selection.includes('\n')) searchInput.value = selection;
      panel.hidden = false;
      searchRow.hidden = mode === 'line';
      replaceRow.hidden = mode !== 'replace';
      lineRow.hidden = mode !== 'line';
      panel.setAttribute('aria-label', tr(mode === 'line' ? 'Перейти до рядка' : 'Пошук у тексті'));
      panelMessage.textContent = '';
      const input = mode === 'line' ? lineInput : searchInput;
      input.focus();
      if (mode === 'line') lineInput.value = String(ta.value.slice(0, ta.selectionStart).split('\n').length);
      input.select();
    }

    function hidePanel() {
      panel.hidden = true;
      ta.focus();
    }

    function selectText(start, end) {
      ta.focus();
      ta.setSelectionRange(start, end);
      updatePosition();
      const style = getComputedStyle(ta);
      const mirror = el('div.np-scroll-measure', { style: {
        width: ta.clientWidth + 'px', padding: style.padding, font: style.font, lineHeight: style.lineHeight,
        whiteSpace: style.whiteSpace, overflowWrap: style.overflowWrap, tabSize: style.tabSize,
      } });
      const mark = el('span', ta.value.slice(start, end) || '\u200b');
      mirror.append(ta.value.slice(0, start), mark, ta.value.slice(end));
      ta.after(mirror);
      const lineHeight = parseFloat(style.lineHeight);
      if (mark.offsetTop < ta.scrollTop || mark.offsetTop + lineHeight > ta.scrollTop + ta.clientHeight) {
        ta.scrollTop = mark.offsetTop - (ta.clientHeight - lineHeight) / 2;
      }
      if (ta.wrap === 'off' && (mark.offsetLeft < ta.scrollLeft || mark.offsetLeft + mark.offsetWidth > ta.scrollLeft + ta.clientWidth)) {
        ta.scrollLeft = Math.max(0, mark.offsetLeft - ta.clientWidth / 4);
      }
      mirror.remove();
    }

    function pattern() {
      return new RegExp(literalPattern(searchInput.value), matchCase.checked ? 'gu' : 'giu');
    }

    function find(backward = false) {
      if (!searchInput.value) { showPanel('find'); return; }
      let first;
      let last;
      let found;
      for (const match of ta.value.matchAll(pattern())) {
        first ||= match;
        last = match;
        if (backward) {
          if (match.index + match[0].length <= ta.selectionStart) found = match;
        } else if (match.index >= ta.selectionEnd) {
          found = match;
          break;
        }
      }
      found ||= backward ? last : first;
      const message = found ? '' : tr('Збігів немає');
      panelMessage.textContent = message;
      if (found) selectText(found.index, found.index + found[0].length);
      else if (panel.hidden || searchRow.hidden) VOS.toast(message);
    }

    function replace(all) {
      if (!searchInput.value) { searchInput.focus(); return; }
      if (all) {
        const before = ta.value;
        let count = 0;
        const after = before.replace(pattern(), () => { count++; return replaceInput.value; });
        if (after !== before) editText(0, before.length, after);
        panelMessage.textContent = count ? tr('Замінено збігів: ') + count : tr('Збігів немає');
      } else {
        const selection = ta.value.slice(ta.selectionStart, ta.selectionEnd);
        const match = pattern().exec(selection);
        if (match && match[0] === selection) editText(ta.selectionStart, ta.selectionEnd, replaceInput.value);
        find();
      }
    }

    function goToLine() {
      const line = /^\d+$/.test(lineInput.value.trim()) ? Number(lineInput.value) : 0;
      const lines = ta.value.split('\n');
      if (!Number.isSafeInteger(line) || line < 1 || line > lines.length) {
        panelMessage.textContent = tr('Введи номер рядка від 1 до ') + lines.length;
        lineInput.focus();
        return;
      }
      let start = 0;
      for (let i = 0; i < line - 1; i++) start += lines[i].length + 1;
      hidePanel();
      selectText(start, start);
    }

    const bar = VOS.ui.menubar([
      { label: tr('Файл'), hint: 'np-file', items: () => [
        { label: tr('Створити'), icon: 'file-text', shortcut: 'Ctrl+N', action: () => changeDocument(false) },
        { label: tr('Відкрити…'), icon: 'folder-open', hint: 'np-open', shortcut: 'Ctrl+O', action: () => changeDocument(true) },
        { label: tr('Зберегти'), icon: 'save', hint: 'np-save', shortcut: 'Ctrl+S', action: () => save(false) },
        { label: tr('Зберегти як…'), icon: 'save', hint: 'np-saveas', shortcut: 'Ctrl+Shift+S', action: () => save(true) },
        { sep: true },
        { label: tr('Закрити'), icon: 'x', action: () => win.close() },
      ] },
      { label: tr('Правка'), items: [
        { label: tr('Скасувати'), icon: 'undo', shortcut: 'Ctrl+Z', action: () => { ta.focus(); document.execCommand('undo'); } },
        { label: tr('Повторити'), icon: 'redo', shortcut: 'Ctrl+Y', action: () => { ta.focus(); document.execCommand('redo'); } },
        { sep: true },
        { label: tr('Вирізати'), icon: 'scissors', shortcut: 'Ctrl+X', action: () => clip('cut') },
        { label: tr('Копіювати'), icon: 'file-text', shortcut: 'Ctrl+C', action: () => clip('copy') },
        { label: tr('Вставити'), icon: 'clipboard', shortcut: 'Ctrl+V', action: () => clip('paste') },
        { sep: true },
        { label: tr('Знайти…'), icon: 'search', shortcut: 'Ctrl+F', action: () => showPanel('find') },
        { label: tr('Наступний збіг'), icon: 'arrow-down', shortcut: 'F3', action: () => find() },
        { label: tr('Попередній збіг'), icon: 'arrow-up', shortcut: 'Shift+F3', action: () => find(true) },
        { label: tr('Замінити…'), icon: 'pencil', shortcut: 'Ctrl+H', action: () => showPanel('replace') },
        { label: tr('Перейти до рядка…'), icon: 'goto-line', shortcut: 'Ctrl+G', action: () => showPanel('line') },
        { sep: true },
        { label: tr('Виділити все'), icon: 'select-all', shortcut: 'Ctrl+A', action: () => { ta.focus(); ta.select(); } },
      ] },
      { label: tr('Вигляд'), items: () => [
        { label: tr('Більший шрифт'), icon: 'text-size', action: () => setFont(fontSize + 2) },
        { label: tr('Менший шрифт'), icon: 'text-small', action: () => setFont(fontSize - 2) },
        { label: tr('Початковий розмір шрифту'), icon: 'restore', action: () => setFont(18) },
        { label: ta.wrap === 'off' ? tr('Увімкнути перенесення рядків') : tr('Вимкнути перенесення рядків'), icon: 'restore', action: toggleWrap },
      ] },
    ]);
    const saveBtn = el('button.tb-btn.wide', { type: 'button', title: tr('Зберегти (Ctrl+S)'), dataset: { hint: 'np-savebtn' }, on: { click: () => save(false) } }, VOS.icon('save'), el('span.tb-label', tr(' Зберегти')));
    const quick = el('div.np-quick',
      saveBtn,
      el('button.tb-btn', { type: 'button', title: tr('Більший шрифт'), on: { click: () => setFont(fontSize + 2) } }, 'A+'),
      el('button.tb-btn', { type: 'button', title: tr('Менший шрифт'), on: { click: () => setFont(fontSize - 2) } }, 'A−'));
    const root = el('div.app-notepad', el('div.np-bars', bar, quick), panel, ta, status);

    ta.addEventListener('input', () => {
      refresh();
      saveDraft?.();
      panelMessage.textContent = '';
      bus.emit('notepad:input', { length: ta.value.trim().length, winId: win.id });
    });
    ['selectionchange', 'select', 'keyup', 'pointerup'].forEach((event) => ta.addEventListener(event, updatePosition));
    searchInput.addEventListener('input', () => { panelMessage.textContent = ''; });
    root.addEventListener('keydown', (e) => {
      if (e.isComposing || e.altKey || e.defaultPrevented) return;
      const shortcut = e.ctrlKey || e.metaKey;
      let action;
      if (shortcut) {
        switch (e.code) {
          case 'KeyS': action = () => save(e.shiftKey); break;
          case 'KeyO': action = () => changeDocument(true); break;
          case 'KeyN': action = () => changeDocument(false); break;
          case 'KeyF': action = () => showPanel('find'); break;
          case 'KeyH': action = () => showPanel('replace'); break;
          case 'KeyG': action = () => showPanel('line'); break;
        }
      } else if (e.key === 'F3') action = () => find(e.shiftKey);
      else if (e.key === 'Escape' && !panel.hidden) action = hidePanel;
      else if (e.key === 'Enter' && e.target === searchInput) action = () => find(e.shiftKey);
      else if (e.key === 'Enter' && e.target === replaceInput) action = () => replace(false);
      else if (e.key === 'Enter' && e.target === lineInput) action = goToLine;
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat || e.key === 'F3') action();
    });

    const win = VOS.wm.open({
      app: 'notepad', title: tr('Безіменний — Блокнот'), icon: 'notebook', content: root, width: 620, height: 440, minWidth: 300, minHeight: 220,
      beforeClose: async () => {
        if (changingDocument) return false;
        changingDocument = true;
        const close = await confirmDiscard();
        if (!close) changingDocument = false;
        return close;
      },
    });
    setFont(fontSize);
    if (args.draft) {
      const n = fs.get(args.draft.fileId);
      if (n?.type === 'file' && !fs.isInTrash(n.id)) {
        fileId = n.id;
        saved = normalizeText(n.content || '');
      }
      ta.value = args.draft.content;
      refresh();
    } else if (args.file) load(args.file);
    else {
      if (typeof args.text === 'string') ta.value = args.text;
      refresh();
    }
    setTimeout(() => {
      if (VOS.wm.activeId() === win.id && !changingDocument && !savePromise && panel.hidden) ta.focus();
    }, 60);
    // якщо файл перейменували в Провіднику — оновлюємо заголовок
    const off = bus.on('fs:rename', ({ node }) => { if (node.id === fileId) refresh(); });
    const prevClose = win.onClose;
    win.onClose = (w) => { off(); if (prevClose) prevClose(w); };
    saveDraft = VOS.drafts?.track(win, args.draft, () => isDirty() ? {
      fileId, name: fs.get(fileId)?.name || args.draft?.name || tr('Мій текст.txt'), content: ta.value,
    } : null);
    if (!args.draft || !isDirty()) saveDraft?.();
    return win;
  }

  VOS.apps.register({ id: 'notepad', name: 'Блокнот', icon: 'notebook', color: '#4dabf7', category: 'write', desc: tr('Простий текстовий редактор'), openExts: ['txt'], launch });
})();
