/* Віконце — двопанельний файловий менеджер. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr } = VOS.i18n;
  const { el, fs, ui, bus } = VOS;
  const name = 'Файловий командир';
  const places = ['root', 'disk-c', 'desktop', 'docs', 'pics', 'trash'];
  const isFolder = (id) => fs.get(id)?.type === 'folder';
  const writable = (id) => isFolder(id) && id !== 'root' && id !== 'trash' && !fs.isInTrash(id);
  const canChange = (id) => fs.get(id) && !fs.isProtected(id) && !fs.isInTrash(id);
  const objectCount = (count) => count + ' ' + VOS.plural(count, tr("об'єкт"), tr("об'єкти"), tr("об'єктів"));

  function launch(args) {
    let active = 0;
    let prompting = false;
    let closed = false;
    const panels = el('div.cmd-panels');
    const switches = el('div.cmd-switches');
    const toolbar = el('div.cmd-toolbar', { role: 'group', 'aria-label': tr('Дії') });
    const route = el('div.cmd-route');
    const feedback = el('span.cmd-feedback', { role: 'status' });
    const root = el('div.app-commander', switches, panels, el('footer.cmd-footer', el('div.cmd-summary', route, feedback), toolbar));

    const panes = [
      makePane(0, tr('Ліва панель'), isFolder(args.folder) ? args.folder : 'docs'),
      makePane(1, tr('Права панель'), isFolder(args.otherFolder) ? args.otherFolder : 'desktop'),
    ];

    const actions = {
      open: action(tr('Відкрити'), 'folder-open', '', () => {
        const pane = panes[active];
        const id = ui.selectedId(pane.items);
        bus.emit('ui:open', { node: fs.get(id) });
        open(pane, id);
      }),
      copy: action(tr('Копіювати'), 'copy', 'F5', () => transfer('copy')),
      move: action(tr('Перемістити'), 'arrow-right', 'F6', () => transfer('move')),
      folder: action(tr('Нова папка'), 'folder-plus', 'F7', newFolder),
      trash: action(tr('До кошика'), 'trash', 'F8', trashSelected),
    };

    function action(label, icon, shortcut, run) {
      const button = el('button.cmd-action', {
        type: 'button', title: shortcut ? `${label} (${shortcut})` : label,
        'aria-keyshortcuts': shortcut || null, on: { click: run },
      }, VOS.icon(icon), el('span', label), shortcut ? el('kbd', { 'aria-hidden': 'true' }, shortcut) : null);
      toolbar.append(button);
      return button;
    }

    function makePane(index, label, folder) {
      const button = el('button.cmd-switch', { type: 'button', 'aria-pressed': 'false' }, label);
      switches.append(button);

      const up = el('button.cmd-nav-btn', { type: 'button', title: tr('На рівень вгору'), 'aria-label': tr('На рівень вгору') }, VOS.icon('arrow-up'));
      const options = el('select.cmd-places', { 'aria-label': tr('Місця') });
      const currentOption = el('option', { value: '', disabled: true }, tr('Місця'));
      options.append(currentOption, ...places.map((id) => el('option', { value: id }, fs.label(fs.get(id)))));
      const more = el('button.cmd-nav-btn', { type: 'button', title: tr('Дії'), 'aria-label': tr('Дії') }, VOS.icon('list'));
      const crumbs = el('nav.cmd-crumbs', { 'aria-label': tr('Шлях до папки') });
      const items = el('div.cmd-items', { 'aria-label': label });
      const status = el('div.cmd-pane-status');
      const pane = el('section.cmd-pane', { 'aria-label': label },
        el('div.cmd-navigation', up, options, more), crumbs,
        el('div.cmd-list-head', { 'aria-hidden': 'true' }, el('span', tr('Назва')), el('span', tr('Розмір'))), items, status);
      const state = { index, folder, button, up, options, crumbs, items, status, pane, count: 0 };
      panels.append(pane);

      button.addEventListener('click', () => {
        activate(state);
        const selected = ui.selectedId(items);
        if (selected) ui.selectItems(items, ui.selectedIds(items), { announce: false });
        else items.focus();
      });
      pane.addEventListener('pointerdown', () => activate(state));
      pane.addEventListener('focusin', () => activate(state));
      up.addEventListener('click', () => go(state, fs.get(state.folder)?.parent));
      options.addEventListener('change', () => go(state, options.value));
      ui.bindItems(items, {
        folder: () => state.folder,
        backgroundButton: more,
        touchSelect: true,
        compactDrag: true,
        onBack: () => go(state, fs.get(state.folder)?.parent),
        onOpen: (id) => open(state, id),
      });
      return state;
    }

    function activate(pane) {
      if (active !== pane.index) feedback.textContent = '';
      active = pane.index;
      updateControls();
    }

    function go(pane, id) {
      if (!isFolder(id)) return;
      pane.folder = id;
      ui.select(pane.items, null);
      pane.items.scrollTop = 0;
      feedback.textContent = '';
      render(pane);
      updateControls();
      pane.items.focus({ preventScroll: true });
    }

    function open(pane, id) {
      const node = fs.get(id);
      if (!node) return;
      if (node.type === 'folder' && !fs.isInTrash(id)) go(pane, id);
      else if (node.type === 'link' && node.app === 'explorer' && !node.targetId && !fs.isInTrash(id)) go(pane, node.args?.folder || 'root');
      else VOS.apps.openNode(id);
    }

    function render(pane) {
      const { items, button, options, crumbs, up } = pane;
      const selection = ui.selectedIds(items);
      const restoreFocus = !!document.activeElement?.closest('.item') && items.contains(document.activeElement);
      if (!isFolder(pane.folder)) pane.folder = 'root';
      const node = fs.get(pane.folder);
      const nodes = fs.children(pane.folder);
      pane.count = nodes.length;

      button.title = fs.pathString(pane.folder);
      up.disabled = !node?.parent;
      options.value = places.includes(pane.folder) ? pane.folder : '';
      crumbs.replaceChildren(...fs.ancestors(pane.folder).flatMap((ancestor, i) => [
        i ? el('span.cmd-sep', { 'aria-hidden': 'true' }, '›') : null,
        ancestor.id === pane.folder
          ? el('span.cmd-current', { 'aria-current': 'location' }, fs.label(ancestor))
          : el('button.cmd-crumb', { type: 'button', on: { click: () => go(pane, ancestor.id) } }, fs.label(ancestor)),
      ].filter(Boolean)));
      crumbs.scrollLeft = crumbs.scrollWidth;

      if (pane.folder === 'root' || fs.isInTrash(pane.folder)) delete items.dataset.drop;
      else items.dataset.drop = pane.folder;
      items.replaceChildren(...nodes.map((entry) => {
        const row = ui.renderItem(entry);
        row.append(el('span.cmd-size', entry.type === 'file' ? VOS.fmtSize(fs.sizeOf(entry.id)) : ''));
        return row;
      }));
      if (!nodes.length) items.append(el('p.cmd-empty', tr(pane.folder === 'trash' ? 'Кошик порожній' : 'Ця папка порожня')));
      const remaining = selection.filter((id) => fs.get(id)?.parent === pane.folder);
      ui.selectItems(items, remaining, { focus: restoreFocus, announce: false });
      if (restoreFocus && !remaining.length) items.focus({ preventScroll: true });
    }

    function transferAllowed(source, target, ids) {
      return ids.length && source.folder !== target.folder && writable(target.folder)
        && ids.every((id) => canChange(id) && fs.get(id).parent === source.folder && !fs.isDescendant(target.folder, id));
    }

    function updateControls() {
      panes.forEach((pane) => {
        const selected = ui.selectedIds(pane.items).length;
        pane.pane.classList.toggle('current', pane.index === active);
        pane.button.setAttribute('aria-pressed', String(pane.index === active));
        pane.status.textContent = selected ? `${tr('Вибрано')} ${selected} / ${pane.count}` : objectCount(pane.count);
      });
      const source = panes[active];
      const target = panes[1 - active];
      const ids = ui.selectedIds(source.items);
      const canTransfer = transferAllowed(source, target, ids);
      const path = `${fs.pathString(source.folder)} → ${fs.pathString(target.folder)}`;
      if (route.title !== path) {
        const sourceFolder = fs.get(source.folder);
        const targetFolder = fs.get(target.folder);
        route.title = path;
        route.replaceChildren(el('span', sourceFolder ? fs.label(sourceFolder) : ''), VOS.icon('arrow-right'), el('span', targetFolder ? fs.label(targetFolder) : ''));
      }
      actions.open.disabled = ids.length !== 1;
      actions.copy.disabled = !canTransfer;
      actions.move.disabled = !canTransfer;
      actions.folder.disabled = prompting || !writable(source.folder);
      actions.trash.disabled = !ids.length || !ids.every(canChange);
    }

    function transfer(operation) {
      const source = panes[active];
      const target = panes[1 - active];
      const ids = ui.selectedIds(source.items);
      if (!transferAllowed(source, target, ids)) return;
      const grouped = operation === 'move' && ids.length > 1;
      if (grouped) fs.beginUndoGroup();
      const results = [];
      try {
        for (const id of ids) results.push(fs[operation](id, target.folder).id);
      } catch (error) {
        VOS.dialog.error(error.message);
      } finally {
        if (grouped) fs.endUndoGroup();
      }
      if (results.length) {
        ui.selectItems(target.items, results, { focus: false, announce: false });
        feedback.textContent = `${operation === 'copy' ? tr('Скопійовано') : tr('Переміщено')} ${objectCount(results.length)}`;
        if (operation === 'move') source.items.focus({ preventScroll: true });
      }
    }

    async function newFolder() {
      const pane = panes[active];
      const folder = pane.folder;
      if (prompting || !writable(folder)) return;
      prompting = true;
      updateControls();
      try {
        const value = await VOS.dialog.prompt(tr('Як назвати нову папку?'), { title: tr('Нова папка'), value: tr('Нова папка'), icon: 'folder' });
        if (value === null || closed || !writable(folder)) return;
        const created = fs.createFolder(folder, value);
        if (pane.folder === folder) ui.select(pane.items, created.id);
        feedback.textContent = tr('Створено папку') + ' «' + fs.label(created) + '»';
      } catch (error) {
        VOS.dialog.error(error.message);
      } finally {
        prompting = false;
        if (!closed) {
          updateControls();
          if (document.activeElement === document.body) pane.items.focus({ preventScroll: true });
        }
      }
    }

    function trashSelected() {
      const ids = ui.selectedIds(panes[active].items);
      if (!ids.length || !ids.every(canChange)) return;
      if (ids.length > 1) fs.beginUndoGroup();
      try {
        ids.forEach((id) => fs.trash(id));
        feedback.textContent = tr('Переміщено до кошика') + ' ' + objectCount(ids.length);
        panes[active].items.focus({ preventScroll: true });
      } catch (error) {
        VOS.dialog.error(error.message);
      } finally {
        if (ids.length > 1) fs.endUndoGroup();
      }
    }

    root.addEventListener('keydown', (event) => {
      if (!win.el.classList.contains('active') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || event.target.closest('input, textarea, select, [contenteditable]') || document.querySelector('.modal-overlay, .ctx-root')) return;
      const button = { F5: actions.copy, F6: actions.move, F7: actions.folder, F8: actions.trash }[event.key];
      if (!button) return;
      event.preventDefault();
      if (!event.repeat) button.click();
    });

    const observer = new MutationObserver(updateControls);
    panes.forEach((pane) => observer.observe(pane.items, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] }));
    const renderAll = () => { panes.forEach(render); updateControls(); };
    const unsub = [
      bus.on('fs:change', ({ parents, reset }) => {
        panes.filter((pane) => reset || !isFolder(pane.folder) || parents.some((parent) => fs.isDescendant(pane.folder, parent))
          || (parents.includes('trash') && pane.folder === 'desktop')).forEach(render);
        updateControls();
      }),
      bus.on('clipboard:change', renderAll),
      bus.on('settings:showExt', renderAll),
    ];
    const win = VOS.wm.open({
      app: 'commander', title: tr(name), icon: 'squares', content: root, width: 800, height: 510, minWidth: 350, minHeight: 315,
      onClose: () => { closed = true; observer.disconnect(); unsub.forEach((off) => off()); },
      onResize: (window) => {
        const compact = window.el.offsetWidth < 590;
        const inactive = panes[1 - active];
        const restoreFocus = compact && inactive.pane.contains(document.activeElement);
        const focusActiveItems = !compact && switches.contains(document.activeElement);
        root.classList.toggle('compact', compact);
        if (restoreFocus) panes[active].button.focus();
        if (focusActiveItems) panes[active].items.focus({ preventScroll: true });
      },
    });
    renderAll();
    panes[active].items.focus({ preventScroll: true });
    return win;
  }

  VOS.apps.register({ id: 'commander', name, icon: 'squares', color: '#0f766e', category: 'computer', desc: tr('Дві панелі для роботи з файлами й папками'), launch });
})();
