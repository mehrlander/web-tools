// kits/kept-files.js: files a view draws at once from this device's last copy,
// then as GitHub holds them (window.KeptFiles).
//
//   const feed = KeptFiles.feed(paths, draw, { job });
//   await feed.read(gh, { cause });
//
//   draw(files, { at, kept })   `files` is a Map, path to text, null for a file
//                               its folder does not list. While nothing is
//                               drawn, a read calls it first with the kept
//                               copies, `kept` true and `at` when GitHub last
//                               named them current; an empty Map says there are
//                               none. Then it is called with what GitHub holds
//                               that is not drawn, and not at all where that is
//                               nothing. It may be async. One that throws
//                               leaves its files undrawn and unkept.
//   feed.read(gh, { cause })    one read, a job of `cause` (gh-boot.js, the job
//                               ledger). Resolves to { at, changed }, the paths
//                               drawn anew, once what is drawn is current.
//                               Rejects when any of it is not: `why` is the
//                               reason in words (GH.why), `failed` the paths. The view
//                               then shows feed.at beside its rows.
//   feed.at                     when what is drawn was last known current, 0
//                               when nothing is
//   KeptFiles.shows(repo, path) whether a view of this page draws that file
//   KeptFiles.remember(gh, [[name, value]])   keeps an answer that is no file's
//                               text and never changes, such as a merge, with
//                               this token's files; it resolves when it is in
//   KeptFiles.recall(gh, names) -> Map of those kept, name to value
//
// A FOLDER OF RECORDS, whose files a kit keeps by blob sha in a store of its
// own (kits/user-calls.js, inquiry-records.js, matters.js, propositions.js and
// doc-releases.js), draws the same way once its listing is kept too:
//
//   KeptFiles.tree(gh, dir)     -> { at, entries }, the folder on main as GitHub
//                               lists it now, null entries where it has none.
//                               What this page wrote stands in for an answer
//                               that lags behind it (kits/last-write.js)
//   KeptFiles.keepTree(gh, dir, tree)   keeps that, once its texts are kept
//   KeptFiles.lastTree(gh, dir) -> the one last kept, or null
//   KeptFiles.text(gh, sha)     -> a blob's text. Many asked for in one turn, as a
//                               kit asks for the files its store lacks, are read
//                               together (gh-fetch.js, joinedText), and one alone
//                               where that gives none: a few, one cut short, or
//                               every one where GitHub refuses the joined read
//   KeptFiles.whole(gh, dirs, read, job)   what `read(again)` gives, `again` false,
//                               and once more, true, each time this page saved
//                               a file of those folders while it ran, since
//                               what was asked for before a save would undo it.
//                               `job`, where given, names it in the job ledger,
//                               with the cause of the job that asked first: a read
//                               two of them wait for belongs to neither
//   KeptFiles.first(now, last, kept)   what `now`, a promise, comes to. Where
//                               `last()`, null or [answer, at], comes before it
//                               or it fails, `kept(answer, at)` is called first
//
// Nothing here saves such a file. Each of its writers reads it GH.FRESH and
// saves under the sha that gave.
//
// FOR DRAWING, NEVER FOR WRITING. A save starts from its own GH.FRESH read.
// Nothing here gives a blob sha, and gh-store.js refuses a save that is not
// strict of a file a feed draws.
//
// THE READS. A folder some of whose files are kept is settled by one tree read,
// which names every file's sha, and a read of the blobs that moved, a file past
// LARGE bytes by itself. All its files then come from one commit. A folder with
// nothing kept is read a file at a time, each drawn as it arrives, which costs no
// round trip more than before.
// Two feeds asking at once share each request (gh-api.js). A file this page saved
// is drawn as it saved it, over an answer that lags behind the save and by a read
// that was out when it was made (kits/last-write.js).
//
// THE STORE is UserCalls.shaStore's, in a database of its own: each text under
// its blob sha, and an index naming each file's sha and when it was last
// current, with the answers and listings above beside them. One turn on the
// index writes both, so two tabs cannot part them. Past MOST characters the
// files longest unread go. The registry's three crawl files take 7.4 million
// (kits/state-files.js) and its lists 2.5. Storage that fails is an empty one.
//
// WHAT IS KEPT BELONGS TO ONE TOKEN, named by its last four characters in the
// index and in localStorage's wt:kept, which is written before any text is. A
// page finds there, with no wait, that nothing is kept for its token, and
// gh-auth.js deletes the database once the saved token is another or none.
(() => {
  const DB = 'web-tools-kept-files', MARK = 'wt:kept', INDEX = 'index', MOST = 20e6, LARGE = 500e3, WHERE = 'kits/kept-files.js';
  const drawn = new Set();
  let era = 0;   // raised when the token changes, which ends the reads under way
  window.addEventListener?.('web-tools:token-changed', () => { era++; });

  const ownerOf = (gh) => String(gh.headers?.Authorization || '').slice(-4);
  const store = async () => {
    if (!window.UserCalls && window.gh?.load) await window.gh.load('kits/user-calls.js');
    return window.UserCalls.shaStore(DB);
  };
  const unkept = (e) => window.__note?.(e, { where: WHERE, why: 'This device keeps no copy, so each visit reads again' });
  const parse = (text) => { try { return JSON.parse(text) || {}; } catch { return {}; } };
  async function indexOf(who) {
    try {
      if (localStorage.getItem(MARK) !== who) return {};
      const ix = parse((await (await store()).getMany([INDEX])).get(INDEX));
      return ix.who === who ? ix.files : {};
    } catch (e) { unkept(e); return {}; }
  }
  // `got`: key -> { sha, at, text }, a null sha for a file that is gone and no
  // text for one that has not moved.
  const keep = async (who, got) => {
    const s = await store();
    localStorage.setItem(MARK, who);
    await s.turn(INDEX, (was) => next(parse(was), who, got));
  };
  const next = (ix, who, got) => {
    const before = ix.files || {}, files = ix.who === who ? { ...before } : {};
    for (const [k, { sha, at, text }] of got) {
      const own = files[k];
      if (own && own.at > at || text == null && sha && own?.sha !== sha) continue;
      if (sha) files[k] = { sha, at, size: text == null ? own.size : text.length }; else delete files[k];
    }
    let size = 0;
    for (const [k, f] of Object.entries(files).sort(([, a], [, b]) => b.at - a.at)) if ((size += f.size) > MOST) delete files[k];
    const live = new Set(Object.values(files).map((f) => f.sha));
    return [...Object.values(before).filter((f) => !live.has(f.sha)).map((f) => [f.sha, null]),
      ...[...got.values()].filter((g) => g.text != null && live.has(g.sha)).map((g) => [g.sha, g.text]),
      [INDEX, JSON.stringify({ who, files })]];
  };

  // Answers under a name of their own, each beside the token that read it. One
  // read with a token this browser does not save is not kept: gh-auth.js would
  // delete it at the next load.
  const named = (gh, name) => 'answer:' + gh.repo + ' ' + name;
  async function remember(gh, entries) {
    const who = ownerOf(gh);
    if (!who || window.ghAuth && who !== window.ghAuth.resolve().trim().slice(-4)) return;
    try {
      const s = await store();
      localStorage.setItem(MARK, who);
      await s.putMany(entries.map(([name, value]) => [named(gh, name), JSON.stringify({ who, value })]));
    } catch (e) { unkept(e); }
  }
  async function recall(gh, names) {
    const out = new Map(), who = ownerOf(gh);
    try {
      if (localStorage.getItem(MARK) !== who) return out;
      const texts = await (await store()).getMany(names.map((n) => named(gh, n)));
      for (const n of names) { const a = parse(texts.get(named(gh, n))); if (a.who === who) out.set(n, a.value); }
    } catch (e) { unkept(e); }
    return out;
  }

  async function tree(gh, dir) {
    const at = Date.now();
    if (!window.LastWrite && window.gh?.load) await window.gh.load('kits/last-write.js').catch(() => {});
    let listed;
    try { listed = (await gh.req('git/trees/main:' + dir, window.GH.FRESH))?.tree || []; }
    catch (e) { if (e?.status !== 404) throw e; listed = null; }
    const entries = window.LastWrite?.tree(gh.repo, dir, listed) || listed;
    return { at, entries: listed || entries?.length ? entries : null };
  }
  const keepTree = (gh, dir, { at, entries }) => remember(gh, [['tree:' + dir, { at, entries: entries && entries.map(({ path, type, sha }) => ({ path, type, sha })) }]]);
  const lastTree = async (gh, dir) => (await recall(gh, ['tree:' + dir])).get('tree:' + dir) || null;
  const text = async (gh, sha, opts, size) => window.LastWrite?.text(sha) ?? (size > LARGE ? null : await gh.joinedText?.(sha)) ?? textOf(await gh._blobBytes(sha, opts), size);
  async function whole(gh, dirs, read, job) {
    if (job) return window.GH.job(job, window.__jobOf?.()?.job?.cause || '', () => whole(gh, dirs, read));
    const saves = () => dirs.map((d) => window.LastWrite?.count(gh.repo, d) || 0).join();
    for (let again = false; ; again = true) {
      const from = saves(), got = await read(again);
      if (saves() === from) return got;
    }
  }
  async function first(now, last, kept) {
    let over = false;
    const early = (async () => {
      try { const was = await last(); if (was && !over) kept(...was); } catch (e) { window.__note?.(e, { where: WHERE, why: 'The kept copy is not drawn' }); }
    })();
    try { const got = await now; over = true; return got; } catch (e) { await early; throw e; }
  }

  // A body shorter than GitHub says the file is was cut short on the way.
  const textOf = (bytes, size) => {
    if (size != null && bytes.length !== size) throw Object.assign(new Error('The answer was cut short'), { cut: true });
    return new TextDecoder().decode(bytes);
  };
  const broken = (e) => e?.cut || e?.name === 'SyntaxError';
  function feed(paths, draw, { job = 'Kept files' } = {}) {
    const shown = new Map();   // path -> { sha, at } of the copy the view drew
    let who = '', running = null;

    async function run(gh) {
      const mine = era, me = ownerOf(gh), asked = Date.now();
      if (me !== who) { shown.clear(); who = me; }
      const keyOf = (p) => gh.repo + '@' + gh.readRef(p) + ':' + p;
      const got = new Map(), failed = new Map(), changed = [];
      const attempt = async (ps, fn) => {
        try { await fn(); } catch (e) {
          // What a broken answer left in the page's memos would answer the next read.
          if (broken(e)) window.GH.memoClear?.();
          for (const p of ps) failed.set(p, e);
        }
      };
      const give = async (files, how) => {
        if (mine !== era) throw new Error('The token changed during the read');
        for (const p of files.keys()) drawn.add(gh.repo + ':' + p);
        await draw(files, how);
      };

      const first = !shown.size, index = first ? await indexOf(me) : {};
      const held = (p) => shown.get(p) || index[keyOf(p)];
      const kept = first ? (async () => {
        const have = paths.filter(held);
        let texts = new Map();
        try { if (have.length) texts = await (await store()).getMany(have.map((p) => held(p).sha)); } catch (e) { unkept(e); }
        const files = new Map(have.map((p) => [p, texts.get(held(p).sha)]).filter(([, t]) => t != null)), ats = [...files.keys()].map((p) => held(p).at);
        try {
          await give(files, { at: ats.length ? Math.min(...ats) : 0, kept: true });
          for (const p of files.keys()) shown.set(p, { sha: held(p).sha, at: held(p).at });
        } catch (e) { window.__note?.(e, { where: WHERE, why: 'The kept copy is not drawn' }); }
      })() : null;

      // With rows to keep on screen, a refused read is told beside them rather
      // than by the page's token prompt.
      const quiet = paths.some(held), how = { ...window.GH.FRESH, quiet };
      const drew = (p, sha, text) => {
        shown.set(p, { sha, at: asked }); changed.push(p);
        got.set(keyOf(p), { sha, at: asked, text });
      };
      // With nothing kept in its folder a file is read alone. A 404 there is a
      // file that does not exist or one this token cannot see: its folder says.
      const alone = (ref, dir, p) => attempt([p], async () => {
        const f = await window.GH.found(gh.bytes(p, how)), ours = window.LastWrite?.ours(gh.repo, p, f?.sha, ref), sha = (ours || f)?.sha;
        if (ours ? !sha : !f) return folder(ref, dir, [p]);
        const read = ours ? await text(gh, sha, { quiet }) : textOf(f.bytes, f.size);
        await kept;
        await give(new Map([[p, read]]), { at: asked, kept: false });
        drew(p, sha, read);
      });
      const folder = (ref, dir, ps) => attempt(ps, async () => {
        const tree = await gh.req('git/trees/' + encodeURIComponent(ref) + (dir && ':' + encodeURI(dir)), how);
        const entries = window.LastWrite?.tree(gh.repo, dir, tree?.tree, ref) || tree?.tree || [];
        const named = new Map(entries.filter((e) => e.type === 'blob').map((e) => [dir ? dir + '/' + e.path : e.path, e]));
        await kept;
        const moved = ps.filter((p) => !shown.has(p) || shown.get(p).sha !== (named.get(p)?.sha || null)), texts = new Map();
        for (const p of ps) if (!moved.includes(p)) {
          shown.get(p).at = asked;
          got.set(keyOf(p), { sha: shown.get(p).sha, at: asked });
        }
        await Promise.all(moved.map((p) => attempt([p], async () => {
          const e = named.get(p);
          texts.set(p, e ? await text(gh, e.sha, { quiet }, e.size) : null);
        })));
        const files = new Map(moved.filter((p) => texts.has(p)).map((p) => [p, texts.get(p)]));
        if (files.size) await attempt([...files.keys()], async () => {
          await give(files, { at: asked, kept: false });
          for (const [p, text] of files) drew(p, named.get(p)?.sha || null, text);
        });
      });

      const folders = new Map();
      for (const p of paths) {
        const ref = gh.readRef(p), dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '', k = ref + ':' + dir;
        (folders.get(k) || folders.set(k, { ref, dir, ps: [] }).get(k)).ps.push(p);
      }
      await Promise.all([...folders.values()].map(({ ref, dir, ps }) => ps.some(held) ? folder(ref, dir, ps) : Promise.all(ps.map((p) => alone(ref, dir, p)))));
      await kept;
      // The reader has what they came for, so no one waits on the store.
      if (mine === era && got.size) keep(me, got).catch(unkept);
      if (failed.size) {
        const names = [...failed.keys()], e = failed.get(names[0]);
        window.__note?.(e, { where: WHERE, why: (names.some((p) => shown.has(p)) ? 'Shown as last read: ' : 'Not read: ') + names.join(', ') });
        throw Object.assign(new Error(e?.message || String(e), { cause: e }), { status: e?.status, why: window.GH.why(e), failed: names });
      }
      return { at: asked, changed };
    }

    const dirs = [...new Set(paths.map((p) => p.slice(0, Math.max(0, p.lastIndexOf('/')))))];
    const settle = async (gh) => {
      const drew = new Set(), { at } = await whole(gh, dirs, async () => {
        const got = await run(gh);
        for (const p of got.changed) drew.add(p);
        return got;
      });
      return { at, changed: [...drew] };
    };
    return {
      get at() { return shown.size ? Math.min(...[...shown.values()].map((s) => s.at)) : 0; },
      read(gh, { cause = 'arrival' } = {}) {
        running ||= (async () => {
          try { return await window.GH.job(job, cause, () => settle(gh)); } finally { running = null; }
        })();
        return running;
      },
    };
  }

  window.KeptFiles = { DB, feed, remember, recall, tree, keepTree, lastTree, text, whole, first, shows: (repo, path) => drawn.has(repo + ':' + path) };
})();
