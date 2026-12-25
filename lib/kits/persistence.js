// kits/persistence.js — idb-keyval-backed key/value persistence.
//
// Wraps https://github.com/jakearchibald/idb-keyval with a string-path API
// so pages can stash arbitrary state without managing schemas. All values
// are written through IndexedDB's structured-clone, so Uint8Array, Date,
// Map, Blob, etc. round-trip with their types intact.
//
// Loadable as a plain script (no ES modules):
//
//   <script src=".../kits/persistence.js"></script>
//   const { save, load } = window.persistence;
//   await save('compress.input', { text: 'hello', bytes: new Uint8Array([1,2,3]) });
//   const v = await load('compress.input');
//
// Path syntax: "<db>.<store>.<key>" with sensible defaults
//   "page.foo"            → db="page",  store="default", key="foo"
//   "page.bucket.foo"     → db="page",  store="bucket",  key="foo"
//   "page.bucket.foo.bar" → db="page",  store="bucket",  key="foo.bar"
//   "single"              → throws (require at least a namespace + key)
//
// Single-segment paths are rejected on purpose — every page should pick
// its own namespace so devtools shows separate IndexedDB databases and
// data from different pages doesn't collide in a shared store.
//
// window.persistence exposes:
//   save(path, data) / load(path) / remove(path)   one key
//   list(path)        keys in the store the path names (key segment ignored)
//   entries(path)     [key, value][] in that store
//   clearStore(path)  drop every key in that store
//   parsePath(path)   → { db, store, key }
//   collection('<db>.<store>')   record bag: put, get, delete, all, find,
//                                count, clear (see collection() below)
//   idb               native IndexedDB introspection on this origin, including
//                     databases this kit did not create. Read surface:
//                     databases, stores, storesDetail, count, readAll, readEntries.
//                     Destructive ops sit under idb.admin: clearStore,
//                     deleteStore, deleteDb, replaceAll.
//
// A collection that outgrows queries over all() (millions of records,
// indexed lookups) gets raw-IDB helpers here rather than a second library.

