// Видаляє застарілі cookie Google Analytics. Той самий блок є в /_shell/site-shell.js.
(function dropLegacyAnalyticsCookies() {
    var stale = document.cookie.split(';')
        .map(function (pair) { return pair.split('=')[0].trim(); })
        .filter(function (name) { return /^_ga(_|$)/.test(name) || name === '_gid' || /^_gat/.test(name); });
    if (!stale.length) return;

    // GA пише кукі на батьківський домен, тому пробуємо всі варіанти Domain:
    // без атрибута, поточний хост і кожен його батьківський домен із крапкою.
    var host = location.hostname;
    var parts = host.split('.');
    var domains = [null, host];
    for (var i = 0; i < parts.length - 1; i++) domains.push('.' + parts.slice(i).join('.'));

    stale.forEach(function (name) {
        domains.forEach(function (domain) {
            document.cookie = name + '=; Max-Age=0; Path=/' + (domain ? '; Domain=' + domain : '');
        });
    });
})();

(() => {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const body = document.body;
  const root = new URL(body.dataset.root, location.href);
  const home = !body.dataset.id;
  const fullCatalog = body.dataset.id === 'all';
  const params = new URLSearchParams(location.search);

  // Recognize only the original category fragments. Other hashes are anchors.
  function followLegacyLink() {
    const id = location.hash.slice(1);
    if (id && [...document.querySelectorAll('a[data-category]')].some(a => a.dataset.category === id)) {
      location.replace(new URL(`catalog/${id}/`, root));
      return true;
    }
  }
  if (followLegacyLink()) return;
  if (home && params.get('all') === '1') {
    params.delete('all');
    const destination = new URL('catalog/', root);
    destination.search = params.toString();
    destination.hash = location.hash;
    location.replace(destination);
    return;
  }
  window.addEventListener('hashchange', followLegacyLink);

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $('#themeToggle').setAttribute('aria-pressed', String(theme === 'dark'));
  }
  // The script in the page head has already chosen the theme.
  applyTheme(document.documentElement.dataset.theme || 'light');
  $('#themeToggle').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem('theme', next); } catch {}
  };

  const menu = $('#menuToggle');
  const sidebar = $('#sidebar');
  // Keep the menu in view only when every link fits below the header.
  const header = $('header');
  function fitSidebar() {
    sidebar.classList.toggle('fits', sidebar.offsetHeight + header.offsetHeight + 32 <= innerHeight);
  }
  const sidebarObserver = new ResizeObserver(fitSidebar);
  sidebarObserver.observe(sidebar);
  sidebarObserver.observe(header);
  window.addEventListener('resize', fitSidebar);
  function setMenu(open) {
    body.classList.toggle('menu-open', open);
    menu.setAttribute('aria-expanded', String(open));
    if (open) (sidebar.querySelector('[aria-current="page"]') || sidebar.querySelector('.home-link')).focus();
  }
  menu.onclick = () => setMenu(!body.classList.contains('menu-open'));
  $('#backdrop').onclick = () => {
    setMenu(false);
    menu.focus();
  };
  sidebar.addEventListener('click', event => {
    if (event.target.closest('a,button')) setMenu(false);
  });
  document.addEventListener('focusin', event => {
    if (body.classList.contains('menu-open') && event.target !== menu && !sidebar.contains(event.target)) {
      setMenu(false);
    }
  });
  matchMedia('(max-width: 1060px)').addEventListener('change', () => setMenu(false));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && body.classList.contains('menu-open')) {
      setMenu(false);
      menu.focus();
    }
  });

  const search = $('#search');
  const compact = matchMedia('(max-width: 480px)');
  const updatePlaceholder = () => {
    search.placeholder = compact.matches ? 'Знайти сервіс' : search.getAttribute('aria-label');
  };
  compact.addEventListener('change', updatePlaceholder);
  updatePlaceholder();
  const grid = $('#grid');
  const title = $('#catalogTitle');
  const initialTitle = title.textContent;
  const grades = [...document.querySelectorAll('#grades [data-grade]')];
  const index = container => [...container.querySelectorAll('.card')].map(card => {
    const tags = JSON.parse(card.dataset.tags);
    const text = [card.querySelector('h3').textContent,
      card.querySelector('.card-description')?.textContent, card.dataset.aliases,
      ...tags.filter(tag => !/^\d/.test(tag)), ...HubSearch.gradeWords(tags), 'клас'].join(' ');
    return {card, tags, words: HubSearch.words(text), project: 'project' in card.dataset};
  });
  const local = index(grid);
  // Cards of this page together with the group titles between them.
  const localLayout = [...grid.children];
  let all = null;
  function searchCards() {
    if (!all) {
      const fragment = document.createElement('template');
      const missing = fullCatalog ? hubProjects : [...hubServices, ...hubProjects];
      fragment.innerHTML = missing.map(s => HubCards.card(s, body.dataset.root)).join('');
      all = [...(fullCatalog ? local : []), ...index(fragment.content)];
      // The featured OS precedes exercises that only mention an operating system.
      const os = all.findIndex(({card}) => card.querySelector('.card-link').href === 'https://os.itnauka.org/');
      if (os > 0) all.unshift(...all.splice(os, 1));
    }
    return all;
  }
  let current = local;
  let grade = '';
  let previousGrade = null;
  let activeTag = '';
  // Services without a grade stay visible, but apart from the matching ones.
  const ungraded = document.createElement('h3');
  ungraded.className = 'ungraded';
  ungraded.textContent = 'Клас не вказано';

  function render() {
    const query = search.value.trim();
    const found = HubSearch.compile(query);
    const global = Boolean(query || ((home || fullCatalog) && grade));
    body.classList.toggle('searching', global);
    document.querySelectorAll('[data-default-only]').forEach(node => node.hidden = global);
    const gradesUseful = global || grades.some(b => b.dataset.grade && b.dataset.local === '1');
    for (const button of grades) {
      button.hidden = !gradesUseful || (!global && button.dataset.local === '0');
      button.setAttribute('aria-pressed', String(button.dataset.grade === grade));
      button.classList.toggle('active', button.dataset.grade === grade);
    }
    const source = global ? searchCards() : local;
    const shown = [];
    const withoutGrade = [];
    for (const {card, tags, words, project} of source) {
      const matches = activeTag ? tags.includes(activeTag) : query ? found(words) : !project;
      const unknown = Boolean(grade) && !HubSearch.hasGrade(tags);
      card.hidden = !matches || Boolean(grade && !unknown && !HubSearch.inGrade(tags, grade));
      if (!card.hidden) (unknown ? withoutGrade : shown).push(card);
    }
    const count = shown.length + withoutGrade.length;
    if (source !== current || grade || ungraded.isConnected) {
      const last = new Set(withoutGrade);
      const cards = source === local ? localLayout : source.map(entry => entry.card);
      grid.replaceChildren(...cards.filter(card => !last.has(card)),
        ...(last.size ? [ungraded, ...withoutGrade] : []));
      current = source;
    }
    // Hide the title and the link of a group that the filter left empty.
    const groupCounts = new Map();
    let groupTitle;
    for (const node of grid.children) {
      if (node.matches('.group-title')) {
        groupTitle = node;
        node.hidden = true;
      } else if (node === ungraded) groupTitle = null;
      else if (groupTitle && !node.hidden) {
        groupTitle.hidden = false;
        groupCounts.set(groupTitle.id, (groupCounts.get(groupTitle.id) || 0) + 1);
      }
    }
    for (const link of document.querySelectorAll('.group-nav:not(.teacher-nav) a')) {
      const groupCount = groupCounts.get(link.hash.slice(1)) || 0;
      link.hidden = !groupCount;
      link.querySelector('small').textContent = groupCount;
    }
    title.textContent = query ? `Результати пошуку (${count})`
      : global ? `Усі сервіси (${count})` : initialTitle;
    $('#empty').hidden = count !== 0 || (!global && !local.length);
    if (!count) {
      $('#empty').textContent = grade
        ? 'Нічого не знайдено. Спробуйте іншу назву або виберіть «Усі класи».'
        : 'Нічого не знайдено. Спробуйте коротше слово або очистьте поле пошуку.';
    }
  }

  function showCatalog() {
    const catalog = $('#catalog');
    const top = catalog.getBoundingClientRect().top;
    if (top < 0 || top > innerHeight / 3) catalog.scrollIntoView({block:'start'});
  }
  function updateSearch() {
    activeTag = '';
    if (search.value.trim() && previousGrade === null) {
      previousGrade = grade;
      grade = '';
    } else if (!search.value.trim() && previousGrade !== null) {
      grade = previousGrade;
      previousGrade = null;
    }
    render();
    if (search.value.trim()) showCatalog();
  }
  search.addEventListener('input', updateSearch);
  search.form?.addEventListener('submit', event => {
    event.preventDefault();
    search.blur();
    showCatalog();
  });
  $('#grades').onclick = event => {
    const button = event.target.closest('[data-grade]');
    if (!button) return;
    grade = button.dataset.grade;
    render();
    showCatalog();
  };
  const initialQuery = params.get('q');
  if (initialQuery) search.value = initialQuery;
  updateSearch();
  if (fullCatalog && !location.hash) showCatalog();

  // Classrooms need public links even when the catalog is opened from a local copy.
  function publicUrl(card) {
    const href = card.querySelector('.card-link').href;
    return href.startsWith(root.href) ? new URL(href.slice(root.href.length), 'https://itnauka.org/').href : href;
  }
  let toastTimer;
  async function copyUrl(url) {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const field = document.createElement('textarea');
      field.value = url;
      field.style.cssText = 'position:fixed;top:0;opacity:0';
      document.body.append(field);
      const origin = document.activeElement;
      field.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch {}
      field.remove();
      origin.focus();
      if (!copied) return prompt('Скопіюйте посилання', url);
    }
    const toast = $('#toast');
    toast.textContent = 'Посилання скопійовано';
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.hidden = true, 2200);
  }

  const dialog = $('#qrDialog');
  const preview = $('#qrPreview');
  const qrInput = $('#qrInput');
  function makeQR(value) {
    dialog.classList.remove('zoomed');
    preview.replaceChildren();
    preview.hidden = true;
    $('#qrText').textContent = value;
    $('#qrHint').textContent = '';
    if (!value) return;
    try {
      new QRCode(preview, {text: value, width: 768, height: 768, correctLevel: QRCode.CorrectLevel.M});
      preview.hidden = false;
      $('#qrHint').textContent = 'Натисніть на код, щоб збільшити';
    } catch {
      $('#qrHint').textContent = window.QRCode
        ? 'Не вдалося створити код. Спробуйте скоротити текст.'
        : 'Не вдалося завантажити генератор QR-кодів.';
    }
  }
  function openQR(card) {
    setMenu(false);
    $('#qrTitle').textContent = card ? card.querySelector('h3').textContent : 'Генератор QR-кодів';
    $('#qrForm').hidden = Boolean(card);
    qrInput.value = '';
    makeQR(card ? publicUrl(card) : '');
    dialog.showModal();
    if (!card) qrInput.focus();
  }
  $('#qrForm').onsubmit = event => {
    event.preventDefault();
    makeQR(qrInput.value.trim());
  };
  qrInput.oninput = () => makeQR('');
  $('#qrToggle').onclick = () => openQR();
  $('#qrClose').onclick = () => dialog.close();
  preview.onclick = () => dialog.classList.toggle('zoomed');
  dialog.oncancel = event => {
    if (dialog.classList.contains('zoomed')) {
      event.preventDefault();
      dialog.classList.remove('zoomed');
    }
  };
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const {left, right, top, bottom} = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
      dialog.close();
    }
  };
  grid.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const card = button.closest('.card');
    if (button.dataset.action === 'copy') copyUrl(publicUrl(card));
    if (button.dataset.action === 'qr') openQR(card);
    if (button.dataset.tag) {
      const tag = button.dataset.tag;
      if (grades.some(b => b.dataset.grade === tag)) {
        grade = tag;
      } else {
        previousGrade ??= grade;
        activeTag = tag;
        search.value = tag;
        grade = '';
      }
      render();
      showCatalog();
    }
  };
})();
