// repo-mark.js: a repository's mark, resolved from its manifest and drawn
// one way wherever a repository is named.
//
// A MARK IS, IN ORDER: the SVG the repository's manifest names as `mark`; else
// the hub's drawn mark for it, the file named for the repository in the hub's
// docs/favicons/repos/ (the hub itself wears lib/favicon.svg), for a repository
// of the hub's owner; else the manifest's `icon` glyph. A file is drawn once
// read; while the read is out the slot holds its width blank, and a file that
// cannot be read draws the glyph. The drawn set is the estate's own marks
// (docs/favicons/README.md, Repository marks), so it is the default rather than
// an option a manifest has to take up.
//
// THE SHAPE, four optional keys of a repository's .web-tools.json:
//
//   icon    a Phosphor class ("ph-lightning"). The glyph, and the fallback for
//           everything below. It never holds a path: a dozen consumers outside
//           this kit draw it as a class (the swipe deck's header, the landing
//           masthead, the repo menus), and a path there draws nothing.
//   mark    a drawn SVG in place of the hub's: a repo-root-relative path, or
//           owner/repo[@ref]:path for a file kept elsewhere.
//   tone    a key of TONES below. It colours the glyph, and an SVG drawn in one
//           ink (one that fills with currentColor). An SVG with fills of its
//           own keeps them.
//   weight  a key of WEIGHTS below, for the glyph. Duotone when a tone is set
//           and regular otherwise, so a manifest declaring only `icon` draws
//           what it drew before this file existed.
//
// ONE WEIGHT CLASS PER GLYPH. Phosphor's web package loads all six weight
// stylesheets, and `.ph` and `.ph-duotone` each set the font family and each
// glyph's content with the same specificity, so `ph ph-duotone ph-x` is
// settled by which stylesheet the package's script injected last. It happens
// to come out duotone; that is load order, not a rule. html() writes exactly
// one of the classes below and never `ph` beside another.
//
// THE PALETTE IS A FIXED MAP of whole class names. The pages run Tailwind's
// browser build, which compiles a class when it appears in the DOM, so a class
// arriving from JSON would paint; a baked page (the bake-page skill) compiles
// only the classes its source spells out, and would drop it. Naming every class
// here keeps both working. Shade 500 for yellow, amber and lime, which turn
// mustard and olive at 600 on the winter theme's white; 600 for every other hue,
// where 500 reads faint at 16px. Compared by eye at 3x on the scope pill's
// background, 2026-10-28.
//
// DRAWN, NOT INLINED. A one-ink SVG is painted as a CSS mask in the text
// colour, which is how the app already draws the hub's marks; one with fills of
// its own is an <img> of a data URL, which is how it draws a project's. Neither
// runs a script the file might carry, and neither puts the file's ids in the
// page, where two marks that both name a mask `clear` (chat-histories and
// wa-bills do) would resolve to whichever came first. The file is still parsed
// once, to refuse anything that is not an SVG and to tell the two kinds apart.
//
// THE SLOT IS 1em SQUARE, like a Phosphor glyph, so a caller's text-base or
// text-lg sizes a mark and a glyph alike, and the drawing fills it. A drawn
// mark fills its viewBox nearly edge to edge where a glyph keeps a margin, so
// beside glyphs it reads a little larger; it is not shrunk to match, because
// the Drawn marks rules (docs/favicons/README.md) set every gap at 2.5 of 29
// units, about 1.4 CSS px at 16, and at 80% that gap falls to 1.1.
//
//   RepoMark.spec(cfg, repo)   -> mark spec, from manifest fields; no reads
//   RepoMark.load(spec)        -> Promise of the spec with its SVG read
//   RepoMark.svg(file)         -> { src, ink } of one SVG file, for a render to ask:
//                                 undefined while its read is out, null where
//                                 there is no drawing
//   RepoMark.of(repo)          -> Promise of a loaded spec from the repository's
//                                 own manifest, or null where it declares no
//                                 glyph and no file draws
//   RepoMark.manifest(repo)    -> Promise of the parsed .web-tools.json, or null;
//                                 one read, shared with of()
//   RepoMark.html(spec, o?)    -> markup
//   RepoMark.TONES, .WEIGHTS, .NEUTRAL
//
// html() takes three classes, and writes at most one colour, since two colour
// utilities on one element are settled by stylesheet order. `o.cls` sizes the
// mark and carries no colour. `o.color` is the caller's resting colour, which a
// tone replaces. `o.tint` is for a caller whose colour is information, such as
// the Sessions table's pull-request state: it replaces the tone, and an SVG
// with colours of its own is drawn in one ink so the state still reads.
// `o.pending: 'glyph'` draws the glyph rather than a blank while a file is out,
// for markup nothing redraws when the read lands (a Tabulator cell).
//
// Attaches to window.RepoMark.
(() => {
  const TONES = {
    red: 'text-red-600', orange: 'text-orange-600', amber: 'text-amber-500',
    yellow: 'text-yellow-500', lime: 'text-lime-500', green: 'text-green-600',
    emerald: 'text-emerald-600', teal: 'text-teal-600', cyan: 'text-cyan-600',
    sky: 'text-sky-600', blue: 'text-blue-600', indigo: 'text-indigo-600',
    violet: 'text-violet-600', purple: 'text-purple-600', fuchsia: 'text-fuchsia-600',
    pink: 'text-pink-600', rose: 'text-rose-600', slate: 'text-slate-600',
  };
  const WEIGHTS = { regular: 'ph', bold: 'ph-bold', fill: 'ph-fill', duotone: 'ph-duotone' };
  const NEUTRAL = 'ph-bookmark-simple';
  // The hub keeps the drawn marks; a host that names another (the app shell's
  // DEFAULT_REPO) is read at call time.
  const hub = () => window.__app?.DEFAULT_REPO || 'mehrlander/web-tools';
  const GLYPH_RE = /^ph-[a-z0-9-]+$/;
  // Larger than any drawn mark by two orders: the hub's run 0.6 to 3 KB, and
  // the sessions program's, the largest, is 4.6 KB.
  const MAX_BYTES = 64 * 1024;

  // owner/repo[@ref]:path, read by the estate's one parser of that grammar
  // (kits/repo-address.js, which boots before this), or a path in `repo`
  // itself. Only an .svg is a mark.
  function markRef(v, repo) {
    if (typeof v !== 'string' || !/\.svg$/i.test(v.trim())) return null;
    const s = v.trim();
    const a = window.RepoAddress?.parse(s);
    if (a) return { repo: a.repo, ref: a.ref, path: a.path.replace(/^\/+/, '') };
    return repo ? { repo, ref: '', path: s.replace(/^\/+/, '') } : null;
  }

  // The hub's drawn mark for `repo`, as a file reference, or null for a
  // repository of another owner, which shares no names with these files. No
  // ref is named, so the hub is read at the page's selection: a preview of a
  // branch that moves or adds a mark shows it.
  function drawnRef(repo) {
    const [owner, name] = String(repo || '').split('/');
    const h = hub();
    if (!name || owner !== h.split('/')[0]) return null;
    return { repo: h, ref: '', path: repo === h ? 'lib/favicon.svg' : 'docs/favicons/repos/' + name + '.svg', drawn: true };
  }

  // `declared` is what the manifest itself names (a glyph or a mark), which is
  // how a caller tells a repository it should draw from one it should count.
  function spec(cfg, repo = '') {
    const c = cfg && typeof cfg === 'object' ? cfg : {};
    const glyph = typeof c.icon === 'string' && GLYPH_RE.test(c.icon.trim()) ? c.icon.trim() : '';
    const tone = typeof c.tone === 'string' && TONES[c.tone] ? c.tone : '';
    const weight = typeof c.weight === 'string' && WEIGHTS[c.weight] ? c.weight : (tone ? 'duotone' : 'regular');
    const own = markRef(c.mark, repo);
    return { repo, glyph: glyph || NEUTRAL, declared: !!(glyph || own), weight, tone, mark: own || drawnRef(repo) };
  }

  // A file's text, read once per repository, ref and path for the page's life,
  // through `make`; null where there is no such file. One that could not be
  // read is null too, noted as `why`, and asked for again after RETRY_MS: a list
  // asks once a row. The read is a job of its own, `job`, since one that two wait
  // for belongs to neither's.
  let missed = 0;
  const failed = new Map();   // `why` -> when it failed
  async function once(map, key, { repo, ref, path }, make, why, job) {
    if (!window.GH) return null;
    if (Date.now() - failed.get(why) < RETRY_MS) { missed++; return null; }
    try {
      return await window.GH.once(map, key, () => window.GH.job(job, 'arrival', async () => {
        // No ref named means the page's selection decides (refs=, ?use= for
        // the hub), and main where it names none, so a preview link can pin
        // the branch that changes a mark.
        // Quiet: a mark refused for want of a token is not worth the page (gh-auth.js).
        const text = await new window.GH({ token: window.TOKEN || '', repo, ...(ref ? { ref } : {}) }).textAt(path, { quiet: true });
        return text == null ? null : make(text);
      }));
    } catch (e) { missed++; failed.set(why, Date.now()); window.__note?.(e, { where: 'kits/repo-mark.js', why }); return null; }
  }
  // { src, ink } for a drawable SVG, and null for anything else.
  const FILES = new Map();
  const readSvg = (ref) => once(FILES, ref.repo + '@' + ref.ref + ':' + ref.path, ref, drawable, ref.repo + ':' + ref.path + ' is not drawn', 'Icons and marks');
  // An SVG document whose root is <svg>, or nothing. `ink` is a file that
  // paints with currentColor, which the page then colours.
  function drawable(text) {
    const t = String(text || '');
    if (!t || t.length > MAX_BYTES || typeof window.DOMParser !== 'function') return null;
    const doc = new window.DOMParser().parseFromString(t, 'image/svg+xml');
    const root = doc.documentElement;
    if (!root || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return null;
    return { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(t), ink: /currentColor/i.test(t) };
  }

  // One reactive map for the page, so what was drawn without a file draws again when it
  // is in. Read outside the render that asked, and asked for once.
  let drawings;
  const wanted = new Set();
  function svg({ repo, ref = '', path }) {
    drawings ||= window.Alpine?.reactive?.({}) || {};
    const key = repo + '@' + ref + ':' + path;
    if (!wanted.has(key)) {
      wanted.add(key);
      queueMicrotask(() => readSvg({ repo, ref, path }).then((s) => { drawings[key] = s; }));
    }
    return drawings[key];
  }

  async function load(s) {
    if (!s || !s.mark) return s;
    return { ...s, svg: await readSvg(s.mark) };
  }

  // The repository's own manifest, once per repository. A manifest that
  // cannot be read (a private repository, a reader without access) still gets
  // the hub's drawn mark, which is public. null when nothing draws: no glyph
  // declared and no file read, so the caller counts it rather than drawing a
  // neutral glyph for it.
  // Where a read failed, the mark drawn without it stands for a minute: long
  // enough that a redraw does not ask again, and then the next one does.
  const MARKS = new Map(), CONFIGS = new Map(), RETRY_MS = 60000;
  const manifest = (repo) => once(CONFIGS, repo, { repo, path: '.web-tools.json' }, JSON.parse, repo + ' is drawn without its manifest', 'Read a repository manifest');
  function of(repo) {
    const hit = MARKS.get(repo);
    if (hit && Date.now() < hit.until) return hit.p;
    const own = { until: Infinity }, before = missed;
    MARKS.set(repo, own);
    return own.p = (async () => {
      const l = await load(spec(await manifest(repo), repo));
      if (missed > before) own.until = Date.now() + RETRY_MS;
      return l.declared || l.svg ? l : null;
    })();
  }

  function html(s, o = {}) {
    // window.esc (lib/vanilla-bundle.js), read at call time: the boot list
    // loads it first, so it is there by the time anything draws.
    const esc = window.esc;
    const sp = s || spec(null);
    const cls = o.cls || 'text-base';
    const ink = o.tint || TONES[sp.tone] || o.color || '';
    // A mark whose read is out: hold the width, draw nothing yet.
    if (sp.mark && sp.svg === undefined && o.pending !== 'glyph') {
      return `<span class="inline-block size-[1em] shrink-0 ${esc(cls)}" aria-hidden="true"></span>`;
    }
    // The file rides a custom property, the one value no utility class can
    // carry, as the shell's markStyle and the Map's marks do.
    if (sp.svg && (sp.svg.ink || o.tint)) {
      return `<span class="inline-block size-[1em] shrink-0 bg-current [mask:var(--mark)_center/contain_no-repeat] ${esc(cls + ' ' + ink)}"`
        + ` style="--mark:url(&quot;${esc(sp.svg.src)}&quot;)" aria-hidden="true"></span>`;
    }
    if (sp.svg) {
      return `<img src="${esc(sp.svg.src)}" alt="" class="inline-block size-[1em] shrink-0 ${esc(cls)}" aria-hidden="true">`;
    }
    return `<i class="${WEIGHTS[sp.weight]} ${esc(sp.glyph)} shrink-0 leading-none ${esc(cls + ' ' + ink)}" aria-hidden="true"></i>`;
  }

  // ── The mark as a view of the estate draws it ─────────────────────────────
  // Methods for such a view's component, spread into it: the Activity tabs and
  // the Lists view. repoMarkHtml(repo, o) is the whole mark, `o` as html takes
  // it, so rows, cards and tables cannot draw one repository two ways. The
  // component brings repoEntry(repo), its manifest's fields, repoShort(repo) and
  // registry().
  //
  // A REPO THAT DECLARES NO MARK OF ITS OWN is drawn from its parent where it
  // has one: the parent's mark, smaller, inside a dashed ring (the owner's pick
  // on 2026-11-17, from eleven mocked treatments). Without a parent it is its
  // first letter in the same ring. Either replaces the neutral glyph, which drew
  // every such repo alike.
  //
  // Files asked for and the parents found are kept here, off the component's
  // reactive state: a lookup during a render then records nothing and writes
  // nothing the render reads.
  function estateMarks() {
    const asked = new Set();
    let parents = null;   // { confs, map }: a parent per repository name, for one set of configs
    return {
      markSvgs: {},
      repoMarkHtml(repo, o = {}) {
        const e = this.repoEntry(repo);
        if (e?.icon || e?.mark || !repo) return html(this.markFor(repo), o);
        const parent = this.satelliteParentOf(repo);
        const inner = parent ? html(this.markFor(parent), { ...o, cls: 'text-[0.6em]' })
          // The letter is drawn by CSS from an attribute, so the mark adds no
          // text to what it sits in: a row's text, a table cell's filter.
          : '<span class="text-[0.55em] font-semibold leading-none after:content-[attr(data-l)]" data-l="' + window.esc(this.repoShort(repo).charAt(0).toUpperCase()) + '"></span>';
        return '<span class="relative inline-grid place-items-center size-[1em] shrink-0 ' + window.esc((o.cls || 'text-base') + ' ' + (o.tint || '')) + '" aria-hidden="true">'
          + '<span class="absolute inset-0 rounded-full border-[1.5px] border-dashed border-current opacity-70"></span>' + inner + '</span>';
      },
      // The estate member a repo belongs to, as the shell's satellite claims
      // say (a listing in the parent's `satellites`, else the name rule), and
      // failing those the name rule applied to a name the claims never see,
      // such as a folder a session ran in (budget-drs-acfr.partial).
      satelliteParentOf(repo) {
        const S = window.__app, confs = S?.estateConfigs;
        if (!parents || parents.confs !== confs) parents = { confs, map: new Map() };
        if (parents.map.has(repo)) return parents.map.get(repo);
        const full = repo.includes('/') ? repo : (this.registry() || '').split('/')[0] + '/' + repo, name = this.repoShort(repo);
        const parent = S?.satelliteParent?.(full)?.host
          || Object.keys(confs || {}).filter(n => confs[n]?.estate === true && name.startsWith(this.repoShort(n) + '-'))
            .sort((a, b) => b.length - a.length)[0] || '';
        parents.map.set(repo, parent);
        return parent;
      },
      // The spec from the entry as it stands, with its file's read result once
      // there is one, so a config that changes a glyph or a tone shows on the
      // next render. The read is asked outside the render that wanted it.
      markFor(repo) {
        const e = this.repoEntry(repo), s = spec(e, e?.repo || repo);
        if (!s.mark) return s;
        const key = s.mark.repo + '@' + s.mark.ref + ':' + s.mark.path;
        if (!asked.has(key)) {
          asked.add(key);
          queueMicrotask(() => load(s).then((l) => { this.markSvgs = { ...this.markSvgs, [key]: l.svg }; }));
        }
        return key in this.markSvgs ? { ...s, svg: this.markSvgs[key] } : s;
      },
    };
  }

  window.RepoMark = { spec, load, svg, of, manifest, html, estateMarks, drawable, markRef, TONES, WEIGHTS, NEUTRAL };
})();
