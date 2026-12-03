/* Віконце — сховище файлів в IndexedDB.
   Кожен вузол файлової системи — окремий запис { key: "<профіль>/<id>", profile, ...вузол }.
   Так зміна одного файлу не переписує всі малюнки, а місця значно більше, ніж у localStorage (~5 МБ). */
(function () {
  'use strict';
  const VOS = window.VOS;
  const { tr } = VOS.i18n;
  const DB_NAME = 'vikontse';
  const STORE = 'nodes';
  const SNAP = 'snapshots'; // «Машина часу»: ключ "snapshot:<профіль>:<n>", поле profile для індексу
  const draftProfile = (profile) => 'drafts:' + profile;
  let dbPromise = null;

  function open() {
    if (!('indexedDB' in window)) return Promise.reject(new Error(tr('IndexedDB недоступна')));
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        let req;
        try { req = indexedDB.open(DB_NAME, 2); } catch (e) { reject(e); return; }
        req.onupgradeneeded = () => {
          const d = req.result;
          // Версія 1 мала лише 'nodes'; версія 2 додає 'snapshots' (наявні дані не чіпаємо)
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'key' }).createIndex('profile', 'profile');
          if (!d.objectStoreNames.contains(SNAP)) d.createObjectStore(SNAP, { keyPath: 'key' }).createIndex('profile', 'profile');
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => db.close();
          resolve(db);
        };
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error(tr('IndexedDB заблокована іншою вкладкою')));
      }).catch((e) => { dbPromise = null; throw e; });
    }
    return dbPromise;
  }

  const done = (tx) => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error(tr('Транзакцію скасовано')));
  });

  async function profileRows(profile) {
    const db = await open();
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).index('profile').getAll(profile);
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  /** Усі вузли профілю (без службових полів key/profile). */
  async function loadProfile(profile) {
    const rows = await profileRows(profile);
    return rows.map(({ key, profile: p, ...node }) => node);
  }

  async function loadDrafts(profile) {
    const rows = await profileRows(draftProfile(profile));
    return rows.map(({ key, profile: p, ...change }) => change);
  }

  function saveDrafts(profile, changes) {
    return saveRecords(profile, draftProfile(profile), changes, []);
  }

  /** Зберігає змінені вузли й видаляє прибрані — однією транзакцією. */
  function saveNodes(profile, puts, removes) {
    return saveRecords(profile, profile, puts, removes);
  }

  async function saveRecords(profile, owner, puts, removes) {
    if (!puts.length && !removes.length) return;
    const db = await open();
    if (!VOS.store.canWriteProfile(profile)) throw new Error(tr('Сеанс завершився.'));
    const tx = db.transaction(STORE, 'readwrite');
    const s = tx.objectStore(STORE);
    for (const record of puts) s.put({ ...record, key: owner + '/' + record.id, profile: owner });
    for (const id of removes) s.delete(owner + '/' + id);
    await done(tx);
  }

  async function clearProfile(profile) {
    const db = await open();
    const tx = db.transaction([STORE, SNAP], 'readwrite');
    for (const [name, owners] of [[STORE, [profile, draftProfile(profile)]], [SNAP, [profile]]]) {
      const os = tx.objectStore(name), idx = os.index('profile');
      for (const owner of owners) {
        const req = idx.openKeyCursor(IDBKeyRange.only(owner));
        req.onsuccess = () => {
          const c = req.result;
          if (c) { os.delete(c.primaryKey); c.continue(); }
        };
      }
    }
    await done(tx);
  }

  /* ---------- Точки відновлення («Машина часу») ---------- */
  /** Усі точки профілю, від старіших до новіших: { key, n, ts, label, auto, count, nodes }. */
  async function listSnapshots(profile) {
    const db = await open();
    const req = db.transaction(SNAP, 'readonly').objectStore(SNAP).index('profile').getAll(profile);
    const rows = await new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result || []); req.onerror = () => reject(req.error); });
    return rows.sort((a, b) => a.n - b.n);
  }

  /** Додає точку й одразу прибирає зайві (removeKeys) — однією транзакцією. */
  async function saveSnapshot(profile, rec, removeKeys = []) {
    const db = await open();
    if (!VOS.store.canWriteProfile(profile)) throw new Error(tr('Сеанс завершився.'));
    const tx = db.transaction(SNAP, 'readwrite');
    const s = tx.objectStore(SNAP);
    s.put({ ...rec, key: 'snapshot:' + profile + ':' + rec.n, profile });
    for (const k of removeKeys) s.delete(k);
    await done(tx);
  }

  /** Скільки місця зайнято і доступно (оцінка браузера). */
  async function estimate() {
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const e = await navigator.storage.estimate();
        return { usage: e.usage || 0, quota: e.quota || 0 };
      }
    } catch (e) { /* немає оцінки */ }
    return null;
  }

  /** Просимо браузер не стирати дані автоматично, коли мало місця на диску. */
  async function persist() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        if (await navigator.storage.persisted()) return true;
        return await navigator.storage.persist();
      }
    } catch (e) { /* не підтримується */ }
    return false;
  }

  VOS.db = { open, loadProfile, saveNodes, loadDrafts, saveDrafts, clearProfile, listSnapshots, saveSnapshot, estimate, persist };
})();
