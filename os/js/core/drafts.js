/* Чернетки редакторів зберігаються окремо від файлів користувача. */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { store } = VOS;
  const windows = new Map();
  const pending = new Map();
  const preview = new Map();
  const editors = new Set(['notepad', 'paint', 'flowchart']);
  let timer;
  let restoring = false;
  let writing = Promise.resolve();

  const journalKey = (profile) => 'p.' + profile + '.draftJournal';
  const canWrite = (profile) => profile && store.canWriteProfile(profile);

  function journal(profile, changes) {
    if (!canWrite(profile)) return false;
    const key = journalKey(profile);
    const saved = store.rawGet(key, {});
    for (const [id, change] of changes) {
      if (!(saved[id]?.version > change.version)) saved[id] = change;
    }
    return store.rawSet(key, saved);
  }

  function clearJournal(profile, changes) {
    if (!canWrite(profile)) return;
    const key = journalKey(profile);
    const saved = store.rawGet(key, null);
    if (!saved) return;
    for (const [id, change] of changes) {
      if (saved[id]?.version <= change.version) delete saved[id];
    }
    if (Object.keys(saved).length) store.rawSet(key, saved);
    else {
      try { store.rawRemove(key); } catch (error) { console.warn('[drafts]', error); }
    }
  }

  function queue(state, draft) {
    state.version = Math.max(Date.now(), state.version + 1);
    const change = { id: state.id, version: state.version, draft };
    state.hasDraft = !!draft;
    if (state.temporary) {
      if (draft) preview.set(state.id, draft);
      else preview.delete(state.id);
      return;
    }
    if (!canWrite(state.profile)) return;
    if (!pending.has(state.profile)) pending.set(state.profile, new Map());
    pending.get(state.profile).set(state.id, change);
  }

  function capture(state) {
    if (!state.changed) return;
    const value = state.read();
    if (value) queue(state, { ...value, id: state.id, app: state.app });
    else if (state.hasDraft) queue(state, null);
    state.changed = false;
  }

  function flush(sync = false) {
    clearTimeout(timer);
    timer = undefined;
    for (const state of windows.values()) capture(state);
    if (sync) {
      for (const [profile, changes] of pending) journal(profile, changes);
    }
    writing = writing.catch(() => {}).then(async () => {
      for (const [profile, changes] of pending) {
        if (!canWrite(profile)) { pending.delete(profile); continue; }
        const batch = new Map(changes);
        try {
          await VOS.db.saveDrafts(profile, [...batch.values()]);
          clearJournal(profile, batch);
        } catch (error) {
          if (canWrite(profile) && !journal(profile, batch)) throw error;
        }
        for (const [id, change] of batch) {
          if (changes.get(id) === change) changes.delete(id);
        }
        if (!changes.size) pending.delete(profile);
      }
    });
    return writing;
  }

  function checkpoint(sync = false) {
    flush(sync).catch((error) => console.warn('[drafts]', error));
  }

  function track(win, restored, read) {
    const state = {
      id: restored?.id || VOS.uid('draft-'), app: win.app, profile: store.profileId,
      temporary: store.temporary, read, hasDraft: !!restored, changed: false, version: restored?.version || 0,
    };
    windows.set(win.id, state);
    win.draftId = state.id;
    if (restored) win.restoredDraft = true;
    const onClose = win.onClose;
    win.onClose = (closed) => {
      if (windows.delete(win.id) && state.hasDraft) { queue(state, null); checkpoint(true); }
      onClose?.(closed);
    };
    return (immediate = false) => {
      if (!windows.has(win.id)) return;
      state.changed = true;
      if (immediate) checkpoint(true);
      else if (timer === undefined) timer = setTimeout(checkpoint, 300);
    };
  }

  async function readDrafts(profile) {
    if (store.temporary && profile === store.profileId) return { drafts: [...preview.values()] };
    if (!canWrite(profile)) return { drafts: [] };
    const changes = new Map();
    let readError;
    if ('indexedDB' in window) {
      try {
        for (const change of await VOS.db.loadDrafts(profile)) changes.set(change.id, change);
      } catch (error) {
        readError = error;
      }
    }
    for (const change of Object.values(store.rawGet(journalKey(profile), {}))) {
      if (!changes.has(change.id) || changes.get(change.id).version <= change.version) changes.set(change.id, change);
    }
    for (const [id, change] of pending.get(profile) || []) changes.set(id, change);
    const drafts = [...changes.values()]
      .filter(({ draft }) => draft && editors.has(draft.app) && typeof draft.name === 'string' && typeof draft.content === 'string')
      .map(({ draft, version }) => ({ ...draft, version }));
    return { drafts, readError };
  }

  async function restore() {
    const profile = store.profileId;
    if (!profile || restoring) return;
    restoring = true;
    try {
      const { drafts, readError } = await readDrafts(profile);
      if (store.profileId !== profile || !canWrite(profile)) return;
      const opened = new Set([...windows.values()].map((state) => state.id));
      for (const draft of drafts) {
        if (opened.has(draft.id)) continue;
        try { VOS.apps.get(draft.app)?.launch({ draft }); }
        catch (error) { console.warn('[drafts]', error); }
      }
      if (readError) throw readError;
    } finally {
      restoring = false;
    }
  }

  async function exportEntries(profile = store.profileId) {
    if (profile === store.profileId) await flush();
    const { drafts, readError } = await readDrafts(profile);
    if (readError) throw readError;
    return drafts.map(({ name, content }) => ({ name, content }));
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) checkpoint(true); });
  window.addEventListener('pagehide', () => checkpoint(true));
  VOS.drafts = {
    track, restore, flush, exportEntries, suspend: () => windows.clear(),
    get restoring() { return restoring; },
  };
})();