(() => {
  let mod;
  const loadIdb = async () =>
    mod ??= await import('https://cdn.jsdelivr.net/npm/idb-keyval@6/+esm');

  // Cache store thunks by "<db>|<store>" so repeated save/load calls on the
  // same path don't spin up new transactions per call.
  const stores = new Map();

  const parsePath = (path) => {
    if (typeof path !== 'string' || !path.trim()) {
      throw new Error('persistence: path must be a non-empty string');
    }
    const parts = path.split('.').map(s => s.trim()).filter(Boolean);
    if (parts.length < 2) {
      throw new Error(`persistence: path "${path}" needs at least <namespace>.<key>`);
    }
    if (parts.length === 2) {
      return { db: parts[0], store: 'default', key: parts[1] };
    }
    return { db: parts[0], store: parts[1], key: parts.slice(2).join('.') };
  };

  // Build an idb-keyval-compatible store thunk: (txMode, callback) => Promise.
  // Unlike idb-keyval's built-in createStore (which opens with no version and
  // only fires onupgradeneeded for brand-new databases), this opens the DB,
  // checks whether the target store exists, and if not, reopens at version+1
  // with an upgrade that adds it. Lets us layer collections onto databases
  // that other tools on the same origin already created at higher versions.
  const buildStore = (dbName, storeName) => {
    let dbp = null;

    // Every connection yields to a version bump: another store thunk adding a
    // sibling store to this db, or another tool on the origin, reopens at
    // version+1, and a connection that stayed open would block that upgrade.
    // The next call here reopens at the new version.
    const open = (version) => new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, version);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error(`persistence: open blocked for "${dbName}"`));
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(storeName)) req.result.createObjectStore(storeName);
      };
      req.onsuccess = () => {
        req.result.onversionchange = () => { req.result.close(); dbp = null; };
        resolve(req.result);
      };
    });

    // Two new stores can ask for the same next version at once, and then only
    // the first upgrade runs, so this looks again until its own store is there.
    const ensureDb = async () => {
      for (let version; ;) {
        const db = await open(version).catch(e => { if (e?.name !== 'VersionError') throw e; });
        if (db?.objectStoreNames.contains(storeName)) return db;
        version = db && db.version + 1;
        db?.close();
      }
    };

    return (txMode, callback) => {
      // One retry: a versionchange may close the cached connection between
      // the promise settling and the transaction starting.
      const run = (attempt) => {
        dbp ??= ensureDb().catch((e) => { dbp = null; throw e; });  // a failed open is tried again by the next call
        return dbp.then((db) => {
          try {
            return callback(db.transaction(storeName, txMode).objectStore(storeName));
          } catch (e) {
            if (e.name === 'InvalidStateError' && attempt === 0) {
              dbp = null;
              return run(1);
            }
            throw e;
          }
        });
      };
      return run(0);
    };
  };

  const storeFor = async (db, store) => {
    const id = `${db}|${store}`;
    let s = stores.get(id);
    if (!s) {
      s = buildStore(db, store);
      stores.set(id, s);
    }
    return s;
  };

  const save = async (path, data) => {
    const { db, store, key } = parsePath(path);
    const { set } = await loadIdb();
    await set(key, data, await storeFor(db, store));
  };

  const load = async (path) => {
    const { db, store, key } = parsePath(path);
    const { get } = await loadIdb();
    return get(key, await storeFor(db, store));
  };

  const remove = async (path) => {
    const { db, store, key } = parsePath(path);
    const { del } = await loadIdb();
    await del(key, await storeFor(db, store));
  };

  // List all keys in the store implied by `path`. The key segment of the
  // path is ignored — only db + store matter for listing.
  const list = async (path) => {
    const { db, store } = parsePath(path);
    const { keys } = await loadIdb();
    return keys(await storeFor(db, store));
  };

  // Read all entries in the store implied by `path` as an array of
  // [key, value] tuples.
  const entries = async (path) => {
    const { db, store } = parsePath(path);
    const { entries } = await loadIdb();
    return entries(await storeFor(db, store));
  };

  // Drop every key in the store implied by `path`.
  const clearStore = async (path) => {
    const { db, store } = parsePath(path);
    const { clear } = await loadIdb();
    await clear(await storeFor(db, store));
  };

  // collection(path) — record bag layered on top of idb-keyval.
  //
  //   const items = persistence.collection('dataShelf.items');
  //   const saved = await items.put({ name: 'foo', code: '...' });  // id auto-assigned
  //   await items.get(saved.id);
  //   await items.delete(saved.id);
  //   await items.all();         // [{id, ...}, ...]
  //   await items.find(pred);    // filter in JS
  //   await items.count();
  //   await items.clear();
  //
  // The collection is just an idb-keyval store (db=<db>, store=<store>); each
  // record is one entry keyed by its id. Records without an id get a fresh
  // crypto.randomUUID(). Importing legacy records with numeric ids (e.g. from
  // a Dexie ++id table) preserves the id, so re-imports overwrite cleanly.
  const collection = (path) => {
    const parts = path.split('.').map(s => s.trim()).filter(Boolean);
    if (parts.length !== 2) {
      throw new Error(`persistence: collection path "${path}" must be "<db>.<store>"`);
    }
    const [db, store] = parts;
    const keyPath = (id) => `${db}.${store}.${id}`;
    // For list/entries/clearStore the key segment is ignored; this sentinel
    // just satisfies parsePath's 3-segment shape.
    const scanPath = `${db}.${store}.x`;
    const genId = () => (globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random().toString(36).slice(2));

    return {
      async put(record) {
        const id = record?.id ?? genId();
        const stored = { ...record, id };
        await save(keyPath(id), stored);
        return stored;
      },
      async get(id) { return load(keyPath(id)); },
      async delete(id) { await remove(keyPath(id)); },
      async all() {
        return (await entries(scanPath)).map(([, v]) => v);
      },
      async find(pred) { return (await this.all()).filter(pred); },
      async count() { return (await list(scanPath)).length; },
      async clear() { await clearStore(scanPath); }
    };
  };

  // idb — native IndexedDB introspection. The base namespace is read-only:
  // list databases and stores on this origin, peek at record counts, pull all
  // records out of a store. Used by the data-shelf importer to migrate from
  // legacy Dexie databases (DataJarDB, DataShelfDB) and to surface anything
  // else IDB is holding for this origin. Mutating operations live under
  // `idb.admin` so callers that only want the read surface can ignore them.
  // No Dexie dependency; pure indexedDB API.
  //
  // Runs fn on the open database and closes it after. Opening a name that does
  // not exist would create it, so that upgrade is aborted and `none` is the
  // answer.
  const withDb = async (dbName, none, fn) => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName);
      let absent = false;
      req.onupgradeneeded = () => { absent = true; req.transaction.abort(); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => absent ? resolve(null) : reject(req.error);
      req.onblocked = () => reject(new Error(`idb: open blocked for "${dbName}"`));
    });
    if (!db) return none;
    try { return await fn(db); } finally { db.close(); }
  };

  const withStore = (dbName, storeName, none, fn) => withDb(dbName, none, (db) =>
    db.objectStoreNames.contains(storeName) ? fn(db.transaction(storeName, 'readonly').objectStore(storeName)) : none);

  const reqPromise = (r) => new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

  const idb = {
    // [] where the browser has no such function (Firefox before 125). A
    // refusal is thrown, so a caller can tell it from none.
    databases: async () => typeof indexedDB.databases === 'function' ? indexedDB.databases() : [],
    stores: (dbName) => withDb(dbName, [], (db) => Array.from(db.objectStoreNames)),
    // Like stores(), but returns one record per store with count + key shape.
    // Single open per database, so cheaper than stores()+count() in a loop
    // when a UI needs to render a tree of databases and stores.
    storesDetail: (dbName) => withDb(dbName, [], async (db) => {
      const out = [];
      for (const name of db.objectStoreNames) {
        const s = db.transaction(name, 'readonly').objectStore(name);
        out.push({ name, count: await reqPromise(s.count()), keyPath: s.keyPath || '(key)', autoIncrement: s.autoIncrement });
      }
      return out;
    }),
    count: (dbName, storeName) => withStore(dbName, storeName, 0, (s) => reqPromise(s.count())),
    readAll: (dbName, storeName) => withStore(dbName, storeName, [], (s) => reqPromise(s.getAll())),
    // Keys beside values. A store with out-of-line keys, which is every
    // idb-keyval store, keeps its keys outside the records, so readAll alone
    // returns values nobody can name. One transaction, so the two lists agree.
    readEntries: (dbName, storeName) => withStore(dbName, storeName, [], async (s) => {
      const [keys, values] = await Promise.all([reqPromise(s.getAllKeys()), reqPromise(s.getAll())]);
      return keys.map((key, i) => ({ key, value: values[i] }));
    }),

    // Destructive ops, kept under a sub-namespace so the read surface stays
    // boring. clearStore/deleteStore/deleteDb wrap the obvious indexedDB
    // calls; deleteStore bumps the database version since object stores can
    // only be removed during an upgrade. replaceAll wipes a store and re-adds
    // records inside one transaction — the records must carry whatever key
    // the store's keyPath expects (or omit it if the store auto-increments).
    admin: {
      clearStore: (dbName, storeName) => withDb(dbName, undefined, async (db) => {
        if (db.objectStoreNames.contains(storeName)) await reqPromise(db.transaction(storeName, 'readwrite').objectStore(storeName).clear());
      }),
      async deleteStore(dbName, storeName) {
        const nextVer = await withDb(dbName, 0, (db) => db.version + 1);
        if (!nextVer) return;
        await new Promise((resolve, reject) => {
          const r = indexedDB.open(dbName, nextVer);
          r.onupgradeneeded = e => {
            const d = e.target.result;
            if (d.objectStoreNames.contains(storeName)) d.deleteObjectStore(storeName);
          };
          r.onsuccess = e => { e.target.result.close(); resolve(); };
          r.onerror = () => reject(r.error);
          r.onblocked = () => reject(new Error(`idb: delete store blocked for "${dbName}.${storeName}"`));
        });
      },
      async deleteDb(dbName) {
        await new Promise((resolve, reject) => {
          const r = indexedDB.deleteDatabase(dbName);
          r.onsuccess = () => resolve();
          r.onerror = () => reject(r.error);
          r.onblocked = () => reject(new Error(`idb: delete database blocked for "${dbName}"`));
        });
      },
      replaceAll: (dbName, storeName, records) => withDb(dbName, null, async (db) => {
        if (!db.objectStoreNames.contains(storeName)) throw new Error(`idb: store "${storeName}" not in "${dbName}"`);
        // JSON round-trip strips proxy wrappers (vanilla-jsoneditor exposes
        // Svelte 5 $state proxies that structured-clone refuses with
        // DataCloneError) and forces plain JSON shape. put() rather than
        // add() so duplicate keys within `records` don't abort the
        // transaction mid-write — last-write-wins matches "replace all".
        const plain = JSON.parse(JSON.stringify(records));
        await new Promise((resolve, reject) => {
          const tx = db.transaction(storeName, 'readwrite');
          let writeError;
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(writeError || tx.error ||
            new DOMException('IndexedDB replacement aborted', 'AbortError'));
          try {
            const store = tx.objectStore(storeName);
            store.clear();
            for (const rec of plain) store.put(rec);
          } catch (e) {
            // A synchronous put() failure does not abort the transaction.
            // Roll back the clear and earlier writes before rejecting.
            writeError = e;
            tx.abort();
          }
        });
      }),
    }
  };

  window.persistence = { save, load, remove, list, entries, clearStore, parsePath, collection, idb };
})();
