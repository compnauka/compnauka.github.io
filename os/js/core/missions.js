/* Віконце — рушій завдань, помічник Совеня, програма «Завдання» і грамота. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr, lang, locale } = VOS.i18n;
  const { el, $, bus, store } = VOS;

  let active = null; // { m, step, ctx }
  let preparing = false; // іде setup() місії
  let panel, ring, hintTarget, ringTimer = null, ringRaf = null;
  let lesson = null;
  let speech = null;
  let lessonSpec = null;
  let lessonExited = false;
  let pendingDraft = null;

  const progress = () => store.get('progress', {});
  const isDone = (id) => !!progress()[id];
  // Власні завдання вчителя (m.custom) видно лише всередині його уроку; у вільному списку, зірочках і грамоті їх немає.
  const available = () => VOS.MISSIONS.filter((m) => !(m.desktopOnly && VOS.isCompact()) && (!m.custom || !!lesson?.ids.includes(m.id)));
  const doneCount = () => available().filter((m) => isDone(m.id)).length;

  function markDone(id, hints = 0) {
    const p = progress();
    p[id] = { ts: Date.now(), hints };
    store.set('progress', p);
  }

  const lessonDoneCount = () => lesson.results.filter((status) => status === 'done').length;

  function lessonKey(spec) {
    if (!spec) return null;
    const base = [spec.single ? null : spec.title, spec.ids];
    return JSON.stringify(spec.custom?.length ? [...base, spec.custom] : base);
  }

  function saveRun() {
    pendingDraft = null;
    const { win, ...state } = active?.ctx.state || {};
    const draftId = win && active.m.resumeStep && VOS.wm.get(win)?.draftId;
    store.set('missionRun', {
      v: 1,
      lessonKey: lessonKey(lessonSpec),
      lessonExited,
      lesson: lesson && { index: lesson.index, results: [...lesson.results] },
      active: active && { id: active.m.id, step: active.step, state, draftId, hints: active.hints || 0 },
    });
  }

  function restoreMission(saved, draft) {
    if (!saved || (lesson && (lesson.ids[lesson.index] !== saved.id || lesson.results[lesson.index]))) return false;
    const m = available().find((mission) => mission.id === saved.id);
    if (!m || !Number.isInteger(saved.step) || saved.step < 0 || saved.step >= m.steps.length
      || !saved.state || typeof saved.state !== 'object' || Array.isArray(saved.state)) return false;
    const ctx = { state: { ...saved.state } };
    delete ctx.state.win;
    if (draft) ctx.state.win = draft.id;
    active = { m, ctx, step: m.resumeStep?.(saved.step, ctx.state, !!draft) ?? 0, hints: Number.isInteger(saved.hints) ? saved.hints : 0 };
    skipSatisfiedSteps();
    if (active.step >= m.steps.length) complete();
    else {
      // Чернетка відкривається після входу, тому зберігаємо попередній крок до її відновлення.
      if (draft === undefined && saved.draftId) pendingDraft = saved;
      else saveRun();
      render();
    }
    return true;
  }

  function afterDraftRestore() {
    if (!pendingDraft) return;
    const saved = pendingDraft;
    const draft = VOS.wm.list().find((win) => win.restoredDraft && win.draftId === saved.draftId);
    if (draft) VOS.wm.focus(draft.id);
    restoreMission(saved, draft || null);
  }

  /* ---------- Підсвічування ---------- */
  function visible(e) {
    if (!e || !(e instanceof Element) || !e.isConnected) return false;
    if (e.closest('.minimized, [hidden]')) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function resolve(h, ctx) {
    if (!h) return null;
    if (Array.isArray(h)) { for (const x of h) { const r = resolve(x, ctx); if (r) return r; } return null; }
    let r = h;
    if (typeof r === 'function') r = r(ctx);
    if (typeof r === 'function') r = r();
    if (typeof r === 'string') r = [...document.querySelectorAll(r)].find(visible) || null;
    return visible(r) ? r : null;
  }

  function hideRing() {
    clearTimeout(ringTimer);
    cancelAnimationFrame(ringRaf);
    if (ring) ring.classList.remove('show');
    if (hintTarget) hintTarget.classList.remove('hint-target');
    hintTarget = null;
  }

  function ringAround(target) {
    if (!ring) { ring = el('div.hint-ring', { 'aria-hidden': 'true' }); document.body.append(ring); }
    hideRing();
    hintTarget = target;
    hintTarget.classList.add('hint-target');
    const follow = () => {
      if (!visible(target)) { hideRing(); return; }
      const r = target.getBoundingClientRect();
      const pad = 6;
      Object.assign(ring.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
      ringRaf = requestAnimationFrame(follow);
    };
    ring.classList.add('show');
    follow();
    ringTimer = setTimeout(hideRing, 6000);
  }

  function showHint() {
    if (!active) return;
    const step = active.m.steps[active.step];
    const target = resolve(step.hint, active.ctx);
    active.hints = (active.hints || 0) + 1;
    if (target) ringAround(target);
    else hideRing();
    updateMessage('.hp-hint-text', step.tip || (target ? '' : tr('На екрані немає елемента для підсвічування.')));
    saveRun();
  }

  /** Ціль поточної підказки (для автотестів і перевірки підсвічування). */
  function hintTargetNow() {
    return active ? resolve(active.m.steps[active.step].hint, active.ctx) : null;
  }

  /* ---------- Хід завдання ---------- */
  function start(id) {
    if (lesson && (lesson.ids[lesson.index] !== id || lesson.results[lesson.index] === 'done')) return false;
    const m = available().find((x) => x.id === id);
    if (!m) return false;
    hideRing();
    stopSpeech();
    active = null;
    const ctx = { state: {} };
    preparing = true; // дії підготовки (створення файлів, кошик, зависання) — не дослідження дитини
    try {
      if (m.setup) m.setup(ctx);
    } catch (e) {
      console.error(e);
      VOS.dialog.error(tr('Не вдалося підготувати завдання. Спробуй почати його ще раз.'));
      render();
      return false;
    } finally {
      preparing = false;
    }
    active = { m, step: 0, ctx };
    skipSatisfiedSteps();
    openPanel();
    saveRun();
    bus.emit('mission:start', { id });
    if (active.step >= m.steps.length) complete();
    else render();
    return true;
  }

  function stepAvailable(step) {
    return VOS.isCompact() ? !step.skipCompact : !step.compactOnly;
  }

  function skipSatisfiedSteps() {
    while (active && active.step < active.m.steps.length) {
      const step = active.m.steps[active.step];
      if (stepAvailable(step) && !step.ready?.(active.ctx)) break;
      active.step++;
    }
  }

  function stop() {
    active = null;
    stopSpeech();
    hideRing();
    saveRun();
    render();
  }

  function onEvent(data, type) {
    if (!active || VOS.drafts?.restoring || type.startsWith('mission:')) return;
    const step = active.m.steps[active.step];
    if (!step) return;
    const detail = data || {};
    let ok = false;
    try {
      active.m.observe?.(type, detail, active.ctx, active.step);
      ok = !!(step.ready?.(active.ctx) || step.check?.(type, detail, active.ctx));
    } catch (e) { console.error(e); }
    if (!ok) {
      if (type === 'fs:copy' || type === 'fs:shortcut'
        || (detail.winId === active.ctx.state.win && (type === 'notepad:input' || type === 'paint:draw'))) saveRun();
      if (!panel.hidden) {
        if ((type === 'fs:change' || type === 'clipboard:change') && step.status) updateMessage('.hp-status', step.status(active.ctx));
        const message = step.feedback ? step.feedback(type, detail, active.ctx) : taskFeedback(type, detail, active.ctx);
        if (message) updateMessage('.hp-feedback', message);
      }
      return;
    }
    hideRing();
    stopSpeech();
    active.step++;
    skipSatisfiedSteps();
    if (active.step >= active.m.steps.length) complete();
    else {
      saveRun();
      if (!panel.hidden) VOS.sound.play('step');
      render();
    }
  }

  function updateMessage(selector, message) {
    const region = panel.querySelector(selector);
    if (region && region.textContent !== message) region.textContent = message;
  }

  function taskFeedback(type, data, { state }) {
    const file = data.source?.id || data.node?.id || (type === 'fs:extract' ? data.fileId : null);
    if (file && Object.values(state).includes(file)) {
      if (type === 'fs:delete') return tr('Файл завдання видалено назавжди. Натисни «Спочатку», щоб отримати новий набір.');
      if (type === 'fs:trash') return tr('Файл завдання в Кошику. Віднови його, щоб продовжити поточний крок.');
      if (type === 'fs:rename' || type === 'fs:move' || type === 'fs:copy' || type === 'fs:extract') {
        return tr('Дію виконано. Для цього кроку ще перевір назву файла або папку, у якій він лежить.');
      }
    }
    if (data.winId && data.winId === state.win && type === 'win:close') {
      return tr('Вікно закрито до завершення кроку. Якщо завдання не продовжується, натисни «Спочатку».');
    }
    return '';
  }

  function complete() {
    const m = active.m;
    const hints = active.hints || 0;
    markDone(m.id, hints);
    active = null;
    const showing = !panel.hidden;
    if (showing) VOS.sound.play('win');
    bus.emit('mission:done', { id: m.id });
    VOS.missions.lastCompleted = m.id;
    if (lesson) {
      lesson.results[lesson.index] = 'done';
      if (lesson.index === lesson.ids.length - 1) lesson.index++;
      saveRun();
      render();
    } else {
      saveRun();
      if (showing) renderDone(m);
    }
  }

  function nextMission(afterId) {
    const list = available();
    const i = list.findIndex((m) => m.id === afterId);
    return list.slice(i + 1).find((m) => !isDone(m.id)) || list.find((m) => !isDone(m.id)) || null;
  }

  /* ---------- Урок за посиланням ---------- */
  function freshLesson(spec) {
    return { title: spec.title, ids: spec.ids, single: spec.single, results: spec.ids.map(() => null), index: 0 };
  }

  function exitLesson() {
    lessonExited = true;
    lesson = null;
    stop();
  }

  function showLessonStage() {
    active = null;
    hideRing();
    openPanel();
    const eligible = available();
    while (lesson.index < lesson.ids.length && lesson.results[lesson.index] !== 'done'
      && !eligible.some((mission) => mission.id === lesson.ids[lesson.index])) {
      lesson.results[lesson.index] = 'skipped';
      lesson.index++;
    }
    if (lesson.index < lesson.ids.length && lesson.results[lesson.index] !== 'done') start(lesson.ids[lesson.index]);
    else { saveRun(); render(); }
  }

  function lessonContext() {
    const title = VOS.lessons?.request?.preview ? tr('Перегляд учня · ') + lesson.title : lesson.title;
    const skipped = lesson.results.filter((status) => status === 'skipped').length;
    const status = tr('Виконано ') + lessonDoneCount() + tr(' з ') + lesson.ids.length;
    return el('div.lesson-context', el('b', title), lesson.single ? null : el('small', status + (skipped ? tr(' · пропущено ') + skipped : '')));
  }

  function lessonSummary() {
    const titles = lesson.ids.map((id) => VOS.MISSIONS.find((mission) => mission.id === id).title);
    const exitBtn = el('button.btn', { type: 'button', on: { click: exitLesson } }, tr(lesson.single ? 'Вийти із завдання' : 'Вийти з уроку'));
    const current = lesson.index;
    if (current === lesson.ids.length) {
      const results = el('ol.lesson-result-list');
      const count = lessonDoneCount();
      titles.forEach((title, i) => results.append(el('li', title, el('small', lesson.results[i] === 'done' ? tr('Виконано') : tr('Пропущено · потрібен великий екран')))));
      return el('div.hp-body', lessonContext(),
        el('p.hp-say.big', count ? tr(lesson.single ? 'Завдання виконано!' : 'Урок завершено!') : tr('Для цього уроку потрібен великий екран.')),
        results,
        el('div.hp-actions',
          el('button.btn.btn-primary', { type: 'button', on: { click: () => {
            lesson = freshLesson(lesson);
            showLessonStage();
          } } }, tr(lesson.single ? 'Повторити завдання' : 'Повторити урок')), exitBtn));
    }

    const done = lesson.results[current] === 'done';
    return el('div.hp-body', lessonContext(),
      done ? el('p.hp-say.big', tr('Завдання «') + titles[current] + tr('» виконано!'))
        : lesson.single ? null : el('p.hp-say.big', titles[current]),
      el('div.hp-actions',
        el('button.btn.btn-primary', { type: 'button', on: { click: () => {
          if (done) lesson.index++;
          showLessonStage();
        } } }, done ? tr('Далі') : tr('Почати завдання')), exitBtn));
  }

  /* ---------- Панель помічника ---------- */
  function openPanel() {
    panel.hidden = false;
  }
  function closePanel() {
    panel.hidden = true;
    stopSpeech();
    hideRing();
  }

  function head(title) {
    return el('div.hp-head',
      el('span.hp-owl', VOS.icon('owl')), el('b.hp-title', title),
      el('button.hp-x', { type: 'button', title: active ? tr('Сховати (завдання продовжиться)') : tr('Сховати'), 'aria-label': tr('Сховати помічника'), on: { click: closePanel } }, VOS.icon('x')));
  }

  const touchMQ = window.matchMedia('(pointer: coarse)');
  function stepText(step, ctx) {
    const text = (touchMQ.matches && step.touchText) || step.text;
    return typeof text === 'function' ? text(ctx) : text;
  }

  function stopSpeech() {
    if (!speech) return;
    speech.pause();
    speech = null;
  }

  /** Голос браузера для мови інтерфейсу, якщо він є (запасний шлях для кроків без запису). */
  function browserVoice() {
    if (!window.speechSynthesis) return null;
    const prefix = lang === 'en' ? 'en' : 'uk';
    return speechSynthesis.getVoices().find((voice) => voice.lang.toLowerCase().startsWith(prefix)) || null;
  }
  // Голоси завантажуються не одразу: коли з'являться, перемальовуємо панель, щоб показати кнопку.
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => { if (active) render(); });

  /** Повертає «програвач» із методом pause() або null, якщо озвучити нема чим. */
  function speechSource(id, index, touchVariant, recorded, text) {
    if (lang === 'uk' && recorded) {
      return () => new Audio('audio/missions/' + id + '/' + (index + 1) + (touchVariant ? '-touch' : '') + '.mp3?v=20261203');
    }
    const voice = browserVoice();
    if (!voice) return null;
    return () => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = 0.9;
      const player = new EventTarget();
      player.pause = () => speechSynthesis.cancel();
      player.play = () => new Promise((resolve, reject) => {
        utterance.onstart = resolve;
        utterance.onend = () => player.dispatchEvent(new Event('ended'));
        utterance.onerror = (event) => { if (event.error !== 'interrupted' && event.error !== 'canceled') reject(event); };
        speechSynthesis.cancel();
        speechSynthesis.speak(utterance);
      });
      return player;
    };
  }

  function speechButton(id, index, touchVariant, recorded, text) {
    const create = speechSource(id, index, touchVariant, recorded, text);
    if (!create) return null;
    const listen = tr('Озвучити крок');
    const control = el('button.btn.hp-audio', { type: 'button', 'aria-pressed': 'false', on: { click: () => {
      const reset = () => {
        control.textContent = listen;
        control.setAttribute('aria-pressed', 'false');
      };
      if (speech) { stopSpeech(); reset(); return; }
      const audio = create();
      updateMessage('.hp-audio-status', '');
      speech = audio;
      control.textContent = tr('Зупинити озвучення');
      control.setAttribute('aria-pressed', 'true');
      audio.addEventListener('ended', () => {
        if (speech !== audio) return;
        speech = null;
        reset();
      }, { once: true });
      audio.play().catch(() => {
        if (speech !== audio) return;
        stopSpeech();
        reset();
        updateMessage('.hp-audio-status', tr('Не вдалося відтворити озвучення. Спробуй ще раз.'));
      });
    } } }, listen);
    return control;
  }
  async function copyMissionLink(mission, status) {
    const href = VOS.lessons.missionLink(mission.id);
    try {
      await navigator.clipboard.writeText(href);
      status.textContent = tr('Посилання на завдання скопійовано.');
    } catch {
      VOS.dialog.modal(({ content, foot, close }) => {
        const field = el('input.input', { type: 'url', readonly: true, value: href, 'aria-label': tr('Посилання на завдання') });
        content.append(field);
        field.addEventListener('focus', () => field.select());
        foot.append(el('button.btn', { type: 'button', on: { click: () => close() } }, tr('Закрити')));
      }, { title: tr('Посилання на завдання'), icon: 'link' });
    }
  }

  function render() {
    if (!panel || panel.hidden) return;
    panel.innerHTML = '';
    if (!active) {
      if (lesson) panel.append(head(tr(lesson.single ? 'Завдання' : 'Урок')), lessonSummary());
      else closePanel();
      return;
    }
    const { m, step } = active;
    const steps = el('ol.hp-steps');
    m.steps.forEach((s, i) => {
      if (!stepAvailable(s)) return;
      steps.append(el('li' + (i < step ? '.done' : i === step ? '.current' : ''), i < step ? VOS.icon('check') : '', stepText(s, active.ctx)));
    });
    const cur = m.steps[step];
    const total = m.steps.filter(stepAvailable).length;
    const doneN = m.steps.slice(0, step).filter(stepAvailable).length;
    const instruction = stepText(cur, active.ctx);
    const body = el('div.hp-body',
      lesson && !lesson.single ? lessonContext() : null,
      el('div.hp-mtitle', VOS.icon(m.icon), ' ', m.title),
      el('div.meter.small', el('span', { style: { width: Math.round((doneN / total) * 100) + '%' } })),
      el('p.hp-say.big', instruction),
      cur.status ? el('p.hp-say.hp-status', { role: 'status' }, cur.status(active.ctx)) : null,
      el('p.hp-feedback', { role: 'status' }),
      el('p.hp-hint-text', { role: 'status' }),
      el('p.hp-audio-status', { role: 'status' }),
      el('div.hp-actions',
        el('button.btn.btn-primary.hp-hint', { type: 'button', on: { click: showHint } }, VOS.icon('bulb'), ' ', tr('Показати де')),
        // Записи є лише українською і лише для незмінених кроків; інакше — голос браузера, якщо він є.
        speechButton(m.id, step, touchMQ.matches && !!cur.touchText, cur.recorded !== false, instruction),
        el('button.btn', { type: 'button', 'aria-label': tr('Почати завдання спочатку'), on: { click: () => start(m.id) } }, tr('Спочатку')),
        el('button.btn', { type: 'button', on: { click: lesson ? exitLesson : stop } }, tr(lesson ? (lesson.single ? 'Вийти із завдання' : 'Вийти з уроку') : 'Припинити'))),
      el('details.hp-all', el('summary', tr('Усі кроки (') + doneN + tr(' з ') + total + ')'), steps));
    panel.append(head(tr('Завдання')), body);
  }

  function renderDone(m) {
    openPanel();
    panel.innerHTML = '';
    const next = nextMission(m.id);
    panel.append(head(tr('Завдання')),
      el('div.hp-body.hp-done',
        el('p.hp-say.big', tr('Завдання «') + m.title + tr('» виконано!')),
        el('div.hp-actions',
          next ? el('button.btn.btn-primary', { type: 'button', on: { click: () => start(next.id) } }, VOS.icon(next.icon), tr(' Далі: ') + next.title) : null,
          !next ? el('button.btn.btn-primary', { type: 'button', on: { click: certificate } }, VOS.icon('trophy'), tr(' Отримати грамоту')) : null,
          el('button.btn', { type: 'button', on: { click: () => { closePanel(); launchApp(); } } }, tr('До списку')))));
  }

  /* ---------- Програма «Завдання» ---------- */
  function launchApp() {
    if (lesson || active) {
      openPanel();
      render();
      return null;
    }
    const [existing] = VOS.wm.byApp('missions');
    if (existing) {
      if (existing.minimized) VOS.wm.restore(existing.id);
      else VOS.wm.focus(existing.id);
      return existing;
    }
    const root = el('div.app-missions');
    const renderCatalog = () => {
      const discoveriesOpen = !!root.querySelector('.ms-discoveries')?.open;
      root.innerHTML = '';
      const all = available();
      if (doneCount() === all.length) {
        root.append(el('button.btn.ms-cert', { type: 'button', on: { click: certificate } }, VOS.icon('trophy'), tr(' Отримати грамоту')));
      }
      const shareStatus = el('p.ms-share-status', { role: 'status' });
      const grid = el('div.ms-grid');
      all.forEach((m) => grid.append(el('div.ms-entry',
        el('button.ms-card', { type: 'button', on: { click: () => { if (start(m.id)) win.close(); } } },
          el('span.ms-ico', VOS.icon(m.icon)), el('b', m.title), el('small', m.desc), isDone(m.id) ? el('span.ms-star', VOS.icon('check'), tr(' Виконано')) : null),
        el('button.btn.ms-share', { type: 'button', 'aria-label': tr('Копіювати посилання на завдання: ') + m.title, on: { click: () => copyMissionLink(m, shareStatus) } },
          VOS.icon('link'), tr('Посилання')))));
      root.append(shareStatus, grid);
      if (VOS.MISSIONS.some((m) => m.desktopOnly) && VOS.isCompact()) root.append(el('p.set-note', tr('Деякі завдання з перетягуванням вікон доступні лише на великому екрані.')));
      const disc = VOS.discoveries?.panelSection();
      if (disc) root.append(el('details.ms-discoveries', { open: discoveriesOpen }, el('summary', tr('Відкриття')), disc));
    };
    const offDisc = bus.on('discovery:found', renderCatalog);
    const offDone = bus.on('mission:done', renderCatalog);
    const off = () => { offDisc(); offDone(); };
    const win = VOS.wm.open({ app: 'missions', singleton: 'missions', title: tr('Завдання'), icon: 'star', content: root, width: 760, height: 540, minWidth: 320, minHeight: 300, onClose: off });
    renderCatalog();
    return win;
  }

  /* ---------- Грамота ---------- */
  function certificate() {
    const p = VOS.session.profile;
    const date = new Date().toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
    const cert = el('div.certificate',
      el('div.cert-top', VOS.icon('trophy', 64)),
      el('h1', tr('ГРАМОТА')),
      el('p', tr('вручається')),
      el('h2.cert-name', VOS.icons.avatar(p.avatar), ' ', p.name),
      el('p', tr('за успішне виконання всіх завдань у навчальній операційній системі «Віконце»')),
      el('ul.cert-list', available().map((m) => el('li', VOS.icon('st-star'), ' ', m.title))),
      el('p.cert-date', date),
      el('p.cert-sign', VOS.icon('owl', 36), tr(' Совеня')));
    const printBtn = el('button.btn.btn-primary', { type: 'button' }, VOS.icon('printer'), tr(' Надрукувати'));
    printBtn.addEventListener('click', () => {
      const f = el('iframe', { style: { position: 'fixed', width: '0', height: '0', border: '0', right: '0', bottom: '0' } });
      document.body.append(f);
      const css = [...document.styleSheets].map((s) => { try { return [...s.cssRules].map((r) => r.cssText).join('\n'); } catch (e) { return ''; } }).join('\n');
      f.contentDocument.write('<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><title>' + tr('Грамота') + '</title><style>' + css + ' body{background:#fff;margin:0;padding:24px}</style></head><body>' + cert.outerHTML + '</body></html>');
      f.contentDocument.close();
      setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 1000); }, 300);
    });
    const root = el('div.app-cert', cert, el('div.cert-actions', printBtn));
    VOS.wm.open({ app: 'certificate', title: tr('Грамота'), icon: 'trophy', content: root, width: 640, height: 620, minWidth: 320 });
    bus.emit('mission:certificate', {});
  }

  function init() {
    panel = $('#helper');
    bus.on('*', onEvent);
    // Підсумок завдання ховається, коли відкривається інша програма.
    bus.on('win:open', ({ app }) => { if (!active && !lesson && app !== 'missions' && !panel.hidden) closePanel(); });
    VOS.compactMQ.addEventListener && VOS.compactMQ.addEventListener('change', () => {
      if (active && active.m.desktopOnly && VOS.isCompact()) {
        if (lesson) showLessonStage();
        else stop();
      }
      else {
        const previousStep = active?.step;
        skipSatisfiedSteps();
        if (active && active.step >= active.m.steps.length) complete();
        else {
          if (active && active.step !== previousStep) saveRun();
          render();
        }
      }
    });
    touchMQ.addEventListener && touchMQ.addEventListener('change', () => render());
  }

  function onLeave() {
    active = null;
    pendingDraft = null;
    lesson = null;
    closePanel();
  }

  function onLogin(spec = VOS.lessons?.request?.lesson) {
    // Власні завдання v2 реєструємо до відновлення запущеного завдання; без них — очищаємо старі.
    if (spec?.v === 2) {
      spec = VOS.missionSpec.validateLesson(spec);
      VOS.missionSpec.register(spec?.custom || []);
    } else VOS.missionSpec.register([]);
    onLeave();
    lessonSpec = spec || null;
    const record = store.get('missionRun', null);
    const saved = record?.v === 1 && record.lessonKey === lessonKey(lessonSpec) ? record : null;
    lessonExited = !!saved?.lessonExited;
    lesson = spec && !lessonExited ? freshLesson(spec) : null;
    const stage = saved?.lesson;
    if (lesson && stage && Number.isInteger(stage.index) && stage.index >= 0 && stage.index <= lesson.ids.length
      && Array.isArray(stage.results) && stage.results.length === lesson.ids.length
      && stage.results.every((status) => status === null || status === 'done' || status === 'skipped')) {
      lesson.index = stage.index;
      lesson.results = [...stage.results];
    }
    restoreMission(saved?.active);
  }

  VOS.apps.register({ id: 'missions', name: 'Завдання', icon: 'star', color: '#fab005', category: 'computer', desc: tr('Навчальні завдання від Совеня'), launch: launchApp });
  VOS.missions = { init, onLogin, onLeave, afterDraftRestore, start, stop, showHint, hintTarget: hintTargetNow, certificate, get active() { return active; }, get preparing() { return preparing; }, lastCompleted: null, doneCount, available };
})();
