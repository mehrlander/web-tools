// What a dropped link refers to, drawn for a reader: the thing, not the link.
//
// The FAB's reception card (lib/kits/fab-drop.js, receiveDrop) used to
// name the link's kind ("Web Tools app link") and print its address. The
// owner, 2026-12-15: "We care about the thing referenced not about the
// reference". This kit turns a link and LinkRoute.describe's reading of it
// into a REFERENT, the card's subject (inquiries/drop-reception-ty6mwn.md in
// web-tools-private):
//
//   { noun     what the thing is, in a word or two ('Walkthrough', 'Pull
//              request', 'Context view', 'Web page')
//     icon     a Phosphor class for it; `img`, when set, a picture in its place
//              (an outside site's own favicon)
//     title    its own name: a walkthrough's intro, a pull request's title, a
//              file's name, a view's label, a page's host
//     sub      one line under the title: where it lives, how big it is
//     note     a line of its own words, quoted: a walkthrough's first step, a
//              view's gloss, an inquiry's goal
//     preview  the head of a file's text, or ''
//     state    { label, tone } for a thing with a state (Open, Merged, Draft,
//              closed) or null; tone is a daisyUI colour name
//     chips    [{ icon, label }]: the view it opens, its tab or item, its PR
//     tone     the daisyUI colour the card's glyph takes for this kind }
//
// sketch(uri, reading, env) draws what the address alone says, at once and
// with no fetch. resolve(uri, reading, env) reads what one or two requests
// add and returns the whole referent, or the sketch where nothing could be
// read. `env` is the caller's, since only the caller holds a token and caches:
//
//   gh(repo, ref)   a GH client for that repository, or null
//   look(id)        a stored walkthrough's record (lib/kits/look.js, record)
//   routes()        docs/app-routes.csv's rows (key, address, label, what)
//   viewIcon(key)   the app's icon for a ?view= key, or ''
//   hub             the repository the app's own pages live in
//   registry        the repository that holds inquiries and user calls
//
// Every env member is optional; a missing one leaves that part to the sketch.
// Pure apart from env: it reads no location and opens nothing.
//
// Attaches to window.LinkReferent, loaded via gh.load('kits/link-referent.js').
(() => {
  const HUB = 'mehrlander/web-tools';
  const REGISTRY = 'mehrlander/web-tools-private';
  const urlOf = (s) => { try { return new URL(String(s)); } catch (e) { return null; } };
  const hashOf = (u) => new URLSearchParams(u ? u.hash.replace(/^#/, '') : '');
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
  // The first sentence or clause of a gloss: the part before the first
  // sentence end or colon.
  const lead = (s, n = 160) => clip(String(s || '').split(/(?<=[a-z0-9)])[.:](\s|$)/i)[0], n);

  // The app address a reading opens, as a URL, or null.
  function appUrl(reading, uri) {
    const href = reading?.opens && /^[/h]/.test(reading.opens) ? reading.opens.replace(/ \(in the build it names\)$/, '') : '';
    return urlOf(href ? new URL(href, 'https://x.invalid').href : '') || urlOf(uri);
  }
  // The ?view= key an app address opens: kits/link-route.js's, which made the
  // reading, so an old key names the view the app opens for it.
  function viewKey(u) {
    const v = u?.searchParams.get('view') || '';
    return window.LinkRoute.viewKey(v);
  }
  // The view's name for a reader, from the reading's `where` ("Context view,
  // …") or the key.
  function viewName(reading, key, row) {
    if (row?.label) return row.label + ' view';
    const w = String(reading?.where || '').split(',')[0];
    return w || (key ? key.replace(/^./, c => c.toUpperCase()) + ' view' : '');
  }
  // What an app address selects inside its view: a tab and an item, as chips.
  function selection(u) {
    if (!u) return [];
    const q = u.searchParams, out = [];
    const tab = q.get('tab');
    if (tab) out.push({ icon: 'ph-tabs', label: tab.replace(/^./, c => c.toUpperCase()) });
    const item = q.get('item') || q.get('doc') || q.get('path') || q.get('program') || q.get('session') || '';
    if (item) out.push({ icon: q.get('doc') || q.get('path') ? 'ph-file-text' : 'ph-crosshair', label: clip(item.split('/').pop() || item, 48) });
    return out;
  }
  const NOUNS = {
    'app address': 'Web Tools view', page: 'Web Tools page', 'repository file': 'File', repository: 'Repository',
    branch: 'Branch', 'pull request': 'Pull request', session: 'Claude Code session', other: 'Link',
  };
  const ICONS = {
    'app address': 'ph-app-window', page: 'ph-browser', 'repository file': 'ph-file-text', repository: 'ph-package',
    branch: 'ph-git-branch', 'pull request': 'ph-git-pull-request', session: 'ph-chat-circle-text', other: 'ph-link-simple',
  };
  const TONES = { 'app address': 'info', page: 'info', 'repository file': 'accent', repository: 'accent', branch: 'success',
    'pull request': 'success', session: 'secondary', other: 'neutral' };
  const lookIdOf = (u) => { const id = hashOf(u).get('look') || ''; return /^\d{6}-[a-z0-9]{6}$/.test(id) ? id : ''; };
  // An inquiry or user call an app address selects.
  function recordOf(u) {
    const k = viewKey(u), item = u?.searchParams.get('item') || '';
    if (k === 'inquiries' && item) return { kind: 'inquiry', id: item.replace(/\.md$/, '').split('/').pop() };
    if ((k === 'calls' || k === 'props' || k === 'docs') && /^[0-9a-f]{8}-[\w-]+$/.test(item)) return { kind: 'call', id: item };
    const p = /\/pages\/user-call\.html$/.test(u?.pathname || '') ? hashOf(u).get('src') || '' : '';
    const m = p.match(/user-calls\/(?:closed\/)?([\w-]+)\.json$/);
    return m ? { kind: 'call', id: m[1] } : null;
  }

  // WHAT THE ADDRESS ALONE SAYS. Never empty: an unknown thing is its host.
  function sketch(uri, reading, env = {}) {
    const r = reading || { kind: 'other' }, k = r.kind || 'other';
    const raw = urlOf(uri), u = (k === 'app address' || k === 'page') ? appUrl(r, uri) : raw;
    const out = { noun: NOUNS[k] || 'Link', icon: ICONS[k] || 'ph-link-simple', img: '', title: '', sub: '', note: '', preview: '', state: null, chips: [], tone: TONES[k] || 'neutral' };
    if (k === 'app address' || k === 'page') {
      const key = viewKey(u), look = lookIdOf(raw) || lookIdOf(u), rec = recordOf(raw) || recordOf(u);
      const name = viewName(r, key);
      const vchip = name ? [{ icon: (key && env.viewIcon?.(key)) || 'ph-app-window', label: name }] : [];
      if (look) return { ...out, noun: 'Walkthrough', icon: 'ph-footprints', tone: 'primary', title: 'Walkthrough ' + look, sub: name ? 'Opens ' + name : '', chips: vchip };
      if (rec?.kind === 'inquiry') return { ...out, noun: 'Inquiry', icon: 'ph-seal-question', tone: 'warning', title: rec.id, chips: vchip };
      if (rec?.kind === 'call') return { ...out, noun: 'User call', icon: 'ph-tray', tone: 'warning', title: rec.id.replace(/^[0-9a-f]{8}-/, '').replace(/-/g, ' '), chips: vchip };
      if (k === 'page' || !key) {
        const page = r.path ? r.path.split('/').pop() : '';
        return { ...out, title: String(r.where || '').split(',')[0] || page || 'Web Tools', sub: r.path ? (r.repo ? r.repo + ' · ' : '') + r.path : '', chips: selection(u) };
      }
      return { ...out, noun: 'View', icon: (env.viewIcon?.(key)) || 'ph-app-window', title: name, sub: String(r.where || '').split(', ').slice(1).join(', '), chips: selection(u) };
    }
    if (k === 'pull request') return { ...out, title: (r.repo ? r.repo.split('/').pop() : '') + '#' + r.pr, sub: r.repo };
    if (k === 'repository file') {
      const parts = String(r.path || '').split('/');
      return { ...out, icon: fileIcon(r.path), title: parts.pop() || r.path, sub: [r.repo, parts.join('/') || '', r.ref && r.ref !== 'main' ? '@' + r.ref : ''].filter(Boolean).join(' · ') };
    }
    if (k === 'repository') return { ...out, title: r.repo, sub: [r.ref, r.path].filter(Boolean).join(' · ') };
    if (k === 'branch') return { ...out, title: r.ref, sub: r.repo };
    if (k === 'session') {
      const id = String(uri).match(/session_[A-Za-z0-9]+|\b[0-9a-f]{8}\b/)?.[0] || '';
      return { ...out, title: id || 'Session', sub: /^session_/.test(id) ? 'claude.ai' : 'session record' };
    }
    if (raw && /^https?:$/.test(raw.protocol)) {
      let path = raw.pathname;
      try { path = decodeURIComponent(path); } catch (e) { /* a bare percent sign: the path as written */ }
      path = path.replace(/\/$/, '');
      return { ...out, noun: 'Web page', icon: 'ph-globe', img: raw.origin + '/favicon.ico', title: raw.host.replace(/^www\./, ''), sub: clip(path, 80) };
    }
    return { ...out, noun: 'Text', icon: 'ph-text-aa', title: clip(uri, 80) };
  }
  function fileIcon(path) {
    const ext = String(path || '').split('.').pop().toLowerCase();
    return { md: 'ph-file-text', html: 'ph-file-html', js: 'ph-file-js', mjs: 'ph-file-js', css: 'ph-file-css', py: 'ph-file-py',
      json: 'ph-brackets-curly', csv: 'ph-table', png: 'ph-file-image', jpg: 'ph-file-image', svg: 'ph-file-svg', pdf: 'ph-file-pdf' }[ext] || 'ph-file';
  }

  // ── Shapers: one source each, pure, so a test can hold them ─────────────
  // A stored walkthrough (web-tools-private looks/<yyyy>/<mm>/<id>.json).
  function fromLook(rec, base = {}) {
    const steps = Array.isArray(rec?.steps) ? rec.steps : [];
    const first = steps.find(s => s && s.say)?.say || '';
    const pr = rec?.pr ? (String(rec.repo || HUB).split('/').pop() + '#' + rec.pr) : '';
    return { ...base, noun: 'Walkthrough', icon: 'ph-footprints',
      title: clip(rec?.intro || rec?.title || base.title, 140),
      sub: [window.plural(steps.length, 'step'), base.sub].filter(Boolean).join(' · '),
      note: clip(first, 220),
      chips: [...(base.chips || []), ...(pr ? [{ icon: 'ph-git-pull-request', label: pr }] : [])] };
  }
  // A pull request, as the REST API returns it.
  function fromPull(p, base = {}) {
    const merged = !!p?.merged_at, draft = !!p?.draft, open = p?.state === 'open';
    const state = merged ? { label: 'Merged', tone: 'secondary' } : open ? (draft ? { label: 'Draft', tone: 'neutral' } : { label: 'Open', tone: 'success' }) : { label: 'Closed', tone: 'error' };
    const repo = p?.base?.repo?.full_name || '';
    return { ...base, icon: merged ? 'ph-git-merge' : 'ph-git-pull-request', tone: state.tone, title: clip(p?.title || base.title, 140),
      sub: [repo.split('/').pop() + '#' + p?.number, p?.user?.login, p?.head?.ref].filter(Boolean).join(' · '), state,
      note: clip(String(p?.body || '').replace(/\[\/\/\]: # \([^)]*\)/g, '').replace(/^#+ .*$/gm, '').replace(/[*_`>]/g, ''), 200) };
  }
  // A file's head: its first lines that say something, for a text file.
  function fromFile(path, text, base = {}) {
    const lines = String(text || '').replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').split('\n');
    const head = lines.filter(l => l.trim()).slice(0, 6).map(l => l.length > 120 ? l.slice(0, 119) + '…' : l).join('\n');
    const n = String(text || '').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').length;
    return { ...base, preview: head, sub: [base.sub, window.plural(n, 'line')].filter(Boolean).join(' · ') };
  }
  // A view's row from docs/app-routes.csv.
  function fromView(row, base = {}) {
    if (!row) return base;
    return { ...base, title: base.noun === 'View' ? row.label + ' view' : base.title, note: base.note || lead(row.what) };
  }
  // An inquiry record's front matter and goal line.
  function fromInquiry(text, base = {}) {
    const t = String(text || '').replace(/\r\n/g, '\n');
    const fm = Object.fromEntries((t.match(/^---\n([\s\S]*?)\n---\n/)?.[1] || '').split('\n').filter(l => l.includes(':'))
      .map(l => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
    const goal = t.match(/^Goal:\s*(.+)$/m)?.[1] || '';
    const status = fm.status || '';
    return { ...base, title: clip(fm.title || base.title, 140), sub: [fm.program ? fm.program + ' program' : '', fm.opened ? 'opened ' + fm.opened : ''].filter(Boolean).join(' · '),
      note: clip(goal, 220), state: status ? { label: status.replace(/^./, c => c.toUpperCase()), tone: status === 'open' ? 'info' : 'neutral' } : base.state };
  }
  // A user call's JSON record.
  function fromCall(c, base = {}) {
    if (!c) return base;
    const closed = c.status === 'closed';
    return { ...base, title: clip(c.question || c.name || base.title, 160), sub: [c.kind, c.created ? String(c.created).slice(0, 10) : ''].filter(Boolean).join(' · '),
      note: clip(c.recommend ? 'Recommended: ' + c.recommend : c.brief, 200), state: { label: closed ? 'Closed' : 'Open', tone: closed ? 'neutral' : 'warning' } };
  }
  // A repository, as the REST API returns it.
  function fromRepo(j, base = {}) {
    if (!j) return base;
    return { ...base, title: j.full_name || base.title, note: clip(j.description, 200), state: j.private ? { label: 'Private', tone: 'neutral' } : null };
  }

  // WHAT ONE OR TWO READS ADD. Each kind reads at most two files or calls;
  // a failed read keeps the sketch, since the card must still say something,
  // marked 'Not read'.
  const resolve = (uri, reading, env = {}) => {
    const run = () => read(uri, reading, env);
    return window.GH.job('dropped link', 'drop', run);
  };
  async function read(uri, reading, env) {
    const r = reading || { kind: 'other' }, k = r.kind || 'other';
    const base = sketch(uri, r, env), raw = urlOf(uri);
    const hub = env.hub || HUB, registry = env.registry || REGISTRY;
    const missed = (e, why) => { window.__note?.(e, { where: 'kits/link-referent.js', why }); };
    const safe = async (fn) => {
      try { return await fn(); }
      catch (e) { missed(e, 'the card shows only what the address says'); return { ...base, state: { label: 'Not read', tone: 'warning' } }; }
    };
    if (k === 'app address' || k === 'page') {
      const u = appUrl(r, uri), key = viewKey(u), look = lookIdOf(raw) || lookIdOf(u), rec = recordOf(raw) || recordOf(u);
      const rows = await Promise.resolve().then(() => env.routes?.()).catch(e => missed(e, 'the view is named by its key')) || [];
      const row = key ? rows.find(x => x.key === key) : null;
      if (row && base.chips[0] && base.noun !== 'View') base.chips[0] = { ...base.chips[0], label: row.label + ' view' };
      if (look && env.look) return safe(async () => fromLook(await env.look(look), base));
      if (rec?.kind === 'inquiry') {
        const gh = env.gh?.(registry, 'main');
        return gh ? safe(async () => fromInquiry((await gh.get('inquiries/' + rec.id + '.md')).text, base)) : base;
      }
      if (rec?.kind === 'call') {
        const gh = env.gh?.(registry, 'main');
        const json = async (p) => JSON.parse((await gh.get(p)).text);
        const closed = (e) => { if (e?.status !== 404) throw e; return json('user-calls/closed/' + rec.id + '.json'); };
        return gh ? safe(async () => fromCall(await json('user-calls/' + rec.id + '.json').catch(closed), base)) : base;
      }
      return fromView(row, base);
    }
    if (k === 'pull request' && r.repo && r.pr) {
      const gh = env.gh?.(r.repo);
      return gh ? safe(async () => fromPull(await gh.req('pulls/' + r.pr), base)) : base;
    }
    if (k === 'repository file' && r.repo && r.path && !/\.(png|jpe?g|gif|webp|pdf|zip|ico|woff2?)$/i.test(r.path)) {
      const gh = env.gh?.(r.repo, r.ref || undefined);
      return gh ? safe(async () => fromFile(r.path, (await gh.get(r.path)).text, base)) : base;
    }
    if (k === 'repository' && r.repo && !r.path) {
      const gh = env.gh?.(r.repo);
      return gh ? safe(async () => fromRepo(await gh.req('/repos/' + r.repo), base)) : base;
    }
    return base;
  }

  window.LinkReferent = { sketch, resolve, fromLook, fromPull, fromFile, fromView, fromInquiry, fromCall, fromRepo, viewKey, lookIdOf, recordOf };
})();
