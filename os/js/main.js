/* Віконце — завантаження, вхід (профілі учнів), вимкнення. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr, lang, setLanguage } = VOS.i18n;
  const { el, $, store, bus } = VOS;

  // Аватари доступні в налаштуваннях профілю.
  const AVATARS = ['fox', 'cat', 'dog', 'panda', 'frog', 'owl'];
  const AVATAR_NAMES = { fox: tr('Лисичка'), cat: tr('Котик'), dog: tr('Песик'), panda: tr('Панда'), frog: tr('Жабка'), lion: tr('Левеня'), rabbit: tr('Зайчик'), bear: tr('Ведмедик'), koala: tr('Коала'), unicorn: tr('Єдиноріг'), owl: tr('Совеня'), penguin: tr('Пінгвін'), chick: tr('Курчатко'), robot: tr('Робот') };

  const profiles = () => store.rawGet('profiles', []);
  const saveProfiles = (list) => store.rawSet('profiles', list);
  const classroom = () => store.rawGet('classroom', null);
  const lessonRequest = VOS.lessons?.request;
  const previewProfile = lessonRequest?.preview ? { id: VOS.uid('preview-'), name: tr('Перегляд учня'), avatar: 'owl' } : null;
  let previewLoaded = false;
  let retiring = false;
  let entering = false;
  let leaving = false;
  let revoked = false;
  let sessionFullscreen = false;

  // Серіалізуємо зміни активного уроку між вкладками, де доступні Web Locks.
  const classroomLock = (action) => navigator.locks?.request
    ? navigator.locks.request('vikontse.classroom', action)
    : action();

  async function purge(id) {
    if (window.indexedDB) await VOS.db.clearProfile(id);
    store.removeProfileData(id);
  }

  function retire(profile) {
    if (classroom()?.id !== profile.id) return false;
    const pending = new Set(store.rawGet('retiredClassrooms', []));
    pending.add(profile.id);
    if (!store.rawSet('retiredClassrooms', [...pending])) throw new Error('Cannot queue classroom removal');
    store.rawRemove('classroom');
    return true;
  }

  async function purgeRetired() {
    const deferred = new Set();
    for (const id of store.rawGet('retiredClassrooms', [])) {
      // Запис у черзі може залишитися, якщо зберегти зміну уроку не вдалося.
      if (classroom()?.id === id) continue;
      try {
        await purge(id);
        store.rawSet('retiredClassrooms', store.rawGet('retiredClassrooms', []).filter((key) => key !== id));
      } catch (error) {
        deferred.add(id);
        console.warn('[session] очищення відкладено', error);
      }
    }
    return deferred;
  }

  function syncClassroom() {
    const profile = session.profile;
    if (previewProfile || revoked) return;
    if (profile && !store.canWriteProfile(profile.id)) {
      revoked = true;
      VOS.drafts.suspend();
      show('login');
      window.location.reload();
    } else if (!$('#login').hidden) {
      renderLessonButtons();
    }
  }

  const session = {
    AVATARS,
    AVATAR_NAMES,
    profile: null,
    async updateProfile(patch) {
      if (store.temporary) {
        Object.assign(previewProfile, patch);
        Object.assign(session.profile, patch);
        bus.emit('profile:change', { ...session.profile });
        return;
      }
      const id = session.profile?.id;
      await classroomLock(() => {
        const p = classroom();
        if (p?.id !== id || session.profile?.id !== id || !id) return;
        const updated = { ...p, ...patch };
        if (!store.rawSet('classroom', updated)) return;
        Object.assign(session.profile, updated);
        bus.emit('profile:change', { ...session.profile });
      });
    },
    async powerOff() {
      VOS.shell.closeStart();
      await leave('off', () => bus.emit('power:off', {}));
    },
    async restart() {
      VOS.shell.closeStart();
      await leave('restart');
    },
    async signOut() {
      VOS.shell.closeStart();
      await leave('login');
    },
  };
  VOS.session = session;

  function requestSessionFullscreen() {
    const page = document.documentElement;
    const request = page.requestFullscreen || page.webkitRequestFullscreen;
    if (!request || document.fullscreenElement || document.webkitFullscreenElement) return;
    try {
      const pending = request.call(page);
      sessionFullscreen = true;
      pending?.catch(() => { sessionFullscreen = false; });
    } catch { /* Вхід працює і в звичайному вікні. */ }
  }

  function exitSessionFullscreen() {
    if (!sessionFullscreen) return;
    sessionFullscreen = false;
    if ((document.fullscreenElement || document.webkitFullscreenElement) !== document.documentElement) return;
    try {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      exit?.call(document)?.catch(() => {});
    } catch { /* Браузер уже міг вийти з повноекранного режиму. */ }
  }

  function show(id) {
    ['boot', 'login', 'off'].forEach((s) => { $('#' + s).hidden = s !== id; });
    document.body.classList.toggle('session', id === 'desktop');
    if (id !== 'desktop') {
      VOS.ui.closeMenu();
      $('#helper').hidden = true;
      document.querySelectorAll('.hint-ring').forEach((ring) => ring.classList.remove('show'));
      exitSessionFullscreen();
      VOS.xray.close();
    }
  }

  function boot(next) {
    show('boot');
    const bar = $('#boot .boot-bar span');
    bar.style.transition = 'none';
    bar.style.width = '0%';
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = 'width 1.3s ease'; bar.style.width = '100%'; }));
    let done = false;
    const go = () => { if (done) return; done = true; $('#boot').removeEventListener('pointerdown', go); next(); };
    $('#boot').addEventListener('pointerdown', go);
    setTimeout(go, 1500);
  }

  /* ---------- Вхід ---------- */
  function lessonLoginNote() {
    if (!lessonRequest) return null;
    if (lessonRequest.single) return el('p.lesson-login-note', lessonRequest.lesson
      ? [el('strong', lessonRequest.lesson.title), ' · ', tr('Меню → Завдання')]
      : tr('Посилання на завдання пошкоджене або завдання більше не доступне.'));
    return el('p.lesson-login-note', lessonRequest.lesson
      ? [tr('Урок «'), el('strong', lessonRequest.lesson.title), tr('». Відкрийте «Меню» → «Завдання».')]
      : tr('Посилання на урок пошкоджене або містить невідомі завдання.'));
  }

  function oldProfiles() {
    const initial = profiles();
    if (!initial.length) return null;
    let page = 0;
    const pageSize = 8;
    const query = el('input.input', { type: 'search', placeholder: tr('Знайти старий профіль'), 'aria-label': tr('Знайти старий профіль') });
    const list = el('div.legacy-profiles');
    const prev = el('button.btn', { type: 'button', on: { click: () => { page--; render(); } } }, tr('Назад'));
    const next = el('button.btn', { type: 'button', on: { click: () => { page++; render(); } } }, tr('Далі'));
    const summary = el('summary', tr('Старі профілі (') + initial.length + ')');
    const pageInfo = el('span', { role: 'status' });
    const paging = el('div.legacy-paging', prev, pageInfo, next);
    const details = el('details.legacy-manager', summary, query, list, paging);
    function render() {
      const all = profiles();
      summary.textContent = tr('Старі профілі (') + all.length + ')';
      const needle = query.value.trim().toLocaleLowerCase('uk');
      const matches = all.filter(p => String(p.name).toLocaleLowerCase('uk').includes(needle))
        .sort((a, b) => String(a.name).localeCompare(String(b.name), 'uk'));
      const pages = Math.ceil(matches.length / pageSize);
      page = Math.max(0, Math.min(page, pages - 1));
      list.replaceChildren(...matches.slice(page * pageSize, (page + 1) * pageSize).map(p => el('div.legacy-profile',
        el('span', p.name),
        el('button.btn', { type: 'button', 'aria-label': tr('Видалити профіль ') + p.name, on: { click: async () => {
          if (!await VOS.dialog.confirm(tr('Видалити профіль «') + p.name + tr('» разом з усіма його файлами?'), {
            title: tr('Видалення профілю'), okText: tr('Видалити'), danger: true, icon: 'alert',
          })) return;
          try {
            await purge(p.id);
            if (!saveProfiles(profiles().filter(x => x.id !== p.id))) throw new Error();
            if (store.rawGet('lastProfile', null) === p.id) store.rawRemove('lastProfile');
            render();
            query.focus();
          } catch (error) { VOS.dialog.error(tr('Не вдалося видалити профіль. Спробуй ще раз.')); }
        } } }, tr('Видалити')))));
      if (!matches.length) list.append(el('p', tr('Профілів не знайдено.')));
      paging.hidden = pages <= 1;
      prev.disabled = page === 0;
      next.disabled = page + 1 >= pages;
      pageInfo.textContent = (page + 1) + ' / ' + pages;
    }
    query.addEventListener('input', () => { page = 0; render(); });
    render();
    return details;
  }

  function openClassroom() {
    renderLogin();
    if (!previewProfile) retryCleanup();
  }

  async function retryCleanup() {
    try { return await classroomLock(purgeRetired); }
    catch (error) {
      console.warn('[session] очищення відкладено', error);
      return null;
    }
  }

  function renderLogin() {
    if (previewProfile) {
      show('boot');
      return enter(previewProfile, true);
    }
    const teacher = $('#login-teacher');
    teacher.open = false;
    for (const [id, content] of [['#login-lesson-context', lessonLoginNote()], ['#login-teacher-context', oldProfiles()]]) {
      const context = $(id);
      context.replaceChildren(...(content ? [content] : []));
      context.hidden = !content;
    }
    const hasWorkspace = Boolean(classroom());
    $('#login-start-label').textContent = hasWorkspace ? tr('Продовжити') : tr('Увійти');
    $('#login-clear-workspace').hidden = !hasWorkspace;
    $('#login-export-workspace').hidden = !hasWorkspace;
    show('login');
  }

  function newProfile() {
    return {
      id: VOS.uid('classroom-'),
      name: tr('Користувач'),
      avatar: 'owl',
      created: Date.now(),
      lessonSpec: lessonRequest?.lesson || null,
    };
  }

  async function startSession(event) {
    event.preventDefault();
    if (entering || retiring || leaving || previewProfile) return;
    leaving = true;
    requestSessionFullscreen();
    try {
      const profile = await classroomLock(() => {
        const current = classroom();
        if (current && Object.hasOwn(current, 'lessonSpec')) return current;
        const p = current ? { ...current, lessonSpec: lessonRequest?.lesson || null } : newProfile();
        if (!store.rawSet('classroom', p) && !current) throw new Error('Cannot save classroom');
        return p;
      });
      await enter(profile);
    } catch (error) {
      console.warn('[session]', error);
      exitSessionFullscreen();
      VOS.dialog.error(tr('Браузер не дозволяє зберігати сеанс. Дозволь збереження даних сайту й спробуй ще раз.'));
    } finally {
      leaving = false;
    }
  }

  async function exportLesson(profile) {
    const fromLogin = !session.profile;
    try {
      if (fromLogin) {
        store.profileId = profile.id;
        await VOS.fs.load({ exportOnly: true });
      } else {
        await VOS.fs.flush();
        await VOS.drafts.flush();
      }
      const drafts = await VOS.drafts.exportEntries(profile.id);
      if (!store.canWriteProfile(profile.id)) throw new Error('Classroom was ended in another tab');
      await VOS.transfer.exportAll({ drafts, profile });
    } finally {
      if (fromLogin) {
        await VOS.fs.discard();
        store.profileId = null;
      }
    }
  }

  async function clearWorkspace(profile) {
    if (!profile || entering || leaving || retiring) return;
    retiring = true;
    try {
      while (store.canWriteProfile(profile.id)) {
        const action = await VOS.dialog.choice(tr('Файли й чернетки цього робочого місця буде видалено з браузера. Перед очищенням можна завантажити ZIP-копію.'), [
          { label: tr('Завантажити роботи'), value: 'export' },
          { label: tr('Очистити'), value: 'finish', danger: true },
          { label: tr('Скасувати'), value: 'cancel' },
        ], { title: tr('Очистити робоче місце'), icon: 'alert' });
        if (action === 'export') {
          try { await exportLesson(profile); }
          catch (error) {
            console.warn('[session]', error);
            await VOS.dialog.error(tr('Не вдалося завантажити копію робіт. Спробуй ще раз.'));
          }
          continue;
        }
        if (action !== 'finish') return;
        const ended = await classroomLock(() => retire(profile));
        if (!ended) return;
        if (session.profile) {
          show('login');
          VOS.drafts.suspend();
          await VOS.fs.discard();
          VOS.missions.onLeave();
          VOS.missions.lastCompleted = null;
          await VOS.wm.closeAll(true);
          session.profile = null;
          store.profileId = null;
        }
        const deferred = await retryCleanup();
        renderLogin();
        if (!deferred || deferred.has(profile.id)) {
          VOS.dialog.alert(tr('Очищення робіт відкладено. Віконце повторить спробу під час наступного запуску.'));
        }
        return;
      }
    } catch (error) {
      console.warn('[session]', error);
      VOS.dialog.error(tr('Не вдалося очистити робоче місце. Спробуй ще раз.'));
    } finally {
      retiring = false;
    }
  }

  async function enter(p, temporary = false) {
    if (entering) return;
    entering = true;
    session.profile = { ...p };
    store.profileId = p.id;
    store.temporary = temporary;
    VOS.settings.load();
    try {
      if (!temporary || !previewLoaded) {
        await VOS.fs.load({ temporary });
        if (temporary) previewLoaded = true;
      }
    } catch (e) {
      console.error(e);
      entering = false;
      if (!temporary && !store.canWriteProfile(p.id)) { syncClassroom(); return; }
      if (temporary) {
        $('#login-form').hidden = true;
        $('#login-teacher').hidden = true;
        $('#login-preview-error').hidden = false;
        show('login');
      } else {
        await VOS.fs.discard();
        session.profile = null;
        store.profileId = null;
        renderLogin();
        VOS.dialog.error(tr('Не вдалося відкрити файли цього профілю. Спробуй оновити сторінку.'));
      }
      return;
    }
    try {
      if (!temporary && !store.canWriteProfile(p.id)) { syncClassroom(); return; }
      show('desktop');
      VOS.shell.start();
      if (!temporary) $('#start-btn').focus({ preventScroll: true });
      VOS.missions.onLogin(temporary ? lessonRequest?.lesson : p.lessonSpec);
      try { await VOS.drafts.restore(); }
      catch (error) {
        console.warn('[session]', error);
        VOS.dialog.error(tr('Не вдалося відкрити чернетки. Спробуй оновити сторінку.'));
      }
      if (revoked) return;
      VOS.missions.afterDraftRestore();
      VOS.sound.play('boot');
      bus.emit('session:start', { profile: p });
    } finally {
      entering = false;
    }
  }

  async function leave(where, afterFlush) {
    if (entering || leaving || retiring) return false;
    leaving = true;
    const controls = [$('#desktop'), $('#taskbar'), $('#helper')];
    for (const node of controls) node.inert = true;
    try {
      await VOS.drafts.flush();
      if (store.temporary) await VOS.fs.flush(); // попередній перегляд триває в цій вкладці
      else await VOS.fs.unload();
      if (revoked) return false;
      VOS.drafts.suspend();
      if (afterFlush) afterFlush();
      VOS.missions.onLeave();
      await VOS.wm.closeAll(true);
    }
    catch (e) {
      console.error('[session] не вдалося зберегти файли перед виходом', e);
      VOS.dialog.error(tr('Не вдалося зберегти файли. Перевір вільне місце й спробуй ще раз.'));
      return false;
    } finally {
      for (const node of controls) node.inert = false;
      leaving = false;
    }
    session.profile = null;
    store.profileId = null;
    if (where === 'off') {
      VOS.missions.lastCompleted = null;
      show('off');
    } else if (where === 'restart') {
      boot(openClassroom);
    } else {
      renderLogin();
    }
    return true;
  }

  function init() {
    document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = tr(node.textContent); });
    document.querySelectorAll('[data-i18n-attrs]').forEach((node) => {
      for (const attr of node.dataset.i18nAttrs.split(' ')) node.setAttribute(attr, tr(node.getAttribute(attr)));
    });
    document.querySelectorAll('.login-language').forEach((button) => {
      const language = button.dataset.language;
      button.setAttribute('aria-pressed', String(language === lang));
      button.addEventListener('click', () => setLanguage(language));
    });
    $('#login-form').addEventListener('submit', startSession);
    $('#login-clear-workspace').addEventListener('click', () => clearWorkspace(classroom()));
    $('#login-move').hidden = location.hostname !== 'itnauka.org';
    $('#login-export-workspace').addEventListener('click', async () => {
      const profile = classroom();
      if (!profile || entering || leaving || retiring) return;
      leaving = true;
      try { await exportLesson(profile); }
      catch (error) {
        console.warn('[session]', error);
        await VOS.dialog.error(tr('Не вдалося завантажити копію робіт. Спробуй ще раз.'));
      } finally { leaving = false; }
    });
    $('#login-create-lesson').addEventListener('click', () => VOS.lessons.openBuilder());
    document.querySelectorAll("[data-ico]").forEach((e) => e.prepend(VOS.icon(e.dataset.ico)));
    VOS.wm.init();
    VOS.shell.init();
    VOS.missions.init();
    $('#off .power-on').addEventListener('click', () => boot(openClassroom));
    window.addEventListener('storage', (event) => { if (!event.key || event.key === 'vikontse.classroom') syncClassroom(); });
    window.addEventListener('pageshow', syncClassroom);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) syncClassroom(); });
    // Не даємо браузеру масштабувати сторінку жестом і відкривати своє меню поза вікнами програм
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => {
      if (!e.target.closest('input, textarea, .win-body, [contenteditable]')) e.preventDefault();
    });
    boot(openClassroom);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
