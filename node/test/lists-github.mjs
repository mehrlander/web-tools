// A GitHub for the launcher's lists (kits/kept-files.js): files by path, a
// folder's tree and blobs, each read counted. `github(window, texts)` puts it
// in window.GH and gives { texts, reads, down, wait }: `texts` is what it holds
// now, `down` a status that refuses every read, `wait` a promise each read
// waits on, or `waits` one for each of some paths. A path outside lists/ is
// another tab's, and answers 404 uncounted.
// `later()` is such a promise and what settles it.
import { createHash } from 'node:crypto';

export const files = (lists) => Object.fromEntries(Object.entries(lists).map(([k, l]) => ['lists/' + k + '.json', JSON.stringify(l)]));
export const later = () => { let go; const wait = new Promise(r => { go = r; }); return { wait, go }; };

export function github(window, texts) {
  const g = { texts, reads: [], down: null, waits: {} };
  const sha = (t) => createHash('sha1').update(t).digest('hex'), enc = (t) => new TextEncoder().encode(t);
  const asked = async (what, answer) => {
    if (!/lists|blob/.test(what)) throw Object.assign(new Error('GitHub Error 404'), { status: 404 });
    g.reads.push(what);
    await (g.waits[what] || g.wait);
    if (g.down != null) throw Object.assign(new Error('GitHub Error ' + g.down), { status: g.down });
    return answer();
  };
  window.GH = class GH {
    static FRESH = { cache: 'no-store' };
    static ago = () => '2h ago';
    constructor(o) { Object.assign(this, o); }
    get headers() { return { Authorization: 'Bearer ' + this.token }; }
    readRef() { return this.ref; }
    bytes(path) { return asked(path, () => { const b = enc(g.texts[path]); return { bytes: b, size: b.length, sha: sha(g.texts[path]) }; }); }
    req(path) { return asked(path, () => ({ tree: Object.entries(g.texts).map(([p, t]) => ({ path: p.slice(6), type: 'blob', sha: sha(t), size: enc(t).length })) })); }
    _blobBytes(s) { return asked('blob', () => enc(Object.values(g.texts).find(t => sha(t) === s))); }
  };
  return g;
}
