// kits/stage-link.js: the Stage's link, read and minted (window.StageLink).
//
// Grammar, both directions (StageLink.parseLink / StageLink.mint):
//
//   #stage=owner/repo[@ref]:path1,path2;owner2/repo2:path3
//     [&gz=<b64url>][&prompts=<b64url>][&mode=diff]
//     [&cmp=<item spec>][&view=unified|split|patch][&dest=<spec>]
//
// Groups are ';'-separated, paths ','-separated, @ref optional (absent means
// the source repo's default branch). Paths are URL-encoded per component with
// '/' left readable. A stage of only local text leads with '#gz=' instead,
// since an empty '#stage=' counts as a miss in read().
//
// A link is one object with four parts: REFS (the stage spec above), CONTENT
// (&gz=, the local text items gzipped in), COMMENTARY (&prompts=, a
// base64url'd JSON list of {label, ask} review asks), and the READING (&mode=,
// the intent that this stage opens as a diff run without a click; &cmp=, which
// staged item the comparison is against; &view=, which of the three ways it is
// drawn). Refs are pointers, so their content stays behind the token;
// everything else is authored or carried, so it rides the link itself. mint()
// serializes the refs, the commentary and the reading, mintWithLocals() folds
// the content in first; parseLink() returns { items, prompts, mode, cmp, view, dest, gz }, and
// the bare parse() keeps returning just the items for callers (the shell seed)
// that only want refs. `dest` is READ and never minted here: a host mints it
// (the branch page's add-file plus) to open the stage already aimed. This is
// the seed of a richer "surface" schema: the same {refs, commentary, mode}
// shape a manifest's stage block or a future surface file would carry.

// The three readings of a comparison, named once. Both the link grammar and
// the reader's own picker key on this list, so a fourth view cannot arrive in
// one and be silently unroutable in the other.
const STAGE_VIEWS = ['unified', 'split', 'patch'];

// What an opening link puts in front of the reader, named once for the same
// reason. `diff` opens the reader on its comparison; `read` opens it on the
// first staged file, which is a handoff of something to read or copy rather
// than of something to review. No mode leaves the reader closed on Out.
const STAGE_MODES = ['diff', 'read'];

