/* Віконце — рушій завдань, помічник Совеня, програма «Завдання» і грамота. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr, lang, locale } = VOS.i18n;
  const { el, $, bus, store } = VOS;

  let active = null; // { m, step, ctx }
  let panel, ring, hintTarget, ringTimer = null, ringRaf = null;
  let lesson = null;
  let speech = null;
  let lessonSpec = null;
  let lessonExited = false;
  let pendingDraft = null;

  const progress = () => store.get('progress', {});
  const isDone = (id) => !!progress()[id];
  const available = () => VOS.MISSIONS.filter((m) => !(m.desktopOnly && VOS.isCompact()));
  const doneCount = () => available().filter((m) => isDone(m.id)).length;

  function markDone(id) {
    const p = progress();
    p[id] = { ts: Date.now() };
    store.set('progress', p);
    updateBadge();
  }

  function updateBadge() {
    const b = $('#helper-btn .helper-count');
    if (b) b.textContent = lesson && !panel.hidden ? lessonDoneCount() + '/' + lesson.ids.length : '';
  }

  const lessonDoneCount = () => lesson.results.filter((status) => status === 'done').length;

  function lessonKey(spec) {
    return spec ? JSON.stringify([spec.single ? null : spec.title, spec.ids]) : null;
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
      active: active && { id: active.m.id, step: active.step, state, draftId },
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
    active = { m, ctx, step: m.resumeStep?.(saved.step, ctx.state, !!draft) ?? 0 };
    skipSatisfiedSteps();
    openPanel();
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
    updateMissionDot();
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

  function showHint() {
    if (!active) return;
    const step = active.m.steps[active.step];
    const target = resolve(step.hint, active.ctx);
    if (!target) {
      VOS.toast(step.tip || tr('Уважно прочитай завдання — у тебе все вийде!'), 'bulb', 4500);
      return;
    }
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
    if (step.tip) VOS.toast(step.tip, 'bulb', 4500);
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
    try {
      if (m.setup) m.setup(ctx);
    } catch (e) {
      console.error(e);
      VOS.dialog.error(tr('Не вдалося підготувати завдання. Спробуй почати його ще раз.'));
      render();
      return false;
    }
    active = { m, step: 0, ctx };
    skipSatisfiedSteps();
    openPanel();
    updateMissionDot();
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
    updateMissionDot();
    render();
  }

  function onEvent(data, type) {
    if (!active || VOS.drafts?.restoring || type.startsWith('mission:')) return;
    const step = active.m.steps[active.step];
    if (!step) return;
    const detail = data || {};
    let ok = false;
    try {
      active.m.observe?.(type, detail, active.ctx);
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
      if (!panel.hidden && !panel.classList.contains('collapsed')) VOS.sound.play('step');
      render(true);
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
    const first = !isDone(m.id);
    markDone(m.id);
    active = null;
    const showing = !panel.hidden && !panel.classList.contains('collapsed');
    if (showing) VOS.sound.play('win');
    bus.emit('mission:done', { id: m.id });
    VOS.missions.lastCompleted = m.id;
    updateMissionDot();
    if (lesson) {
      lesson.results[lesson.index] = 'done';
      if (lesson.index === lesson.ids.length - 1) lesson.index++;
      saveRun();
      updateBadge();
      render();
    } else {
      saveRun();
      if (showing) renderDone(m, first);
    }
  }

  /** Крапка на кнопці Совеня: завдання триває, навіть коли панель схована. */
  function updateMissionDot() {
    const b = $('#helper-btn');
    if (b) {
      b.classList.toggle('mission-on', !!active || !!lesson);
      b.setAttribute('aria-label', lesson ? tr('Совеня: урок від учителя') : tr('Помічник і завдання'));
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
    updateBadge();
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
    updateBadge();
  }

  function lessonContext() {
    const title = VOS.lessons?.request?.preview ? tr('Перегляд учня · ') + lesson.title : lesson.title;
    const skipped = lesson.results.filter((status) => status === 'skipped').length;
    const status = tr('Виконано ') + lessonDoneCount() + tr(' з ') + lesson.ids.length;
    return el('div.lesson-context', el('b', title), el('small', status + (skipped ? tr(' · пропущено ') + skipped : '')));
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
      el('p.hp-say.big', done ? tr('Завдання «') + titles[current] + tr('» виконано!') : tr('Почнімо завдання «') + titles[current] + '».'),
      el('div.hp-actions',
        el('button.btn.btn-primary', { type: 'button', on: { click: () => {
          if (done) lesson.index++;
          showLessonStage();
        } } }, done ? tr('Далі') : tr('Почати завдання')), exitBtn));
  }

  /* ---------- Панель помічника ---------- */
  function openPanel() {
    panel.hidden = false;
    panel.classList.remove('collapsed');
    $('#helper-btn').classList.add('active');
    updateBadge();
  }
  function closePanel() {
    panel.hidden = true;
    stopSpeech();
    $('#helper-btn').classList.remove('active');
    hideRing();
    updateBadge();
  }
  function togglePanel() {
    if (panel.hidden) { openPanel(); render(); } else closePanel();
  }

  function head(title) {
    return el('div.hp-head',
      el('span.hp-owl', VOS.icon('owl')), el('b.hp-title', title),
      el('button.hp-x', { type: 'button', title: tr('Згорнути помічника'), 'aria-label': tr('Згорнути помічника'), on: { click: () => panel.classList.toggle('collapsed') } }, VOS.icon('chevron-down')),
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

  function speechButton(id, index, touchVariant) {
    const listen = tr('Озвучити крок');
    const control = el('button.btn.hp-audio', { type: 'button', 'aria-pressed': 'false', on: { click: () => {
      const reset = () => {
        control.textContent = listen;
        control.setAttribute('aria-pressed', 'false');
      };
      if (speech) { stopSpeech(); reset(); return; }
      const audio = new Audio('audio/missions/' + id + '/' + (index + 1) + (touchVariant ? '-touch' : '') + '.mp3');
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
  async function copyMissionLink(mission) {
    const href = VOS.lessons.missionLink(mission.id);
    try {
      await navigator.clipboard.writeText(href);
      VOS.toast(tr('Посилання на завдання скопійовано.'), 'link');
    } catch {
      VOS.dialog.modal(({ content, foot, close }) => {
        const field = el('input.input', { type: 'url', readonly: true, value: href, 'aria-label': tr('Посилання на завдання') });
        content.append(field);
        field.addEventListener('focus', () => field.select());
        foot.append(el('button.btn', { type: 'button', on: { click: () => close() } }, tr('Закрити')));
      }, { title: tr('Посилання на завдання'), icon: 'link' });
    }
  }

  function render(animate) {
    if (!panel || panel.hidden) return;
    panel.innerHTML = '';
    if (!active) {
      if (lesson) {
        panel.append(head(tr(lesson.single ? 'Завдання' : 'Урок')), lessonSummary());
        return;
      }
      const list = el('div.hp-list');
      available().forEach((m) => list.append(el('button.hp-mission' + (isDone(m.id) ? '.done' : ''), { type: 'button', on: { click: () => start(m.id) } },
        el('span.hp-m-ico', VOS.icon(m.icon)), el('span.hp-m-title', m.title), el('span.hp-m-star', isDone(m.id) ? VOS.icon('st-star') : VOS.icon('star')))));
      panel.append(head(tr('Совеня')),
        el('div.hp-body',
          el('p.hp-say', doneCount() ? tr('Обери наступне завдання. Ти вже маєш ') + doneCount() + ' ' + VOS.plural(doneCount(), tr('зірочку'), tr('зірочки'), tr('зірочок')) + '!' : tr('Привіт, ') + VOS.session.profile.name + tr('! Я допоможу тобі навчитися працювати з комп\'ютером. Обери завдання:')),
          list));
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
      lesson ? lessonContext() : null,
      el('div.hp-mtitle', VOS.icon(m.icon), ' ', m.title),
      el('div.meter.small', el('span', { style: { width: Math.round((doneN / total) * 100) + '%' } })),
      el('p.hp-say.big' + (animate ? '.pop' : ''), instruction),
      cur.status ? el('p.hp-say.hp-status', { role: 'status' }, cur.status(active.ctx)) : null,
      el('p.hp-feedback', { role: 'status' }),
      el('p.hp-audio-status', { role: 'status' }),
      el('div.hp-actions',
        el('button.btn.btn-primary', { type: 'button', on: { click: showHint } }, VOS.icon('bulb'), tr(' Підказка')),
        speechButton(m.id, step, touchMQ.matches && !!cur.touchText),
        el('button.btn', { type: 'button', 'aria-label': tr('Почати завдання спочатку'), on: { click: () => start(m.id) } }, tr('Спочатку')),
        el('button.btn', { type: 'button', on: { click: lesson ? exitLesson : stop } }, tr(lesson ? (lesson.single ? 'Вийти із завдання' : 'Вийти з уроку') : 'Припинити'))),
      lesson ? null : el('p.hp-free', tr('Можна сховати Совеня й досліджувати самостійно — завдання зарахується, щойно ти все зробиш.')),
      el('details.hp-all', el('summary', tr('Усі кроки (') + doneN + tr(' з ') + total + ')'), steps));
    panel.append(head(tr('Завдання')), body);
  }

  function renderDone(m, first) {
    openPanel();
    panel.innerHTML = '';
    const next = nextMission(m.id);
    panel.append(head(tr('Молодець!')),
      el('div.hp-body.hp-done',
        el('div.hp-bigstar', VOS.icon('st-star', 72)),
        el('p.hp-say.big', tr('Завдання «') + m.title + tr('» виконано!')),
        el('p.hp-say', first ? tr('Ти отримуєш зірочку. Уже ') + doneCount() + tr(' з ') + available().length + '.' : tr('Чудове повторення!')),
        el('div.hp-actions',
          next ? el('button.btn.btn-primary', { type: 'button', on: { click: () => start(next.id) } }, VOS.icon(next.icon), tr(' Далі: ') + next.title) : null,
          !next ? el('button.btn.btn-primary', { type: 'button', on: { click: certificate } }, VOS.icon('trophy'), tr(' Отримати грамоту')) : null,
          el('button.btn', { type: 'button', on: { click: () => render() } }, tr('До списку')))));
  }

  /* ---------- Програма «Завдання» ---------- */
  function launchApp() {
    if (lesson) {
      openPanel();
      render();
      return null;
    }
    const root = el('div.app-missions');
    const render = () => {
      root.innerHTML = '';
      const all = available();
      const d = doneCount();
      root.append(
        el('div.ms-hero', el('span.ms-owl', VOS.icon('owl', 64)),
          el('div', el('b', tr('Завдання від Совеня')), el('p', tr('Виконуй завдання й збирай зірочки. Якщо щось не виходить — натисни «Підказка».')),
            el('div.meter', el('span', { style: { width: Math.round((d / all.length) * 100) + '%' } })),
            el('small', tr('Зірочок: ') + d + tr(' з ') + all.length))),
        d === all.length ? el('button.btn.btn-primary.ms-cert', { type: 'button', on: { click: certificate } }, VOS.icon('trophy'), tr(' Отримати грамоту')) : '');
      const grid = el('div.ms-grid');
      all.forEach((m, i) => grid.append(el('div.ms-entry',
        el('button.ms-card' + (isDone(m.id) ? '.done' : ''), { type: 'button', on: { click: () => { start(m.id); win.close(); } } },
          el('span.ms-num', String(i + 1)), el('span.ms-ico', VOS.icon(m.icon)), el('b', m.title), el('small', m.desc), el('span.ms-star', isDone(m.id) ? [VOS.icon('st-star'), tr(' Виконано')] : [VOS.icon('star'), tr(' Почати')])),
        el('button.btn.ms-share', { type: 'button', 'aria-label': tr('Копіювати посилання на завдання: ') + m.title, on: { click: () => copyMissionLink(m) } },
          VOS.icon('link'), tr('Посилання')))));
      root.append(grid);
      if (VOS.MISSIONS.some((m) => m.desktopOnly) && VOS.isCompact()) root.append(el('p.set-note', tr('Деякі завдання з перетягуванням вікон доступні лише на великому екрані.')));
    };
    const off = bus.on('mission:done', render);
    const win = VOS.wm.open({ app: 'missions', singleton: 'missions', title: tr('Завдання'), icon: 'star', content: root, width: 760, height: 540, minWidth: 320, minHeight: 300, onClose: off });
    render();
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
    $('#helper-btn').addEventListener('click', togglePanel);
    bus.on('*', onEvent);
    // Без активного завдання помічник не заважає: ховається, щойно учень відкрив програму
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
      updateBadge();
    });
    touchMQ.addEventListener && touchMQ.addEventListener('change', () => render());
  }

  function onLeave() {
    active = null;
    pendingDraft = null;
    lesson = null;
    closePanel();
    updateMissionDot();
  }

  function onLogin(spec = VOS.lessons?.request?.lesson) {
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
    if (restoreMission(saved?.active)) { updateMissionDot(); return; }
    updateMissionDot();
    if (lesson) {
      if (lesson.single || lesson.index > 0 || lesson.results[0]) { openPanel(); render(); }
      else closePanel();
      return;
    }
    updateBadge();
    // Вільне дослідження за замовчуванням: Совеня не вискакує сам. Лише один раз тихо підказуємо, де він.
    if (VOS.settings.get('helperAuto') && doneCount() < available().length) {
      openPanel();
      render();
      if (VOS.isCompact()) panel.classList.add('collapsed');
    } else {
      closePanel();
    }
  }

  VOS.apps.register({ id: 'missions', name: 'Завдання', icon: 'star', color: '#fab005', category: 'computer', desc: tr('Навчальні завдання від Совеня'), launch: launchApp });
  VOS.missions = { init, onLogin, onLeave, afterDraftRestore, start, stop, showHint, certificate, get active() { return active; }, lastCompleted: null, doneCount, available };
})();
