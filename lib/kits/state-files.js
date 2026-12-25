// kits/state-files.js: the registry's large crawl files, one parsed copy of each for the whole page (window.StateFiles).
//
// state/configs.json, state/activity.json and state/sessions.json are 2 to 3 MB
// each, and most views of the app draw from one or more. Here each is drawn from
// this device's last copy (kits/kept-files.js) and then as GitHub holds it, and
// every reader on the page shares the copy, the read and its answer.
//
//   const { doc, at } = await StateFiles.read(gh, 'state/configs.json', { draw, fresh, cause });
//
//   read    `gh` is a client on the registry at main. Resolves once the page's
//           copy is current: as it is, if GitHub named it current within RECENT
//           and has not failed to since, else as GitHub lists it now. `fresh` asks whatever its age. `doc` is
//           null where there is no such file. Rejects when any of that failed,
//           with `why`, the reason in words (GH.why), and the copy still held:
//           `doc`, null for none, and `at`, when that was last current, or 0.
//   draw    draw(doc, { at, kept }), for a reader that shows something while it
//           waits: called at once with the copy the page or the device holds,
//           `kept` true while GitHub has not named it current, and again if the
//           read brings another
//   watch   StateFiles.watch(gh, path, draw, say) -> stop. The same calls, from
//           whichever reader's read, for as long as a view is open and the token
//           stands. It asks for nothing itself. `say`, where given, is called as
//           each of those reads ends, with { at, why, status }: `why` it failed, ''
//           where it did not, and when what is on screen was last current.
//
// THE COPY IS SHARED, SO NOTHING WRITES TO IT. A reader that adds to a row or
// patches an entry makes its own. The document, `repos` and `rows` are frozen,
// which also has Alpine read their thousands of parts as they are, not each
// through a proxy.
//
// FOR DRAWING, NEVER FOR WRITING, as kept-files.js says. A crawl folds onto a
// fresh read of its own (app/index.html, saveFold), and its save is drawn by the
// next read here (kits/last-write.js).
(() => {
  const RECENT = 60000;
  const files = new Map();   // repository, token and path -> { path, doc, at, kept, feed, draws, says, end }, `doc` undefined until one is drawn
  // A copy goes with the token that read it, and so does every watch.
  window.addEventListener?.('web-tools:token-changed', () => files.clear());

  function file(gh, path) {
    const id = [gh.repo, String(gh.token || '').slice(-4), path].join(' ');
    return files.get(id) || files.set(id, { path, doc: undefined, at: 0, draws: new Set(), says: new Set() }).get(id);
  }
  // One view's fault is not another's, nor the copy's.
  const show = async (f, draw) => {
    try { await draw(f.doc, { at: Math.max(f.at, f.feed?.at || 0), kept: f.kept }); }
    catch (e) { window.__note?.(e, { where: 'kits/state-files.js', why: 'A view did not draw ' + f.path }); }
  };
  const frozen = (doc) => { for (const part of [doc?.repos, doc?.rows, doc]) if (part) Object.freeze(part); return doc; };

  function watch(gh, path, draw, say) {
    const f = file(gh, path);
    f.draws.add(draw);
    if (f.doc !== undefined) show(f, draw);
    if (say) { f.says.add(say); if (f.end) say(f.end); }
    return () => { f.draws.delete(draw); f.says.delete(say); };
  }
  const ended = (f, end) => { f.end = end; for (const say of [...f.says]) say(end); };

  async function read(gh, path, { draw, fresh = false, cause } = {}) {
    if (!window.KeptFiles) await window.gh.load('kits/kept-files.js');
    const f = file(gh, path), stop = draw && watch(gh, path, draw);
    f.feed ||= window.KeptFiles.feed([path], (got, { at, kept }) => {
      if (!got.size) return;
      const text = got.get(path);
      Object.assign(f, { doc: text == null ? null : frozen(JSON.parse(text)), at, kept });
      for (const d of [...f.draws]) show(f, d);
    }, { job: 'Read ' + path.split('/').pop() });
    try {
      if (fresh || f.doc === undefined || f.kept || f.end?.why || Date.now() - f.feed.at >= RECENT) {
        await f.feed.read(gh, { cause });
        f.kept = false;
        ended(f, { at: f.feed.at, why: '' });
      }
      return { doc: f.doc ?? null, at: f.feed.at };
    } catch (e) {
      ended(f, { at: f.doc === undefined ? 0 : f.feed.at, why: window.GH.why(e), status: e.status });
      throw Object.assign(e, { at: f.end.at, doc: f.doc ?? null });
    } finally { stop?.(); }
  }

  window.StateFiles = { read, watch };
})();