window.StageLink = (() => {
  const VIEWS = STAGE_VIEWS;
  const MODES = STAGE_MODES;

  // "owner/repo[@ref]:path" -> { repo, ref, path } | null (no match: a bare
  // path, or garbage). Used for manifest stage.files entries and link groups.
  //
  // Delegates to lib/kits/repo-address.js, which owns the grammar. Read at call time
  // rather than at load: this file runs during the bundle's boot, before a page's
  // own gh.load chain has run.
  const parseItem = (s) => {
    if (!window.RepoAddress) throw new Error('stage-link.js requires window.RepoAddress (load repo-address.js first)');
    return window.RepoAddress.parse(s);
  };

  // owner/repo[@ref], and with the path the item's whole address.
  const fmtRepo = (it) => it.repo + (it.ref ? '@' + it.ref : '');
  const fmtItem = (it) => fmtRepo(it) + ':' + it.path;

  // A change package's file name, from its branch: claude/fix-x -> fix-x.
  const changeSlug = (branch) => (String(branch || '').replace(/^[^/]+\//, '') || 'change').replace(/[^a-zA-Z0-9._-]/g, '-');

  // Commentary encoding: a base64url'd JSON list of {label, ask}. UTF-8-safe
  // (gh-api.js's codec, which every page boots first), so a prompt can hold any
  // text. A soft cap on the list length keeps a runaway set from bloating the URL.
  const PROMPTS_MAX = 24;
  const b64urlEnc = (s) => window.GH.toBase64url(s);
  const b64urlDec = (s) => window.GH.decode(s);
  const cleanPrompts = (list) => (Array.isArray(list) ? list : [])
    .map(p => ({ label: String(p && p.label || '').trim(), ask: String(p && p.ask || '').trim() }))
    .filter(p => p.label && p.ask)
    .slice(0, PROMPTS_MAX);
  const encodePrompts = (list) => {
    const clean = cleanPrompts(list);
    return clean.length ? b64urlEnc(JSON.stringify(clean)) : '';
  };
  const decodePrompts = (s) => {
    if (!s) return [];
    try { return cleanPrompts(JSON.parse(b64urlDec(s))); } catch { return []; }
  };

  // ── Local text items in a link: the `gz` payload ─────────────────────────
  // A local file has no repo address, so it could never ride a #stage= link
  // and copyLink refused whenever the stage held only local items. It does not
  // need an address: it needs to BE in the link. gzip + base64url in the
  // fragment is the estate's existing answer to that (toss-render's #gz=), and
  // the fragment never reaches a server, so a pasted draft stays as private as
  // the stage it came from.
  //
  // Text only, and deliberately: bytes gain nothing from gzip and inflate 33%
  // through base64, so a dropped image or zip would blow the budget to carry
  // one file. Those have to be sent to a repo, which copyLink says.
  //
  // BUDGET. Safari caps a URL near 80k characters, and a link is also pasted
  // into chats and issue bodies that wrap or truncate, so the cap below keeps
  // a wide margin and still carries a large document: this page's own 7 KB HTML
  // paste encodes to roughly 2 KB. Over budget, minting
  // reports the overflow instead of handing back a link that fails somewhere
  // else, later.
  const GZ_MAX = 24 * 1024;

  // The codec is kits/gz-payload.js's, fetched at the point of use: a stage
  // link carries pasted files rarely, and this module boots on every app load.
  const gzKit = async () => {
    if (!window.GzPayload) await window.gh.load('kits/gz-payload.js', { retry: true });
    return window.GzPayload;
  };

  // [{name, text}] -> base64url payload. Throws over budget, with the numbers,
  // since "too big" without a size is not actionable.
  const encodeLocals = async (locals) => {
    const list = (locals || [])
      .filter(it => it && it.isText && typeof it.text === 'string')
      .map(it => ({ name: it.name || 'pasted.txt', text: it.text }));
    if (!list.length) return '';
    const payload = await (await gzKit()).encodeJson(list);
    if (payload.length > GZ_MAX) {
      const e = new Error('the pasted files compress to ' + Math.round(payload.length / 1024)
        + 'K, over the ' + Math.round(GZ_MAX / 1024) + 'K a link can carry');
      e.overflow = true;
      throw e;
    }
    return payload;
  };
  // A payload that does not open throws, so an empty Stage is never the answer.
  const decodeLocals = async (payload) => {
    if (!payload) return [];
    const parsed = await (await gzKit()).decodeJson(payload);
    if (Array.isArray(parsed)) {
      return parsed
        .filter(x => x && typeof x.text === 'string')
        .map(x => ({ name: String(x.name || 'pasted.txt'), text: x.text }));
    }
    if (parsed && (parsed.schema === 'git-change/1' || parsed.$schema === 'git-change/1')) {
      return [{ name: changeSlug(parsed.proposed_branch || parsed.branch) + '.git-change.json', text: JSON.stringify(parsed, null, 2) }];
    }
    return [];
  };

  // Split a hash/fragment into its '&'-joined key=value params. Paths in the
  // stage spec URL-encode '&' (encodeURIComponent), so a literal '&' in the
  // fragment is always a param delimiter, never path content.
  const fragParams = (hash) => {
    // Accept a full URL, a bare location.hash, or a bare spec: take everything
    // after a '#' when one is present, else the whole string.
    let s = String(hash || '');
    const h = s.indexOf('#');
    if (h >= 0) s = s.slice(h + 1);
    const out = {};
    for (const part of s.split('&')) {
      const eq = part.indexOf('=');
      if (eq > 0) out[part.slice(0, eq)] = part.slice(eq + 1);
    }
    return out;
  };

  // Decoded, or as it came where it does not decode.
  const plain = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

  // Accepts a full location.hash (leading '#' and all) or a bare spec, and
  // returns the whole object: { items, prompts }. parse() below is the refs-only
  // projection for callers (the shell seed) that don't want commentary.
  const parseLink = (hash) => {
    const p = fragParams(hash);
    const items = [];
    if (p.stage != null) {
      // An address with no ':' left was encoded whole by what carried it.
      const spec = !p.stage.includes(':') && /%3A/i.test(p.stage) ? decodeURIComponent(p.stage) : p.stage;
      for (const group of spec.split(';')) {
        // A group is one address whose path half is a ','-joined list, so the
        // shared parser reads it and the list is split out of `path`.
        const g = parseItem(group);
        if (!g) continue;
        for (const seg of g.path.split(',')) {
          let path;
          try { path = decodeURIComponent(seg.trim()); } catch { continue; }
          if (path) items.push({ repo: g.repo, ref: g.ref, path });
        }
      }
    }
    // dest: a destination preset ('owner/repo[@ref][:dir]', URL-encoded), so a
    // link can open the stage already aimed somewhere: the branch page's
    // add-file plus mints '?view=stage&dest=<repo@branch:inboxDir>'. The value
    // prefills the send field; nothing sends without the user's own taps.
    const dest = plain(p.dest || '');
    // `gz` is read asynchronously (DecompressionStream), so parseLink stays
    // synchronous and hands back the raw payload; the component's init decodes
    // it after mount, and the app's boot route keys on the payload being
    // present rather than on items it cannot have yet.
    // The reading: what the sender was comparing against, and how it was drawn.
    // Both are ignored rather than trusted when they do not resolve, since a
    // link outlives the set it was minted from: a `cmp` naming an item nobody
    // staged falls back to the neighbour, and an unknown view to the default.
    const cmp = plain(p.cmp || '');
    const view = VIEWS.includes(p.view) ? p.view : '';
    // take: one piece of text carried PLAIN, percent-encoded rather than
    // gzipped, with an optional `name`. It exists for a sender that cannot
    // gzip, which is an iPhone shortcut: `Stage-Input` in shortcut-tools
    // URL-encodes whatever it was shared and opens this link in Safari. It is
    // `gz`'s simpler sibling, not its replacement, so the same budget applies
    // in spirit and the sender decides what is small enough to ride.
    // `take` is always the LAST param and runs to the end of the fragment, so
    // an encoder that leaves a literal '&' in the text (whether Shortcuts'
    // URL Encode does is unmeasured) cannot cut the text short at it.
    const dec = (v) => { try { return decodeURIComponent(v); } catch { return ''; } };
    const rawHash = String(hash || '');
    const at = rawHash.search(/(^|[#&])take=/);
    const take = at < 0 ? '' : dec(rawHash.slice(rawHash.indexOf('take=', at) + 5));
    const takeName = take && p.name != null ? dec(p.name) : '';
    return { items, prompts: decodePrompts(p.prompts), mode: MODES.includes(p.mode) ? p.mode : '',
             cmp, view,
             dest, gz: p.gz || '', take, takeName };
  };
  const parse = (hash) => parseLink(hash).items;

  // Read the whole object from a location, hash first, then the ?query as a
  // fallback (same keys: stage, prompts, mode). The query form is what lets a
  // stage ride a context that eats the fragment: a toss-render srcdoc (whose
  // params shim answers ?query lookups), an email or chat that strips the '#',
  // a deep link. The fragment stays the default and the private form.
  //
  // The source choice rides lib/kits/url-params.js, so the precedence rule has one
  // statement, and the three keys always come from the SAME source: a fragment
  // stage is never paired with a stray ?prompts= from a different link. One
  // deliberate consequence of the shared rule: an empty '#stage=' counts as a
  // miss, so a truncated link that kept the fragment key but lost its value
  // falls back to a populated ?stage= instead of silently staging nothing.
  // Either way parseLink takes it raw, not through UrlParams.get: paths encode
  // '&' as %26, which URLSearchParams would decode into a live delimiter. In a
  // query the address before each ':' can come encoded too, "@" above all.
  const read = (loc) => {
    const l = loc || (typeof location !== 'undefined' ? location : {});
    if (!window.UrlParams) throw new Error('stage-link.js requires window.UrlParams (load url-params.js first)');
    if (window.UrlParams.source('stage', l) === 'search') {
      return parseLink(String(l.search || '').replace(/^\?/, '#').replace(/([#&]stage=)([^&]*)/,
        (_, key, spec) => key + spec.split(';').map((group) => group.replace(/^[^:]*(?=:)/, plain)).join(';')));
    }
    const out = parseLink(String(l.hash || ''));
    // dest may arrive in the query beside a fragment stage, or alone with
    // ?view=stage (the branch page's mint); the fragment form still wins.
    if (!out.dest) {
      try {
        const de = new URLSearchParams(String(l.search || '').replace(/^\?/, '')).get('dest');
        if (de) out.dest = de;
      } catch { }
    }
    return out;
  };

  // mint(items, base, opts): opts is { prompts, mode, cmp, view } (the surface
  // object's commentary and intent), or a bare prompts array for the legacy call.
  //
  // `cmp` and `view` carry the READING rather than the set: which other staged
  // item the comparison is against, and which of the three ways it is drawn.
  // Without them a `mode=diff` link reopens the recipient on the default pair
  // in the default view, so the refs are right and the thing being pointed at
  // is not.
  //
  // `cmp` is an item spec, the same `owner/repo[@ref]:path` the stage key
  // already is, so it needs no second grammar. A local item cannot ride, since
  // its key is an in-page id; that is the existing rule about local files and a
  // link, not a new limit.
  const mint = (items, base, opts) => {
    const o = Array.isArray(opts) ? { prompts: opts } : (opts || {});
    const groups = new Map();
    for (const it of items) {
      const k = fmtRepo(it);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(encodeURIComponent(it.path).replace(/%2F/gi, '/'));
    }
    const spec = [...groups.entries()].map(([k, ps]) => k + ':' + ps.join(',')).join(';');
    const enc = encodePrompts(o.prompts);
    const mode = MODES.includes(o.mode) ? '&mode=' + o.mode : '';
    // `/`, `@` and `:` stay readable, as they do in the stage spec itself: all
    // three are legal in a fragment, and the value is an address a person may
    // want to read off the link.
    const cmp = (o.cmp && !/^local:/.test(o.cmp))
      ? '&cmp=' + encodeURIComponent(o.cmp).replace(/%2F/gi, '/')
                    .replace(/%40/gi, '@').replace(/%3A/gi, ':') : '';
    const view = VIEWS.includes(o.view) ? '&view=' + o.view : '';
    const gz = o.gz ? '&gz=' + o.gz : '';
    // A stage of only local files still mints: the key leads instead of the
    // spec, so '#stage=' is never emitted empty (an empty stage key counts as
    // a miss in read(), which would send a valid link to the query fallback).
    const head = spec ? '#stage=' + spec : '#gz=' + o.gz;
    if (!spec && !o.gz) return (base || '') + '#stage=';
    return (base || '') + head + (spec ? gz : '') + (enc ? '&prompts=' + enc : '') + mode + cmp + view;
  };

  // mint with the local text items folded in. Async because gzip is; the
  // synchronous mint stays for callers with refs only (the saved-surface
  // path, the tests that predate this).
  const mintWithLocals = async (items, base, opts) => {
    const o = Array.isArray(opts) ? { prompts: opts } : (opts || {});
    const refs = items.filter(it => !it.local);
    const gz = await encodeLocals(items.filter(it => it.local));
    return mint(refs, base, { ...o, gz });
  };

  // WHAT THE PAGE'S OWN QUERY ASKS OF THE STAGE, read as this file runs: the shell
  // rewrites the query from the parameters it knows on its first syncUrl, which can
  // run before the bench mounts. `errand` is the card a session's link opens on, and
  // `courier` says this window is the courier's popup.
  const boot = (() => {
    try { const p = new URLSearchParams(location.search); return { errand: p.get('errand') || '', courier: p.get('courier') === '1' }; }
    catch { return { errand: '', courier: false }; }
  })();

  return { parse, parseLink, read, mint, mintWithLocals, parseItem, fmtItem, fmtRepo, changeSlug,
           encodePrompts, decodePrompts, encodeLocals, decodeLocals, GZ_MAX, VIEWS, MODES, boot };
})();
