// The stage: a cross-repo fileset staged for action (view, copy out, send to
// a repo). This component is the BENCH, the working half of the app's Stage
// view: it mounts once, fixed at the top of that view, above the rest of
// saved surfaces the estate component renders below it. One stage above any
// repo, beside Repos, since staged items each carry their own origin and the
// set never belonged to the open repo. The link is the
// transport: a #stage= fragment names a set of refs and opens the view
// preloaded with them. Ref content stays behind the viewer's token; local
// TEXT rides the link itself, gzipped into the fragment (#gz= alone for an
// all-local stage, &gz= beside a spec), so a stage that is nothing but a
// paste opens for a reader with no token and no access to any repo, which
// node/test/stage-gz-review.mjs holds with api.github.com blocked outright.
//
// Takes from: upload (drop-zone), a repo (the path-picker grab row here, or
// the + on Files rows while visiting a repo), #stage= links, and manifest
// stage.files seeds. Puts to: clipboard (the concatenated bundle), a repo
// (send), with bundle download as the clipboard's fallback. Reading is inline;
// it does not route through any repo's Files view.
//
// A staged item is one of two kinds. A REF ({repo, ref, path}) points at a
// file that already lives in a repo; the bundle fetches it and the transfer
// copies it. A LOCAL item ({local:true, name, bytes|text}) is a file dropped
// straight into the stage, its bytes held in memory. Both ride the one stage
// array and both flow through the one "Copy to repo" deposit: refs via
// gh.copyTo, local bytes via gh.saveBytes/save. Only a local BINARY is left
// out of the link: bytes gain nothing from gzip and inflate through base64,
// so they have to be sent to a repo instead. The manifest seed (stage.files)
// is refs either way, since it addresses files rather than carrying them.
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

// The comparison's review-prompts panel: a fixed set of general review asks,
// shown once a diff has run. Each copies the two compared texts plus the
// diff, with that prompt's specific ask appended, for pasting into a
// separate chat as a second, independent review. Bespoke (document-specific)
// prompts ride the stage link's &prompts= commentary (see StageLink); the
// panel shows those first, then this fixed set.
const DIFF_PROMPTS = [
  ['Tighten it', 'Read the edit above without losing any information. Where can this be tightened further? Point to specific sentences or phrases that could be cut, and say what would be lost or gained by cutting them.'],
  ['Fresh-eyes clarity', 'Read this as someone new to the topic. Where does it lose you, assume too much, or need more context?'],
  ['Consistency check', 'Does the edited version stay consistent with the original in tone, terminology, and claims? Flag anything that drifted.'],
  ['Fact and logic check', 'Check the edit for factual, numerical, or logical errors relative to the original. Call out anything that does not hold up.'],
  ['Was it worth it', 'Compare the two versions plainly. Does the edit make the document better, or just different? Would you have made this edit?'],
  ['Open critique', 'Give an unprompted, honest critique of this edit. What would you push back on?'],
];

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
  // rather than at load: this component registers during the bundle's boot,
  // before a page's own gh.load chain has run.
  const parseItem = (s) => {
    if (!window.RepoAddress) throw new Error('stage.js requires window.RepoAddress (load repo-address.js first)');
    return window.RepoAddress.parse(s);
  };

  const fmtItem = (it) => it.repo + (it.ref ? '@' + it.ref : '') + ':' + it.path;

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
  // one file. Those still have to be sent to a repo, which copyLink now says
  // precisely rather than refusing the whole link.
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
    if (!window.GzPayload) await window.gh.load('kits/gz-payload.js');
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
  const decodeLocals = async (payload) => {
    if (!payload) return [];
    try {
      const parsed = await (await gzKit()).decodeJson(payload);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(x => x && typeof x.text === 'string')
          .map(x => ({ name: String(x.name || 'pasted.txt'), text: x.text }));
      }
      if (parsed && typeof parsed === 'object') {
        if (parsed.schema === 'git-change/1' || parsed.$schema === 'git-change/1') {
          const branch = parsed.proposed_branch || parsed.branch || '';
          const slug = branch.replace(/^[^/]+\//, '').replace(/[^a-zA-Z0-9._-]/g, '-');
          const name = (slug || 'change') + '.git-change.json';
          return [{ name, text: JSON.stringify(parsed, null, 2) }];
        }
      }
      return [];
    } catch { return []; }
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

  // Accepts a full location.hash (leading '#' and all) or a bare spec, and
  // returns the whole object: { items, prompts }. parse() below is the refs-only
  // projection for callers (the shell seed) that don't want commentary.
  const parseLink = (hash) => {
    const p = fragParams(hash);
    const items = [];
    if (p.stage != null) {
      for (const group of p.stage.split(';')) {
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
    let dest = '';
    if (p.dest != null) { try { dest = decodeURIComponent(p.dest); } catch { dest = p.dest; } }
    // `gz` is read asynchronously (DecompressionStream), so parseLink stays
    // synchronous and hands back the raw payload; the component's init decodes
    // it after mount, and the app's boot route keys on the payload being
    // present rather than on items it cannot have yet.
    // The reading: what the sender was comparing against, and how it was drawn.
    // Both are ignored rather than trusted when they do not resolve, since a
    // link outlives the set it was minted from: a `cmp` naming an item nobody
    // staged falls back to the neighbour, and an unknown view to the default.
    let cmp = '';
    if (p.cmp != null) { try { cmp = decodeURIComponent(p.cmp); } catch { cmp = p.cmp; } }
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
  // The fragment itself still goes to parseLink raw, not through
  // UrlParams.get: paths encode '&' as %26, which URLSearchParams would decode
  // into a live delimiter.
  const read = (loc) => {
    const l = loc || (typeof location !== 'undefined' ? location : {});
    if (!window.UrlParams) throw new Error('stage.js requires window.UrlParams (load url-params.js first)');
    if (window.UrlParams.source('stage', l) === 'search') {
      let q;
      try { q = new URLSearchParams(String(l.search || '').replace(/^\?/, '')); }
      catch { return parseLink(String(l.hash || '')); }
      let synth = 'stage=' + q.get('stage');
      const pr = q.get('prompts'); if (pr) synth += '&prompts=' + pr;
      const md = q.get('mode'); if (md) synth += '&mode=' + md;
      const cm = q.get('cmp'); if (cm) synth += '&cmp=' + encodeURIComponent(cm)
        .replace(/%2F/gi, '/').replace(/%40/gi, '@').replace(/%3A/gi, ':');
      const vw = q.get('view'); if (vw) synth += '&view=' + vw;
      const de = q.get('dest'); if (de) synth += '&dest=' + de;
      const gz = q.get('gz'); if (gz) synth += '&gz=' + gz;
      return parseLink('#' + synth);
    }
    const out = parseLink(String(l.hash || ''));
    // dest may arrive in the query beside a fragment stage, or alone with
    // ?view=stage (the branch page's mint); the fragment form still wins.
    if (!out.dest) {
      try {
        const de = new URLSearchParams(String(l.search || '').replace(/^\?/, '')).get('dest');
        if (de) out.dest = decodeURIComponent(de);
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
      const k = it.repo + (it.ref ? '@' + it.ref : '');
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

  return { parse, parseLink, read, mint, mintWithLocals, parseItem, fmtItem,
           encodePrompts, decodePrompts, encodeLocals, decodeLocals, GZ_MAX, VIEWS, MODES };
})();

// ── INTAKE: what an arriving thing becomes, with no view attached ─────────
// The bench mounts on your first visit to the Stage, so intake cannot live
// inside it: anything staged before that visit would have nothing to land in,
// which is why a drop anywhere else in a host app has to reach this module.
//
// This is the intake with the view taken out. It owns the DECISIONS (is this
// text, what is it called, is that line an address rather than prose) and the
// one store array they land in. A host owns the gesture and what to do after:
// The app takes a drop on any view, stages it here, and routes to
// the Stage. Splitting it that way is what lets an app-wide drop work with the
// bench still unmounted, and keeps one answer to "what is a dropped file".
window.StageIntake = (() => {
  // Monotonic id source for local items, and module-scope because there are
  // now two creators (the bench's own drop-zone and a host's app-wide drop).
  // Per-mount counters would mint the same id twice, and `local:<id>` is the
  // key the stage dedupes and reads by.
  let seq = 0;

  // A name for pasted text, sniffed from its first characters. Everything
  // downstream keys on the extension (the viewer's mode, the destination
  // path, the eventual blob's rendering), so 'pasted.txt' for an HTML
  // document was a small lie that cost a rename on every deposit.
  //
  // THE LIE IN THE OTHER DIRECTION IS WORSE, and it is why json is parsed here
  // rather than sniffed. `/^[{[]/` was also true of a PowerShell script opening
  // `[CmdletBinding()]`, or of a bare script block, and the .json name then sent
  // the paste to the tree view, which has nothing to show for text that is not
  // JSON. Naming a thing wrongly costs a rename; naming it wrongly in a way that
  // routes it to a view it cannot fill costs the reader the content.
  // GIT CHANGE HANDOFF ENVELOPE: an unauthenticated change package carrying
  // metadata and a thin Git bundle. Recognized by schema git-change/1 and bundle payload.
  const isGitChange = (text) => {
    if (typeof text !== 'string') return false;
    const s = text.trim();
    if (!s.startsWith('{') || !s.endsWith('}')) return false;
    try {
      const o = JSON.parse(s);
      return Boolean(o && (o.schema === 'git-change/1' || o.$schema === 'git-change/1') &&
        ((o.payload && o.payload.data) || o.bundle_base64));
    } catch {
      return false;
    }
  };

  const nameForText = (text) => {
    if (isGitChange(text)) {
      try {
        const o = JSON.parse(text);
        const branch = o.proposed_branch || o.branch || '';
        const slug = branch.replace(/^[^/]+\//, '').replace(/[^a-zA-Z0-9._-]/g, '-');
        return (slug || 'change') + '.git-change.json';
      } catch {}
    }
    return new Date().toISOString().slice(0, 10) + '-paste.' + extForText(text);
  };

  // THE SNIFF ITSELF, split from the name so a base64 decode can ask what its
  // bytes turned out to be without minting a name it does not want.
  const extForText = (text) => {
    const full = String(text || '');
    const s = full.trimStart().slice(0, 400);
    const delim = delimiterOf(text);
    return /^(<!doctype html|<html)/i.test(s) ? 'html'
      : /^<\?xml|^<[a-z][\w:-]*[\s>]/i.test(s) ? 'xml'
      : isGitChange(full) ? 'git-change.json'
      : isJson(full) ? 'json'
      // Ahead of the grid test, because a multi-line function body can carry a
      // comma per line and would otherwise be renamed into a table.
      : isRowsFn(s) ? 'js'
      // Ahead of the markdown test, because a script's opening `# comment` line
      // is indistinguishable from an H1 to a pattern, and a whole PowerShell
      // file was being renamed .md on the strength of one.
      : isPowerShell(full) ? 'ps1'
      : delim === '\t' ? 'tsv'
      : delim === ',' ? 'csv'
      : /^#{1,6}\s|^---\s*$/m.test(s) ? 'md'
      : 'txt';
  };

  // JSON IS THE ONE FLAVOR HERE THAT CAN BE CHECKED RATHER THAN GUESSED, so it
  // is checked. The first-character guard stays in front of the parse and does
  // two jobs: it keeps a megabyte of prose from being handed to JSON.parse to
  // learn what its first character already said, and it is the definition, since
  // `42` and `"a"` parse perfectly and are not what anyone means by pasting
  // JSON. A parse that fails costs nothing worth measuring, because the parser
  // stops at the first token that disagrees rather than reading to the end.
  const isJson = (text) => {
    const s = String(text || '').trim();
    if (!/^[{[]/.test(s)) return false;
    try { JSON.parse(s); return true; } catch { return false; }
  };

  // POWERSHELL, which is what that json misfire was carrying. It earns a sniff
  // of its own rather than a fall through to .txt: `.ps1` is what the file would
  // be called on disk, it is what the code view highlights from, and it is the
  // only thing that keeps a commented script out of the markdown test.
  //
  // TWO DISTINCT SIGNALS, NOT ONE, and that is the whole guard against a
  // markdown DOCUMENT about PowerShell: prose that names `Get-ChildItem` once
  // trips a single signal, while a real script trips several. Each entry counts
  // once however often it matches, so a page listing ten cmdlets is still one
  // signal. A fenced block settles the question outright in markdown's favour,
  // since ``` is exact markdown and is not PowerShell at all.
  const PS_SIGNALS = [
    /^[ \t]*\[CmdletBinding\s*\(/im,
    /^[ \t]*\[Parameter\s*\(/im,
    /^[ \t]*param\s*\(/im,
    /^[ \t]*(?:function|filter)\s+[A-Za-z]+-[A-Za-z]/im,
    // The automatic variables. `$_` alone is worth a signal; a bare `$name` is
    // not, since shell and PHP write that too.
    /\$(?:_|PSItem|PSScriptRoot|PSCommandPath|PSVersionTable|ErrorActionPreference|args|true|false|null)\b/i,
    // The word operators, which only read as operators after a variable.
    /\$\w+\s+-(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|is|isnot)\b/i,
    // A cmdlet in call position: an approved verb, a hyphen, a capitalised noun.
    /(?:^|[\s|(={])(?:Get|Set|New|Remove|Add|Write|Read|Import|Export|Select|Where|ForEach|Out|Start|Stop|Test|Invoke|Join|Split|Convert|ConvertTo|ConvertFrom|Copy|Move|Rename|Format|Measure|Sort|Group|Clear|Update|Install|Register|Send|Resolve|Restore|Save|Show|Wait|Find|Enter|Exit|Push|Pop)-[A-Z][A-Za-z]+\b/m,
  ];
  const isPowerShell = (text) => {
    const s = String(text || '');
    if (/^```/m.test(s)) return false;
    let n = 0;
    for (const re of PS_SIGNALS) if (re.test(s) && ++n > 1) return true;
    return false;
  };

  // THE DELIMITER A TEXT GRID IS BUILT FROM, or '' when it is not one. Tab is
  // what a spreadsheet range puts on the clipboard as text/plain; comma is what
  // the same data is when it arrives as a file's contents. Both are read: a tab
  // and its equivalent CSV must not open as a table and a wall of text.
  //
  // The test stays as strict as the tab-only one was, since a stray delimiter in
  // prose must not rename the file into a grid: at least two lines, every
  // non-empty line carrying the delimiter, and every one carrying the SAME
  // count. Tab is tried first because a TSV row containing prose commas is
  // common and the reverse is not.
  const DELIMS = ['\t', ','];
  const delimiterOf = (text) => {
    const lines = String(text || '').split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2 || lines.length > 5000) return '';
    for (const d of DELIMS) {
      const n = countOutsideQuotes(lines[0], d);
      if (n > 0 && lines.every(l => countOutsideQuotes(l, d) === n)) return d;
    }
    return '';
  };

  // Delimiters OUTSIDE double quotes, which is the whole reason this is not a
  // regex: `"Social Security, OASI",9448` carries two commas and one field
  // separator, and counting both would make every real CSV with a quoted comma
  // fail the consistency test and fall back to .txt. A doubled "" inside a
  // quoted field is an escaped quote, not a close.
  const countOutsideQuotes = (line, d) => {
    let n = 0, quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (quoted && line[i + 1] === '"') { i++; continue; }
        quoted = !quoted;
      } else if (c === d && !quoted) n++;
    }
    return n;
  };

  // Kept as the boolean it always was, since it is exported and reads better at
  // a call site that only asks whether the thing is a grid.
  const isDelimited = (text) => delimiterOf(text) !== '';

  // A `rows => rows` TRANSFORM, which is the transform workbench's own contract:
  // the parameter is literally named `rows`, so this is specific rather than a
  // general "looks like JavaScript" guess. Worth its own extension because
  // pasting a function is how you RESUME work in that tool rather than start it,
  // and .txt loses that: a named .js opens highlighted and can be recognized as
  // transform-shaped downstream.
  const isRowsFn = (s) =>
    /^(?:\(\s*rows\s*(?:,[^)]*)?\)|rows)\s*=>/.test(s) ||
    /^(?:async\s+)?function\s*[\w$]*\s*\(\s*rows\b/.test(s);

  // Extensions for the clipboard's own MIME types, so a flavor is named for
  // what it is rather than for what the first reader assumed.
  const EXT_FOR_MIME = {
    'text/html': 'html', 'text/plain': 'txt', 'text/rtf': 'rtf',
    'text/csv': 'csv', 'text/uri-list': 'txt', 'application/json': 'json',
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif',
    'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf',
  };

  // EVERY FLAVOR A PASTE CARRIED, not the first one a reader recognized.
  // One copy out of a spreadsheet puts three things on the clipboard at once
  // (the cells as tab-separated text, the same cells as an HTML table, and a
  // picture of the range), and the platform hands all three to the paste
  // event.
  //
  // Only `text/*` and `application/json` can be read as strings; everything
  // else arrives through `files`, which is why the two are gathered
  // separately and then deduped by type.
  const flavorsOf = (cd) => {
    if (!cd) return [];
    const out = [], seen = new Set();
    for (const f of (cd.files || [])) {
      const type = f.type || 'application/octet-stream';
      if (seen.has(type)) continue;
      seen.add(type);
      out.push({ kind: 'file', type, file: f, size: f.size });
    }
    for (const t of Array.from(cd.types || [])) {
      if (t === 'Files' || seen.has(t)) continue;
      if (!/^text\//.test(t) && t !== 'application/json') continue;
      let text = '';
      try { text = cd.getData(t) || ''; } catch { continue; }
      if (!text) continue;
      seen.add(t);
      out.push({ kind: 'text', type: t, text, size: text.length });
    }
    return out;
  };

  // What a flavor should be called once staged. A file keeps its own name
  // when it has a usable extension, since a real dropped file is named by
  // the person who saved it; a clipboard image arrives as a generic
  // "image.png" the platform invented, which is no better than a stamp.
  const nameForFlavor = (fl) => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (fl.kind === 'file') {
      const nm = String(fl.file?.name || '');
      if (nm && /\.[a-z0-9]{1,8}$/i.test(nm) && !/^image\.\w+$/i.test(nm)) return nm;
      return stamp + '-paste.' + (EXT_FOR_MIME[fl.type] || 'bin');
    }
    if (fl.type === 'text/plain') return nameForText(fl.text);
    return stamp + '-paste.' + (EXT_FOR_MIME[fl.type] || 'txt');
  };

  // A DROPPED FILE IS NOT A BINARY JUST BECAUSE IT ARRIVED AS BYTES. Every
  // file intake (drag, browse, paste, share) reaches the stage as an
  // ArrayBuffer, so stamping `isText: false` on that basis alone holds a
  // dropped .md as opaque bytes: nothing to read but a "Not text" note, no
  // diff, no bundle block, and no link to carry it, while pasting the same
  // characters stages them as text.
  //
  // Decided by CAPABILITY, in two questions. A type the viewer renders from
  // its own bytes (image, PDF, workbook) stays bytes, since that path is
  // what makes it open at all. Everything else is offered to a strict UTF-8
  // decode: a decode that throws, or that yields a NUL, is what "binary"
  // means here, which is the same sniff file-review.js applies to a fetched
  // blob. Returns the text, or null for "hold the bytes".
  const textFromBytes = (name, bytes) => {
    if (!bytes || !bytes.length) return bytes ? '' : null;
    const ext = String(name || '').split('.').pop().toLowerCase();
    if (window.ViewRegistry?.mimeFor?.(ext)) return null;
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return text.includes('\u0000') ? null : text;
    } catch { return null; }
  };

  // An item's key: what dedupe, the reader walk, and `focus` below all
  // address it by. A local item has no repo address, so it answers by id.
  const keyOf = (it) => it.local ? 'local:' + it.id : window.StageLink.fmtItem(it);
  const staged = () => Alpine.store('browser').stage || [];
  // EVERY INTAKE APPENDS, and where an item lands is irrelevant: the reader
  // picks its other side by NAME (compareWith) rather than by position. An
  // intake that took a position instead would be fusing a paste with a
  // selection, which is the one thing an intake must not decide.
  const put = (fresh) => {
    if (fresh.length) Alpine.store('browser').stage = [...staged(), ...fresh];
    return fresh;
  };

  // A local TEXT item, built but not staged: the shape a link-carried paste
  // and a decoded bundle both need without the fold.
  const textItem = (name, text) => {
    const isGc = isGitChange(text) || String(name || '').endsWith('.git-change.json');
    return {
      local: true, id: ++seq, name, path: name,
      size: (text || '').length, type: isGc ? 'application/json' : 'text/plain',
      isText: true, text,
      isGitChange: isGc,
    };
  };

  // ── STANDOFF NOTES ────────────────────────────────────────────────────────
  //
  // A comment about a staged file is a FILE, and that is the whole design. It
  // lands in the destination beside its subject, named for it, carrying a
  // pointer back to it, and from there it is content: readable, greppable,
  // promotable, and drained by whatever drains the folder.
  //
  // STANDOFF RATHER THAN INLINE, because inline is not one mechanism. Markdown
  // takes front matter, a CSV takes a leading `#`, and JSON takes no comment at
  // all, which is the case that asked for this. The other inline shape, wrapping
  // the content in an outer object with a slot for the comment, answers only the
  // JSON case and changes what the file IS: a CSV inside it is a quoted string
  // with escaped newlines, an image has to be base64'd, and anything downstream
  // expecting the original gets the wrapper instead.
  //
  // AND NOT THE COMMIT MESSAGE, which was the cheap answer and the wrong one: a
  // commit message is a fact git records ABOUT a write, so the comment would
  // exist everywhere except in the tree the reader is looking at.
  //
  // The name keeps the subject's own deposit-relative path, so the pair lands
  // adjacent whatever the destination layout does with folders, and stripping
  // the suffix is all the pairing a reader or a drain ever needs.
  const NOTE_SUFFIX = '.note.md';
  const subjectPath = (it) => String((it && (it.path || it.name)) || '');
  const noteNameFor = (it) => subjectPath(it) + NOTE_SUFFIX;
  const isNote = (it) => !!(it && it.noteFor);

  // `about:` names the subject by BASENAME, because that is where the note sits
  // once deposited: a note for `lib/gh-api.js` lands at
  // `lib/gh-api.js.note.md`, in the same folder, so a pointer carrying the full
  // path would not resolve from where the note actually is. Standoff annotation
  // resolves relative to itself.
  //
  // `source:` appears only on a note about a ref, and carries the one fact the
  // deposit otherwise destroys: a copied file lands under its own name with no
  // record of the repo and ref it came from.
  const noteDoc = (it, body, today) => {
    const lines = ['---',
                   'about: ' + subjectPath(it).split('/').pop(),
                   'added: ' + (today || new Date().toISOString().slice(0, 10))];
    if (it && !it.local) lines.push('source: ' + keyOf(it));
    lines.push('---', '', String(body || '').trim(), '');
    return lines.join('\n');
  };

  // The body back out of a note, so re-opening the editor shows what was
  // written rather than the front matter wrapped around it. Tolerant of a note
  // that arrived some other way (a `#gz=` link, a hand edit): no front matter
  // means the whole file is the body.
  const noteBody = (text) => {
    const s = String(text || '');
    const m = /^---\n[\s\S]*?\n---\n?/.exec(s);
    return (m ? s.slice(m[0].length) : s).trim();
  };

  // THE ONE FOLD. Every intake ends here: the bench's drop-zone, a paste
  // flavor, a host's app-wide drop. Returns the items it added, so a caller
  // can open the reader on a single arrival and stay quiet about a batch.
  const take = (d) => {
    if (!d) return [];
    // Dispatch on BYTES, not on a name. It used to read `d.file || d.name`,
    // which was true of every caller at the time and stopped being safe the
    // moment a text flavor wanted to arrive under a name of its own
    // (text/html as .html rather than sniffed): that paste took the binary
    // branch and made an item with a name, no bytes, and nothing to show.
    if (d.file || d.bytes || d.buf) {
      const bytes = d.bytes || (d.buf ? new Uint8Array(d.buf) : null);
      const text = textFromBytes(d.name, bytes);
      // The bytes ride along on a text item too: nothing downstream reads them
      // once `isText` is true, and keeping them means a rename into a
      // renderable extension is still answerable from the original file.
      return put([text === null
        ? { local: true, id: ++seq, name: d.name, path: d.name,
            size: d.size, type: d.type, isText: false, bytes, buf: d.buf }
        : { ...textItem(d.name, text), type: d.type || 'text/plain', size: d.size, bytes, buf: d.buf }]);
    }
    if (d.text != null) {
      // A SIGNED ERRAND RESULT names its errand, so it is staged as that
      // errand's file and the errand panel is told, wherever it was pasted.
      const env = window.Errands?.envelope(d.text);
      if (env) {
        const f = window.Errands.envelopeFile(env);
        const added = put([{ ...textItem(f.name, f.text), errand: env.errand }]);
        window.dispatchEvent(new CustomEvent('errand-result', { detail: env }));
        return added;
      }
      // Text that reads entirely as stage refs, one per line, stages those
      // refs; anything else is prose and becomes a local text item.
      const lines = String(d.text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const refs = lines.map(l => window.StageLink.parseItem(l)).filter(Boolean);
      if (lines.length && refs.length === lines.length) {
        const seen = new Set(staged().map(keyOf));
        return put(refs.filter(r => !seen.has(window.StageLink.fmtItem(r))));
      }
      // A NAME NOBODY SUPPLIED IS A GUESS, and the row draws it as one. Every
      // other intake carries a name from somewhere real: a dropped file's own,
      // a clipboard flavor's declared MIME type, a `#gz=` payload's. This
      // branch is the only place the extension is the sniff's opinion, and
      // until the row said so a guessed `.json` read exactly like a stated one,
      // so nobody had reason to reach for the rename that would fix it.
      return put([{ ...textItem(d.name || nameForText(d.text), String(d.text)),
                    sniffed: !d.name }]);
    }
    return [];
  };

  // A File, read to bytes and folded in. `as` overrides the File's own name,
  // which a clipboard image needs: the platform invents "image.png" for it,
  // carrying no more meaning than a stamp and colliding with the next one.
  const takeFile = async (file, as) => {
    try {
      const buf = await file.arrayBuffer();
      return take({ file, name: as || file.name, size: file.size, type: file.type,
                    bytes: new Uint8Array(buf), buf });
    } catch {
      Alpine.store('toast')?.('warning', 'Could not read ' + (as || file.name), 'alert-error', 4000);
      return [];
    }
  };

  // Everything a drop carried: its files, else its text. One await, so the
  // caller learns what landed and can act on it.
  const takeDrop = async (dt) => {
    if (!dt) return [];
    if (dt.files && dt.files.length) {
      const out = [];
      for (const f of dt.files) out.push(...await takeFile(f));
      return out;
    }
    let text = '';
    try { text = dt.getData('text') || ''; } catch { /* a drag carrying no text flavor */ }
    return text ? take({ text, size: text.length }) : [];
  };

  // One flavor staged. A file goes through takeFile so its bytes are read;
  // a text flavor goes through take, which is what keeps ref lines staging as
  // refs rather than as a text file. A named flavor passes its name, which is
  // how text/html arrives as .html instead of being sniffed.
  const takeFlavor = async (fl) => {
    if (!fl) return [];
    const name = fl.name || nameForFlavor(fl);
    if (fl.kind === 'file') return takeFile(fl.file, name);
    return take({ text: fl.text, size: fl.size,
                  name: fl.type === 'text/plain' ? '' : name });
  };

  // EVERY FLAVOR A PASTE CARRIED, named, THE TAKEN ONE INCLUDED. Dropping it
  // would make the bar an ADD list, and choosing between two readings of one
  // copy is the commoner want. The bench derives each chip's state from the
  // stage itself, which is what keeps a chip honest when the item is removed
  // from the list below it.
  const offerable = (flavors) =>
    (flavors || []).map(fl => ({ ...fl, name: nameForFlavor(fl) }));

  // THE PASTE FOLD, out of the component for the reason the drop's fold left
  // it: the bench mounts on the first visit to the Stage, so a paste on any
  // other view has nothing to land in while the fold lives inside it.
  //
  // Returns what landed and what the paste ALSO carried, and writes the second
  // half to the store, since the offer bar is drawn by a bench that may not
  // exist yet. `editable` is the caller's reading of its own event target: a
  // form field keeps its native paste, and the flavors it cannot hold are
  // offered rather than lost, which is why this still reads the clipboard on
  // the way past.
  const takePaste = async (cd, opts = {}) => {
    const flavors = flavorsOf(cd);
    if (!flavors.length) return { added: [], offers: [] };
    if (opts.editable) {
      // The field keeps text/plain natively, so nothing here is staged and every
      // flavor shows unticked. Listing the one the field took is not a lie: it
      // says what the copy held, which is the bar's other job.
      const offers = offerable(flavors);
      if (opts.offer !== false) Alpine.store('browser').stageOffers = offers;
      return { added: [], offers, native: true };
    }
    // The primary is what the handler took before it could see the others (a
    // file if there was one, else the plain text), so a paste that used to
    // work is unchanged and the rest is a choice.
    const primary = flavors.find(f => f.kind === 'file') ||
                    flavors.find(f => f.type === 'text/plain') || flavors[0];
    const added = await takeFlavor(primary);
    const offers = offerable(flavors);
    if (opts.offer !== false) Alpine.store('browser').stageOffers = offers;
    return { added, offers };
  };

  // THE BUTTON'S PASTE, for every place no paste EVENT will ever fire. iOS
  // Safari raises one only when an editable is focused, so on a phone the
  // window listener the shell installs has no intake at all and a tap is the
  // whole story; kits/io.js owns the read and its textarea fallback.
  //
  // Same fold as takePaste, different source: that one is handed a
  // clipboardData by the platform, this one goes and asks. Reading the
  // clipboard needs the tap's OWN user activation, so a caller must not await
  // anything before this: io.js is preloaded at boot for exactly that reason,
  // and this throws rather than lazily fetching it, since a lazy fetch here
  // spends the gesture and the failure looks like a clipboard problem.
  const takeClipboard = async (opts = {}) => {
    if (!window.io?.pasteItems) throw new Error('the clipboard kit is not loaded yet');
    return takeFlavors(await window.io.pasteItems(), opts);
  };

  // THE SAME FOLD, HANDED THE FLAVORS RATHER THAN GOING FOR THEM. Split out of
  // takeClipboard for the handoff (kits/stage-handoff.js): a
  // paste taken on a page that is not the app arrives here after a navigation,
  // as flavors parked in storage, with no clipboard left to read and no
  // gesture to ride. Whatever decides what a pasted thing becomes has to be
  // one thing for both routes, so the deciding half is this function and the
  // reading half is the two lines above it.
  //
  // Blob flavors are lifted to File flavors first, since takeFile is what
  // reads bytes and a File is what it takes; io.js hands over a Blob because
  // that is what the clipboard gives it, and the name it lacks is supplied
  // here by nameForFlavor.
  const takeFlavors = async (list, opts = {}) => {
    const flavors = (list || []).map(fl =>
      fl.kind === 'blob'
        ? { kind: 'file', type: fl.type, size: fl.size,
            file: new File([fl.blob], 'clipboard', { type: fl.type }) }
        : fl);
    if (!flavors.length) return { added: [], offers: [] };
    const primary = flavors.find(f => f.kind === 'file') ||
                    flavors.find(f => f.type === 'text/plain') || flavors[0];
    const added = await takeFlavor({ ...primary, name: nameForFlavor(primary) });
    const offers = offerable(flavors);
    if (opts.offer !== false) Alpine.store('browser').stageOffers = offers;
    return { added, offers };
  };

  // ── WHAT THE TRANSFORM WORKBENCH COULD DO WITH A STAGED ITEM ──────────────
  //
  // Returns 'bundle', 'rows', 'fn', 'workbook', or '' for nothing. The recognition rides
  // the NAME the intake already chose, because that name is the intake's whole
  // judgment about what arrived and a second, disagreeing sniff here would be a
  // way for the two to drift. So the naming fix above is what makes this
  // trustworthy: before it, a pasted CSV was called .txt and nothing here could
  // have told it from prose.
  //
  // The three kinds are the three ways the workbench can be entered, and they
  // are not equally certain. A BUNDLE is the tool's own output format and
  // nothing else produces it, so recognizing one is exact. ROWS is the data it
  // eats. An FN is a transform to run over rows you do not have yet, which is
  // the loosest of the three and the most interesting, since pasting a function
  // is how work resumes rather than starts.
  //
  // A WORKBOOK is the fourth, and the only one held as bytes. It opens in the
  // reader as the Sheet view, which shows the workbook as Excel draws it; the
  // workbench is the other half, where its sheets become rows to profile,
  // pivot and transform. Each sheet arrives as its own batch (openTransform).
  const transformKindOf = (it) => {
    if (it && it.local && !it.isText && it.bytes && window.ViewRegistry?.isWorkbook?.(
      String(it.name || '').split('.').pop().toLowerCase())) return 'workbook';
    if (!it || !it.local || !it.isText || typeof it.text !== 'string') return '';
    const ext = String(it.name || '').split('.').pop().toLowerCase();
    if (ext === 'js') return isRowsFn(it.text.trimStart().slice(0, 400)) ? 'fn' : '';
    if (ext === 'csv' || ext === 'tsv') return 'rows';
    if (ext !== 'json') return '';
    const s = it.text.trimStart();
    if (s[0] === '[') return window.ViewRegistry?.isRowArray?.(s) ? 'rows' : '';
    if (s[0] !== '{') return '';
    try {
      const o = JSON.parse(s);
      // The workbench's own test on itself (processText): a `fn` or `fn_<name>`
      // key holding a gzipped source string is what makes an object a bundle.
      return Object.keys(o).some(k => (k === 'fn' || k.startsWith('fn_')) && typeof o[k] === 'string')
        ? 'bundle' : '';
    } catch { return ''; }
  };

  // ── WHAT CAN BE READ OUT OF MARKUP ────────────────────────────────────────
  //
  // A copy off a web page splits across two clipboard flavors and the split is
  // unhelpful in both directions: `text/plain` carries every link's label and
  // not one of its addresses, and `text/html` carries the addresses inside
  // markup nobody wants to read. Both were stageable and neither answered "just
  // give me the links", which is a common thing to want and took several steps
  // to get.
  //
  // THAT ASK IS ANSWERED BY THE GENERAL CASE, not by a tool of its own:
  // converting the markup to markdown carries every link as `[text](url)`
  // already, in its own context, and one derivation that generalizes beats two
  // where the second is a reduction of the first. What that costs is the
  // reduction itself, a bare list with the prose stripped out, and nothing
  // wants it often enough to earn a second pill and a second reader of html.
  const extOf = (name) => String(name || '').split('.').pop().toLowerCase();
  const MARKUP_EXT = new Set(['html', 'xml']);
  const isMarkup = (name) => MARKUP_EXT.has(extOf(name));

  // What a derivation is called: the source's own name with its extension
  // swapped for `-<tag>.md`, so the pair reads as a pair in the staged list.
  // The tag is never dropped, even where `-markdown.md` looks redundant: a
  // plain-text paste opening with a heading is already named `.md` by
  // nameForText, and two different items under one name is worse than a long
  // one.
  const derivedName = (name, tag, ext) => {
    const s = String(name || 'paste');
    const dot = s.lastIndexOf('.');
    return (dot > 0 ? s.slice(0, dot) : s) + '-' + tag + '.' + (ext || 'md');
  };

  // A MARKDOWN FILE THIS STAGE MADE OPENS RAW, where every other `.md` in the
  // app renders. READ_MODE's rule is right for a document, whose question is
  // what it SAYS; a conversion is a payload, and its question is what it IS,
  // since the reason to make one is to copy the text somewhere else. Rendering
  // it puts a mode switch between the reader and the thing they asked for.
  // Keyed on the name derivedName minted, which is a closed loop: this module
  // is the only producer of that suffix and the stage's own reader is the only
  // consumer.
  const RAW_TAG = '-markdown.md';
  const opensRaw = (name) => String(name || '').endsWith(RAW_TAG);

  // ── BASE64, BOTH WAYS ─────────────────────────────────────────────────────
  //
  // `btoa` is a BYTE encoder, not a text one: it throws on any code point above
  // 255, so `btoa` of a pasted document fails on the first smart quote.
  // GH.toBase64 encodes text as UTF-8 and takes bytes as they are, chunked
  // because a megabyte spread into fromCharCode is past the argument-count
  // limit; the pair here names it once for the pills. Bytes are for a pasted
  // screenshot, which is the case base64 exists for.
  const b64OfText = (text) => window.GH.toBase64(String(text || ''));
  const b64OfBytes = (bytes) => window.GH.toBase64(bytes);

  // WHAT A BASE64 TEXT DECODES TO, or null when it is not base64 at all. One
  // function rather than a test and a converter, so the two cannot disagree
  // about what valid means: an item the menu offers has already been decoded.
  //
  // Three gates, and a false positive is the cost each one is paying down. The
  // ALPHABET (url-safe accepted, since that is what half the world emits) and a
  // LENGTH that is a multiple of four, which is what the padding is for and what
  // rules out most prose; a floor of 16 characters, below which a word like
  // `deadbeef` qualifies on arithmetic alone; and a decode that lands on
  // something NAMEABLE, meaning text, or bytes whose first four say what file
  // they are. Unknown binary is refused rather than staged as `.bin`, since
  // "here are some bytes" is not an answer anybody asked the menu for.
  //
  // A `data:<mime>;base64,` URI is read too, and its mime is better than any
  // sniff: it is what the encoder said the bytes were. That is the whole reason
  // the prefix is worth recognizing rather than the arithmetic, which the
  // payload would pass on its own.
  const B64_CHARS = /^[A-Za-z0-9+/\-_]+={0,2}$/;
  const DATA_URI = /^data:([^;,]*)(;[^,]*)?;base64,/i;

  // First bytes -> extension. Short on purpose: these are the things somebody
  // actually base64s, and a longer table would be guessing at the tail.
  const MAGIC = [
    [[0x89, 0x50, 0x4e, 0x47], 'png', 'image/png'],
    [[0xff, 0xd8, 0xff], 'jpg', 'image/jpeg'],
    [[0x47, 0x49, 0x46, 0x38], 'gif', 'image/gif'],
    [[0x25, 0x50, 0x44, 0x46], 'pdf', 'application/pdf'],
    [[0x50, 0x4b, 0x03, 0x04], 'zip', 'application/zip'],
  ];
  const sniffBytes = (bytes) => {
    for (const [sig, ext, mime] of MAGIC) {
      if (sig.every((b, i) => bytes[i] === b)) return { ext, mime };
    }
    // RIFF....WEBP: the tell is at offset 8, past a length nothing else reads.
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) {
      return { ext: 'webp', mime: 'image/webp' };
    }
    return null;
  };

  const base64Info = (input) => {
    let s = String(input || '').trim();
    let mime = '';
    const uri = s.match(DATA_URI);
    if (uri) { mime = (uri[1] || '').toLowerCase(); s = s.slice(uri[0].length); }
    s = s.replace(/\s+/g, '');
    if (s.length < 16 || s.length % 4 !== 0 || !B64_CHARS.test(s)) return null;
    let bytes;
    try { bytes = window.GH.decodeBytes(s); } catch { return null; }
    // Text first, since a decode that reads as a document is the common case and
    // the one the sniff table says nothing about.
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!/\u0000/.test(text)) return { bytes, text, mime: mime || 'text/plain', ext: extForText(text) };
    } catch { /* not text: fall through to the bytes */ }
    const hit = sniffBytes(bytes);
    const ext = mime ? (EXT_FOR_MIME[mime] || (hit && hit.ext)) : (hit && hit.ext);
    return ext ? { bytes, text: null, mime: mime || (hit && hit.mime) || '', ext } : null;
  };
  const looksBase64 = (text) => base64Info(text) !== null;

  // ── MARKDOWN, WHICH IS WHAT A DERIVATION SHOULD BE ───────────────────────
  //
  // Copying out is the whole errand, so a derivation has to be a thing you can
  // paste. Markdown renders a converted page as a tappable list (READ_MODE
  // sends `.md` to preview), its raw mode is `- [text](url)` lines that paste
  // anywhere, and it generalizes past links, because markdown is what ANY html
  // is worth converting into. A `.csv` of `text,url` is the anti-pattern here,
  // reasoned from the machinery rather than the reader: it opens as a
  // filterable table and `transformKindOf` calls it rows, and none of that is
  // something you can copy out and use.
  //
  // THE HOST BRINGS THE LIBRARY, the same contract the transform workbench
  // states: this owns the decisions (which options, which plugins) and throws
  // rather than fetching, because a lazy fetch inside a tap spends the gesture
  // and then reports the loss as something else. Turndown rather than a
  // hand-rolled walk, since nested lists, code blocks, emphasis and the
  // difference between a `<br>` and a paragraph are a tarpit a 27 KB library is
  // already out of; the GFM plugin is what turns a pasted web-page TABLE into a
  // table rather than a run of cells, which is the case text/plain loses worst.
  const mdOf = (html) => {
    if (!window.TurndownService) throw new Error('the markdown converter is not loaded yet');
    const td = new window.TurndownService({
      headingStyle: 'atx', hr: '---', bulletListMarker: '-',
      codeBlockStyle: 'fenced', linkStyle: 'inlined',
    });
    if (window.turndownPluginGfm) td.use(window.turndownPluginGfm.gfm);
    return td.turndown(String(html || '')).trim() + '\n';
  };

  // ASK THE STAGE TO OPEN ON AN ITEM, through the store rather than by a call.
  // The bench mounts lazily, so a host routing to the Stage from elsewhere has
  // nothing to call yet: it names the item here, and the stager reads the key
  // when it mounts, or on the spot when it is already up, and clears it.
  const focus = (it) => { Alpine.store('browser').stageFocus = it ? keyOf(it) : ''; };

  return { take, takeFile, takeDrop, takePaste, takeClipboard, takeFlavors, takeFlavor, offerable, focus,
           keyOf, textItem, noteNameFor, noteDoc, noteBody, isNote,
           flavorsOf, nameForFlavor, nameForText, isDelimited,
           delimiterOf, isRowsFn, isJson, isPowerShell, isGitChange, transformKindOf, textFromBytes,
           derivedName, opensRaw, mdOf, isMarkup, extForText,
           b64OfText, b64OfBytes, looksBase64, base64Info, sniffBytes };
})();

// THE COURIER INTAKE'S FLAG, read at load. The shell rebuilds the query from
// the parameters it knows on its first syncUrl, which can run before the bench
// mounts, so `courier=1` is captured here rather than in init.
// Where the courier's default capture goes when no errand names a place: the
// registry, which is private, since a captured page can be anything.
const COURIER_CAPTURES = 'mehrlander/web-tools-private@main:courier/captures';
// ?errand=<id>, the card a session's link opens on. Read at load for the same
// reason as the courier flag below: the shell rewrites the query it does not know.
const ERRAND_BOOT = (() => {
  try { return new URLSearchParams(location.search).get('errand') || ''; } catch { return ''; }
})();
const COURIER_BOOT = (() => {
  try { return new URLSearchParams(location.search).get('courier') === '1'; } catch { return false; }
})();

document.addEventListener('alpine:init', function() {
  Alpine.data('stager', function() {
    // For the reader's screen only: half the indentation fits a phone. A copy, a
    // download, a comparison and a prompt take the file's own text.
    const fmt = t => t.replace(/ {4}/g, '  ');
    const joinDir = (dir, name) => dir ? dir.replace(/\/+$/, '') + '/' + name : name;
    // The intake above owns what an arriving thing becomes; the component owns
    // what the view does with it.
    const { take, takeFile, takeDrop, keyOf, textItem, nameForFlavor } = window.StageIntake;

    // The courier's pointer, the bookmarklet the errand panel offers to install.
    // Public, in this repo; the errands it runs live in the private registry.
    const COURIER_REPO = 'mehrlander/web-tools';
    const COURIER_POINTER = 'bookmarklets/courier-stage.js';

    // The paste bar's image thumbnails, source to object URL (see flavorThumb).
    const thumbs = new Map();
    // The local rows' image peeks, bytes to object URL (see localPeek). Apart
    // from `thumbs` because closing the paste bar revokes those, and a staged
    // image stays on its row after the bar is gone.
    const peekUrls = new Map();

    return {
      description: 'The staged fileset as a main-area view: dropped local files and cross-repo refs in one stage, with view/remove per item and one send/save/mint deposit',

      template: `
        <!-- A CONTAINER, so the bench reflows on the width it actually has.
             Without it the two panes below split on the WINDOW, and the window
             is the wrong question the moment the deck docks: the dock narrows
             this pane through --deck-dock-left and leaves the window where it
             was, so a wide window with a narrow pane still matches the wide
             breakpoint, lays out an aside too big for the pane, and paints it
             over the deposit column. Same fix and same reason as the Docs tab
             (lib/alpineComponents/map.js). -->
        <!-- The Stage takes every file and text drag (data-own-drop), so the
             app's cue and dock zones stand down over it and the bench's
             own cue is the one lit (inquiries/app-link-drop-jur75f.md). -->
        <div class="@container relative min-h-[55vh]" data-own-drop="files text"
             @dragenter.prevent="_dragDepth++"
             @dragover.prevent
             @dragleave.prevent="_dragDepth = Math.max(0, _dragDepth - 1)"
             @drop.prevent="onPageDrop($event)">

          <!-- The Stage split is keyed to this view's CONTAINER, not the
               window: a docked reader can narrow the view without changing
               the viewport. Below 42rem the old single-column flow remains;
               above it the shared drag-splitter handle gets a real track between
               the two panes. The fluid default reproduces the former 22rem,
               26rem and 30rem aside at the three documented thresholds, while
               --stage-aside-width records a reader's own allocation. -->
          <style>
            .stage-panes{display:grid;grid-template-columns:minmax(0,1fr);row-gap:1rem}
            .stage-split{display:none}
            @container (min-width:42rem){
              .stage-panes{grid-template-columns:minmax(0,1fr) 6px minmax(0,var(--stage-aside-width,clamp(22rem,calc(25cqw + 10rem),30rem)));column-gap:5px}
              .stage-split{display:flex;align-self:stretch;min-height:12rem}
            }
          </style>

          <!-- Browse-to-add, the click path for the whole-page drop. -->
          <input type="file" multiple x-ref="fileInput" class="hidden" @change="onBrowse($event)">

          <!-- No title row and no mode pill. The bench mounts under the Stage
               view's own "Stage" heading (lib/alpineComponents/estate.js),
               which names the place and, when the set came from a saved
               surface, says which one. A title here would be the second copy.
               The stage-wide actions sit on the thing they act on.

               NO EMPTY-STATE DROP BOX. The whole VIEW takes the drop (@drop
               on the root above) and Add file and Paste live in the aside, so
               a dashed "drop files here" panel carries no capability of its
               own: only a caption ABOUT the destination, standing where the
               real sections belong. Both sections render from the start,
               empty, so an aimed stage IS its aim and a reader sees the two
               things a deposit needs (where it goes, what is in it) before
               supplying either. -->
          <!-- Two panes: the lens (Out, and what is asked of you) leads;
               staged items and the adder sit beside it on desktop, below it on
               mobile. The lens is what you came to do; the rest is supply. -->
          <!-- The aside's track GROWS WITH THE VIEWPORT past lg. It was a flat
               20rem at every width above the breakpoint, which is a phone
               measurement that never learned about desktops: the lens column
               absorbed all the extra space while holding one picker and a
               button, and the aside stayed at its narrowest just as the screen
               got widest. The aside is the column with lists in it, so it is
               the one that can spend width. -->
          <!-- The thresholds are the CONTAINER's, so each one is the aside's
               own width plus the gap plus a lens column worth having: 22rem of
               aside wants 42rem of pane, 26rem wants 64rem, 30rem wants 80rem.
               A pane narrower than the first stacks, which is what a phone has
               always done and what a docked pane needs for the same reason. -->
          <div x-ref="splitFrame" class="stage-panes items-start" data-pattern="tool">

            <!-- MAIN: the lens. -->
            <div class="flex flex-col gap-2 min-w-0">
              <div class="flex flex-col gap-2">
                <!-- THE COURIER INTAKE: what the visited page sent, and the
                     errand that ran on it. Shown only in the popup. -->
                <div x-show="courier" x-cloak class="flex flex-col gap-1 border border-base-300 rounded-lg bg-base-200/40 p-2.5">
                  <div class="flex items-center gap-1.5 font-semibold">
                    <i class="ph ph-person-simple-walk text-lg"></i>
                    <span>Courier</span>
                    <span class="font-mono text-base-content/60 truncate" x-text="courier?.host"></span>
                  </div>
                  <div x-show="courier?.state === 'waiting'" class="text-base-content/60">Waiting for the page.</div>
                  <div x-show="courier && courier.state !== 'waiting'" x-text="(courier?.links ?? 0) + ' links staged'"></div>
                  <div x-show="courier?.errand" class="flex items-center gap-1.5">
                    <span class="badge badge-sm" :class="{ 'badge-info': courier?.state === 'running', 'badge-success': courier?.state === 'ran', 'badge-error': courier?.state === 'failed' }" x-text="courier?.state"></span>
                    <span class="truncate" x-text="courier?.errand?.title"></span>
                  </div>
                  <div x-show="courier?.note" class="text-error font-mono text-sm break-all" x-text="courier?.note"></div>
                  <!-- The page's own storage, read through the same link: This
                       browser's Page tab (here-view.js). -->
                  <button x-show="courier && courier.state !== 'waiting'" type="button"
                          class="link link-primary text-sm w-fit flex items-center gap-1"
                          @click="window.__app?.goHere('', null, 'page')">
                    <i class="ph ph-database"></i><span x-text="'What ' + (courier?.host || 'the page') + ' stores in this browser'"></span></button>
                </div>
                <!-- GIT CHANGE HANDOFF CARD -->
                <div x-show="gitChangeItem" class="border border-base-300 rounded-lg bg-base-100 p-3 flex flex-col gap-2.5">
                  <div class="flex items-center justify-between gap-2 flex-wrap border-b border-base-200 pb-2">
                    <a :href="window.RepoAddress.github.tree(gitChangeEnv?.repository || '', gitChangeEnv?.proposed_branch || '')"
                       target="_blank" rel="noopener"
                       class="link link-hover font-mono font-semibold flex items-center gap-1.5 text-base text-primary"
                       data-title-tip="Open proposed branch on GitHub">
                      <i class="ph ph-git-pull-request text-lg"></i>
                      <span x-text="(gitChangeEnv?.repository || '—') + '@' + (gitChangeEnv?.proposed_branch || '—')"></span>
                      <i class="ph ph-arrow-square-out text-xs opacity-60"></i>
                    </a>
                    <div class="flex items-center gap-1.5">
                      <span x-show="gitChangeVerified === 'verified'" class="badge badge-success badge-sm gap-1 font-mono" data-at="git-change-verified"
                            :data-title-tip="'SHA-256 payload checksum matches (' + (gitChangeEnv?.payload?.sha256 || '') + '). Confirms transmission integrity against corruption, not authorship or safety.'">
                        <i class="ph ph-shield-check"></i>sha256 verified
                      </span>
                      <span x-show="gitChangeVerified === 'mismatch'" class="badge badge-error badge-sm gap-1 font-mono" data-at="git-change-mismatch"
                            :data-title-tip="gitChangeVerificationError || 'Checksum mismatch: payload does not match declared SHA-256'">
                        <i class="ph ph-warning-circle"></i>sha256 mismatch
                      </span>
                      <span x-show="gitChangeVerified === 'verifying'" class="badge badge-ghost badge-sm gap-1 font-mono">
                        <i class="ph ph-circle-notch animate-spin"></i>verifying…
                      </span>
                    </div>
                  </div>

                  <!-- Envelope hashes -->
                  <div class="flex items-center gap-3 text-xs font-mono flex-wrap">
                    <div class="flex items-center gap-1">
                      <span class="opacity-50">base:</span>
                      <span class="font-semibold" x-text="(gitChangeEnv?.base || '').slice(0, 10)"></span>
                      <button type="button" @click="copyGitChangeText(gitChangeEnv?.base, 'Base SHA copied')" data-title-tip="Copy base SHA" class="btn btn-ghost btn-xs w-4 h-4 p-0">
                        <i class="ph ph-copy"></i>
                      </button>
                    </div>
                    <span class="opacity-30">→</span>
                    <div class="flex items-center gap-1">
                      <span class="opacity-50">expected tree:</span>
                      <span class="font-semibold text-primary" x-text="(gitChangeEnv?.expected_tree || '').slice(0, 10)"></span>
                      <button type="button" @click="copyGitChangeText(gitChangeEnv?.expected_tree, 'Tree SHA copied')" data-title-tip="Copy tree SHA" class="btn btn-ghost btn-xs w-4 h-4 p-0">
                        <i class="ph ph-copy"></i>
                      </button>
                    </div>
                    <template x-if="gitChangeEnv?.commit?.author?.name">
                      <div class="flex items-center gap-1 opacity-70">
                        <span class="opacity-50">by</span>
                        <span x-text="gitChangeEnv?.commit?.author?.name"></span>
                      </div>
                    </template>
                  </div>

                  <!-- Commit subject -->
                  <div class="flex flex-col gap-0.5 text-xs">
                    <div class="font-semibold text-sm text-base-content" x-text="gitChangeEnv?.commit?.subject || '—'"></div>
                    <div x-show="gitChangeEnv?.commit?.body" class="text-xs opacity-70 font-mono whitespace-pre-wrap max-h-24 overflow-y-auto" x-text="gitChangeEnv?.commit?.body"></div>
                  </div>

                  <!-- Changed files summary -->
                  <div class="flex flex-col gap-1 text-xs">
                    <div class="flex items-center justify-between opacity-50 font-mono">
                      <span>Changed Files</span>
                      <span x-text="(gitChangeEnv?.changed_files || []).length + ' file(s)'"></span>
                    </div>
                    <div class="max-h-28 overflow-y-auto border border-base-300 rounded p-1 font-mono text-xs flex flex-col gap-0.5 bg-base-200/30">
                      <template x-for="f in (gitChangeEnv?.changed_files || [])" :key="f.path">
                        <div class="flex items-center gap-1.5 py-0.5 px-1 rounded hover:bg-base-200">
                          <span class="badge badge-xs font-mono font-bold"
                                :class="f.status === 'A' ? 'badge-success' : (f.status === 'D' ? 'badge-error' : 'badge-warning')"
                                x-text="f.status || 'M'"></span>
                          <span class="truncate" x-text="f.path"></span>
                        </div>
                      </template>
                    </div>
                  </div>

                  <!-- Downloads & CLI fallback actions -->
                  <div class="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-base-200/60">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <button type="button" @click="downloadGitChangeEnvelope()" class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal" data-title-tip="Download envelope file">
                        <i class="ph ph-download-simple"></i>Envelope
                      </button>
                      <button type="button" @click="downloadGitBundle()" class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal" data-title-tip="Download thin Git bundle">
                        <i class="ph ph-package"></i>Bundle
                      </button>
                      <button type="button" @click="copyGitChangeInstructions()" class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal" data-title-tip="Copy fallback git CLI commands">
                        <i class="ph" :class="gitChangeInstructionsCopied ? 'ph-check text-success' : 'ph-terminal-window'"></i>CLI
                      </button>
                      <button type="button" @click="copyGitChangeStageLink()" class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal" data-title-tip="Copy Stage URL link">
                        <i class="ph" :class="gitChangeLinkCopied ? 'ph-check text-success' : 'ph-link'"></i>Stage link
                      </button>
                    </div>
                    <span class="text-xs opacity-50 font-mono italic">Apply via Out below</span>
                  </div>

                  <!-- Status message / errors -->
                  <div x-show="gitChangeApplyStatus || gitChangeApplyError || gitChangeLinkError" class="text-xs font-mono pt-1">
                    <span x-show="gitChangeApplyStatus" class="text-info" x-text="gitChangeApplyStatus"></span>
                    <span x-show="gitChangeApplyError" class="text-error" x-text="gitChangeApplyError"></span>
                    <span x-show="gitChangeLinkError" class="text-warning" x-text="gitChangeLinkError"></span>
                  </div>
                </div>

                <!-- NO LENS STRIP. Out and Diff are not two views of one
                     thing: Out is where the set LEAVES (bundle, send), and a
                     diff is a way to READ two of its files. Reading happens
                     where reading happens, in the reader, which already walks
                     the staged set and can therefore pair two of it without a
                     second set of controls. So this side keeps only the
                     deposit surface, and it needs no tab to name it. -->
                <div class="flex items-center justify-between gap-2 border-b border-base-300 pb-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="flex items-center gap-1.5 text-base font-medium text-base-content/70 shrink-0">
                      <i class="ph ph-export text-lg"></i>Out</span>
                    <span class="opacity-60 font-mono text-base truncate" x-text="bundleStat"></span>
                  </div>
                  <!-- What acts on the BUNDLE. What acts on the staged SET
                       (add, link, save, clear) sits on the set, in the aside.

                       NO SHOW-THE-BLOCK TOGGLE. The bundle is something you
                       send somewhere else, so the three verbs that leave with
                       it are the whole surface; reading a wall of concatenated
                       files here answered no question the staged list and the
                       reader do not answer better. The size still reads out,
                       which is the part of "show me the block" anyone wanted. -->
                  <!-- Disabled rather than hidden on an empty stage: the row
                       is the same row whether or not anything is in it, and a
                       control that appears only after the fact reads as a new
                       feature rather than one that was waiting. -->
                  <div class="flex items-center gap-0.5 shrink-0">
                    <button @click="rebuild()" :disabled="bundleBusy || !items.length" class="btn btn-square btn-ghost" data-title-tip="Refresh">
                      <i class="ph text-xl" :class="bundleBusy ? 'ph-circle-notch animate-spin' : 'ph-arrows-clockwise'"></i>
                    </button>
                    <button @click="copyBundle()" :disabled="!items.length" class="btn btn-square btn-ghost" data-title-tip="Copy the concatenated block">
                      <i class="ph text-xl" :class="bundleCopied ? 'ph-check' : 'ph-copy'"></i>
                    </button>
                    <button @click="download()" :disabled="!items.length" class="btn btn-square btn-ghost" data-title-tip="Download the concatenated block">
                      <i class="ph ph-download-simple text-xl"></i>
                    </button>
                  </div>
                </div>

                <!-- Send: destination via the dir-mode picker; two-tap arm. -->
                <div class="flex items-center gap-1.5 flex-wrap">
                  <!-- The picker's value option is what makes a dest= link
                       legible on arrival: the picker owns its trigger label,
                       so a destination set from the link showed the
                       placeholder and the stage looked unaimed. Safe to read
                       here because the stager's init sets destSpec
                       synchronously and only then does $nextTick walk this
                       subtree. (No backticks in this comment: the whole
                       template is one backtick-delimited literal, so a stray
                       pair ends the string and the markup after it parses as
                       JS.) -->
                  <div class="grow min-w-48" @path-pick="destSpec = $event.detail.spec">
                    <div x-ref="destPicker" x-data="pathPicker({ mode: 'dir', roots: () => pickerRoots(), value: destSpec, placeholder: 'Send to: pick a repo folder' })"></div>
                  </div>
                  <button @click="send()" :disabled="sending || !destSpec.trim() || !items.length"
                          class="btn gap-1" :class="sendArmed ? 'btn-error' : 'btn-primary'">
                    <i class="ph" :class="sending ? 'ph-circle-notch animate-spin' : (gitChangeItem ? 'ph-git-commit' : 'ph-paper-plane-tilt')"></i>
                    <span x-text="sendLabel"></span>
                  </button>
                </div>

                <!-- Patch options when a git-change is staged -->
                <div x-show="gitChangeItem" class="flex items-center gap-4 flex-wrap text-xs pt-0.5">
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" x-model="gitChangeCreateBranch" class="checkbox checkbox-xs checkbox-primary">
                    <span>Create branch if absent</span>
                  </label>
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" x-model="gitChangeOpenDraftPr" class="checkbox checkbox-xs checkbox-primary">
                    <span>Open draft PR</span>
                  </label>
                </div>

                <!-- DECLARED destinations, one tap each. The picker above lists
                     every folder that EXISTS, which is a different claim: these
                     are the ones a repo says are for receiving. The distinction
                     is the whole point of the strip. A browser offers plausible
                     folders and cannot tell you which one is drained, so a
                     deposit lands somewhere reasonable and is never seen
                     again. Absent when nothing is declared, so a repo with no
                     pill is visibly missing a declaration rather than quietly
                     defaulting. -->
                <div x-show="destPills.length" class="flex items-center gap-1 flex-wrap">
                  <i class="ph ph-tray-arrow-down text-base opacity-50 shrink-0"
                     data-title-tip="Declared inboxes"></i>
                  <template x-for="p in destPills" :key="p.spec">
                    <button type="button" @click="aim(p.spec)" :data-title-tip="p.spec"
                            class="btn btn-xs gap-1 font-normal"
                            :class="destSpec === p.spec ? 'btn-primary' : 'btn-ghost border border-base-300'">
                      <i class="ph shrink-0 opacity-70" :class="p.kind === 'repo' ? 'ph-package' : 'ph-kanban'"></i>
                      <span x-text="p.label"></span>
                      <span class="font-mono opacity-60" x-text="p.dir"></span>
                    </button>
                  </template>
                </div>

                <div class="flex items-center justify-end gap-2 flex-wrap">
                  <span class="text-base font-mono opacity-60 truncate" x-text="sendStatus"></span>
                </div>

                <!-- ERRANDS. Everything a session needs your browser for, in one
                     list: a read of one of your repos, code for you to run
                     (its run block: where, how, and how the output returns),
                     or material only you have.
                     Nothing here runs on its own. Each card says in one line
                     whether the errand got what it came for, and the one green
                     button is the next step. The note is plain text through
                     x-text, never markup, since a session wrote it.
                     No backticks in this file's markup: it is a template
                     literal, and one ends the string mid-element.
                     ONE CARD AT A TIME. With two or more open, a row per errand
                     picks the card shown under the list, so a long script in one
                     errand no longer pushes the rest out of sight, and every
                     title stays readable at any width (a tab strip, tried first,
                     clipped them). The check on a row marks an errand that
                     already got what it came for. -->
                <!-- data-pattern and data-part declare this a List and detail and
                     name its parts (data/ui-units/codebook.md, "Declaring a
                     pattern in markup"); nothing at runtime reads them. -->
                <div x-show="errands.length || errandsOpen" x-cloak class="flex flex-col gap-2 pt-2"
                     data-pattern="list-detail">
                  <div class="flex items-center gap-1.5 text-base font-semibold uppercase tracking-wide text-base-content/40">
                    <i class="ph ph-moped text-lg"></i><span>Errands</span>
                    <span x-show="errands.length" class="opacity-70" x-text="'· ' + errands.length"></span>
                    <span x-show="errandsLoading" class="loading loading-spinner loading-xs"></span>
                  </div>
                  <div x-show="errandsErr" x-cloak class="text-base text-error font-mono" x-text="errandsErr"></div>
                  <div x-show="!errandsLoading &amp;&amp; !errandsErr &amp;&amp; !errands.length" x-cloak
                       class="text-base opacity-60">No errands are open.</div>
                  <div x-show="errands.length &gt; 1" role="listbox" aria-label="Open errands" data-part="list"
                       class="flex flex-col border border-base-300 rounded-lg bg-base-100 overflow-hidden"
                       @keydown.arrow-down.prevent="errandStep(1); $nextTick(() => $el.querySelector('[aria-selected=true]')?.focus())"
                       @keydown.arrow-up.prevent="errandStep(-1); $nextTick(() => $el.querySelector('[aria-selected=true]')?.focus())">
                    <template x-for="e in errands" :key="e.id">
                      <button type="button" role="option" data-part="item"
                              class="flex items-center gap-2 min-w-0 px-2.5 py-1.5 text-left border-b border-base-300 last:border-b-0 transition-colors"
                              :class="e.id === errandShown?.id ? 'bg-base-200 text-primary' : 'hover:bg-base-200/50'"
                              :aria-selected="String(e.id === errandShown?.id)" :tabindex="e.id === errandShown?.id ? 0 : -1"
                              @click="errandTab = e.id">
                        <i class="ph text-lg shrink-0" :class="errandIcon(e)" data-part="meta"></i>
                        <span class="truncate grow min-w-0" x-text="e.title" data-part="title"></span>
                        <i x-show="errandGrade(e)?.level === 'green'" class="ph ph-check-circle text-success shrink-0" data-part="meta"></i>
                        <span x-show="e.age" class="text-sm opacity-60 shrink-0" x-text="e.age" data-part="meta"></span>
                      </button>
                    </template>
                  </div>
                  <template x-for="e in (errandShown ? [errandShown] : [])" :key="e.id">
                    <div class="border border-base-300 rounded-lg bg-base-100 p-2.5 flex flex-col gap-2" data-part="detail">
                      <div class="flex items-center gap-2 min-w-0">
                        <i class="ph text-lg shrink-0" :class="errandIcon(e)" data-part="meta"></i>
                        <span class="font-semibold truncate" x-text="e.title" data-part="title"></span>
                        <span class="badge badge-ghost badge-sm shrink-0" x-text="errandKind(e)" data-part="meta"></span>
                        <span x-show="e.age" class="text-sm opacity-60 shrink-0" x-text="e.age" data-part="meta"></span>
                      </div>
                      <div x-show="errandBody(e)" class="text-base whitespace-pre-line" x-text="errandBody(e)" data-part="summary"></div>
                      <div class="flex items-center gap-x-3 gap-y-1 flex-wrap font-mono text-sm opacity-60" data-part="meta">
                        <span x-show="e.repo" class="inline-flex items-center gap-1.5 min-w-0">
                          <i class="ph ph-git-branch shrink-0"></i><span class="truncate" x-text="e.repo"></span></span>
                        <span x-show="e.host" class="inline-flex items-center gap-1.5 min-w-0">
                          <i class="ph ph-globe-simple shrink-0"></i><span class="truncate" x-text="e.host"></span></span>
                        <span x-show="e.run?.venue" class="inline-flex items-center gap-1.5 min-w-0">
                          <i class="ph ph-desktop shrink-0"></i><span class="truncate" x-text="e.run?.venue"></span></span>
                        <a x-show="e.run" :href="errandScriptUrl(e)" target="_blank" rel="noopener" data-part="links"
                           class="inline-flex items-center gap-1.5 min-w-0 link link-hover">
                          <i class="ph ph-file-code shrink-0"></i><span class="truncate" x-text="errandScriptPath(e)"></span></a>
                        <span x-show="e.dest" class="inline-flex items-center gap-1.5 min-w-0">
                          <i class="ph ph-tray-arrow-down shrink-0"></i><span class="truncate" x-text="e.dest"></span></span>
                      </div>
                      <!-- A run errand's script, whole: what you are about to run. -->
                      <pre x-show="e.run &amp;&amp; e.scriptText &amp;&amp; !['workflow-run', 'device-link', 'step-form', 'lenovo-daemon'].includes(e.run.method)" class="font-mono text-sm bg-base-200 rounded p-2 max-h-96 overflow-auto whitespace-pre" data-part="body"
                           x-text="e.scriptText"></pre>
                      <div x-show="e.scriptErr" class="text-sm text-error font-mono" x-text="e.scriptErr"></div>
                      <div x-show="errandGrade(e)" class="flex items-center gap-1.5 text-base" data-part="meta"
                           :class="{ 'text-success': errandGrade(e)?.level === 'green', 'text-warning': errandGrade(e)?.level === 'amber', 'opacity-60': errandGrade(e)?.level === 'red' }">
                        <i class="ph shrink-0" :class="{ 'ph-check-circle': errandGrade(e)?.level === 'green', 'ph-warning-circle': errandGrade(e)?.level === 'amber', 'ph-circle-dashed': errandGrade(e)?.level === 'red' }"></i>
                        <span x-text="errandGrade(e)?.text"></span>
                      </div>
                      <div class="flex items-center gap-1.5 flex-wrap" data-part="actions">
                        <button x-show="errandIsRead(e)" type="button" @click="runErrand(e)" :disabled="!!e.busy"
                                class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph ph-play"></i><span x-text="e.outcome ? 'Run again' : 'Run'"></span></button>
                        <button x-show="e.run &amp;&amp; !['courier-bookmark', 'workflow-run', 'device-link', 'step-form', 'lenovo-daemon'].includes(e.run.method)" type="button" @click="copyErrandScript(e)"
                                :disabled="!e.scriptText"
                                class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph" :class="e.copied ? 'ph-check' : 'ph-copy'"></i><span x-text="e.run?.method === 'computer-use' ? 'Copy prompt' : 'Copy script'"></span></button>
                        <a x-show="e.run?.method === 'courier-bookmark'" :href="e.url" target="_blank" rel="noopener"
                           class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph ph-arrow-square-out"></i>Open the page</a>
                        <a x-show="e.run?.method === 'device-link'" :href="e.url" target="_blank" rel="noopener"
                           class="btn btn-xs btn-primary gap-1 font-normal">
                          <i class="ph ph-device-mobile"></i>Open on this phone</a>
                        <a x-show="e.run?.method === 'step-form'" :href="errandFormUrl(e)" target="_blank" rel="noopener"
                           class="btn btn-xs btn-primary gap-1 font-normal">
                          <i class="ph ph-list-checks"></i>Open the form</a>
                        <span x-show="e.run?.method === 'workflow-run'" class="inline-flex items-center gap-1.5 text-sm opacity-70">
                          <i class="ph ph-robot"></i>Runs on a GitHub runner; nothing to do here.</span>
                        <span x-show="e.run?.method === 'lenovo-daemon'" class="inline-flex items-center gap-1.5 text-sm opacity-70">
                          <i class="ph ph-laptop"></i>Runs on the Gemini Lenovo daemon. Nothing to do here. Decline to cancel.</span>
                        <button x-show="!errandIsRead(e)" type="button" @click="aim(e.dest)"
                                class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph ph-crosshair-simple"></i>Aim here</button>
                        <a x-show="errandTaskUrl(e)" :href="errandTaskUrl(e)" target="_blank" rel="noopener" data-part="links"
                           class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph ph-ticket"></i>Task</a>
                      </div>
                      <div class="flex items-center gap-1.5 flex-wrap" data-part="actions">
                        <input type="text" x-model="e.message" :disabled="!!e.busy"
                               placeholder="a note on closing (required to decline)"
                               class="input input-xs input-bordered grow min-w-40">
                        <button type="button" @click="completeErrand(e)"
                                :disabled="!!e.busy || !errandGrade(e) || errandGrade(e).level === 'red'"
                                class="btn btn-xs gap-1 font-normal"
                                :class="errandGrade(e)?.level === 'green' ? 'btn-success' : 'btn-warning'">
                          <i class="ph ph-check"></i><span x-text="errandOkLabel(e)"></span></button>
                        <button type="button" @click="closeErrand(e, false)" :disabled="!!e.busy"
                                class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal">
                          <i class="ph ph-prohibit"></i>Decline</button>
                      </div>
                    </div>
                  </template>
                  <!-- Drag installs it, tapping copies it. Both are by hand:
                       a page cannot write a bookmark, on any browser. -->
                  <div x-show="pointer &amp;&amp; (errandsOpen || errands.some(x => x.run?.method === 'courier-bookmark'))" x-cloak
                       class="flex items-center gap-1.5 flex-wrap pt-0.5">
                    <a :href="pointer" @click.prevent="copyPointer()" draggable="true"
                       class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal"
                       data-title-tip="Drag to your bookmarks bar to install, or tap to copy it for a new bookmark's URL">
                      <i class="ph" :class="pointerCopied ? 'ph-check' : 'ph-bookmark-simple'"></i>Courier bookmarklet</a>
                    <a href="https://github.com/mehrlander/web-tools/blob/main/courier/README.md"
                       target="_blank" rel="noopener"
                       class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal">
                      <i class="ph ph-book-open"></i>How it works</a>
                  </div>
                </div>
              </div>
            </div>

            <!-- Same house handle as the docked swipe-deck. It is a real grid
                 item rather than an absolutely-positioned decoration, so its
                 centre is the boundary the two pane sizes are measured from. -->
            <!-- The aside's share of the frame, in percent: at least 18rem
                 (288px) so the staged rows and their action strip stay useful,
                 and the same floor kept for Out, plus the line and its two
                 gaps (304px). -->
            <div x-ref="splitHandle" class="stage-split"
                 x-data="dragSplitter({ axis: 'col', from: 'end', unit: '%', sets: '--stage-aside-width', store: 'stageAsidePct', label: 'Resize the Stage panes',
                   min: (el, w) => Math.min(50, Math.ceil(288 / (w || 1) * 100)),
                   max: (el, w) => Math.max(Math.min(50, Math.ceil(288 / (w || 1) * 100)), Math.floor(((w || 1) - 304) / (w || 1) * 100)) })"></div>

            <!-- ASIDE: what is staged, then where to get more. -->
            <div x-ref="splitAside" class="flex flex-col gap-3 min-w-0">

              <!-- Staged items, grouped by source repo@ref, then local. Shown
                   from the start (empty) for the reason above: the section a
                   reader is about to fill should be visible before they fill
                   it. Its set actions disable while there is nothing to act
                   on. -->
              <div class="flex flex-col gap-1.5">
                <!-- The label row carries the set's own actions, in the order
                     they escalate: a link serializes it into a URL, a sweep
                     empties it. Both act on exactly the list beneath them,
                     where the per-item x already removes one. Send lives with the bundle instead,
                     since it moves file CONTENTS into a folder, where these
                     move the LIST; putting them in one row read as variations
                     on each other when they are unrelated acts. -->
                <div class="flex items-center gap-1 text-base font-semibold uppercase tracking-wide text-base-content/40">
                  Staged<span class="normal-case tracking-normal opacity-70" x-text="' · ' + items.length"></span>
                  <div class="grow"></div>
                  <!-- The GLYPHS match the row above (text-xl); the BOXES stay
                       btn-sm. This many default-size buttons plus the label
                       overflow the sidebar, wrapping the row and clipping the
                       last one. The icon is what reads as size, so growing it
                       and leaving the box compact answers the complaint
                       without the wrap.
                       Attach and Paste put material DIRECTLY into this list;
                       everything under Add is a finder over repo files that
                       happens to end in the same place. They sat in the Add
                       header on that resemblance, which put the two controls
                       that need no search behind the heading for searching. -->
                  <button @click="$refs.fileInput.click()" class="btn btn-square btn-ghost btn-sm hover:text-primary"
                          data-title-tip="Attach a local file (or drop one anywhere on this view)">
                    <i class="ph ph-paperclip text-xl"></i>
                  </button>
                  <button @click="pasteIn()" class="btn btn-square btn-ghost btn-sm hover:text-primary"
                          data-title-tip="Paste the clipboard as a staged file (or as refs, one per line)">
                    <i class="ph ph-clipboard-text text-xl"></i>
                  </button>
                  <!-- Third intake, same row and the same destination: a file
                       that exists nowhere yet, spoken instead of pasted. The
                       button is hidden rather than disabled where the browser
                       has no recognizer, since a control that can never work
                       is not information. -->
                  <button x-show="dictAvail" @click="dictOpen ? dictCancel() : dictStart()"
                          class="btn btn-square btn-ghost btn-sm"
                          :class="dictOpen ? 'text-error' : 'hover:text-primary'"
                          data-title-tip="Dictate a staged file">
                    <i class="ph text-xl" :class="dictOpen ? 'ph-x' : 'ph-microphone'"></i>
                  </button>
                  <!-- Fourth intake, and the one that was invisible: material
                       on a page no session can reach, carried here by a
                       bookmarklet you run ON that page. The button cannot
                       fetch anything, since reaching the page is the whole
                       capability the app lacks; it shows what is open and
                       hands over the pointer. -->
                  <button @click="toggleErrands()" class="btn btn-square btn-ghost btn-sm" data-slot="frame:panel-toggle"
                          :class="errandsOpen ? 'text-primary' : 'hover:text-primary'"
                          data-title-tip="Errands: what sessions need your browser for, and the courier bookmarklet">
                    <i class="ph ph-moped text-xl"></i>
                  </button>
                  <div class="w-px self-stretch bg-base-300 mx-0.5"></div>
                  <button @click="copyLink()" :disabled="!items.length" class="btn btn-square btn-ghost btn-sm hover:text-primary"
                          data-title-tip="Copy the persistent stage link: a #stage= URL that reopens these refs (and the current tab) anywhere (local files excluded)">
                    <i class="ph text-xl" :class="linkCopied ? 'ph-check' : 'ph-link'"></i>
                  </button>
                  <button @click="clearAll()" :disabled="!items.length" class="btn btn-square btn-ghost btn-sm hover:text-error" data-title-tip="Clear the stage">
                    <i class="ph ph-broom text-xl"></i>
                  </button>
                </div>

                <!-- The dictation bar. Open only while dictating, and it owns
                     no state of its own: the buffer lives in kits/dictate.js
                     and this renders it, the same relation the FAB's Notes tab
                     has to the annotator. The committed text is plain and the
                     hypothesis still being heard is muted italic, so the reader
                     can tell what the engine has settled from what it may yet
                     revise; Stage commits the hypothesis either way, since they
                     have read it. -->
                <!-- data-no-swipe: extending a selection in here is a
                     horizontal drag over nothing scrollable, so the app's view
                     pager cannot infer that this region owns the axis and would
                     page the whole app out from under the gesture. -->
                <!-- Also the handles' LAYER (relative, and it does not clip),
                     so a ball may hang above the text box's first line into the
                     card's own padding rather than being cut off by the box.
                     Its taps are delegated, since the painter rebuilds those
                     elements and a per-element handler would not survive. -->
                <div x-show="dictOpen" x-cloak data-no-swipe x-ref="dictLayer"
                     @pointerdown="dictLayerTap($event)"
                     class="relative border border-base-300 rounded-lg p-2 flex flex-col gap-2">
                  <!-- whitespace-pre-wrap sits on the SPANS, not on this box.
                       A paragraph mark writes \n\n into the buffer so the text
                       needs it, but on the container it also preserves the
                       markup's own indentation as a leading text node, which
                       renders as a first-line indent under the real text.
                       Caught by the headless shot; invisible in the source. -->
                  <!-- Text and pad side by side, the pad on the right where a
                       thumb already rests. Same three-plus-shift arrangement
                       as the annotator's composer, for the same reasons: a
                       vertical key can be tall AND wide where six across a
                       narrow card could only be narrow, and three of them are
                       big enough to hit without looking. -->
                  <div x-show="!dictEdit" class="flex gap-1.5 items-stretch">
                    <!-- Painted by the kit, not by x-text: the buffer, the
                         hypothesis, the caret and the selection all render here
                         exactly as they do in the annotator's composer, because
                         the offsets are the kit's and so are the spans showing
                         them. What this component owns is the gestures. -->
                    <!-- text-lg: this is the surface being dictated INTO, read
                         at arm's length while speaking rather than leaned over,
                         so it runs a size above the card's other type. -->
                    <!-- The height is WHOLE LINES. max-h-40 against a relaxed
                         line-height came to five and a half, so the box ended
                         mid-glyph and the half was the newest line, the one
                         being spoken. 1.75rem lines, six of them. -->
                    <div class="flex-1 min-w-0 min-h-[3.5rem] max-h-[10.5rem] overflow-y-auto text-lg leading-[1.75rem] px-1"
                         @scroll="dictPaint()">
                      <div class="whitespace-pre-wrap" x-ref="dictBody"
                           x-init="dictBind($el)" @contextmenu.prevent></div>
                      <div x-show="!dictText && !dictInterim" class="opacity-40 italic">Listening…</div>
                    </div>
                    <div class="flex flex-col gap-1 w-12 shrink-0">
                      <!-- The stitch key carries a glyph where the others
                           carry their own mark, so the face is two children
                           rather than an x-text: the button that writes a full
                           stop is the button that takes one back, and it tints
                           because it appeared under a thumb aimed at something
                           else. -->
                      <template x-for="(m, i) in dictMarks" :key="i">
                        <button @pointerdown.prevent="dictMark(m)"
                                class="btn btn-sm h-10 min-h-0 px-0 text-xl font-semibold"
                                :class="m === 'stitch' ? 'btn-warning' : ''"
                                :data-title-tip="m === 'stitch' ? 'Undo the sentence break the pause invented: the full stop goes and the capital comes down'
                                        : m === '¶' ? 'New paragraph' : 'Insert ' + m">
                          <i x-show="m === 'stitch'" class="ph ph-arrows-in-line-horizontal"></i>
                          <span x-show="m !== 'stitch'" x-text="m"></span>
                        </button>
                      </template>
                      <!-- Sticky in fact, momentary in feel: a shifted mark
                           drops it the way a phone keyboard does, since the
                           held case is the one asked for by tapping again. -->
                      <!-- While a selection is live this key drops it, which
                           is the way back to the marks: the pad and the
                           selection are one state, so one key ends both rather
                           than leaving a mode with no exit. -->
                      <button @pointerdown.prevent="dictSel ? dictDrop() : (dictShift = !dictShift)"
                              class="btn btn-sm h-8 min-h-0 px-0 font-mono text-sm"
                              :class="dictSel ? 'btn-info btn-outline' : (dictShift ? 'btn-warning' : '')"
                              :data-title-tip="dictSel ? 'Drop the selection' : 'The other three marks'"
                              x-text="dictSel ? '✕' : (dictShift ? 'abc' : '·!¶')"></button>
                      <!-- Backspace joins the pad rather than the bottom row.
                           It is tapped AS YOU GO, at the same rhythm as the
                           marks and by the same thumb, so a row away made the
                           one control reached for mid-sentence the only one to
                           look for. Styled apart, not alike: it is the only key
                           here that destroys rather than inserts. -->
                      <button @pointerdown.prevent="dictBack()"
                              class="btn btn-sm btn-outline btn-error h-10 min-h-0 px-0"
                              data-title-tip="Delete the last word">
                        <i class="ph ph-backspace text-xl"></i>
                      </button>
                    </div>
                  </div>
                  <!-- The keyboard half. Same textarea the annotator's pencil
                       opens, and the same rule: what is typed here is the truth
                       on the way out, so dictation resumes from it. -->
                  <textarea x-show="dictEdit" x-cloak x-ref="dictTa" x-model="dictDraft"
                            rows="3" class="textarea textarea-bordered w-full text-lg leading-relaxed"
                            placeholder="Type the note"></textarea>
                  <!-- flex-wrap, because the row is one control wider in edit
                       mode now that the mic holds its slot, and the sidebar is
                       narrow. Without it Stage was clipped off the right edge
                       rather than moving to a second line. -->
                  <div class="flex flex-wrap items-center gap-2">
                    <!-- In edit mode the mic STAYS and goes dim rather than
                         vanishing. Hiding it collapsed the row and slid the
                         Done button into its place, which is half of why that
                         button read as a live microphone. A dimmed mic holds
                         the slot and says the plain thing: dictation is off. -->
                    <button @click="dictToggle()" :disabled="dictEdit"
                            class="btn btn-square h-11 min-h-0 w-11"
                            :class="dictEdit ? 'btn-ghost opacity-40' : (dictOn ? 'btn-error' : 'btn-ghost')"
                            :data-title-tip="dictEdit ? 'Dictation is paused while you type'
                                             : (dictOn ? 'Recording. Tap to stop.' : 'Resume')">
                      <i class="ph ph-microphone text-2xl"></i>
                    </button>

                    <!-- The pencil is a MODE SWITCH, not a one-way door, which
                         is the annotator's rule: dictation is the default and
                         typing is the other half of one toggle. In edit mode it
                         grows the word DONE and wears a CHECK, green, matching
                         the pin cluster's confirm key. NOT A MICROPHONE and not
                         an amber fill: with the real mic button dimmed beside
                         it, those signals stack into "recording" while the
                         keyboard is open and nothing is being heard. -->
                    <button @click="dictEdit ? dictEditClose() : dictEditOpen()"
                            class="btn h-11 min-h-0 gap-1.5"
                            :class="dictEdit ? 'btn-success btn-outline px-3' : 'btn-ghost btn-square w-11'"
                            :data-title-tip="dictEdit ? 'Done: back to dictation' : 'Type instead (opens the keyboard)'">
                      <i class="ph text-2xl" :class="dictEdit ? 'ph-check' : 'ph-pencil-simple'"></i>
                      <span x-show="dictEdit" class="text-base">Done</span>
                    </button>
                    <!-- The pause record made visible. The kit knows where the
                         silences were, so the breaks are read off the dictation
                         rather than guessed at; the toggle is here because it
                         is a proposal and the reader is the one accepting it. -->
                    <label class="flex items-center gap-1.5 text-base"
                           :class="!dictBreakable ? 'opacity-40' : (dictBreaks ? 'cursor-pointer' : 'opacity-60 cursor-pointer')"
                           :data-title-tip="dictBreakable ? 'Break into paragraphs where you paused longest'
                                   : 'Needs the pause record, which typing replaces'">
                      <input type="checkbox" x-model="dictBreaks" :disabled="!dictBreakable"
                             class="checkbox checkbox-sm">
                      <span>Breaks</span>
                    </label>
                    <div class="grow"></div>
                    <button @click="dictStage()"
                            :disabled="!dictText && !dictInterim && !dictDraft.trim()"
                            class="btn btn-primary h-11 min-h-0 gap-1.5 px-4 text-base">
                      <i class="ph ph-check text-xl"></i>Stage
                    </button>
                  </div>
                  <div x-show="dictErr" class="text-base text-error" x-text="dictErr"></div>
                </div>

                <!-- The one line the removed drop box is replaced by: where
                     the items will appear, saying what puts them there. A
                     tap pastes, as the clipboard button above does, since
                     an empty box reads as the place to put something. -->
                <button x-show="!items.length && !dictOpen && !offers.length" @click="pasteIn()"
                        class="block w-full border border-dashed border-base-300 rounded-lg px-3 py-4 text-center text-base text-base-content/50 cursor-pointer transition-colors hover:border-primary/50 hover:bg-primary/5 hover:text-base-content/70">
                  Paste here, drop a file anywhere, or use Add below.
                </button>

                <!-- WHAT ELSE COULD TAKE THIS. A sibling of the flavors bar
                     below and deliberately not merged into it: that bar offers
                     other readings of one paste, this offers another TOOL for
                     what was already read, and collapsing the two would make
                     "carried" mean two things. Same grammar though, a chip that
                     costs nothing to ignore, because the answer to "should this
                     go to the workbench" is usually no and a dialog would ask
                     it every time.

                     One row per staged item that qualifies, since a stage holds
                     several and only some are transform-shaped. -->
                <div x-show="transformables.length" x-cloak
                     class="border border-secondary/30 bg-secondary/10 rounded-lg px-2.5 py-2 flex flex-col gap-1.5">
                  <div class="flex items-center gap-1.5 text-base text-base-content/60">
                    <i class="ph ph-function text-secondary"></i>
                    <span>Transform could take</span>
                  </div>
                  <div class="flex flex-wrap gap-1">
                    <template x-for="t in transformables" :key="t.key">
                      <button @click="openTransform(t.item)"
                              :data-title-tip="t.title"
                              class="badge badge-outline badge-lg gap-1.5 cursor-pointer hover:badge-secondary h-auto py-1">
                        <i class="ph text-sm" :class="tfBusy ? 'ph-circle-notch animate-spin' : 'ph-arrow-square-out'"></i>
                        <span class="font-mono" x-text="t.item.name"></span>
                        <span class="opacity-50" x-text="t.label"></span>
                      </button>
                    </template>
                  </div>
                </div>

                <!-- WHAT THE PASTE CARRIED, and which of it you want. One copy
                     out of a spreadsheet puts the cells, an HTML table, and a
                     picture of the range on the clipboard at once; a copy off a
                     web page puts the labels in one flavor and the addresses in
                     another. The stage takes the one it always took and this bar
                     is the choice over the rest.

                     EVERY flavor is listed, the taken one ticked. A list of
                     leftovers alone is an ADD list: bringing the html in costs
                     one tap and choosing it INSTEAD costs a tap plus hunting
                     the text down in the list below. A tick that toggles says
                     both in one control.

                     EACH PILL IS TWO CONTROLS, and the second one is the answer
                     to "which of these do I want" that a title tooltip could
                     never give: an eye that shows the actual bytes, an image
                     drawn rather than described. A tooltip is also nothing at
                     all on a phone, which is where this bar mostly gets read,
                     so without the eye the flavor with the addresses in it
                     cannot be opened before you commit to staging it.

                     A bar rather than a dialog: the common case is "take the
                     obvious one and carry on", which a modal would tax to serve
                     the rare one, and this row is also the only place that ever
                     says what a copy actually put on the clipboard. -->
                <div x-show="offers.length" x-cloak
                     class="border border-primary/30 bg-primary/10 rounded-lg px-2.5 py-2 flex flex-col gap-1.5">
                  <!-- THE CLOSE IS A CHECK, not an X. Every tap on a pill has
                       already staged or unstaged its flavor, so closing the bar
                       keeps the stage as it stands; an X that reddened on hover
                       promised an undo it never performed. Green by name rather
                       than text-success, whose winter teal is too pale to find
                       on this tint. -->
                  <div class="flex items-center gap-1.5 text-base text-base-content/60">
                    <i class="ph ph-clipboard-text text-primary"></i>
                    <span>Paste received: select which to stage</span>
                    <div class="grow"></div>
                    <button @click="dismissOffers()" class="text-green-600 text-xl leading-none cursor-pointer"
                            data-title-tip="Done: keep what is staged" aria-label="Done">
                      <i class="ph-fill ph-check-circle"></i></button>
                  </div>
                  <!-- ONE PILL PER FLAVOR, and its menu is what can be done
                       with that flavor. A conversion on a pill of its own puts
                       a derivation beside the formats it is made from; on the
                       flavor it converts, "to markdown" sits
                       next to "copy" and "to base64" and the row stops growing
                       by one pill per verb.

                       The tap still stages and unstages, which is the thing
                       wanted most and the one that should not cost a menu. -->
                  <div class="flex flex-wrap gap-1" x-effect="seedPeeks()">
                    <template x-for="fl in offers" :key="fl.name">
                      <!-- NO overflow-hidden on the badge, which is what the
                           split pill wanted for its corners and what clipped the
                           menu to a 28px box: daisyUI positions dropdown-content
                           absolutely inside the .dropdown, and an ancestor that
                           hides its overflow hides the menu with it. -->
                      <!-- A DERIVED pill is dashed, and stays dashed once it is
                           staged: the border is saying where the thing came
                           from, which does not change, while the tick says
                           whether it is on the stage, which does. A flavor the
                           clipboard carried is solid. -->
                      <div class="badge badge-lg h-auto gap-0 p-0"
                           :class="[flavorStaged(fl) ? 'badge-primary' : 'badge-outline',
                                    fl.label ? 'border-dashed' : '']">
                        <button @click="toggleFlavor(fl)" :data-peek="peekKey(fl)"
                                :data-title-tip="(flavorStaged(fl) ? 'Remove ' : 'Stage ') + fl.name + ' (' + fl.type + ')'"
                                class="flex items-center gap-1.5 px-2.5 py-1 cursor-pointer">
                          <i class="ph text-sm" :class="flavorStaged(fl) ? 'ph-check' : 'ph-plus'"></i>
                          <template x-if="flavorThumb(fl)">
                            <img :src="flavorThumb(fl)" alt=""
                                 class="h-6 w-9 object-cover object-left-top rounded-sm border border-current/30 bg-base-100">
                          </template>
                          <span class="font-mono" x-text="flavorLabel(fl)"></span>
                          <span class="opacity-50" x-text="fmtSize(fl.size)"></span>
                        </button>
                        <div class="dropdown dropdown-bottom dropdown-end self-stretch flex">
                          <button tabindex="0" :data-title-tip="'What to do with ' + fl.name"
                                  class="flex items-center px-1.5 border-l cursor-pointer opacity-60 hover:opacity-100 focus:outline-none focus:opacity-100"
                                  :class="flavorStaged(fl) ? 'border-primary-content/30' : 'border-current/30'">
                            <i class="ph ph-dots-three-outline text-sm"></i>
                          </button>
                          <ul tabindex="0" class="dropdown-content menu menu-sm bg-base-100 rounded-box z-10 mt-1 w-52 p-1 shadow-lg border border-base-300">
                            <template x-for="a in flavorActions(fl)" :key="a.id">
                              <li><a @click="runAction(fl, a); $el.blur()" class="flex items-center gap-2">
                                <i class="ph text-base" :class="a.icon"></i>
                                <span x-text="a.label"></span>
                                <span class="grow"></span>
                                <span class="opacity-50" x-text="a.note || ''"></span>
                              </a></li>
                            </template>
                          </ul>
                        </div>
                      </div>
                    </template>
                  </div>
                </div>
                <!-- THE NOTE EDITOR, one panel above the staged set rather than
                     a field inside a row. A note can be about a ref or about a
                     local file, and those are drawn in two different lists, so
                     one panel is also the only place that serves both without
                     being written twice. Enter inserts a newline, because this
                     is prose; the commit is the button or Cmd/Ctrl-Enter. -->
                <template x-if="noteSubject">
                  <div class="border border-primary/40 rounded-lg bg-base-100 p-2 flex flex-col gap-2">
                    <div class="flex items-center gap-1.5 text-base min-w-0">
                      <i class="ph ph-chat-teardrop-text text-primary shrink-0"></i>
                      <span class="opacity-60 shrink-0">Note on</span>
                      <span class="truncate font-mono"
                            x-text="noteSubject.path || noteSubject.name"></span>
                    </div>
                    <textarea x-ref="noteInput" x-model="noteDraft" rows="4"
                              @keydown.escape.prevent.stop="cancelNote()"
                              @keydown.enter.meta.prevent="commitNote()"
                              @keydown.enter.ctrl.prevent="commitNote()"
                              placeholder="What is this file, and why is it going there?"
                              class="textarea textarea-bordered w-full text-lg sm:text-base leading-relaxed"></textarea>
                    <div class="flex items-center gap-2">
                      <!-- The deposited name, shown rather than explained: the
                           whole convention is that the pair is legible by name,
                           so the one place to prove it is where the note is
                           written. -->
                      <span class="font-mono text-sm opacity-50 truncate"
                            x-text="noteName(noteSubject)"></span>
                      <span class="grow"></span>
                      <button @click="cancelNote()" class="btn btn-ghost btn-sm">Cancel</button>
                      <button @click="commitNote()" class="btn btn-primary btn-sm"
                              x-text="noteDraft.trim() ? 'Save note' : 'Remove note'"></button>
                    </div>
                  </div>
                </template>
                <template x-for="g in groups" :key="g.key">
                  <div class="border border-base-300 rounded-lg bg-base-100 overflow-hidden">
                    <div class="px-2.5 py-1 bg-base-200/60 font-mono text-base flex items-center gap-1.5">
                      <i class="ph ph-git-branch opacity-60 shrink-0"></i><span class="truncate" x-text="g.key"></span>
                      <span class="opacity-40 shrink-0" x-text="'· ' + g.items.length"></span>
                    </div>
                    <div class="p-1">
                      <template x-for="it in g.items" :key="itemKey(it)">
                        <div class="group flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-base-200 text-base">
                          <button @click="view(it)" class="flex items-center gap-1.5 min-w-0 cursor-pointer hover:text-primary text-left">
                            <i class="ph ph-file text-info shrink-0"></i>
                            <span class="truncate font-mono text-base" x-text="it.path"></span>
                          </button>
                          <div class="grow"></div>
                          <!-- A ref takes a note as readily as a local file
                               does, and it is the case where one is worth most:
                               a copied file lands under its own name and the
                               deposit keeps no record of the repo it came from,
                               so without the note's source line the origin
                               is simply gone. Filled where a note exists, so
                               the row says whether there is one to read. -->
                          <button @click="startNote(it)" :data-title-tip="noteLabel(it)"
                                  class="btn btn-ghost w-5 h-5 min-h-0 p-0 shrink-0 hover:text-primary"
                                  :class="noteOf(it) ? 'text-primary opacity-100' : 'opacity-30 hover:opacity-100'">
                            <i :class="noteOf(it) ? 'ph-fill ph-chat-teardrop-text' : 'ph ph-chat-teardrop-text'"></i>
                          </button>
                          <!-- The row's jump-over, at the item's OWN repo@ref
                               rather than the shell's: a stage is cross-repo by
                               construction. -->
                          <a :href="itemGh(it)" :data-peek="itemPeek(it)" target="_blank" rel="noopener"
                             :data-title-tip="itemKey(it) + ' on GitHub'"
                             class="opacity-0 group-hover:opacity-100 focus:opacity-100 text-base-content/30 hover:text-primary transition-opacity shrink-0">
                            <i class="ph ph-github-logo"></i></a>
                          <button @click="rm(it)"
                                  class="btn btn-ghost w-5 h-5 min-h-0 p-0 opacity-30 hover:opacity-100 hover:text-error shrink-0">
                            <i class="ph ph-x"></i>
                          </button>
                        </div>
                      </template>
                    </div>
                  </div>
                </template>

                <div x-show="localItems.length" class="border border-base-300 rounded-lg bg-base-100 overflow-hidden">
                  <div class="px-2.5 py-1 bg-base-200/60 font-mono text-base flex items-center gap-1.5">
                    <i class="ph ph-upload-simple opacity-60 shrink-0"></i><span>local</span>
                    <span class="opacity-40" x-text="'· ' + localItems.length"></span>
                  </div>
                  <div class="p-1">
                    <template x-for="it in localItems" :key="itemKey(it)">
                      <div class="group flex items-center gap-2 px-2 py-1 rounded hover:bg-base-200 text-base">
                        <!-- RENAMING REPLACES THE ROW'S OPENER rather than
                             sitting beside it: the input is the name, in the
                             same place and the same font, so nothing on the
                             row moves when it opens and there is never both a
                             name and a field claiming to be it. Only one row
                             renames at a time, which is what lets the input
                             carry a single x-ref inside an x-for. -->
                        <template x-if="renameId === it.id">
                          <input x-ref="renameInput" x-model="renameDraft" type="text"
                                 @keydown.enter.prevent="commitRename()"
                                 @keydown.escape.prevent.stop="cancelRename()"
                                 @blur="commitRename()"
                                 autocomplete="off" autocapitalize="off" spellcheck="false"
                                 class="input input-bordered input-sm grow min-w-0 font-mono text-lg sm:text-base">
                        </template>
                        <template x-if="renameId !== it.id">
                          <button @click="view(it)" :data-peek="localPeek(it)"
                                  class="flex items-center gap-1.5 min-w-0 grow cursor-pointer hover:text-primary text-left">
                            <!-- A note draws as a note. It is an ordinary local
                                 file and deposits as one, so it keeps its row
                                 rather than hiding inside its subject's, but
                                 the icon says which of the two it is without
                                 reading the name. -->
                            <i class="ph shrink-0"
                               :class="it.isGitChange ? 'ph-git-commit text-primary' : (it.noteFor ? 'ph-chat-teardrop-text text-primary' : 'ph-file-dashed text-warning')"></i>
                            <!-- THE EXTENSION IS DRAWN SEPARATELY so a GUESSED
                                 one can look guessed: dotted where the sniff
                                 chose it, plain where a file, a clipboard MIME
                                 type, or a link payload stated it. Dotted and
                                 NOT dimmed, since dimming an extension makes
                                 it harder to notice and the whole point is to
                                 draw the eye to it. The name is otherwise unchanged, and the
                                 two spans sit inside one truncate box so a long
                                 name still ellipsises as one string. This is
                                 the whole marker: the correction it points at
                                 is the pencil, already one tap to its right. -->
                            <span class="truncate font-mono text-base"><span x-text="nameParts(it)[0]"></span><span
                                  x-text="nameParts(it)[1]"
                                  :class="it.sniffed ? 'underline decoration-dotted underline-offset-2' : ''"></span></span>
                            <span x-show="it.isGitChange" class="badge badge-xs badge-primary font-mono shrink-0">git-change</span>
                            <span class="opacity-50 shrink-0 text-base" x-text="fmtSize(it.size)"></span>
                          </button>
                        </template>
                        <!-- Always drawn at low opacity, never hover-revealed:
                             the ref row's GitHub jump-over can hide behind a
                             hover because the row itself is a link to the same
                             place, but a name that cannot be corrected on a
                             phone is the defect this fixes. -->
                        <!-- A note row carries no bubble of its own: a note
                             about a note is a thing this design has no answer
                             for and no call for. -->
                        <button x-show="renameId !== it.id && !it.noteFor" @click="startNote(it)"
                                :data-title-tip="noteLabel(it)"
                                class="btn btn-ghost w-5 h-5 min-h-0 p-0 shrink-0 hover:text-primary"
                                :class="noteOf(it) ? 'text-primary opacity-100' : 'opacity-30 hover:opacity-100'">
                          <i :class="noteOf(it) ? 'ph-fill ph-chat-teardrop-text' : 'ph ph-chat-teardrop-text'"></i>
                        </button>
                        <button x-show="renameId !== it.id" @click="startRename(it)"
                                :data-title-tip="'Rename (the extension picks the preview mode and rides into the'
                                        + ' deposited path)' + (it.sniffed ? '. This type was guessed from the content.' : '')"
                                class="btn btn-ghost w-5 h-5 min-h-0 p-0 opacity-30 hover:opacity-100 hover:text-primary shrink-0">
                          <i class="ph ph-pencil-simple"></i>
                        </button>
                        <button @click="rm(it)"
                                class="btn btn-ghost w-5 h-5 min-h-0 p-0 opacity-30 hover:opacity-100 hover:text-error shrink-0">
                          <i class="ph ph-x"></i>
                        </button>
                      </div>
                    </template>
                  </div>
                </div>
              </div>

              <!-- ── Add: three pills ────────────────────────────────────────
                   Browse, Recent, and Search share one corpus (addRoots) and
                   one outcome (a staged ref), but they are not one question.
                   Folding them into a single query box put recent files in the
                   same list as the repos you navigate, and a list that is half
                   "places to go" and half "things that happened" reads as
                   neither. They are three panes behind the app's segmented
                   pill, the same control the Stage, Activity, and Map use.

                   The part of one box that was about cost rather than layout
                   survives: BROWSE AND SEARCH SHARE ONE TREE CACHE. Entering
                   a repo reads its tree and Search reads only what is still
                   missing, so browsing pays
                   for searching in advance instead of the two each fetching
                   the same thing. The pill tap is the gate on that cost, which
                   is what a tap is for and what a keystroke is not. -->
              <div class="flex flex-col gap-1.5">
                <div class="flex items-center gap-1 text-base font-semibold uppercase tracking-wide text-base-content/40">
                  Add
                  <div class="grow"></div>
                  <button x-show="addTab === 'recent'" @click="loadRecent(true)" class="btn btn-square btn-ghost btn-sm hover:text-primary" data-title-tip="Refresh recent">
                    <i class="ph text-base" :class="recentLoading ? 'ph-circle-notch animate-spin' : 'ph-arrows-clockwise'"></i>
                  </button>
                  <button @click="recentOpen = !recentOpen" class="btn btn-square btn-ghost btn-sm" data-title-tip="Collapse">
                    <i class="ph ph-caret-down text-base transition-transform" :class="!recentOpen && '-rotate-90'"></i>
                  </button>
                </div>

                <div class="flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit flex-wrap" role="tablist" data-slot="frame:subtabs">
                  <button role="tab" @click="addTab = 'browse'"
                          class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                          :class="addTab === 'browse' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph ph-folder-open text-lg"></i>Browse</button>
                  <button role="tab" @click="addTab = 'recent'"
                          class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                          :class="addTab === 'recent' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph ph-clock-counter-clockwise text-lg"></i>Recent
                    <span x-show="recent.length" class="font-mono text-sm opacity-60" x-text="recent.length"></span></button>
                  <button role="tab" @click="addTab = 'search'; loadAllTrees()"
                          class="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-base font-medium transition-colors"
                          :class="addTab === 'search' ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                    <i class="ph ph-magnifying-glass text-lg"></i>Search</button>
                </div>

                <!-- BROWSE: repos, then folders, then files. Crumbs walk back
                     up; the house returns to the roots. No text input, which is
                     path-picker's rule and its reason: an input invites iOS's
                     focus zoom for what is entirely navigation. -->
                <div x-show="recentOpen && addTab === 'browse' && addScope" class="flex items-center gap-0.5 flex-wrap text-base">
                  <button @click="addUp(-1)" class="px-1.5 py-0.5 rounded hover:bg-base-200 text-base-content/50 hover:text-primary" data-title-tip="All repos">
                    <i class="ph ph-house"></i></button>
                  <template x-for="(c, i) in addCrumbs()" :key="i">
                    <div class="flex items-center gap-0.5 min-w-0">
                      <i class="ph ph-caret-right text-base-content/20 text-sm"></i>
                      <button @click="addUp(i)" class="px-1.5 py-0.5 rounded hover:bg-base-200 truncate font-mono"
                              :class="i === addCrumbs().length - 1 ? 'text-base-content/70' : 'text-base-content/40 hover:text-primary'"
                              x-text="c.label"></button>
                    </div>
                  </template>
                  <div class="grow"></div>
                  <span x-show="addTruncated" class="text-base-content/40" data-title-tip="This repo's tree is too large to list in full">partial</span>
                </div>

                <!-- RECENT: the cross-repo sweep, with its own repo filter.
                     Badges, not tabs: they narrow one list rather than swapping
                     panes, and reading as a different control is the point. -->
                <div x-show="recentOpen && addTab === 'recent' && repoPills().length > 1" class="flex flex-wrap gap-1" data-slot="frame:rail-filter">
                  <template x-for="pl in repoPills()" :key="pl.repo">
                    <button @click="togglePill(pl.repo)"
                            class="badge badge-sm cursor-pointer gap-1 transition-opacity"
                            :class="pillSel === pl.repo ? 'badge-primary' : pillSel ? 'badge-ghost opacity-40' : 'badge-ghost'">
                      <span x-text="shortRepo(pl.repo)"></span>
                      <span class="opacity-60" x-text="pl.n"></span>
                    </button>
                  </template>
                </div>

                <!-- SEARCH: filename-contains across every root repo. 16px
                     below sm so iOS does not zoom on focus, and never
                     autofocused. Matching is local per keystroke; the trees it
                     reads were paid for when this pill was tapped. -->
                <label x-show="recentOpen && addTab === 'search'" class="input input-bordered flex items-center gap-2" data-slot="frame:search">
                  <i class="ph ph-magnifying-glass opacity-50"></i>
                  <input x-model="addQ" type="text" placeholder="File name contains…"
                         autocomplete="off" autocapitalize="off" spellcheck="false"
                         class="grow font-mono text-lg sm:text-base">
                  <button x-show="addQ" @click="addQ = ''" class="opacity-40 hover:opacity-100 shrink-0" data-title-tip="Clear">
                    <i class="ph ph-x-circle"></i></button>
                </label>

                <div x-show="recentOpen && addBusy" class="flex justify-center py-4">
                  <span class="loading loading-dots loading-md opacity-30"></span>
                </div>

                <!-- The cap earns its keep on a phone, where an unbounded list
                     pushes everything below it off the screen. Above lg there
                     is nothing below it to push, so 18rem was cutting the list
                     off against empty page: the same phone measurement the
                     grid track above carried, in the one pane whose whole job
                     is showing rows. It still scrolls, it just stops being the
                     binding constraint before the viewport is. -->
                <div x-show="recentOpen" class="flex flex-col max-h-72 lg:max-h-[28rem] xl:max-h-[34rem] overflow-y-auto overscroll-contain rounded-lg">
                  <template x-for="row in addRows()" :key="row.key">
                    <div class="group flex items-center rounded-lg hover:bg-base-200 transition-colors">
                      <!-- One row shape for all three panes, and the icon says
                           what the tap does: a caret descends, a plus stages, a
                           check unstages. The GitHub jump rides beside the
                           button, since an anchor inside a button is not a
                           control. -->
                      <button @click="addPick(row)"
                              class="flex items-center gap-2.5 px-2 py-1.5 min-w-0 flex-1 text-left">
                        <i class="ph text-lg shrink-0" :class="addRowIcon(row)"></i>
                        <div class="min-w-0 flex-1">
                          <div class="flex items-baseline justify-between gap-2">
                            <span class="truncate font-mono text-base" x-text="row.label"></span>
                            <span x-show="row.date" class="shrink-0 text-base opacity-50" x-text="ago(row.date)"></span>
                          </div>
                          <div x-show="row.sub" class="truncate font-mono text-base opacity-50"
                               :data-title-tip="row.title" x-text="row.sub"></div>
                        </div>
                        <i x-show="row.kind === 'repo' || row.kind === 'dir'"
                           class="ph ph-caret-right text-base-content/20 shrink-0"></i>
                      </button>
                      <a x-show="row.kind === 'file'" :href="itemGh(row)" :data-peek="itemPeek(row)" target="_blank" rel="noopener"
                         :data-title-tip="row.title + ' on GitHub'"
                         class="px-2 py-1.5 opacity-0 group-hover:opacity-100 focus:opacity-100 text-base-content/30 hover:text-primary transition-opacity shrink-0">
                        <i class="ph ph-github-logo"></i></a>
                    </div>
                  </template>

                  <div x-show="addErr" class="px-2 py-1.5 text-base text-error whitespace-pre-wrap" x-text="addErr"></div>
                  <div x-show="addEmpty" class="py-4 text-center text-base text-base-content/50" x-text="addEmpty"></div>
                </div>
              </div>
            </div>
          </div>

          <!-- THE PREVIEW IS NOT HERE. It is a swipe-deck takeover, opened from
               readerAt() below and mounted on document.body by the kit, so
               there is no markup for it in this template. kits/swipe-deck.js
               owns the header title and subtitle, the touch swipe, the arrow
               keys, the jump-out link, history-backed dismissal and correct
               nesting. -->

          <!-- Whole-view drag cue: purely visual (pointer-events-none), so the
               drop lands on the root handler beneath it. -->
          <div x-show="_dragDepth > 0" x-cloak
               class="pointer-events-none absolute inset-0 z-40 rounded-xl border-2 border-dashed border-primary bg-primary/10 flex items-center justify-center">
            <div class="flex items-center gap-2 text-primary font-medium">
              <i class="ph ph-tray-arrow-down text-2xl"></i>Drop to stage
            </div>
          </div>
        </div>`,

      destSpec: '',
      // The reader is a POSITION in the stage: { i, name, note }. The deck
      // owns the walking, so this is all the component still needs to know:
      // which item the header is naming. `_rDeck` is the kit's handle, and its
      // being null is also the test for "closed", since the deck can be
      // dismissed four ways (✕, Escape, Back, a parent cascading) and onClose
      // is the only one of them this component sees.
      //
      // `_cmpDeck` is the COMPARISON, one level down when it is open. It is a
      // second handle rather than a mode on the first, so that leaving it means
      // going back rather than toggling: see openCompare.
      reader: null,
      _rDeck: null,
      _cmpDeck: null,
      // ── What the sidebar is told ────────────────────────────────────────
      // The reader says which staged file is on screen through the subject
      // channel (kits/subject-channel.js), the same channel toss-render stamps
      // and the file deck announces on. That is what makes the drawer's Render
      // tab name the file being READ rather than the app hosting it: its
      // path picker roots at that repo and ref, its github menu aims at that
      // blob, its guide pane reads that ref's PR.
      //
      // ONE CHANNEL FOR THE READER'S WHOLE LIFE, not one per open. A deck taken
      // down to be rebuilt around a changed set (_rDrop(true)) is not the
      // reader leaving, and a channel closed and reopened there would snapshot
      // its own announcement as the thing to put back.
      //
      // NO `base`, deliberately, and that is the one field a deck announces and
      // this does not. `base` is what raises the drawer's compare bar, whose
      // pick travels back on `__compareRef` for the CARDS to read. The stage
      // owns its comparison (compareWith, a pick from the staged set) and reads
      // no such global, so announcing a base would put a second compare control
      // in the drawer that changes nothing on screen. The comparison stays
      // where the position lives; the drawer gets everything else.
      _rChan: null,
      // Why a position renders nothing, kept per index rather than only on the
      // active slide: the deck builds neighbours too, so a slide reporting its
      // own outcome straight onto `reader` would let slide i+1 overwrite what
      // slide i said. `reader.note` is this map read at the active index.
      _rNotes: {},
      // A local item's name is authored nowhere: a drop takes the file's own
      // name, a paste and a dictation get one sniffed from the first few
      // characters, and that guess is what the deposit writes. `renameId` is
      // the one row whose name is open for editing; `renameDraft` is its value
      // until Enter or a blur commits it.
      renameId: null,
      renameDraft: '',
      // The note editor is keyed on the SUBJECT'S KEY rather than on an id,
      // because a note can be about a ref as readily as about a local file and
      // only a ref has no id. One subject edits at a time, which is what lets
      // the panel below keep a single x-ref.
      noteId: null,
      noteDraft: '',
      recent: [],          // [{repo, ref, path, date}] merged across root repos
      recentOpen: true,    // header toggles; the list scrolls inside its box
      recentLoading: false,
      _recentLoaded: false,
      // ── Add: three panes ───────────────────────────────────────────────
      // Browse (addScope), Recent (pillSel), Search (addQ). Each pane owns its
      // own state and reads none of the others': they are three questions, and
      // the template above says why one box cannot ask them.
      addTab: 'recent',    // 'browse' | 'recent' | 'search'
      addQ: '',            // Search only
      addScope: null,      // Browse only: null | {repo, ref, dir}
      pillSel: '',         // Recent only: single-select repo filter ('' = all)
      // One recursive tree per repo, keyed by repo, filled from either
      // direction: descending into a repo loads its tree, and the deep search
      // loads whatever is still missing. Sharing the cache is what makes the
      // escalation get cheaper the more you have browsed.
      trees: {},           // {repo: {paths:[…], truncated:bool}}
      treeErrs: {},        // {repo: why its last read failed}; cleared by a read that works
      treeBusy: '',        // repo whose tree is in flight (descent)
      deepBusy: false,     // the escalation is in flight (all remaining repos)
      diffA: 0, diffB: 0,  // staged-item indexes for the compare shown NOW
      // One resolved compare per BUILT slide of the COMPARISON deck, keyed by
      // slide index. That deck mounts three slides at once and each one's pair
      // is its own, so this is what keeps them from racing over the fields
      // above. Emptied with the deck; a released slide drops its entry with it.
      _cmpDiffs: {},
      diffRows: null,      // [{t:'ctx'|'add'|'del', line}] | null
      diffStat: '',
      diffBusy: false,
      diffCopied: false,
      promptCopiedIdx: -1,
      linkPrompts: [],     // bespoke review asks carried on the opening #stage= link
      linkMode: '',        // the opening link's intent: 'diff', 'read', or ''
      _linkCmp: '',        // a link's compare pick, held until its item is staged
      _dragDepth: 0,       // whole-view drag counter (nested enter/leave safe)
      _autoDiffed: false,  // a diff-mode link auto-runs its diff once
      _diffTextA: '', _diffTextB: '',  // the two sides' text from the last runDiff
      _diffOps: null, _diffAl: null, _diffBl: null,  // and its alignment, for the patch
      sending: false,
      sendArmed: false,
      resolvedDest: null,   // destination after any inbox resolution, for the label
      _inboxCache: {},      // repo -> box|null, one manifest read per repo per session
      // Errands: what the courier can fetch from a page no session reaches.
      // Lazily loaded, because an unopened panel should cost no request.
      errandsOpen: false,
      errands: [],          // every open errand, normalized by kits/errands.js, plus card state
      errandsLoading: false,
      errandsErr: '',
      errandFocus: ERRAND_BOOT,   // the card a ?errand= link opened
      errandTab: '',        // the errand tab picked by hand; a new focus clears it
      lastSend: null,       // what the last deposit did, read by an errand's send-and-close
      // The courier intake: this window opened as a popup by the courier
      // bookmarklet, receiving a page's material by postMessage. Plain data
      // only; the opener window is never held in reactive state.
      courier: null,        // { host, url, links, errand, state, note }
      pointer: '',          // the bookmarklet source, read from the same place
      pointerCopied: false,
      sendStatus: '',
      linkCopied: false,
      // Dictation. `dictText` and `dictInterim` are mirrors the kit writes; the
      // buffer itself lives in the handle, never here.
      dictOpen: false,
      dictOn: false,
      dictText: '',
      dictInterim: '',
      dictBreaks: true,
      dictErr: '',
      dictEdit: false,     // keyboard mode; dictDraft is the textarea's value
      dictDraft: '',
      dictShift: false,    // the pad's second set
      dictArmed: null,     // 'start' | 'end' while a selection handle is armed
      // The pad's face turns on where the RANGE is, and the range lives in the
      // kit rather than in this component, so nothing reactive changes when the
      // caret moves: `dictText` is assigned the same string and a reactive set
      // to an equal value notifies nobody. This counter is what a binding
      // depends on instead. Bumped in dictPaint(), which every gesture already
      // ends with, so the beat and the paint cannot fall out of step.
      dictBeat: 0,
      _dict: null,
      _dictHost: null,
      _dictStyled: false,
      _dictResume: false,  // was the engine live when the keyboard opened?
      // The concatenated block and its content cache (keyed by itemKey, so a
      // remove/re-add never refetches). Rebuilt whenever the stage changes.
      bundleText: '',
      bundleBusy: false,
      bundleCopied: false,
      _cache: {},
      // The Stage's standing desktop allocation. Null means the fluid CSS
      // default above; once moved it becomes the percentage occupied by the
      // right-hand staged-items pane. The gesture and accessibility contract
      // stay in kits/drag-splitter.js, shared with the swipe-deck.

      init() {
        this.$root.__stager = this;
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        // The Recent sweep can just run: the bench mounts on the first visit to
        // the Stage (estate.js latches its x-if), not hidden at page load, so
        // reaching here already means the view is being looked at. It is the
        // Add box's landing content, and the only read the box makes without
        // being asked; the per-repo trees behind browsing and the deep search
        // are both pulled on a tap. Cached until the header's refresh.
        this.loadRecent();
        // Its re-read, declared (kits/view-declarations.js): the FAB's Refresh
        // section and Ctrl or Cmd+R run what the bundle row's Refresh runs.
        // The bench stays mounted once opened, so nothing forgets it.
        // THE VIEW'S DATA MODEL (kits/view-declarations.js): what one row is and
        // what the rows are built from, for the FAB sidebar's Data tab and
        // docs/view-models.csv. node/test/view-models.test.mjs holds it to this code.
        window.ViewDeclarations?.declare?.('stage', { model: /* view-model */ {
          tabs: [
            { tab: '',
              shape: 'collection', row: 'One staged file: a repository file, or a local file, paste or note.',
              key: 'repository, ref and path; for a local item, the key itemKey() gives it',
              sources: [
                { source: 'memory:the browser store\'s stage array', kind: 'browser', role: 'base', note: 'filled from a #stage= link, a drop or paste, the Add box, a branch\'s changed files staged from Branches, or the courier' },
                { source: '{repo}:.web-tools.json', kind: 'file', role: 'base', note: 'seeds an empty stage from the open repository\'s stage.files; the shell read the file' },
              ],
            },
            { tab: 'errands',
              shape: 'collection', row: 'One open errand, a request a session filed for this browser to carry out.',
              key: 'the errand id',
              sources: [
                { source: 'mehrlander/web-tools-private:errands/requests/', kind: 'file', role: 'base', note: 'read on the registry\'s background branch, not main' },
                { source: 'mehrlander/web-tools-private:errands/results/', kind: 'file', role: 'joined', on: 'file name', note: 'only excludes a request that has a result; read on the registry\'s background branch, not main' },
                { source: '{owner}/{repo}:{script}', kind: 'file', role: 'joined', on: 'the script address in the errand\'s run field', note: 'the script\'s text' },
                { source: 'memory:the browser store\'s stage array', kind: 'browser', role: 'joined', on: 'the errand id a staged file is tagged with, else every untagged text file', note: 'the check on a row: whether what is staged is what the errand asked for' },
              ],
            },
          ],
        } /* /view-model */ });
        window.ViewDeclarations?.declare?.('stage', { refresh: [{
          label: 'Read the staged files again', kind: 're-read', run: () => this.rebuild() }] });
        // Same reasoning as loadRecent: mounting means the Stage is being looked
        // at, and an ask nobody sees is the failure the whole channel exists to
        // prevent.
        this.loadErrands();
        // `?view=stage&tab=errands` opens the errand panel on arrival, which is
        // where the courier sends you when you fire it on our own origin and it
        // has nothing to run on the page you are reading.
        if (window.__app?.stageTab === 'errands') this.toggleErrands();
        // A drop taken elsewhere in the app names the item it staged; the
        // bench is usually mounting BECAUSE of that drop, so the standing key
        // is read here and the watcher covers the warm case.
        this.focusFromStore();
        this.$watch(() => Alpine.store('browser').stageFocus, () => this.focusFromStore());
        this.$watch(() => Alpine.store('browser').stageCompare, () => this.focusFromStore());
        this.$watch(() => window.__app?.view, view => { if (view === 'stage') this.focusFromStore(); });
        // The repo's .web-tools.json manifest (probed by the shell) can carry
        // a durable staged-files list; fold it in whenever a config lands.
        this.$watch(() => Alpine.store('browser').config, cfg => this.seedStage(cfg));
        this.seedStage(Alpine.store('browser').config);
        // Keep the concatenated block in step with the stage. Newly-added
        // items fetch once (cache); removed items just drop out of the join.
        this.$watch(() => this.items.map(it => this.itemKey(it)).join('|'), () => this.ensureBundle());
        this.ensureBundle();
        // The pair is resolved from the position and the reader's
        // pick (readerPair), so nothing here chooses one. This only CLAMPS: an
        // item removed under an open diff must not leave an index pointing past
        // the end. And it drops a PICK whose item has left the stage, which
        // readerPair would already fall back from; forgetting the key as well
        // is what stops the picker showing a choice that no longer resolves.
        const clampPair = () => {
          const n = this.items.length;
          // A link's pick, taken the moment its item is actually staged. Once
          // taken it is forgotten, so a later removal falls back to the
          // neighbour rather than the link re-asserting a choice about a set
          // the reader has since changed.
          if (this._linkCmp && this.items.some(it => this.itemKey(it) === this._linkCmp)) {
            this.compareKey = this._linkCmp;
            this._linkCmp = '';
          }
          if (this.diffA >= n) { this.diffA = 0; this.invalidateDiff(); }
          if (this.diffB >= n) { this.diffB = Math.max(0, n - 1); this.invalidateDiff(); }
          if (this.compareKey && this.compareIndex() < 0) this.compareKey = '';
        };
        this.$watch(() => this.items.map(it => this.itemKey(it)).join('|'), clampPair);
        clampPair();
        // The opening #stage= link carries commentary and, optionally, a diff
        // intent (the shell seeds the refs from the same hash and leaves it in
        // place). Read both once: the bespoke prompts show first in the panel,
        // and a mode=diff link OPENS THE PREVIEW ON ITS DIFF once the two items
        // have landed (the shell seeds them after mount). The diff lives in the
        // reader, so the link's intent is served by putting the reader in front
        // of it rather than by selecting anything on the page.
        // AN AIM HANDED OVER BEFORE THE BENCH MOUNTED. The viewer's reception
        // stages an extract and opens the stage in one gesture, and the bench
        // mounts on the way in, after the call that aimed it; so the aim is
        // parked on the store and read here, once, ahead of the link's.
        try {
          const pending = Alpine.store('browser').stageAim;
          if (pending && !this.destSpec.trim()) { this.destSpec = pending; Alpine.store('browser').stageAim = ''; }
        } catch { /* no store, no aim */ }
        try {
          const lk = window.StageLink.read(location);
          this.linkPrompts = lk.prompts;
          this.linkMode = lk.mode;
          // THE READING THE SENDER WAS ON. `view` applies immediately, since it
          // is a preference and needs no set to resolve against. `cmp` is held
          // until the items are there: a link seeds its stage asynchronously,
          // and compareIndex would not find the item yet. It is applied by the
          // same watcher that clamps the pair, which already runs on every
          // change to the set, so a pick naming something the link did not
          // carry simply never resolves and the neighbour default stands.
          if (lk.view) this.cmpView = lk.view;
          if (lk.cmp) this._linkCmp = lk.cmp;
          // A dest-carrying link opens the stage already aimed (the branch
          // page's add-file plus): the send field prefills, the user still
          // stages content and taps send themselves. A destination the user
          // already typed wins.
          if (lk.dest && !this.destSpec.trim()) this.destSpec = lk.dest;
          // Local text carried in the fragment: decoded after mount (gzip is
          // async) and appended to whatever the shell seeded, so a link that
          // is nothing but a paste reopens as that paste.
          if (lk.gz) {
            window.StageLink.decodeLocals(lk.gz).then(locals => {
              if (!locals.length) return;
              const s = Alpine.store('browser');
              const have = new Set(this.localItems.map(it => it.name));
              const fresh = locals.filter(l => !have.has(l.name)).map(l => textItem(l.name, l.text));
              if (fresh.length) s.stage = [...this.items, ...fresh];
            }).catch(() => {});
          }
          if (lk.take) this.takeFromLink(lk);
        } catch {}
        this.courierIntake();
        window.addEventListener('errand-result', (ev) => this.errandResult(ev.detail));
        // A `read` link opens on the first file rather than on Out, since its
        // whole intent is that file: a script or a document handed over to be
        // read and copied, usually as `#gz=` text, which lands asynchronously.
        const autoDiff = () => {
          if (this._autoDiffed) return;
          if (this.linkMode === 'diff' && this.items.length >= 2) {
            this._autoDiffed = true;
            this.readerAt(0, 'diff');
          } else if (this.linkMode === 'read' && this.items.length >= 1) {
            this._autoDiffed = true;
            this.readerAt(0);
          }
        };
        this.$watch(() => this.items.length, autoDiff);
        autoDiff();
        const checkGitChange = () => {
          if (this.gitChangeItem) {
            this.verifyGitChange();
            const env = this.gitChangeEnv;
            if (env?.repository && env?.proposed_branch && (!this.destSpec?.trim() || this.destSpec === this._lastGitChangeDest)) {
              this._lastGitChangeDest = env.repository + '@' + env.proposed_branch;
              this.aim(this._lastGitChangeDest);
            }
          }
        };
        this.$watch(() => this.gitChangeItem, checkGitChange);
        checkGitChange();
        // THE PASTE LISTENER IS THE HOST'S, and its absence here is deliberate.
        // A window listener registered here would have to gate on
        // `view === 'stage'`, which makes the gesture work only on the view you
        // are pasting INTO and only after the bench has mounted. The fold is
        // window.StageIntake.takePaste and the app owns the gesture,
        // the way it already owns the drop. A second listener here could not
        // coordinate with it in any
        // case: window listeners fire in registration order, the shell's
        // init() runs at boot and this component mounts on the first visit to
        // an estate view, so the shell is always first and `defaultPrevented`
        // would never be set by the time it read it.
      },

      // ── GIT CHANGE HANDOFF ────────────────────────────────────────────────
      gitChangeVerified: 'idle',
      gitChangeVerificationError: '',
      gitChangeApplyArmed: false,
      gitChangeApplying: false,
      gitChangeApplyStatus: '',
      gitChangeApplyError: '',
      gitChangeCommitResult: null,
      gitChangePrCreated: null,
      gitChangeCreateBranch: true,
      gitChangeOpenDraftPr: true,
      gitChangeInstructionsCopied: false,
      gitChangeLinkCopied: false,
      gitChangeLinkError: '',

      get gitChangeItem() {
        return this.items.find(it => it.isGitChange || (it.local && it.isText && window.StageIntake?.isGitChange?.(it.text))) || null;
      },

      get gitChangeEnv() {
        const it = this.gitChangeItem;
        if (!it || !it.text) return null;
        try {
          return JSON.parse(it.text);
        } catch {
          return null;
        }
      },

      armGitChangeApply() {
        this.gitChangeApplyArmed = true;
        this.sendArmed = true;
      },

      disarmGitChangeApply() {
        this.gitChangeApplyArmed = false;
        this.sendArmed = false;
      },

      async verifyGitChange() {
        const env = this.gitChangeEnv;
        if (!env) {
          this.gitChangeVerified = 'idle';
          return;
        }
        this.gitChangeVerified = 'verifying';
        this.gitChangeVerificationError = '';
        try {
          if (!window.GitChange && window.gh?.load) await window.gh.load('kits/git-change.js');
          if (!window.GitChange) throw new Error('GitChange kit unavailable');
          const res = await window.GitChange.verifyEnvelope(env);
          if (res.valid) {
            this.gitChangeVerified = 'verified';
          } else {
            this.gitChangeVerified = 'mismatch';
            this.gitChangeVerificationError = res.error || 'Checksum mismatch';
          }
        } catch (e) {
          this.gitChangeVerified = 'mismatch';
          this.gitChangeVerificationError = e.message || String(e);
        }
      },

      copyGitChangeText(text, toastMsg) {
        if (!text) return;
        const toast = Alpine.store('toast');
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(text)
            .then(() => toast?.('copy', toastMsg || 'Copied to clipboard', 'alert-success', 2000))
            .catch(() => toast?.('warning', 'Clipboard write failed', 'alert-error', 3000));
        }
      },

      downloadGitChangeEnvelope() {
        const it = this.gitChangeItem;
        if (!it || !it.text) return;
        const blob = new Blob([it.text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = it.name || 'change.git-change.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      },

      downloadGitBundle() {
        const env = this.gitChangeEnv;
        if (!env || !env.payload?.data) return;
        try {
          const bytes = window.GH.decodeBytes(env.payload.data);
          const blob = new Blob([bytes], { type: 'application/octet-stream' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          const branch = env.proposed_branch || 'change';
          const slug = (branch.replace(/^[^/]+\//, '') || 'change').replace(/[^a-zA-Z0-9._-]/g, '-');
          a.download = slug + '.git-bundle';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        } catch (e) {
          Alpine.store('toast')?.('warning', 'Bundle download failed: ' + e.message, 'alert-error', 4000);
        }
      },

      copyGitChangeInstructions() {
        const env = this.gitChangeEnv;
        if (!env) return;
        const branch = env.proposed_branch || 'feature-branch';
        const slug = (branch.replace(/^[^/]+\//, '') || 'change').replace(/[^a-zA-Z0-9._-]/g, '-');
        const bundleFile = slug + '.git-bundle';
        const text =
`# Apply Git Change via CLI:
# 1. Download ${bundleFile}
# 2. In your local repository clone:
git fetch ${bundleFile} refs/heads/${branch}:${branch}
git checkout ${branch}`;
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(text).then(() => {
            this.gitChangeInstructionsCopied = true;
            setTimeout(() => { this.gitChangeInstructionsCopied = false; }, 2500);
          });
        }
      },

      async copyGitChangeStageLink() {
        const it = this.gitChangeItem;
        if (!it) return;
        this.gitChangeLinkError = '';
        try {
          const base = (typeof location !== 'undefined' && location.origin && location.pathname)
            ? (location.origin + location.pathname)
            : '';
          const url = await window.StageLink.mintWithLocals([it], base);
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(url);
            this.gitChangeLinkCopied = true;
            setTimeout(() => { this.gitChangeLinkCopied = false; }, 2500);
          }
        } catch (e) {
          this.gitChangeLinkError = e.message || 'Link too large for URL fragment';
          Alpine.store('toast')?.('warning', this.gitChangeLinkError, 'alert-warning', 4000);
        }
      },

      async executeGitChangeApply(destOverride) {
        if (this.gitChangeApplying || this.sending) return;
        const env = this.gitChangeEnv;
        if (!env) return;

        const gh = this.gh || Alpine.store('browser').gh;
        if (!gh || !gh.token) {
          Alpine.store('toast')?.('warning', 'GitHub authentication token required to apply changes', 'alert-error', 5000);
          return;
        }

        this.gitChangeApplying = true;
        this.sending = true;
        this.gitChangeApplyStatus = this.sendStatus = 'Verifying change package...';
        this.gitChangeApplyError = '';

        try {
          if (!window.GitChange && window.gh?.load) await window.gh.load('kits/git-change.js');
          if (!window.GitChange) throw new Error('GitChange kit unavailable');

          const repo = destOverride?.repo || env.repository;
          const branch = destOverride?.ref || env.proposed_branch;

          if (branch === 'main' || branch === 'master') {
            throw new Error('Refusing to write directly to default branch: ' + branch);
          }

          const targetGh = (gh.repo === repo) ? gh : new gh.constructor({ token: gh.token, repo, ref: branch });

          // The base is read where the commit lands, whatever repo is on screen.
          const inspected = await window.GitChange.inspectChange(env, {
            baseTree: (await targetGh.req('git/commits/' + env.base)).tree.sha,
            fetchBaseTree: async (sha) => (await targetGh.req('git/trees/' + sha)).tree,
            fetchBaseBlob: (sha) => targetGh.req('git/blobs/' + sha),
          });

          if (!targetGh.commitFiles && window.gh?.load) await window.gh.load('gh-transfer.js');
          if (!targetGh.commitFiles) throw new Error('gh-transfer.js not available');

          this.gitChangeApplyStatus = this.sendStatus = 'Extracting changed files...';
          const filesToCommit = [];
          for (const f of inspected.changedFiles) {
            // A deleted path has a null sha, and a file that only moved has a
            // sha and no bytes: its blob is in the repo already.
            const obj = inspected.objects.get(f.sha);
            filesToCommit.push({
              path: f.path,
              mode: f.mode || '100644',
              sha: f.sha,
              bytes: obj?.data || null,
            });
          }

          let commitMessage = (env.commit && env.commit.message) || env.commit?.subject || 'Apply git change';
          const trailer = 'Co-Authored-By: Codex <codex@openai.com>';
          if (!commitMessage.includes(trailer)) {
            commitMessage = commitMessage.trimEnd() + '\n\n' + trailer + '\n';
          }

          this.gitChangeApplyStatus = this.sendStatus = 'Committing to ' + repo + '@' + branch + '...';
          const commitResult = await targetGh.commitFiles(filesToCommit, {
            branch,
            message: commitMessage,
            refuseDefaultBranch: true,
            requireBaseCommit: env.base,
            expectedTree: env.expected_tree,
            createBranchIfAbsent: this.gitChangeCreateBranch,
            baseCommit: env.base,
            onProgress: (done, total, path, phase) => {
              const msg = phase === 'ok' ? 'Uploaded ' + done + '/' + total + ' files' : 'Uploading ' + path + '...';
              this.gitChangeApplyStatus = this.sendStatus = msg;
            }
          });

          this.gitChangeCommitResult = commitResult;

          if (commitResult.alreadyApplied) {
            const msg = 'Branch ' + branch + ' already has tree ' + env.expected_tree.slice(0, 8);
            this.gitChangeApplyStatus = this.sendStatus = msg;
            Alpine.store('toast')?.('info', 'Branch ' + branch + ' is already up-to-date', 'alert-info', 4000);
          } else {
            const msg = 'Committed ' + commitResult.sha.slice(0, 8) + ' to ' + branch;
            this.gitChangeApplyStatus = this.sendStatus = msg;
            Alpine.store('toast')?.('success', 'Applied commit ' + commitResult.sha.slice(0, 8) + ' to ' + branch, 'alert-success', 4000);
          }

          if (this.gitChangeOpenDraftPr && targetGh.createPull) {
            this.gitChangeApplyStatus = this.sendStatus = 'Opening draft PR...';
            const prOpts = {
              title: env.draft_pr?.title || env.commit?.subject || ('Changes for ' + branch),
              body: env.draft_pr?.body || ('Automated git change handoff applied via Web Tools Stage.\n\n' + commitMessage),
              base: env.draft_pr?.base || 'main',
              head: branch,
              draft: true,
            };
            const pr = await targetGh.createPull(prOpts);
            this.gitChangePrCreated = pr;
            if (pr.alreadyExists) {
              const prMsg = ' (PR #' + pr.number + ' already exists)';
              this.gitChangeApplyStatus += prMsg;
              this.sendStatus += prMsg;
            } else {
              const prMsg = ' (PR #' + pr.number + ' created)';
              this.gitChangeApplyStatus += prMsg;
              this.sendStatus += prMsg;
              Alpine.store('toast')?.('git-pull-request', 'Opened draft PR #' + pr.number, 'alert-success', 5000);
            }
          }

          this.gitChangeApplyArmed = false;
          this.sendArmed = false;
        } catch (err) {
          this.gitChangeApplyError = err.message || String(err);
          this.sendStatus = '';
          Alpine.store('toast')?.('warning', 'Apply failed: ' + this.gitChangeApplyError, 'alert-error', 6000);
        } finally {
          this.gitChangeApplying = false;
          this.sending = false;
        }
      },

      // Whether to offer dictation at all. A getter, not an init-time field:
      // asked of the window directly so the button is decided before the kit
      // is loaded (it arrives on the first tap), and read at render so nothing
      // depends on a recognizer existing at the instant init() ran.
      get dictAvail() {
        return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
      },

      // Whole-view file intake: a drop anywhere on the view, or the Browse
      // button. The fold is the shared intake's; what the VIEW adds is the
      // look: one file dropped opens on itself, since the reason to drop a
      // file here is to see it. A batch does not, because a modal over a set
      // nobody has seen listed is the wrong first look at it.
      async onPageDrop(e) {
        this._dragDepth = 0;
        const files = Array.from(e.dataTransfer?.files || []);
        if (files.length === 1 && await window.__app?.takeCorrespondenceFile?.(files[0])) return;
        if (!files.length && await window.__app?.takeCorrespondence?.(e.dataTransfer?.getData('text') || '', { source: 'drop' })) return;
        const added = await takeDrop(e.dataTransfer);
        if (added.length === 1) this.view(added[0]);
      },
      async ingestFile(file, as) { return takeFile(file, as); },
      onBrowse(e) {
        const input = e.target;
        if (input.files) for (const f of input.files) this.ingestFile(f);
        input.value = '';   // let the same file re-trigger a change next time
      },

      get items() {
        return Alpine.store('browser').stage || [];
      },
      // Ref items (repo/ref/path) vs local (dropped) items, split for the two
      // renderers and the two deposit paths.
      get refItems() { return this.items.filter(it => !it.local); },
      // A NOTE SITS DIRECTLY UNDER ITS SUBJECT rather than wherever the intake
      // appended it, since the pair is the unit a reader is looking at. A note
      // about a REF has no row to sit under here, because the ref groups are
      // drawn above this list, so it trails under its own name, which carries
      // the subject's path and therefore says what it is about.
      get localItems() {
        const all = this.items.filter(it => it.local);
        const notes = all.filter(it => it.noteFor);
        const placed = new Set();
        const out = [];
        for (const it of all) {
          if (it.noteFor) continue;
          out.push(it);
          for (const n of notes) {
            if (n.noteFor === this.itemKey(it)) { out.push(n); placed.add(n); }
          }
        }
        return out.concat(notes.filter(n => !placed.has(n)));
      },
      get groups() {
        const map = new Map();
        for (const it of this.refItems) {
          const key = it.repo + (it.ref ? '@' + it.ref : '');
          if (!map.has(key)) map.set(key, { key, repo: it.repo, ref: it.ref || '', items: [] });
          map.get(key).items.push(it);
        }
        return [...map.values()];
      },
      get targets() {
        return Alpine.store('browser').config?.stage?.targets || [];
      },
      get sendLabel() {
        if (this.sending) return 'Sending…';
        if (this.gitChangeItem) {
          if (!this.sendArmed) return 'Apply patch';
          const branch = this.resolvedDest?.ref || this.gitChangeEnv?.proposed_branch || 'branch';
          return 'Apply to ' + branch + ' ?';
        }
        if (!this.sendArmed) return 'Send';
        const d = this.resolvedDest;
        // Naming the resolved directory matters most when the user did not
        // type it: an inbox redirect the reader cannot see is a surprise.
        return d && d.dir ? 'Send to ' + d.dir + '/ ?' : 'Sure?';
      },

      // The destination repo's declared inbox, read from ITS manifest (the
      // receiver owns the landing spot). Cached per repo for the session, and
      // failure-tolerant: no manifest, no inbox, no problem, the deposit lands
      // at the root as it always did.
      async receiverInbox(repo) {
        if (!window.RepoAddress) return null;
        if (this._inboxCache[repo] !== undefined) return this._inboxCache[repo];
        let box = null;
        try {
          const cfg = JSON.parse((await this.srcGh(repo, '').get('.web-tools.json')).text);
          box = window.RepoAddress.box(cfg, 'inbox', repo);
        } catch { box = null; }
        this._inboxCache[repo] = box;
        return box;
      },

      // The declared destinations across the picker's repos: each repo's own
      // inbox, then each of its projects'. Read from the shell's config cache,
      // which is one pass at load and already in memory (branch-brief reads the
      // same key), so the strip costs no fetches and needs no cache of its own.
      // receiverInbox above stays the resolver for a deposit that names no
      // folder; this is the reverse direction, showing the boxes BEFORE the
      // send rather than naming one on the armed button after it.
      //
      // The open repo's live config wins over the cache, same rule
      // repoProjects follows: inside a repo the honest answer is the manifest
      // on the ref you are standing on.
      get destPills() {
        const shell = window.__app;
        if (!shell || !window.RepoAddress) return [];
        const s = Alpine.store('browser');
        const out = [];
        const seen = new Set();
        const push = (label, kind, box) => {
          if (!box || !box.repo) return;
          const spec = box.repo + (box.ref ? '@' + box.ref : '') + ':' + (box.dir || '');
          if (seen.has(spec)) return;
          seen.add(spec);
          out.push({ label, kind, spec, dir: box.dir || '(root)' });
        };
        for (const r of this.pickerRoots()) {
          const cfg = (r.repo === s.repo && s.config) ? s.config : shell.estateConfigs?.[r.repo];
          if (!cfg) continue;
          push(r.repo.split('/').pop(), 'repo', window.RepoAddress.box(cfg, 'inbox', r.repo));
          for (const p of (shell.repoProjects?.(r.repo, cfg) || [])) push(p.label, 'project', p.inbox);
        }
        return out;
      },

      // ── The courier intake ───────────────────────────────────────────────
      // THE STAGE AS THE COURIER'S POPUP. The bookmarklet opens this view with
      // `courier=1` and keeps the window; the visited page's code sends its
      // material here by postMessage, and this window holds the token. Three
      // rules make that safe with a sender from any origin:
      //   only the window that opened this one is heard, and only in this mode;
      //   what arrives is content, staged for reading, never sent on arrival;
      //   the destination comes from an errand record read here, never from a
      //   message;
      //   the host is the sender's origin as the browser reports it, never the
      //   url a message claims, so a page is sent only its own errand's script.
      // The one thing that goes back is an errand's script, to run on its page.
      // Contract: courier/README.md.
      // A `#take=` link's text goes through the one fold every intake uses, so
      // it is named, sniffed and drawn exactly as a paste of the same text
      // would be. A reload of the same link re-reads the fragment, so text
      // already on the stage is not staged a second time.
      takeFromLink(lk) {
        const text = String(lk?.take || '');
        if (!text) return [];
        if (this.localItems.some(it => it.text === text)) return [];
        return window.StageIntake.take({ text, name: lk.takeName || undefined });
      },

      courierIntake() {
        const opener = window.opener;   // a local, never state: a reactive proxy probing a cross-origin window throws
        if (!COURIER_BOOT || !opener) return;
        this.courier = { host: '', url: '', links: 0, errand: null, state: 'waiting', note: '' };
        const asks = new Map();         // ask id -> its promise's settle pair
        window.addEventListener('message', (e) => {
          if (e.source !== opener) return;
          const d = e.data;
          if (!d || typeof d !== 'object') return;
          if (d.type === 'courier-page') {
            const reply = (msg) => opener.postMessage(msg, e.origin);
            this.courierLink(d, reply, e.origin, asks);
            this.courierPage(d, reply, e.origin);
          } else if (d.type === 'courier-ran') {
            const a = asks.get(d.id);
            if (!a) return this.courierRan(d);
            asks.delete(d.id);
            if (d.error) a.reject(new Error(String(d.error))); else a.resolve(String(d.text ?? ''));
          }
        });
        opener.postMessage({ type: 'courier-ready' }, '*');
      },

      // THE LINK, FOR THE APP'S OWN READS. Once the page has spoken, any view in
      // this window can ask it something through window.__courier: This
      // browser's Page tab reads the page's storage this way (kits/page-storage.js).
      // What may be asked is the app's own code, never a message's: ask() takes
      // the script from its caller here, and the reply goes only to the origin
      // that sent courier-page. An answer is handed back to the asker and never
      // staged, so nothing a read returns can be sent anywhere by arriving.
      // The host is the sender's origin, as for an errand. Shell.courierHost
      // tells the views a page is on the line.
      courierLink(d, reply, origin, asks) {
        let host = '';
        try { host = new URL(String(origin)).hostname; } catch { return; }
        if (!host) return;
        let seq = 0;
        window.__courier = {
          host, url: String(d.url || ''), title: String(d.title || ''),
          ask(code, request, ms = 30000) {
            return new Promise((resolve, reject) => {
              const id = 'ask-' + (++seq) + '-' + Date.now().toString(36);
              const t = setTimeout(() => { if (asks.delete(id)) reject(new Error('the page did not answer within ' + ms / 1000 + ' seconds')); }, ms);
              asks.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
              reply({ type: 'courier-run', id, code: String(code), errand: request || {} });
            });
          },
        };
        if (window.__app) window.__app.courierHost = host;
      },

      async courierPage(d, reply, origin) {
        let host = '';
        try { host = new URL(String(origin)).hostname; } catch { return; }
        if (!host) return;
        const links = (Array.isArray(d.links) ? d.links : [])
          .map(l => ({ text: String(l?.text || '').replace(/\s+/g, ' ').trim(), href: String(l?.href || '') }))
          .filter(l => /^https?:/i.test(l.href));
        const cell = (v) => v.replace(/\|/g, '\\|');
        const sel = String(d.selection || '').trim();
        const md = [
          '# ' + (String(d.title || '').trim() || host),
          '',
          '- Page: ' + d.url,
          '- Collected: ' + new Date().toISOString(),
          '- Links: ' + links.length,
          ...(sel ? ['', '## Selection', '', ...sel.split('\n').map(l => '> ' + l)] : []),
          '',
          '| Text | URL |',
          '| --- | --- |',
          ...links.map(l => '| ' + cell(l.text) + ' | ' + cell(l.href) + ' |'),
        ].join('\n') + '\n';
        const stamp = new Date().toISOString().slice(0, 10);
        this.courierStage([window.StageIntake.textItem(host + '-' + stamp + '-links.md', md)]);
        this.courier = { ...this.courier, host, url: String(d.url), links: links.length, state: 'staged' };
        // THE DEFAULT PLACE, so a page with no errand is one send from saved. An
        // errand below re-aims at its own result; a destination you typed wins.
        if (!this.destSpec.trim()) this.aim(COURIER_CAPTURES);
        const errand = await this.courierErrandFor(host);
        if (!errand) return;
        this.courier = { ...this.courier, errand: { id: errand.id, title: errand.title, file: errand.file }, state: 'running' };
        if (errand.dest) this.aim(errand.dest);
        this.errandFocus = errand.id;
        this.errandTab = '';
        reply({ type: 'courier-run', id: errand.id, code: errand.code, errand: { id: errand.id, url: errand.url } });
      },

      courierStage(fresh) {
        Alpine.store('browser').stage = [...(Alpine.store('browser').stage || []), ...fresh];
      },

      courierRan(d) {
        const e = this.courier?.errand;
        if (!e || d.id !== e.id) return;
        if (d.error) { this.courier = { ...this.courier, state: 'failed', note: String(d.error) }; return; }
        const name = e.file || e.id + '.md';
        this.courierStage([window.StageIntake.textItem(name, String(d.text ?? ''))]);
        this.courier = { ...this.courier, state: 'ran' };
      },

      // The open courier-bookmark errand for a host, with its script read from
      // the repo, ref and path its run block names.
      async courierErrandFor(host) {
        if (!this.errands.length) await this.loadErrands();
        const e = this.errands.find(x => x.run?.method === 'courier-bookmark' && x.host === host);
        if (!e) return null;
        const at = window.Errands.parseScript(e.run.script);
        try { return { ...e, code: (await this.srcGh(at.repo, at.ref).get(at.path)).text }; }
        catch (err) { this.courier = { ...this.courier, state: 'failed', note: 'Could not read ' + e.run.script + ': ' + err.message }; return null; }
      },

      // ── Errands ──────────────────────────────────────────────────────────
      // Every open errand, from the one place one is filed: the errands folder
      // on the private registry's errand branch (kits/errands.js BRANCH), read
      // with the token. Signed out there is nothing to show, and the panel
      // says why.
      async loadErrands() {
        const E = window.Errands;
        const repo = window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
        this.errandsLoading = true;
        this.errandsErr = '';
        try {
          if (!E) throw new Error('the errands kit is not loaded');
          if (!Alpine.store('browser').gh?.token) throw new Error('Sign in to see errands: they live in the private registry.');
          const reg = this.srcGh(repo, E.BRANCH);
          const ls = async (dir) => {
            try { return (await reg.ls(dir)).filter(f => f.type === 'file').map(f => f.name); }
            catch (e) { if (e?.status === 404) return []; throw e; }   // 404: that folder does not exist yet
          };
          const out = [];
          for (const name of E.pending(await ls(E.DIR.req), await ls(E.DIR.res))) {
            let text, raw;
            try { text = (await reg.get(E.DIR.req + '/' + name)).text; }
            catch (e) {
              // One closed since the listing is gone; one that would not load is said.
              if (e?.status !== 404) this.errandsErr = 'Could not read ' + name + ': ' + (e?.message || e);
              continue;
            }
            try { raw = JSON.parse(text); } catch { continue; }
            const e = E.normalize(raw, { repo, res: E.DIR.res, name });
            if (e && E.validate(e).ok && !out.some(x => x.id === e.id)) out.push(e);
          }
          const focus = this.errandFocus;
          out.sort((x, y) => (y.id === focus) - (x.id === focus));
          this.errands = out.map(e => ({ ...e, outcome: null, grade: null, message: '', busy: false, armed: false,
                                         scriptText: '', scriptErr: '', copied: false,
                                         age: this.askAge(e.createdAt) }));
          for (const e of this.errands) if (e.run) this.loadErrandScript(e);
          if (focus) {
            this.errandsOpen = true;
            // A read opened by its own link is previewed on arrival: nothing is
            // sent back until OK, and reading your own repo is the preview.
            const f = this.errands.find(x => x.id === focus);
            if (f && this.errandIsRead(f)) await this.runErrand(f);
          }
        } catch (e) {
          this.errandsErr = String(e?.message || e);
        } finally { this.errandsLoading = false; }
        if (!this.pointer) {
          try { this.pointer = (await this.srcGh(COURIER_REPO, 'main').get(COURIER_POINTER)).text.trim(); } catch {}
        }
      },

      async toggleErrands() {
        this.errandsOpen = !this.errandsOpen;
        // The panel is addressable, so the address follows it. Without this a
        // link that opened it would keep `&tab=errands` after you closed it,
        // and a reload would reopen what you had just dismissed.
        const sh = window.__app;
        if (sh) { sh.stageTab = this.errandsOpen ? 'errands' : ''; sh.syncUrl?.(); }
        if (this.errandsOpen && !this.errands.length && !this.errandsLoading) await this.loadErrands();
      },

      errandIsRead(e) { return (window.Errands?.READS || []).includes(e?.action); },
      // What the badge says: the read, the run method, or `note` for the plain case.
      errandKind(e) { return e?.action || e?.run?.method || 'note'; },
      // The errand whose card shows: the tab picked by hand, else the one a
      // link, a paste or the courier focused, else the first open.
      get errandShown() {
        return this.errands.find(x => x.id === this.errandTab)
          || this.errands.find(x => x.id === this.errandFocus)
          || this.errands[0] || null;
      },
      errandStep(d) {
        const n = this.errands.length;
        if (n < 2) return;
        const i = this.errands.findIndex(x => x.id === this.errandShown?.id);
        this.errandTab = this.errands[(i + d + n) % n].id;
      },
      errandIcon(e) {
        if (e?.action) return { tree: 'ph-tree-structure', branches: 'ph-git-branch', fetch: 'ph-file-arrow-down' }[e.action] || 'ph-moped';
        // A browser is not a machine, so the method says the script runs in one.
        if (e?.run?.method === 'step-form') return 'ph-list-checks';
        if (e?.run) return ['console-enter', 'courier-bookmark'].includes(e.run.method) ? 'ph-globe-simple' : 'ph-terminal-window';
        return 'ph-hand-waving';
      },
      // The note past its first line when that line is the title, so the card
      // does not print the same sentence twice.
      errandBody(e) {
        const note = String(e?.note || '');
        const [first, ...rest] = note.split('\n');
        return (first.trim() === String(e?.title || '').trim() ? rest.join('\n') : note).trim();
      },
      errandScriptPath(e) { return window.Errands?.parseScript(e?.run?.script)?.path || ''; },
      errandScriptUrl(e) {
        const at = window.Errands?.parseScript(e?.run?.script);
        return at ? window.RepoAddress.github.blob(at.repo, at.ref, at.path) : '';
      },
      // A step-form errand's page, on the bundle this Stage runs (?use=).
      errandFormUrl(e) {
        let use = '';
        try { use = new URLSearchParams(location.search).get('use') || ''; } catch {}
        return window.Errands?.formUrl(e, { use }) || '';
      },
      async loadErrandScript(e) {
        if (e.run?.method === 'step-form') return;   // the script is the form page itself
        const at = window.Errands?.parseScript(e.run?.script);
        if (!at) return;
        try { e.scriptText = (await this.srcGh(at.repo, at.ref).get(at.path)).text; }
        catch (err) { e.scriptErr = 'Could not read the script: ' + (err?.message || err); }
      },
      // The copy puts the errand's id in, so a signed envelope names it; the
      // committed script stays generic.
      async copyErrandScript(e) {
        if (!e.scriptText) return;
        const text = window.Errands.withErrandId(e.scriptText, e.run.method, e.id);
        try { await navigator.clipboard.writeText(text); } catch { return Alpine.store('toast')?.('warning', 'Copy failed', 'alert-error', 4000); }
        e.copied = true;
        setTimeout(() => { e.copied = false; }, 1500);
      },
      // A pasted signed result: open the panel on its errand. The item itself
      // was staged by the fold, tagged with the errand's id.
      async errandResult(env) {
        this.errandFocus = env.errand;
        this.errandTab = '';
        if (!this.errandsOpen) await this.toggleErrands();
        else if (!this.errands.length && !this.errandsLoading) await this.loadErrands();
        if (!this.errands.some(x => x.id === env.errand)) {
          Alpine.store('toast')?.('warning', 'No open errand ' + env.errand + ' for this result', 'alert-warning', 5000);
        }
      },

      // The staged text an errand is graded against: the items a signed result
      // tagged for it when there are any, else every untagged text item.
      errandFiles(e) {
        const text = this.localItems.filter(it => it.isText);
        const mine = text.filter(it => it.errand && it.errand === e?.id);
        return (mine.length ? mine : text.filter(it => !it.errand)).map(it => ({ name: it.name, text: it.text }));
      },
      errandGrade(e) {
        const E = window.Errands;
        if (!E || !e) return null;
        if (this.errandIsRead(e)) return e.outcome ? E.verdict(e, e.outcome) : null;
        return E.verdict(e, { files: this.errandFiles(e) });
      },
      errandOkLabel(e) {
        if (this.errandIsRead(e)) return 'OK, send it back';
        const k = this.localItems.length;
        return e.armed ? 'Tap again: send ' + k + ' to ' + e.dest : 'Send and close';
      },

      async runErrand(e) {
        const E = window.Errands;
        if (!E || e.busy) return;
        e.busy = true;
        try {
          e.outcome = await E.fulfill(e, { GH: window.GH, token: Alpine.store('browser').gh?.token });
        } finally { e.busy = false; }
      },

      // The green button. A read closes with what it read; any other errand
      // sends what is staged to its own destination and closes on a
      // clean deposit. Two taps for the send, the Stage's own rule for a write.
      async completeErrand(e) {
        if (e.busy) return;
        if (this.errandIsRead(e)) return this.closeErrand(e, true);
        if (!e.armed) {
          e.armed = true;
          setTimeout(() => { e.armed = false; }, 3000);
          return;
        }
        e.armed = false;
        e.busy = true;
        try {
          this.aim(e.dest);
          this.sendArmed = true;
          await this.send();
        } finally { e.busy = false; }
        const s = this.lastSend;
        if (s && s.ok > 0 && !s.failures) await this.closeErrand(e, true);
      },

      // Closing is the answer: a record at the errand's own name in its results
      // folder, the same rule for every source. A decline needs its reason,
      // which the kit enforces rather than this button.
      async closeErrand(e, answered) {
        const E = window.Errands;
        const toast = Alpine.store('toast');
        if (!E || e.busy) return;
        const grade = this.errandGrade(e);
        const rec = E.close(e, { answered, message: e.message, grade: grade || undefined,
                                 data: answered && this.errandIsRead(e) ? e.outcome : undefined });
        if (!rec.ok) return toast('warning', rec.error, 'alert-error', 5000);
        e.busy = true;
        try {
          await this.srcGh(e.src.repo, E.BRANCH).save(e.src.res + '/' + e.src.name, rec,
            (answered ? 'Complete' : 'Decline') + ' errand ' + e.id + ' via the stage');
          this.errands = this.errands.filter(x => x.id !== e.id);
          toast('success', answered ? 'Errand done' : 'Errand declined', '', 3000);
        } catch (err) {
          toast('warning', 'Could not close the errand: ' + (err?.message || err), 'alert-error', 5000);
        } finally { e.busy = false; }
      },

      // Coarse on purpose: "has this been sitting a while", not the hour. A
      // record with no date shows nothing rather than a guess.
      askAge(iso) {
        if (!iso) return '';
        const then = Date.parse(iso);
        if (!Number.isFinite(then)) return '';
        const days = Math.floor((Date.now() - then) / 86400000);
        if (days < 1) return 'today';
        if (days === 1) return '1 day';
        return days + ' days';
      },

      // A task citation is 'owner/repo[@ref]:path'; the card links it so the
      // note can stay short.
      errandTaskUrl(e) {
        const addr = window.RepoAddress?.parse?.(e?.for || '');
        if (!addr) return '';
        return window.RepoAddress.github.blob(addr.repo, addr.ref || 'HEAD', addr.path);
      },

      // The bookmarklet is installed by hand either way: dragged to the bar
      // from the link beside this, or pasted into a new bookmark's URL field.
      // Copying is the phone route, where there is nothing to drag to.
      async copyPointer() {
        const toast = Alpine.store('toast');
        try {
          await navigator.clipboard.writeText(this.pointer);
          this.pointerCopied = true;
          setTimeout(() => { this.pointerCopied = false; }, 1500);
          toast('link', 'Courier bookmarklet copied: paste it as a new bookmark\'s URL', 'alert-success', 3500);
        } catch (e) {
          toast('warning', 'Could not copy: ' + (e?.message || e), 'alert-error', 5000);
        }
      },

      // Aim the destination from a pill. The picker owns its trigger label: it
      // commits one on a pick and reads `value` once at mount, so setting
      // destSpec alone would leave the control naming one place while the send
      // went to another, which is worse than showing no aim at all. The
      // instance publishes itself on its root as __pathPicker for exactly this
      // case, a host's own control driving it. Tolerant of a picker that has
      // not mounted, since the strip is still correct without the label.
      aim(spec) {
        this.destSpec = spec;
        // A query, not $refs: the x-ref sits on the picker's own x-data root,
        // which registers it in the picker's scope, so this.$refs.destPicker is
        // undefined here and the label was never set (measured 2026-09-23).
        const p = this.$root.querySelector('[x-ref="destPicker"]')?.__pathPicker;
        if (p) p.label = spec;
      },
      // Size only. The count was here too, and it was the third copy on screen
      // (the Staged label and the group row both carry it), so at narrow widths
      // the truncation ate the one fact that appears nowhere else.
      get bundleStat() {
        if (!this.bundleText) return '';
        return window.Traffic.fmtBytes(new Blob([this.bundleText]).size);
      },

      fmtSize(n) { return window.Traffic.fmtBytes(n, ''); },

      itemKey(it) { return keyOf(it); },
      // A staged item's GitHub home. An unspecified ref becomes HEAD in the URL
      // rather than a guessed branch name, which is the same honesty
      // RepoAddress.parse keeps: '' means "the repo's default", and only the
      // link needs it spelled.
      itemGh(it) {
        if (!it || it.local || !it.repo || !it.path) return '';
        return window.RepoAddress.github.blob(it.repo, it.ref || 'HEAD', it.path);
      },
      itemPeek(it) {
        if (!this.itemGh(it)) return null;
        return window.SourcePeek?.addr(it.repo, it.ref || '', it.path) || null;
      },
      // A LOCAL ROW PEEKS FROM ITS NAME, as a paste bar pill does: keyed by the
      // file's name and seeded with what the stage already holds, so the card
      // never fetches. Text shows as text, a bitmap as its picture, and any
      // other binary (a PDF, a workbook) gets no card. An image's object URL
      // lives as long as its bytes are staged; a removed or replaced image's
      // URL is revoked here, the next time any row draws.
      localPeek(it) {
        const P = window.SourcePeek;
        const name = it?.local && (it.path || it.name);
        if (!P || !name) return null;
        if (peekUrls.size) {
          const live = new Set(this.items.filter(x => x.local && x.bytes).map(x => x.bytes));
          for (const [bytes, url] of peekUrls) if (!live.has(bytes)) { URL.revokeObjectURL(url); peekUrls.delete(bytes); }
        }
        if (it.isText) {
          if (typeof it.text !== 'string') return null;
          P.seed(name, it.text, window.StageIntake?.opensRaw?.(name) ? 'source' : undefined);
          return name;
        }
        if (!it.bytes || !this.isBitmap(it)) return null;
        if (!peekUrls.has(it.bytes)) {
          const ext = String(name).split('.').pop().toLowerCase();
          peekUrls.set(it.bytes, URL.createObjectURL(new Blob([it.bytes],
            { type: window.ViewRegistry?.mimeFor?.(ext) || it.type || 'image/png' })));
        }
        P.seed(name, peekUrls.get(it.bytes), 'image');
        return name;
      },
      // The label a bundle block carries; local items have no ref to name.
      bundleHeader(it) {
        return it.local ? '(local) ' + it.name : this.itemKey(it);
      },

      // A file or a block of text arrived from the drop-zone. The decision is
      // the shared intake's (window.StageIntake.take): a file whose bytes read
      // as text becomes a local TEXT item, text that reads entirely as stage
      // refs stages those refs, anything else is prose.
      onDropped(d) { return take(d); },

      // OPEN ON WHAT JUST ARRIVED. A host that takes a drop from outside the
      // Stage stages the file and names it on the store, and the bench may not
      // have existed at that moment, so the key is read at mount as well as
      // watched. Reading it clears it: it is a request, not a selection, and a
      // key left standing would reopen the modal on the next mount.
      focusFromStore() {
        // The bench stays mounted after its first visit. An arrival on Files
        // must wait for the shell to show Stage before opening its reader.
        if (typeof window.__app?.view === 'string' && window.__app.view !== 'stage') return;
        const s = Alpine.store('browser');
        const pair = s.stageCompare;
        if (pair) {
          s.stageCompare = null;
          const i = this.items.findIndex(x => this.itemKey(x) === pair.a);
          const other = this.items.find(x => this.itemKey(x) === pair.b);
          if (i >= 0 && other) {
            this.compareKey = pair.b;
            this.$nextTick(() => this.readerAt(i, 'diff'));
          }
          return;
        }
        const key = s.stageFocus;
        if (!key) return;
        s.stageFocus = '';
        const it = this.items.find(x => this.itemKey(x) === key);
        if (!it) return;
        // A BUNDLE OPENS IN THE TOOL, not in the reader. Every other arrival
        // opens on its content, which is the right first look at a thing you
        // just pasted; a bundle's content is base64 gzip, so the tree shows a
        // handful of unreadable strings and the only thing that can read it is
        // the tool that wrote it. It is also the one kind recognition is exact
        // about (the fn/fn_<tab> key the workbench tests itself for), which is
        // what makes skipping the offer defensible here and nowhere else.
        if (window.StageIntake.transformKindOf(it) === 'bundle') {
          this.$nextTick(() => this.openTransform(it));
          return;
        }
        this.$nextTick(() => this.view(it));
      },

      // The bench's own Paste button. The read and the fold are the intake's
      // (takeClipboard), so this and the shell's app-wide button are one
      // implementation with two triggers; what stays here is the reporting.
      // NOTHING ARRIVING IS NOT A FAILURE. An empty clipboard is the ordinary
      // outcome of tapping Paste before copying anything, and the error colour
      // reads as "this button is broken" rather than "there was nothing to
      // take". It is reported as information instead, and
      // the wording stays honest about what the read actually establishes:
      // io.pasteItems() returns an empty list both for a genuinely empty
      // clipboard and for a read the platform refused without throwing, and
      // from here the two are indistinguishable. So it says what happened
      // rather than guessing why. A read that throws still lands in the catch,
      // which is a real failure and keeps the error colour.
      async pasteIn() {
        if (window.__app?.pasteAnywhere) return window.__app.pasteAnywhere();
        const toast = Alpine.store('toast');
        try {
          const { added } = await window.StageIntake.takeClipboard();
          if (!added.length) return toast('clipboard-text', 'Nothing came off the clipboard', 'alert-info', 2500);
          toast('success', added.length > 1 ? 'Staged ' + added.length + ' refs'
                                            : 'Staged ' + (added[0]?.name || 'the paste'), '', 3000);
        } catch (e) {
          toast('warning', 'Paste: ' + (e?.message || e), 'alert-error', 5000);
        }
      },

      // ── THE TRANSFORM DOOR ────────────────────────────────────────────────
      //
      // The workbench boots on every load, since the pre-build globs
      // lib/alpineComponents, so nothing here has to fetch it. What it lacked
      // was a way in from the app. This is that door.
      tfBusy: false,
      _tfDeck: null,

      // The staged items the workbench could take, with the word for what each
      // one would arrive as. Derived rather than stored, so removing an item or
      // renaming it into another extension moves the chips with it.
      get transformables() {
        const K = { bundle: 'a saved bundle', rows: 'rows', fn: 'a transform', workbook: 'a workbook' };
        return this.localItems
          .map(it => ({ item: it, kind: window.StageIntake.transformKindOf(it) }))
          .filter(t => t.kind)
          .map(t => ({ ...t, key: this.itemKey(t.item), label: K[t.kind],
                       title: 'Open ' + t.item.name + ' in the transform workbench (' + K[t.kind] + ')' }));
      },

      // A TAKEOVER ON THE SAME KIT THE PREVIEW USES, not a second overlay. The
      // tool wants the viewport (a tab strip, an editor, a table), and
      // kits/swipe-deck.js already owns what a takeover has to get right here:
      // the header with a title, Escape and the phone Back button,
      // history-backed dismissal, and correct nesting, so opening the workbench
      // from an open reader drills rather than stacking two scrims. A deck of
      // one, since a workbench is not a set to walk.
      //
      // Mounted fresh on each open, and that is right rather than a compromise:
      // the tool persists its tab SOURCES in localStorage and deliberately
      // never persists data, and every open here arrives carrying an item to
      // load. It is also what keeps the one-instance rule true, since the tool
      // addresses its viewer and table by document id: the previous deck is
      // dropped before the next is built.
      async openTransform(it) {
        if (this.tfBusy || !it) return;
        const toast = Alpine.store('toast');
        this.tfBusy = true;
        try {
          await this.loadTransformDeps();
          if (!window.swipeDeck && window.gh?.load) await window.gh.load('kits/swipe-deck.js');
          if (!window.swipeDeck) throw new Error('the takeover kit is unavailable');
          const kind = window.StageIntake.transformKindOf(it);
          let host = null;
          const parent = window.swipeDeck.top();
          const opts = {
            count: 1,
            icon: 'ph-function',
            title: it.name,
            subtitle: { bundle: 'a saved bundle', rows: 'rows', fn: 'a transform', workbook: 'a workbook' }[kind] || '',
            // The workbench owns its own scrolling and lays out against a
            // definite height, so the slide keeps out of the vertical axis the
            // way the reader's does.
            slideScroll: false,
            // Padded, so the controls row does not sit on the deck's header rule.
            innerClass: 'h-full w-full min-w-0 p-2',
            render: (n, slide) => {
              // Single quotes only: panelHTML embeds this verbatim inside a
              // double-quoted x-data attribute. An injected subtree needs an
              // explicit initTree, since Alpine has already walked this one.
              // formerKey moves tabs saved under the app's old name to
              // app-transform the first time the workbench opens in a browser.
              // Remove it once the owner has opened the workbench after this
              // deploys, in every browser that held saved tabs, and seen them
              // restored (web-tools PR #833 names the steps).
              slide.innerHTML = window.TransformWorkbench.panelHTML(
                "{ persist: true, storageKey: 'app-transform', formerKey: 'show-repo-transform' }");
              Alpine.initTree(slide);
              host = slide;
            },
            release: (n, el) => { el.replaceChildren(); },
            onClose: () => { this._tfDeck = null; },
          };
          this._tfDeck = parent ? window.swipeDeck.drill(parent, opts) : window.swipeDeck.open(opts);
          // LOOKED FOR UNTIL IT APPEARS, not after one tick. The deck builds
          // its slide on a later frame than open() returns, so a single
          // $nextTick found nothing and closed a workbench that was about to
          // mount (measured 2026-10-23: present at 100 ms, absent at the tick).
          // Bounded at about two seconds, after which not mounting is real.
          let wb = null;
          for (let f = 0; f < 120 && !wb; f++) {
            await new Promise(r => requestAnimationFrame(r));
            wb = host?.querySelector('.tf-root')?.__workbench;
          }
          if (!wb) throw new Error('the workbench did not mount');
          // processText, not loadRows: it carries the tool's own sniff chain
          // (a bundle rehydrates whole, a base64 gzip decompresses first, JSON
          // and delimited text both parse), which is exactly the set the chip
          // recognizes. Handing over the raw text keeps ONE reader of those
          // shapes rather than teaching the stage a second one. A workbook is
          // bytes, which that chain cannot read, so it has its own way in.
          if (kind === 'workbook') await this.loadWorkbookIntoBench(wb, it);
          else await wb.processText(String(it.text || '').trim());
        } catch (e) {
          this._tfDeck?.close?.();
          this._tfDeck = null;
          toast('warning', 'Transform: ' + (e?.message || e), 'alert-error', 5000);
        }
        this.tfBusy = false;
      },

      // A WORKBOOK'S SHEETS AS THE WORKBENCH'S BATCHES, one per sheet and kept
      // apart (combine off), since two sheets are rarely one table. The rows
      // are XlsxExtract.sheetTables', which keeps each cell's type so a pivot
      // sums numbers rather than formatted strings. Parsed here from the
      // staged bytes, in the page: nothing leaves the device. The toast names
      // what was loaded and what was not, hidden sheets included, because a
      // hidden sheet arriving unannounced is the surprise worth preventing.
      async loadWorkbookIntoBench(wb, it) {
        const VR = window.ViewRegistry;
        if (!window.xlsxKit) await VR.loadLib('kits/xlsx.js');
        if (!window.XlsxExtract) await VR.loadLib('kits/xlsx-extract.js');
        const tables = window.XlsxExtract.sheetTables(await window.xlsxKit.readZip(it.bytes));
        const full = tables.filter(t => t.rows.length);
        if (!full.length) throw new Error(it.name + ' has no sheet with values in it');
        await wb.loadBatches(full.map(t => ({ name: t.name, rows: t.rows })), { label: it.name });
        const hidden = full.filter(t => t.hidden).map(t => t.name);
        const empty = tables.length - full.length;
        const bits = [full.length + ' sheet' + (full.length === 1 ? '' : 's')];
        if (hidden.length) bits.push('hidden: ' + hidden.join(', '));
        if (empty) bits.push(empty + ' empty left out');
        Alpine.store('toast')('info', 'Workbench: ' + bits.join('; '), 'alert-info', 5000);
      },

      // THE WORKBENCH EXPECTS ITS HOST TO HAVE BROUGHT ITS OWN LIBRARIES, and
      // both are ones this shell does not otherwise load. PapaParse is the parse
      // path's, called without a guard, so a missing Papa throws rather than
      // degrading. Tabulator is the table's, and its absence is worse than an
      // error: the render hook reads `typeof Tabulator === "undefined"` and
      // RETURNS, so the tool draws its whole chrome around an empty pane and
      // says nothing. That is why the scenario asserts the DRAWN rows rather
      // than the parsed ones.
      //
      // Same CDN URLs the shared viewer uses for its own table mode, so
      // loadAsset's cache is one cache and a reader who has opened a CSV
      // elsewhere in the app pays nothing here.
      async loadTransformDeps() {
        // THE WORKBENCH ITSELF, named here so the app's pre-build reaches it.
        // dist/app.js holds only the lib files the app names, and until this
        // line nothing named this one, so every door into the workbench from
        // the Stage closed on "not loaded" (found 2026-10-23, when
        // node/render/scenarios/stage-transform-chip.mjs reported open: false).
        // The load is a no-op when the bundle carries it.
        if (!window.TransformWorkbench && window.gh?.load) await window.gh.load('alpineComponents/transform-workbench.js');
        if (!window.TransformWorkbench) throw new Error('the workbench is not loaded');
        const assets = [];
        if (!window.Papa) assets.push('https://cdn.jsdelivr.net/npm/papaparse@5/papaparse.min.js');
        if (typeof window.Tabulator === 'undefined') assets.push(
          'https://unpkg.com/tabulator-tables@6.3.0/dist/css/tabulator_simple.min.css',
          'https://unpkg.com/tabulator-tables@6.3.0/dist/js/tabulator.min.js');
        await Promise.all(assets.map(u => window.ViewRegistry.loadAsset(u)));
      },

      // ── WHAT A PILL CAN DO WITH ITS FLAVOR ────────────────────────────────
      //
      // The pill is the SUBJECT and its menu is the verbs. A conversion belongs
      // on the flavor it converts rather than on a pill of its own, which would
      // put a derivation beside the formats it is made from; as a menu item it
      // gets base64, its inverse, and copying as siblings rather than as three
      // more pills.
      //
      // Ordered by how often it is wanted, not by kind: copy first, since the
      // reason to reach for a pill you already pasted is usually to take it out
      // again in another form.
      flavorActions(fl) {
        const IN = window.StageIntake;
        const out = [];
        if (fl.kind === 'file') {
          // A screenshot is the case base64 exists for, and the only one of
          // these a byte flavor can answer at all.
          out.push({ id: 'base64', icon: 'ph-brackets-curly', label: 'Base64' });
          return out;
        }
        out.push({ id: 'copy', icon: 'ph-copy', label: 'Copy', note: this.fmtSize(fl.size) });
        // ph-markdown-logo, the FORMAT mark, which is what this row converts
        // into. kits/annotate.js spends the same glyph on the reading that
        // shows a note set as markdown; the document mark (ph-file-md) belongs
        // to the aim that points AT a markdown render, and docs/routes-kinds.csv
        // owns that one.
        if (IN.isMarkup(fl.name)) out.push({ id: 'markdown', icon: 'ph-markdown-logo', label: 'Markdown' });
        out.push({ id: 'base64', icon: 'ph-brackets-curly', label: 'Base64' });
        // The inverse, offered only where it will work: base64Info runs the
        // decode it is deciding about, so an item that appears always produces
        // something. Its label names the version too, with the kind the decode
        // turned out to be, since "decoded" alone says nothing about what lands.
        const b64 = IN.base64Info(fl.text);
        if (b64) out.push({ id: 'unbase64', icon: 'ph-brackets-angle', label: 'Decoded', note: b64.ext });
        return out;
      },

      // One action, run. Each lands a file except the copy, and each names its
      // result after the flavor it came from, so the pair reads as a pair in the
      // staged list below.
      async runAction(fl, a) {
        const IN = window.StageIntake;
        // AWAITED, not returned. A returned promise's rejection walks straight
        // past the try around it, so the markdown converter failing to load
        // reported nothing at all and the caller saw a resolved action.
        try {
          if (a.id === 'copy') return await this.copyFlavor(fl);
          if (a.id === 'markdown') return await this.stageMd(fl);
          if (a.id === 'base64') {
            const b64 = fl.kind === 'file'
              ? IN.b64OfBytes(new Uint8Array(await fl.file.arrayBuffer()))
              : IN.b64OfText(fl.text);
            return this.landDerived({ name: IN.derivedName(fl.name, 'base64', 'txt'),
                                      text: b64, tag: 'base64' });
          }
          if (a.id === 'unbase64') {
            const b64 = IN.base64Info(fl.text);
            if (!b64) throw new Error('that is not base64 after all');
            const name = IN.derivedName(fl.name, 'decoded', b64.ext);
            // Text where it decodes to text, BYTES where it decodes to a file.
            // A pasted data: URI is almost always the second, which is what put
            // the byte route here at all.
            return this.landDerived(b64.text != null
              ? { name, text: b64.text, tag: 'decoded' }
              : { name, b64, tag: 'decoded' });
          }
        } catch (e) {
          Alpine.store('toast')('warning', a.label + ': ' + (e?.message || e), 'alert-error', 5000);
        }
      },

      // WHAT A CONVERSION LANDS AS: a file on the stage AND a pill on the bar,
      // and no jump to the reader. Opening it was the first shape and it was
      // wrong twice over: it takes the screen away from the bar you were working
      // in, and it answers a question ("what does this look like") that was not
      // the one asked ("give me this version").
      //
      // The pill is the answer instead. The bar stops meaning "what the
      // clipboard held" and starts meaning "what this paste has produced", which
      // is the more useful reading and the one that makes a conversion
      // composable: the markdown that just landed has its own Copy and its own
      // Base64, so a second step costs a tap rather than a trip through the
      // staged list.
      //
      // Written to the store rather than through the setter, since the setter is
      // the reader's own assignment and this is an append to what the paste
      // carried.
      landDerived({ name, text, b64, tag, pill = true, focus = false }) {
        const IN = window.StageIntake;
        const added = b64
          ? IN.take({ bytes: b64.bytes, name, size: b64.bytes.length, type: b64.mime })
          : IN.take({ text, name });
        const it = added[0];
        if (!it) return null;
        // `pill` is false for the reader's header, whose subject is a STAGED file
        // rather than a flavor of the paste on the bar: adding its conversion to
        // somebody else's bar would say the wrong thing about where it came from.
        // That path focuses instead, since the reader is already open and the
        // conversion is what it should now be showing.
        if (focus) IN.focus(it);
        if (!pill) return it;
        const store = Alpine.store('browser');
        if ((store.stageOffers || []).some(o => o.name === name)) return it;
        store.stageOffers = [...(store.stageOffers || []), b64
          ? { kind: 'file', type: b64.mime, size: b64.bytes.length, name, label: tag }
          : { kind: 'text', type: 'text/plain', text, size: text.length, name, label: tag }];
        return it;
      },

      // io.copy rather than navigator.clipboard: it owns the focus wait, the
      // insecure-context fallback and the legacy DOM path, and this shell
      // preloads it at boot for the paste button anyway.
      async copyFlavor(fl) {
        const ok = await window.io?.copy?.(fl.text);
        Alpine.store('toast')(ok ? 'success' : 'warning',
          ok ? 'Copied ' + fl.name : 'Copy failed', ok ? 'alert-success' : 'alert-error', 2500);
      },

      // ── THE MARKDOWN CONVERSION, which the host has to load for ────────────
      //
      // Async where the links are sync, so both the pill and its eye go through
      // here and the preview panel stays a synchronous getter reading a cache.
      // Cached per flavor name, since peeking and then staging is the ordinary
      // sequence rather than the rare one.
      mdBusy: false,
      _mdText: null,
      // KEYED BY NAME, VALIDATED AGAINST THE SOURCE TEXT, which makes it a
      // cache of the text rather than of the name: two pastes on one day carry
      // the same sniffed name (a dated `-paste.html`), so an entry whose `src`
      // is not this flavor's text is a miss and the conversion runs again.
      // Clearing on a new paste would not do instead, since takePaste writes
      // the store directly rather than through this component's setter.
      async mdFor(fl) {
        this._mdText ??= new Map();
        const hit = this._mdText.get(fl.name);
        if (hit && hit.src === fl.text) return hit.md;
        this.mdBusy = true;
        try {
          await this.loadMarkdownDeps();
          const md = window.StageIntake.mdOf(fl.text);
          this._mdText.set(fl.name, { src: fl.text, md });
          return md;
        } finally { this.mdBusy = false; }
      },
      async stageMd(fl, opts) {
        const md = await this.mdFor(fl);
        this.landDerived({ name: window.StageIntake.derivedName(fl.name, 'markdown'),
                           text: md, tag: 'markdown', ...opts });
      },

      // Turndown plus the GFM plugin, on the shared loadAsset cache the viewer's
      // own modes use. Two files and 31 KB, fetched the first time somebody asks
      // for markdown and never on a paste where nobody does.
      async loadMarkdownDeps() {
        if (window.TurndownService && window.turndownPluginGfm) return;
        await window.ViewRegistry.loadAsset('https://cdn.jsdelivr.net/npm/turndown@7.2.0/dist/turndown.js');
        await window.ViewRegistry.loadAsset('https://cdn.jsdelivr.net/npm/turndown-plugin-gfm@1.0.2/dist/turndown-plugin-gfm.js');
      },

      // ON THE STORE, not on the component, for the same reason stageFocus is:
      // the paste that produces an offer can happen on any view, and the bench
      // that draws the bar may not have mounted yet. The getter/setter pair
      // keeps every reader in the markup unchanged.
      get offers() { return Alpine.store('browser').stageOffers || []; },
      set offers(v) { Alpine.store('browser').stageOffers = v || []; },
      offer(flavors) {
        // Never offer what is already on the stage under the same name, which
        // is what makes pasting the same thing twice quiet rather than
        // cumulative. The naming and the dedupe are the intake's, so a host
        // recording an offer without the bench gets the same answer.
        this.offers = window.StageIntake.offerable(flavors);
      },
      dismissOffers() {
        this.offers = [];
        for (const url of thumbs.values()) URL.revokeObjectURL(url);
        thumbs.clear();
      },

      // ── WHAT A PILL LOOKS LIKE INSIDE ────────────────────────────────────
      //
      // THE HOUSE HOVER CARD, not one of this component's own and not a daisyUI
      // tooltip, which is a dark box in a light app. kits/source-peek.js owns
      // the card: its theme, its head and body, its placement and flip, the
      // hover dwell, the keyboard path, and the absence of a touch path.
      //
      // Widening the kit's convention rather than copying it: a peek's subject
      // was "an exact file on GitHub", and is now "a named text", of which a
      // repo file is one case. Nothing in the kit had to change. `data-peek`
      // carries the name, `seed` puts the bytes in its cache, and a key that is
      // not an address never reaches the network: the card's head falls back to
      // showing the key as the path, which is exactly the file name wanted here.
      //
      // The extension is what decides the rendition, so a `-markdown.md` peek
      // renders as the list it will become and a `.html` flavor shows as
      // source. Two pills carry no peek: an image, since this card reads text,
      // and the markdown pill until its conversion exists.
      peekKey(fl) { return fl.kind === 'file' ? '' : fl.name; },

      // AN IMAGE PILL SHOWS ITS IMAGE, since the card above cannot: "png
      // 30 KB" says a picture came in, not which one. The source is the paste's
      // own File, else the staged item of the same name, which is all a
      // decoded base64 flavor carries. One object URL per source, held in the
      // closure rather than on the component so a render never writes reactive
      // state, and revoked when the bar is closed.
      flavorThumb(fl) {
        if (!fl || !this.isBitmap(fl)) return '';
        const src = fl.file || this.localItems.find(it => (it.path || it.name) === fl.name)?.bytes;
        if (!src) return '';
        if (!thumbs.has(src)) {
          thumbs.set(src, URL.createObjectURL(src instanceof Blob ? src : new Blob([src], { type: fl.type })));
        }
        return thumbs.get(src);
      },

      // The bytes behind every key on the bar, handed to the kit rather than
      // fetched by it. Driven by x-effect, so a staged flavor, a removed one, or
      // a conversion landing all re-seed without anything calling this.
      seedPeeks() {
        const IN = window.StageIntake, P = window.SourcePeek;
        if (!P) return;
        for (const fl of this.offers) {
          // 'source' for a file this stage CONVERTED, not the markdown rendition
          // its extension would pick: it opens raw when read (opensRaw), and a
          // card that renders what the reader is about to see as source would be
          // previewing a different thing.
          if (fl.kind !== 'file' && fl.text) {
            P.seed(fl.name, fl.text, IN.opensRaw(fl.name) ? 'source' : undefined);
          }
        }
      },

      // Label a flavor by its subtype, which is the word a reader recognizes:
      // "html", "png", "tsv" rather than "text/html", "image/png".
      //
      // A DERIVED pill carries its own label instead, because the extension is
      // not what distinguishes it: a markdown conversion is `md`, which says
      // nothing next to a paste that sniffed `.md`, and a decode can land on any
      // extension at all. The tag that made it is the answer to "what is this".
      flavorLabel(fl) {
        if (fl.label) return fl.label;
        const ext = String(fl.name || '').split('.').pop().toLowerCase();
        return ext || fl.type.split('/').pop();
      },

      // WHETHER A FLAVOR IS ON THE STAGE, read off the stage rather than held on
      // the chip. A flag would have to be corrected every time the row below is
      // removed, renamed, or re-staged, and would be wrong in between.
      flavorStaged(fl) {
        const name = fl?.name;
        return !!name && this.localItems.some(it => (it.path || it.name) === name);
      },

      // ONE TAP EACH WAY: an add-only bar makes choosing the html INSTEAD of
      // the text mean staging both and then hunting the wrong one down in the
      // list. Tapping a staged flavor removes it, and the chip stays on the bar
      // afterwards, since the paste still carried it and taking the row away
      // would leave no way back.
      async toggleFlavor(fl) {
        if (!fl) return;
        const name = fl.name || nameForFlavor(fl);
        const have = this.localItems.find(it => (it.path || it.name) === name);
        if (have) return this.rm(have);
        await window.StageIntake.takeFlavor(fl);
      },

      // A local binary's bytes as a data: URI, or '' when the extension is not
      // one the viewer can render. Keyed on the EXTENSION rather than on the
      // File's reported `type`, because the item's name is renameable and the
      // extension is what every other consumer already keys on; a clipboard
      // File also arrives with a type the paste chose, not one the user did.
      // Chunked through fromCharCode because a screenshot is comfortably past
      // the argument-count limit a single spread would hit.
      dataUri(it) {
        const ext = String(it.name || '').split('.').pop().toLowerCase();
        // mimeFor rather than the image map, so the set of local files that
        // can be read here is the set the viewer can actually render. An image
        // map instead sends a dropped PDF or workbook down the text path, to be
        // shown as mojibake of its own bytes.
        const mime = window.ViewRegistry?.mimeFor?.(ext);
        if (!mime || !it.bytes) return '';
        return 'data:' + mime + ';base64,' + window.GH.toBase64(it.bytes);
      },

      // ── Renaming a local item ─────────────────────────────────────────────
      //
      // LOCAL ITEMS ONLY, and the asymmetry is the point. A ref item's `path`
      // is its identity at its source: the row states where the file lives,
      // the GitHub jump-over resolves it, and the deposit reads the same field
      // back through copyTo. Editing it there would either lie about where the
      // file came from or silently mean "land it somewhere else", which is a
      // destination override and a different feature. A local item has no
      // source to be honest about, so its name is only ever a proposal.
      //
      // The name is load-bearing in four places, which is why guessing it once
      // at intake was never enough: the row, the bundle header, the `name`
      // field a local item rides on a `#gz=` link, and the deposited path
      // (joinDir(dest.dir, it.name)). The EXTENSION is the whole of what the
      // reader uses to pick a mode and what the destination blob renders as,
      // so a paste sniffed as `.txt` that is really markdown was a wrong file
      // on the branch, correctable only by deleting it and pasting again.
      startRename(it) {
        if (!it || !it.local) return;
        this.renameId = it.id;
        this.renameDraft = it.path || it.name || '';
        // Select the stem, not the whole name: renaming usually keeps the
        // extension, and the one case that does not (a sniff that guessed the
        // type wrong) is one keystroke away from here anyway.
        this.$nextTick(() => {
          const el = this.$refs.renameInput;
          if (!el) return;
          el.focus();
          const dot = this.renameDraft.lastIndexOf('.');
          el.setSelectionRange(0, dot > 0 ? dot : this.renameDraft.length);
        });
      },
      cancelRename() { this.renameId = null; this.renameDraft = ''; },

      // ── Standoff notes ────────────────────────────────────────────────────
      // A note is a staged FILE bound to another staged item, so everything
      // that already moves files moves this one: the deposit writes it, the
      // bundle carries it, the reader opens it, a `#gz=` link takes it along.
      // What is new is only the binding (`noteFor`, holding the subject's key)
      // and the authoring below. Nothing was added to the transport, because a
      // comment that is content needs no transport of its own.
      noteOf(it) {
        const key = this.itemKey(it);
        return this.items.find(x => x.local && x.noteFor === key) || null;
      },
      // The open editor's subject, or null. A link that outlives the set it was
      // minted from can leave `noteId` naming an item nobody has: the panel
      // draws nothing rather than a header about a file that is not there.
      get noteSubject() {
        return this.noteId == null ? null
          : (this.items.find(x => this.itemKey(x) === this.noteId) || null);
      },
      // THE EDITOR IS A PANEL, NOT AN INLINE FIELD, unlike the rename beside
      // it. A filename is one line and belongs where the name is; a note is
      // prose and wants the width, which on a phone is the whole difference
      // between writing a sentence and writing three words.
      startNote(it) {
        if (!it || it.noteFor) return; // a note takes no note of its own
        this.noteId = this.itemKey(it);
        this.noteDraft = window.StageIntake.noteBody(this.noteOf(it)?.text || '');
        this.$nextTick(() => this.$refs.noteInput?.focus());
      },
      cancelNote() { this.noteId = null; this.noteDraft = ''; },
      // Commit is idempotent and safe to call twice, like commitRename. An
      // EMPTIED note removes the file rather than depositing an empty one,
      // since a note with nothing in it is one more thing to land, read and
      // drain for no reason.
      commitNote() {
        const key = this.noteId;
        if (key == null) return;
        this.noteId = null;
        const body = this.noteDraft.trim();
        this.noteDraft = '';
        const it = this.items.find(x => this.itemKey(x) === key);
        if (!it) return;
        const have = this.noteOf(it);
        if (!body) { if (have) this.rm(have); return; }
        const text = window.StageIntake.noteDoc(it, body);
        if (have) { have.text = text; have.size = text.length; return; }
        const s = Alpine.store('browser');
        s.stage = [...this.items,
                   { ...window.StageIntake.textItem(window.StageIntake.noteNameFor(it), text),
                     noteFor: key }];
      },
      // What the row's bubble says it will do, and what the panel is headed
      // with. Named for the subject, since the note's own filename is derived
      // and saying it twice tells the reader nothing.
      noteLabel(it) {
        return (this.noteOf(it) ? 'Edit the note on ' : 'Add a note on ') + (it.path || it.name);
      },
      noteName(it) { return window.StageIntake.noteNameFor(it); },
      // Commit is idempotent and safe to call twice: Enter commits and blurs,
      // and the blur that follows finds nothing open.
      commitRename() {
        const id = this.renameId;
        if (id == null) return;
        this.renameId = null;
        const it = this.items.find(x => x.local && x.id === id);
        const name = this.cleanName(this.renameDraft);
        this.renameDraft = '';
        if (!it || !name || name === (it.path || it.name)) return;
        // Both fields, because both are read: `name` by the deposit, the
        // bundle header, and the link payload, `path` by the reader and the
        // diff label, which prefer it when a local item has one.
        it.name = name;
        it.path = name;
        // The name is now authored, so the guess marker comes off. Leaving it
        // on would tell a reader their own correction was still a sniff.
        it.sniffed = false;
        // A NOTE IS NAMED FOR ITS SUBJECT, so the rename has to carry it. The
        // pair is recognized at the destination by name and by nothing else,
        // and a note left under the old name points at a file that will not be
        // there. The `about:` line is rewritten for the same reason. The
        // binding itself survives untouched: a local item's key is its id, not
        // its name.
        const note = this.noteOf(it);
        if (note) {
          note.name = note.path = window.StageIntake.noteNameFor(it);
          note.text = window.StageIntake.noteDoc(it, window.StageIntake.noteBody(note.text));
          note.size = note.text.length;
        }
        // The reader labels itself from the item it opened on, so a rename
        // underneath it would otherwise keep the old caption until the next
        // step through the set.
        if (this.reader && this.items[this.reader.i] === it) {
          this.reader = { ...this.reader, name };
          this._rSyncChrome(this.reader.i);
        }
        // NOTHING IS SAID ON SUCCESS: the row already shows the new name, and
        // a toast for a change the reader is looking at is noise. A COLLISION
        // is the opposite case, since the deposit writes one file over the
        // other and nothing on the screen would show it. It is warned about
        // rather than refused: a stage is a working set, and passing through a
        // half-finished rename is normal.
        if (this.localItems.filter(x => (x.path || x.name) === name).length > 1) {
          Alpine.store('toast')('warning',
            'Two staged files are now named ' + name + ' — a deposit writes one over the other',
            'alert-warning', 6000);
        }
      },
      // A NAME SPLIT AT ITS LAST DOT, so the row can draw a sniffed extension
      // as the guess it is. `docs/note.md` splits at the dot and not the slash,
      // and a name carrying no dot is all stem with an empty tail, which draws
      // as nothing rather than as a stray marker.
      nameParts(it) {
        const n = String((it && (it.path || it.name)) || '');
        const dot = n.lastIndexOf('.');
        return dot > 0 ? [n.slice(0, dot), n.slice(dot)] : [n, ''];
      },
      // A staged name is a path fragment, not a bare filename: `docs/note.md`
      // is a real thing to say about where the file should land under the
      // destination folder, and everything that would escape that folder is
      // not. Empty after cleaning means the rename is dropped, not that the
      // item loses its name.
      cleanName(s) {
        return String(s || '').trim()
          .split('/')
          .map(p => p.trim())
          .filter(p => p && p !== '.' && p !== '..')
          .join('/');
      },

      // ── Dictation ─────────────────────────────────────────────────────────
      // The stage's third intake, and the second caller of kits/dictate.js.
      // Attach and Paste both move material that already exists somewhere; this
      // one makes a file out of something that exists nowhere, which is the
      // case the stage's local-item and gz-carried link were built for.
      //
      // The component holds no buffer. `dictText` is a mirror the kit writes
      // through onText, so there is one answer to "what has been said" and this
      // is a view of it. Everything it can do is a call into the handle.
      async dictStart() {
        this.dictErr = '';
        try {
          if (!window.Dictate && window.gh?.load) await window.gh.load('kits/dictate.js');
          if (!window.Dictate) throw new Error('dictate kit unavailable');
          this._dict = window.Dictate.create({
            onText: (t) => { this.dictText = t; this.dictPaint(); },
            onInterim: (t) => { this.dictInterim = t; this.dictPaint(); },
            onState: () => { this.dictOn = !!(this._dict && this._dict.listening); },
            onError: (m) => { this.dictErr = m; },
          });
          this.dictText = ''; this.dictInterim = ''; this.dictArmed = null;
          this.dictOpen = true;
          this.dictPaint();
          this._dict.start();
        } catch (e) {
          Alpine.store('toast')('warning', 'Dictate: ' + (e?.message || e), 'alert-error', 5000);
        }
      },
      dictToggle() { this._dict && this._dict.toggle(); },

      // ── The painted surface and its gestures ─────────────────────────────
      // The same three the annotator's composer has, and deliberately no drag
      // among them: a LONG PRESS selects the word under the finger (or drops a
      // caret, on whitespace), tapping a HANDLE arms it, and the next tap in
      // the text places the armed edge there. Dragging a handle puts the finger
      // over the words being aimed at, which is the problem every platform then
      // patches with a floating magnifier; not dragging means nothing to
      // magnify. The card carries data-no-swipe so the app's pager keeps out.
      // The painted span is the host; the SCROLL BOX around it is where the
      // listeners go. A span shrink-wraps to its text, so the blank canvas
      // under the last line belongs to the box, and a tap there reaches no
      // handler at all while every tap on words works.
      dictBind(host) {
        this._dictHost = host;
        const surface = host.parentElement || host;
        let timer = null, x = 0, y = 0, long = false, lastTap = 0, taps = 0;
        const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
        // A tap on the canvas means: back to the end, start appending. Drops
        // the selection, disarms, and puts the caret past the last character,
        // which in this buffer is the same state as having no range at all.
        const toEnd = () => {
          this._dict.caretAt(this._dict.text.length);
          this.dictArmed = null;
          this.dictPaint();
        };
        const at = (cx, cy) => {
          const d = host.ownerDocument;
          const r = d.caretRangeFromPoint ? d.caretRangeFromPoint(cx, cy) : null;
          const p = !r && d.caretPositionFromPoint ? d.caretPositionFromPoint(cx, cy) : null;
          const node = r ? r.startContainer : p ? p.offsetNode : null;
          const off = r ? r.startOffset : p ? p.offset : 0;
          return node && window.Dictate ? window.Dictate.offsetAt(host, node, off) : null;
        };
        surface.addEventListener('pointerdown', (e) => {
          if (this.dictEdit || !this._dict) return;
          x = e.clientX; y = e.clientY; long = false;
          clear();
          timer = setTimeout(() => {
            timer = null; long = true;
            // A long press that misses the text leaves everything alone: a tap
            // is a commit, a held press over blank canvas is an aim that
            // missed, and it should not collapse the selection being refined.
            if (!window.Dictate.hitsText(host, x, y)) return;
            const i = at(x, y);
            if (i == null) return;
            this._dict.selectWordAt(i);
            this.dictArmed = null;
            this.dictPaint();
          }, 450);
        });
        surface.addEventListener('pointermove', (e) => {
          if (timer && (Math.abs(e.clientX - x) > 10 || Math.abs(e.clientY - y) > 10)) clear();
        });
        surface.addEventListener('pointercancel', clear);
        // The pointerUP is heard on the LAYER, not on the scroll box. A double
        // tap paints a handle at the point that was tapped, so the third tap
        // of a triple lands on the pin, and a pin is not inside the box: the
        // run was broken by furniture the run itself had just put there.
        // Everything else in the layer (the pad, the bottom row) ends the run
        // and is handled by its own listener.
        (this.$refs.dictLayer || surface).addEventListener('pointerup', (e) => {
          clear();
          if (this.dictEdit || !this._dict || long) return;
          const target = e.target;
          const pin = target?.closest?.('[data-edge],[data-d="nudge"]');
          if (!pin && !surface.contains(target)) { taps = 0; return; }
          // The canvas wins before the count, so a tap past the text always
          // means the end even when it lands third in a quick run.
          if (!pin && !window.Dictate.hitsText(host, e.clientX, e.clientY)) { taps = 0; toEnd(); return; }
          // Taps in a run, counted rather than paired. A DOUBLE takes the word
          // (the same as a long press, faster when the target is in view); a
          // TRIPLE takes the whole buffer, the selection wanted most often
          // after a bad stretch and the one with no other gesture. Counted
          // before the point is resolved, since select-all does not need one,
          // and it overrides the pin the second tap just painted there.
          const t = Date.now();
          taps = (t - lastTap) < 300 ? taps + 1 : 1;
          lastTap = t;
          if (taps >= 3) {
            this._dict.select(0, this._dict.text.length);
            this.dictArmed = null; this.dictPaint(); return;
          }
          if (pin) return;                // pointerdown already armed or stepped it
          // The run survives a null offset: hitsText already said the point is
          // on text, so a caret-from-point answering nothing is an anomaly,
          // not a gesture, and resetting would swallow a triple's third tap.
          const i = at(e.clientX, e.clientY);
          if (i == null) { toEnd(); return; }
          if (taps === 2) { this._dict.selectWordAt(i); this.dictArmed = null; this.dictPaint(); return; }
          if (this.dictArmed) this._dict.moveEdge(this.dictArmed, i);
          else if (this._dict.range) { this._dict.caretAt(i); this.dictArmed = null; }
          else return;                    // a single tap on plain text with nothing live waits
          this.dictPaint();
        });
      },
      // A tap anywhere in the layer: on a handle it arms, on an arrow it
      // steps. Delegated because the painter rebuilds both on every repaint.
      dictLayerTap(e) {
        const t = e.target;
        const dir = t?.getAttribute?.('data-nudge');
        if (dir && this._dict && this.dictArmed) {
          e.preventDefault(); e.stopPropagation();
          this._dict.nudge(this.dictArmed, +dir); this.dictPaint(); return;
        }
        // Confirm: the edge is where it should be. Disarms and keeps the
        // selection, which is what tapping the pinhead again does, said with
        // a word instead of a reach back into the text.
        if (t?.getAttribute?.('data-disarm')) {
          e.preventDefault(); e.stopPropagation();
          this.dictArmed = null; this.dictPaint(); return;
        }
        const edge = t?.closest?.('[data-edge]');
        if (edge) {
          e.preventDefault(); e.stopPropagation();
          const which = edge.getAttribute('data-edge');
          this.dictArmed = this.dictArmed === which ? null : which;
          this.dictPaint();
        }
      },
      dictPaint() {
        this.dictBeat++;
        if (!this._dictHost || !window.Dictate?.paint) return;
        // Applied here rather than at bind time, because x-init runs at
        // component mount and the kit is fetched on the first tap: at bind
        // there was no Dictate to ask. Once, and to the style ATTRIBUTE, since
        // -webkit-touch-callout is not a CSSOM property and an assignment
        // through .style is dropped by anything validating.
        if (!this._dictStyled) {
          this._dictStyled = true;
          this._dictHost.setAttribute('style',
            (this._dictHost.getAttribute('style') || '') + window.Dictate.SUPPRESS);
        }
        window.Dictate.paint(this._dictHost, {
          text: this.dictText, interim: this.dictInterim,
          range: this._dict ? this._dict.range : null, armed: this.dictArmed,
          overlay: this.$refs.dictLayer,     // outside the scroll box, so nothing clips
        });
      },
      dictNudge(delta) {
        if (!this._dict || !this.dictArmed) return;
        this._dict.nudge(this.dictArmed, delta);
        this.dictPaint();
      },
      dictDrop() {
        if (!this._dict) return;
        this._dict.clearRange();
        this.dictArmed = null;
        this.dictPaint();
      },

      // The pad's three keys. `.` `,` `?` carry ordinary prose; `;` `!` `¶`
      // are reached for deliberately and can afford the shift's second tap.
      // With a SELECTION live the pad has a better job than inserting marks:
      // fixing the casing the recognizer got wrong, which is the correction a
      // selection is most often made for. Same three keys, no new control.
      // And a fourth face, one key rather than three. A pause the reader did
      // not mean as an ending writes a full stop and the engine capitalizes
      // behind it; drop a CARET in that gap and the top key becomes the key
      // that closes it, since a full stop cannot be wanted where one is
      // already sitting. `,` and `?` stay put, because the aim here is the
      // caret rather than a word and the pad must not rearrange under a thumb.
      // Same swap as the annotator's card (kits/annotate.js), same kit verb.
      get dictSel() { this.dictBeat; return !!(this._dict && this._dict.hasSelection); },
      // A CARET IN THE GAP, AND ONLY THAT. kits/dictate.js `stitchAim` also
      // answers 'back' (no caret aim, so the newest break in the buffer), which
      // is true of almost any buffer holding two sentences: a cell borrowed for
      // it would never hand the full stop back. With a caret in the gap the
      // cell is free, since a full stop cannot be wanted where one already
      // sits. So the reach, and the step-back key that walks to an older break,
      // are pages/dictate.html's, whose keys lie across the page where a
      // seventh cell fits and this three-cell column has no room for a fourth.
      get dictStitch() { this.dictBeat; return (this._dict && this._dict.stitchAim) === 'caret'; },
      get dictMarks() {
        if (this.dictSel) return ['AB', 'ab', 'Ab'];
        if (this.dictShift) return [';', '!', '¶'];
        return [this.dictStitch ? 'stitch' : '.', ',', '?'];
      },

      // Keyboard mode, the annotator's pencil in Alpine. Two rules carry it and
      // both are the kit's, not this component's. Opening STOPS the engine,
      // since dictating into a focused textarea is two writers on one buffer.
      // Closing hands the typed text back through the kit's setter, which is
      // what clears the provisional period and the pause record: the reader
      // rewrote it, so neither derived thing describes this text any more.
      dictEditOpen() {
        if (!this._dict) return;
        // Flush BEFORE stopping. The phrase still on screen is part of what is
        // being edited, and stop() runs the engine's end handler, which clears
        // the interim: the other order opens the keyboard on a draft missing
        // the sentence the reader was looking at when they reached for it.
        this._dict.flush();
        // Remember whether the engine was actually running. Starting it
        // unconditionally on close, on the reading that "dictation is the
        // default mode", hands a reader who had stopped listening, tapped the
        // pencil and tapped Done a live microphone they never asked for.
        // Resume what was interrupted, nothing more.
        this._dictResume = this.dictOn;
        this._dict.stop();
        this.dictDraft = this._dict.text;
        this.dictEdit = true;
        this.$nextTick(() => this.$refs.dictTa && this.$refs.dictTa.focus());
      },
      dictEditClose() {
        if (!this._dict) return;
        this._dict.text = this.dictDraft;
        this.dictEdit = false;
        // Resume only if the keyboard interrupted a live engine. Coming back
        // to where you were is worth not charging for; being switched on is
        // not. The annotator's closeEditor does the same.
        if (this._dictResume && this._dict.available()) this._dict.start();
        this._dictResume = false;
      },
      dictMark(m) {
        if (!this._dict) return;
        if (m === 'stitch') { this._dict.stitch(); this.dictPaint(); return; }
        const cased = { AB: 'upper', ab: 'lower', Ab: 'title' }[m];
        if (cased && this.dictSel) { this._dict.recase(cased); this.dictPaint(); return; }
        this._dict.punct(m);
        this.dictShift = false;
      },
      dictBack() { this._dict && this._dict.backWord(); },
      // Cancel discards. The buffer is one utterance old at most and staging is
      // one tap away, so a confirm here would cost more than the mistake.
      dictCancel() {
        if (this._dict) { this._dict.stop(); this._dict = null; }
        this.dictOpen = false; this.dictOn = false;
        this.dictText = ''; this.dictInterim = ''; this.dictErr = '';
        this.dictEdit = false; this.dictDraft = '';
        this.dictArmed = null; this._dictResume = false;
        this.dictPaint();
      },

      // Whether the pause record can still say anything. An edit through the
      // kit's setter clears it, so paragraphs() would return the buffer
      // untouched and the toggle would be a control that does nothing without
      // saying so. Reads dictText so Alpine re-evaluates as the buffer moves.
      get dictBreakable() {
        // No the moment the keyboard OPENS, not only once it closes. Staging
        // from edit mode writes the draft through the same setter that clears
        // the record, so a toggle still reading as live there is a control
        // that will quietly do nothing.
        if (this.dictEdit) return false;
        return !!this.dictText && !!(this._dict && this._dict.segments.length);
      },
      // Flush first, so the phrase still on screen when Stage was tapped is in
      // the file. Then the paragraph proposal, read off the pauses rather than
      // inferred from the words, and only where the reader asked for it.
      dictStage() {
        if (!this._dict) return;
        // In keyboard mode the textarea is the truth; otherwise the phrase
        // still on screen is committed. Either way the kit holds the answer
        // before it is read, so there is one buffer and not two.
        if (this.dictEdit) this._dict.text = this.dictDraft;
        else this._dict.flush();
        const text = this.dictBreaks ? this._dict.paragraphs() : this._dict.text;
        if (!text.trim()) return this.dictCancel();
        const before = this.items.length;
        this.onDropped({ text, size: text.length });
        this.dictCancel();
        const name = this.items[this.items.length - 1]?.name || 'the dictation';
        Alpine.store('toast')('success',
          this.items.length > before ? 'Staged ' + name : 'Staged the dictation', '', 3000);
      },

      // A GH instance pointed at a repo. ref '' rides through: the API treats an
      // empty ref param as the default branch. Used for both source reads and
      // destination writes; save/saveBytes send the instance ref as the PUT's
      // branch, so a dest of owner/repo@branch:dir lands local items ON that
      // branch rather than silently on the default.
      srcGh(repo, ref) {
        const base = Alpine.store('browser').gh;
        const inst = new base.constructor({ token: base.token, repo });
        inst.ref = ref || '';
        return inst;
      },

      // Manifest seeding: entries are bare paths ("lib/foo.js", this repo at
      // its default branch) or qualified refs ("owner/repo[@ref]:path"). Only
      // an empty stage is seeded: a working set the user built wins. The
      // destination field is left empty on purpose (empty dir = root); targets
      // stay as datalist suggestions.
      seedStage(cfg) {
        const s = Alpine.store('browser');
        const files = cfg?.stage?.files;
        if (!Array.isArray(files) || !files.length || this.items.length) return;
        s.stage = files
          .map(f => window.StageLink.parseItem(f) || (typeof f === 'string' && f.trim() ? { repo: s.repo, ref: '', path: f.trim() } : null))
          .filter(Boolean);
      },

      // A NOTE GOES WITH ITS SUBJECT. An orphan note deposited on its own is
      // the failure this convention exists to prevent: a file in the tray whose
      // whole content is a pointer at something not there. Removing the note
      // itself is the other direction and takes nothing with it, since nothing
      // is bound to a note.
      rm(it) {
        const s = Alpine.store('browser');
        const key = this.itemKey(it);
        if (this.noteId === key) this.cancelNote();
        s.stage = s.stage.filter(x => this.itemKey(x) !== key && x.noteFor !== key);
      },
      clearAll() {
        Alpine.store('browser').stage = [];
      },

      isBitmap(it) {
        const ext = String(it.name || '').split('.').pop().toLowerCase();
        return /^image\/(png|jpeg|gif|webp|bmp|avif)$/.test(window.ViewRegistry?.mimeFor?.(ext) || '');
      },
      // AN EDIT KEPT. The image editor (kits/redact.js, see _rEdit) hands its
      // checked PNG here, which stages it as `<stem>-redacted.png` while the original goes:
      // a redaction that left the uncovered bytes staged beside it would be one
      // tap from a deposit. The new name also keeps the clipboard bar's pill,
      // which matches a staged item by name, from claiming the edited image as
      // the paste it offers. A bound note moves to the new item, renamed with
      // it, as commitRename carries one.
      async keepEdit(it, png) {
        const toast = Alpine.store('toast');
        try {
          const IN = window.StageIntake;
          const bytes = new Uint8Array(await png.arrayBuffer());
          const stem = String(it.name).replace(/\.[^.]+$/, '');
          const name = /-redacted$/.test(stem) ? stem + '.png' : IN.derivedName(it.name, 'redacted', 'png');
          const [fresh] = IN.take({ bytes, name, size: bytes.length, type: 'image/png' });
          if (!fresh) throw new Error('the edited image could not be staged');
          const note = this.noteOf(it);
          if (note) {
            note.noteFor = this.itemKey(fresh);
            note.name = note.path = IN.noteNameFor(fresh);
            note.text = IN.noteDoc(fresh, IN.noteBody(note.text));
            note.size = note.text.length;
          }
          this.rm(it);
          IN.focus(fresh);
          toast('success', 'Replaced ' + it.name + ' with ' + name, 'alert-success', 3000);
        } catch (e) {
          toast('warning', 'Keep the edit: ' + (e?.message || e), 'alert-error', 5000);
        }
      },

      // ── The reader: a swipe-deck takeover ─────────────────────────────
      // Read a staged item. The stage is estate-context, so this never
      // routes through a repo's Files view: a ref loads from its origin, a
      // local text item shows its held text, a local binary says why it
      // cannot be shown.
      //
      // The deck kit owns the shell, and what that buys is the header's TITLE
      // and SUBTITLE (the file's name and its repo@ref, without which a link's
      // recipient walks five files knowing only "3 / 5"), touch swipe, arrow
      // keys, Escape, the phone back button, background scroll lock, lazy build
      // with a two-slide keep window, and correct nesting when the stage is
      // itself opened from a deck.
      //
      // The comparison is not a mode over this deck but a deck one level down
      // (openCompare), indexing the same set: the pair is read off the position
      // (readerPair), so every slide has one and stepping re-pairs.
      view(it) {
        const k = this.itemKey(it);
        const i = this.items.findIndex(x => this.itemKey(x) === k);
        return this.readerAt(i < 0 ? 0 : i);
      },
      // The deck reports position from its scroll handler, on the next frame.
      // That is right for a swipe, where the position IS where the track came
      // to rest, and wrong for a press, where the caller already knows the
      // answer and the header would otherwise name the old file for a frame.
      // So a press moves the state itself and the scroll handler confirms it.
      readerStep(dir) {
        if (!this._rDeck) return;
        const core = this._rDeck.deck;
        const to = Math.max(0, Math.min(core.count - 1, core.active() + dir));
        core.go(to);
        if (this.reader) this.reader = { ...this.reader, i: to, name: this._rName(to), note: this._rNotes[to] || '' };
        this._rSyncChrome(to);
      },

      // ── The pair: where you are, against what you picked ─────────────
      //
      // A IS ALWAYS THE FILE YOU ARE ON, and not `min(i, n-2)`: sliding the
      // pair backwards to keep it valid at the end of the list makes side A the
      // file BEFORE the one on screen, running the diff in a direction the
      // reader did not ask for. Fixing A to the position costs the last slide
      // that old direction, which is the trade.
      //
      // B IS THE PICK, and the neighbour when there is none. The positional rule
      // was a defensible minimum, not a principle: it can only express ADJACENT
      // pairs, so on a stage of five, "compare the first with the last" had no
      // way to be said at all. Position proposes and the picker disposes, which
      // keeps the zero-configuration case (two staged, open it, that is the
      // pair) and adds the reach the rule could not.
      //
      // Held by item KEY rather than index, because the stage moves under a
      // reader: a drop, a paste or a remove renumbers everything, and an index
      // would quietly re-aim the comparison at a file nobody chose. A key whose
      // item has left simply stops resolving and the default takes over.
      compareKey: '',
      compareOpen: false,
      // WHICH READING OF THE COMPARE, not which files: unified, split, or a
      // real patch. It survives closing the comparison, unlike the pick, since
      // it is a preference about how you read rather than a choice about what
      // you are reading.
      //
      // The default follows the width for the reason pages/diff-tool.html does:
      // two columns of code do not fit under about 768px, and a reader who
      // opens a comparison on a phone should not have to fix that first. Read
      // once, at mount, so it does not change under a rotation mid-read.
      cmpView: (typeof window !== 'undefined' && window.innerWidth >= 768) ? 'split' : 'unified',
      // Lines of context around each hunk, Patch view only. The kit takes the
      // number, so this is a control rather than logic. Three is git's default
      // and the one a reader recognises; `all` is the whole file, which is what
      // you want when the patch is going to a person rather than to `git apply`.
      cmpContext: 3,
      cmpContexts: [0, 3, 8, 999],
      // Keyed off STAGE_VIEWS so the picker and the link grammar cannot drift:
      // a view the link can carry is a view the picker offers, and the reverse.
      cmpViews: STAGE_VIEWS.map(key => ({
        unified: { key, label: 'Unified', icon: 'ph-rows' },
        split:   { key, label: 'Split',   icon: 'ph-columns' },
        patch:   { key, label: 'Patch',   icon: 'ph-file-text' },
      }[key])),
      setCmpView(key) {
        if (key === this.cmpView) return;
        this.cmpView = key;
        this._cmpRebuild();
      },
      setCmpContext(n) {
        if (n === this.cmpContext) return;
        this.cmpContext = n;
        this._cmpRebuild();
      },
      compareIndex() {
        if (!this.compareKey) return -1;
        return this.items.findIndex(it => this.itemKey(it) === this.compareKey);
      },
      readerPair(at) {
        const n = this.items.length;
        if (n < 2) return null;
        const i = at == null ? (this.reader ? this.reader.i : 0) : at;
        const a = Math.max(0, Math.min(i, n - 1));
        const picked = this.compareIndex();
        // A pick that is where you are is not a comparison, so the neighbour
        // takes over rather than the pair collapsing onto one file.
        const b = (picked >= 0 && picked !== a) ? picked : (a < n - 1 ? a + 1 : a - 1);
        return [a, b];
      },
      itemName(i) {
        const it = this.items[i];
        return it ? this.baseName(it.local ? (it.path || it.name) : it.path) : '';
      },
      readerPairLabel(at) {
        const pr = this.readerPair(at);
        if (!pr) return '';
        return this.itemName(pr[0]) + ' ↔ ' + this.itemName(pr[1]);
      },
      // THE PICKER'S ROWS: every staged item except the one you are on, each
      // named and placed. The origin line is not decoration: two staged items
      // can share a filename across repos or refs, and the bare name is then the
      // one thing that cannot tell them apart.
      compareOptions(at) {
        const i = at == null ? (this.reader ? this.reader.i : 0) : at;
        const out = [];
        this.items.forEach((it, n) => {
          if (n === i) return;
          out.push({
            key: this.itemKey(it),
            label: this.itemName(n),
            note: it.local ? 'local' : it.repo + (it.ref ? '@' + it.ref : ''),
          });
        });
        return out;
      },
      // Choosing re-pairs every slide, so it rebuilds: render() reads the pair,
      // and nothing else should have to know both shapes. '' returns to the
      // neighbour default.
      compareWith(key) {
        this.compareKey = key || '';
        this.compareOpen = false;
        this._cmpRebuild();
      },

      // ── The comparison is a LEVEL, not a mode ─────────────────────────
      //
      // NOT A MODE over the reader's own deck, and the header's ✕ is why: it
      // dismisses the overlay, so from inside a mode it reads as "leave the
      // comparison" and does "leave the file as well", which puts the wrong
      // meaning on the one control every reader reaches for.
      //
      // So the comparison DRILLS: a deck one level down, covering the reader,
      // with the kit's own conventions for the return path. `drill()` turns
      // the dismiss into a back chevron, prefixes the parent's title onto the
      // crumb, and the module-level stack makes Escape and the phone Back
      // button pop one level rather than the lot. Nothing here is new
      // machinery, and it is the shape the estate already uses one floor up
      // (a branch takeover drills into kits/file-deck.js) and inside this very
      // component (openTransform drills the workbench off this same reader).
      //
      // It is a deck of N rather than one, because a pinned B against a moving
      // A is a real reading: "each of these against the reference." So the
      // comparison walks the same set the reader does, one lens down.
      async openCompare(at) {
        if (!this._rDeck || this.items.length < 2) return;
        // `_cmpOpening` and not just `_cmpDeck`, because the handle is only
        // assigned after the kit may have been fetched: on a page that loads
        // swipe-deck lazily, two taps land two drills, and the second covers
        // the first with nothing able to reach it. The app boots the kit in the
        // pre-build and so never gets that far, which is exactly why it would
        // have gone unnoticed there.
        if (this._cmpDeck || this._cmpOpening) return;
        this._cmpOpening = true;
        try { await this._openCompare(at); } finally { this._cmpOpening = false; }
      },
      async _openCompare(at) {
        const core = this._rDeck.deck;
        const i = at == null ? core.active() : Math.max(0, Math.min(this.items.length - 1, at));
        const opts = {
          count: this.items.length,
          start: i,
          icon: 'ph-git-diff',
          title: this.readerPairLabel(i),
          // The comparisons, one row per pair. This deck indexes the same set
          // the reader does (see the note in onClose), so the list is the same
          // walk seen against its pairs rather than a second set to learn.
          index: (n) => ({ title: this.readerPairLabel(n) }),
          render: (n, slide) => this._cmpRender(n, slide),
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          release: (n, el) => { el.replaceChildren(); delete this._cmpDiffs[n]; },
          onClose: () => {
            const landed = this._cmpDeck ? this._cmpDeck.deck.active() : null;
            this._cmpDeck = null; this._cmpDiffs = {}; this.compareOpen = false;
            if (this._cmpReplacing) return;
            // BRING THE READER BACK TO WHERE THEY GOT TO, which deviates from
            // the kit's default ("the parent, exactly where you left it") on
            // purpose. That default is right when parent and child index
            // different things, as a branch does against its files. Here they
            // index the SAME set: comparison n is the file at n seen against
            // its pair, so returning to where you entered would silently
            // discard the walk.
            if (landed != null && this._rDeck) {
              this._rDeck.deck.go(landed);
              this.reader = { ...this.reader, i: landed, name: this._rName(landed),
                               note: this._rNotes[landed] || '' };
              this._rSyncChrome(landed);
            }
          },
        };
        if (!window.swipeDeck && window.gh?.load) await window.gh.load('kits/swipe-deck.js');
        if (!window.swipeDeck || !this._rDeck) return;
        this._cmpDiffs = {};
        this._cmpDeck = window.swipeDeck.drill(this._rDeck, opts);
        this._cmpDeck.deck.onSlide((n) => this._cmpSyncChrome(n));
        this._cmpSyncChrome(i);
      },
      // Take the comparison down without letting its close carry the reader
      // anywhere: the caller is about to reposition or replace the reader
      // itself. Same distinction, and the same reason, as _rDrop's.
      _cmpDrop() {
        if (!this._cmpDeck) return;
        this._cmpReplacing = true;
        try { this._cmpDeck.drop(); } finally { this._cmpReplacing = false; }
        this._cmpDeck = null; this._cmpDiffs = {};
      },
      // Everything mounted, thrown away and built again around where the reader
      // is. The PICK asks for this: it changes what every slide compares, which
      // is a property of the deck rather than of the one slide in front of you.
      _cmpRebuild() {
        if (!this._cmpDeck) return;
        this._cmpDiffs = {};
        const core = this._cmpDeck.deck;
        for (let i = 0; i < core.count; i++) core.drop(i);
        const a = core.active();
        core.build(a - 1); core.build(a); core.build(a + 1);
        this._cmpSyncChrome(a);
      },
      _cmpSyncChrome(n) {
        const h = this._cmpDeck;
        if (!h) return;
        // The one place the reader's position becomes the published pair. It
        // runs here rather than only on render because a slide is built once
        // and stepping back to it renders nothing, so a step would otherwise
        // leave the copy and the handoff aimed at the slide before it.
        this._rPublishDiff(n);
        h.setTitle(this.readerPairLabel(n));
        h.setSubtitle(this.diffStat || 'comparing');
        // The comparison walks the same set one lens down, and side A is the
        // position, so the sidebar keeps following the reader through it. What
        // it is compared AGAINST stays out of the announcement for the reason
        // `_rChan` gives: this deck owns that choice.
        this._rSay(n);
      },

      // Open at position i. Re-entrant: with the deck already up this is a
      // seek, which is what makes `view()` from a row work while reading.
      // THE SET A DECK IS OVER IS FIXED AT OPEN, and the stage is not: a
      // drop, a paste, a remove, or a rename while reading would leave the
      // deck paging a list that no longer exists. The signature is the item
      // keys, not the count, since a swap keeps the count and changes
      // everything else, and it is checked HERE rather than pushed from a
      // watcher: a watcher fires on Alpine's flush, which is after a `view()`
      // in the same turn has already seeked the stale deck.
      _rSig() { return this.items.map(x => this.itemKey(x)).join('\n'); },

      // TWO CALLERS CAN BE IN HERE AT ONCE. `view()` from a row and the
      // watcher below both reopen when the set has changed, and the awaits
      // between the check and the open are where they cross: one drops the
      // deck the other just built. The sequence is the arbiter, checked after
      // every await, so the last caller in wins and the earlier one leaves
      // without touching anything.
      _rSeq: 0,
      async readerAt(i, mode) {
        const seq = ++this._rSeq;
        if (!this.items[i]) { this._cmpDrop(); this._rDrop(); return; }
        // Same set: a seek. Different set: this deck is not the one for these
        // items, so it goes without touching history and its replacement takes
        // over the entry it left. THE COMPARISON GOES FIRST EITHER WAY, since a
        // child covers its parent and dropping the parent underneath one would
        // leave it stranded on top of nothing.
        let replace = false;
        if (this._rDeck) {
          if (this._rSig() === this._rSigOpen) {
            this.reader = { ...this.reader, i, name: this._rName(i), note: this._rNotes[i] || '' };
            this._rDeck.deck.go(i);
            this._rSyncChrome(i);
            if (mode === 'diff') await this.openCompare(i);
            return;
          }
          this._cmpDrop();
          this._rDrop(true);
          replace = true;
        }
        this.reader = { i, name: this._rName(i), note: this._rNotes[i] || '' };
        if (!window.swipeDeck && window.gh?.load) await window.gh.load('kits/swipe-deck.js');
        if (!window.subjectChannel && window.gh?.load) await window.gh.load('kits/subject-channel.js');
        if (!window.swipeDeck || seq !== this._rSeq) return;
        const parent = window.swipeDeck.top();
        const opts = {
          count: this.items.length,
          start: i,
          replace,
          icon: 'ph-eye',
          title: this._rShortName(i),
          subtitle: this._rWhere(i),
          // The contents: the staged set, named and placed, the same two lines
          // the header carries for the file being read. A stage is assembled
          // file by file and the reader knows what is in it, which is exactly
          // why walking to one by swiping is the wrong way to get there.
          index: (n) => ({ title: this._rName(n), subtitle: this._rWhere(n) }),
          render: (n, slide) => this._rRender(n, slide),
          // A slide is a file being read, and a wide code view has to scroll
          // inside its own box rather than widen the track, so the viewer
          // owns the vertical axis and the slide keeps out of it.
          slideScroll: false,
          innerClass: 'h-full w-full min-w-0',
          // The reader is the deck that reads DOCUMENTS, so it is the one that
          // wants the surface: chrome steps aside while you scroll down a file
          // and returns on the way back up, on a tap, or on the next document.
          // Nothing is dropped, the footer included.
          immersive: true,
          actions: this._rActions(i),
          release: (n, el) => { el.replaceChildren(); },
          // The pick ends with the READING, not with this overlay. It is a
          // choice made while reading, about where you are, so reopening is a
          // fresh read and gets the neighbour default back. `_rReplacing` is
          // the difference: a deck taken down to be rebuilt around a changed
          // set fires this too (see _rDrop), and throwing the pick away there
          // would mean staging anything silently un-picked what the reader
          // chose to compare against.
          onClose: () => {
            this._rDeck = null; this._rSigOpen = null; this._rNotes = {};
            if (this._rReplacing) return;
            this._cmpDrop();
            if (this._rChan) { this._rChan.release(); this._rChan = null; }
            this.compareKey = ''; this.compareOpen = false; this.reader = null;
          },
        };
        this._rSigOpen = this._rSig();
        // Before the deck, so nothing this reader is about to overwrite is
        // already the reader's own. Reopening over a replace keeps the channel
        // that is already holding the page's original subject.
        if (!this._rChan && window.subjectChannel) {
          this._rChan = window.subjectChannel.open({ keep: ['__deckNavigate'] });
          this._rChan.set('__deckNavigate', (spec) => this._rNavigate(spec));
        }
        this._rDeck = parent ? window.swipeDeck.drill(parent, opts) : window.swipeDeck.open(opts);
        this._rDeck.deck.onSlide((n) => {
          if (this.reader) this.reader = { ...this.reader, i: n, name: this._rName(n), note: this._rNotes[n] || '' };
          this._rSyncChrome(n);
        });
        this._rSay(i);
        // Chrome once at OPEN as well as on every slide change. `onSlide` fires
        // on scroll, so a reader who opens and reads without swiping never got
        // the header the viewer contributes to: at open the actions come from
        // `opts.actions`, computed before the deck exists and before the slide's
        // viewer has mounted, so its modes and its links were simply absent.
        this._rSyncChrome(i);
        if (mode === 'diff') await this.openCompare(i);
        // The reader is not touching it, so nothing else would notice the set
        // moving under them: reopen at the nearest surviving position, or shut
        // when the stage empties. A comparison open at the time is reopened
        // with it, since the alternative is bouncing the reader up a level for
        // something they did not do.
        if (!this._rWatching) {
          this._rWatching = true;
          this.$watch(() => this._rSig(), () => {
            if (!this._rDeck) return;
            const n = this.items.length;
            if (!n) { this._cmpDrop(); this._rDeck.close(); return; }
            const cmp = this._cmpDeck;
            const at = cmp ? cmp.deck.active() : this._rDeck.deck.active();
            this.readerAt(Math.max(0, Math.min(at, n - 1)), cmp ? 'diff' : '');
          });
        }
      },

      // Take the overlay down without touching history, which is what makes a
      // reopen able to claim the entry it left behind.
      //
      // `replacing` says which of two things is happening, and it has to be
      // said out loud because the kit cannot tell them apart: `drop()` IS the
      // deck's general teardown, so it runs `cleanup()` and therefore fires
      // `onClose`, exactly as the reader's own ✕ does. Everything that ends
      // with the READING (the reader's pick, the position) must survive a
      // replace, since staging a file while reading comes through here and is
      // not the reader leaving.
      _rDrop(replacing) {
        if (!this._rDeck) return;
        this._rReplacing = !!replacing;
        try { this._rDeck.drop(); } finally { this._rReplacing = false; }
        this._rDeck = null; this._rSigOpen = null; this._rNotes = {};
      },

      // THE NAME, not the path, for the deck header's title. The path is what
      // identifies an item everywhere else (the contents sheet, the sidebar,
      // the compare labels), but this header is a single line sharing 390px
      // with a close button, a contents mark, a dock toggle, three actions and
      // a position pill, and a truncating path spends its width on the part
      // that does not identify anything, reading "docs/f..." for a file whose
      // name was the whole point.
      _rShortName(i) {
        const p = this._rName(i);
        const cut = p.lastIndexOf('/');
        return cut < 0 ? p : p.slice(cut + 1);
      },
      _rName(i) {
        const it = this.items[i];
        if (!it) return '';
        return it.local ? (it.path || it.name) : it.path;
      },
      // The subtitle answers "which copy of this file", which is the question
      // a bare path cannot: two staged items can share a path across repos or
      // refs.
      _rWhere(i) {
        const it = this.items[i];
        if (!it) return '';
        return it.local ? 'local' : it.repo + (it.ref ? '@' + it.ref : '');
      },
      _rSyncChrome(n) {
        const h = this._rDeck;
        if (!h) return;
        h.setTitle(this._rShortName(n));
        h.setSubtitle(this._rWhere(n));
        // The size rides in the subtitle beside the repo, once the viewer has
        // measured it. Nothing else knows the real byte count: the viewer
        // fetches the file's own bytes, and the text a host holds for a binary
        // is a mangled decode of them.
        // SIZE FIRST. The subtitle truncates at phone width, so a size appended
        // after a repo path falls past the ellipsis, cutting off the one fact
        // the viewer contributed. The repo survives in the contents sheet and
        // the sidebar; the size is stated nowhere else, since the viewer draws
        // no header.
        const v = this._rViewer(n);
        const meta = v?.meta || document.querySelector(`[data-reader-slide="${n}"]`)?.__redact?.meta;
        if (meta) h.setSubtitle(meta + ' · ' + this._rWhere(n));
        h.setActions(this._rActions(n));
        this._rSay(n);
      },

      // WHAT IS ON SCREEN, said once per position. A ref item is an address the
      // sidebar can work with. A local item has none, and says so with `local`
      // plus a label rather than by staying silent: the drawer's own branch for
      // that (`subjectLocal`) folds away the ref bar and the path picker and
      // names what is being read, which is the honest answer. Staying silent
      // would instead leave the drawer describing the app, so a reader
      // stepping from a repo file onto a pasted one would watch the sidebar
      // keep naming the file they just left.
      _rSay(n) {
        const it = this.items[n];
        if (!it || !this._rChan) return;
        this._rChan.announce(it.local
          ? { local: true, label: this._rName(n), route: 'stage' }
          : { repo: it.repo, ref: it.ref || 'main', path: it.path, route: 'stage' });
      },

      // ── Re-address, rather than be navigated away from ──────────────────
      //
      // The sidebar's ref bar renders a file at another ref by LEAVING for the
      // renderer. Over a deck that is wrong because the reader would lose their
      // place in a changeset, and kits/file-deck.js answers by re-rendering the
      // slide where it stands. Over the stage it is wrong for a different
      // reason: the stage is a set the reader assembled by hand, and leaving
      // for a single-file view drops all of it.
      //
      // So the stage answers in its own verb. "Show me this file at that ref"
      // on a stage means STAGE IT AND READ IT: the version joins the set and
      // the reader lands on it, with what they were reading still one swipe
      // away and a comparison of the two one tap away. Nothing is removed, so
      // the set the reader built is never smaller than they left it. `grab`
      // already dedupes, so asking twice seeks rather than duplicates.
      //
      // False for a spec with no address, which is a local item's case: the
      // fab does not offer one, and answering true would swallow it silently.
      _rNavigate(spec) {
        if (!spec || !spec.repo || !spec.path) return false;
        const it = { repo: spec.repo, ref: spec.ref || '', path: spec.path };
        const key = window.StageLink.fmtItem(it);
        if (!this.items.some(x => this.itemKey(x) === key)) this.grab(it);
        // The set moved, so the watcher is already rebuilding the reader around
        // it; land on the file after that, since its position does not exist
        // until the rebuild. readerAt's own sequence makes the later caller
        // the winner, which is what puts this one in front.
        this.$nextTick(() => {
          const i = this.items.findIndex(x => this.itemKey(x) === key);
          if (i >= 0) this.readerAt(i);
        });
        return true;
      },

      // WHAT THIS POSITION OFFERS, recomputed per slide rather than fixed at
      // open, which is the whole reason the kit grew setActions. The compare is
      // a property of the SET and holds across every position; the transform is
      // a property of the ITEM and does not.
      //
      // It belongs here rather than only on the bench because the reader is
      // what a paste OPENS: a single arrival routes to the Stage and opens on
      // itself, so the reader is looking at the file, not at the row. Offering
      // the workbench only on the bench behind it meant dismissing the thing
      // you just pasted to find out it could go somewhere.
      // The slide's viewer instance, which publishes itself on its own root.
      _rViewer(n) {
        return document.querySelector(`[data-reader-slide="${n}"]`)?.__viewer || null;
      },
      // A menu hung under one of the header's action buttons. The kit hands an
      // action its own button precisely so it can anchor something; this is
      // that. Plain DOM rather than the viewer's Alpine markup, because moving
      // an Alpine subtree out of its component would have it re-initialised
      // against the deck's scope, where none of its expressions resolve.
      // THE KIT PLACES IT, since placing is the half only the kit can answer:
      // the popover hangs inside the header's own stacking context, above the
      // track, off the action cluster it was raised from. The width stays this
      // surface's own, so nothing here moves.
      _rMenu(btn, rows) {
        this._rDeck?.deck?.menu(btn, rows, { width: 'w-44' });
      },

      _rActions(n) {
        const out = [];
        // NAME THE PAIR, NOT THE WIRING. What a reader wants before tapping is
        // which two files they are about to see, not how the control is built,
        // and readerPairLabel already assembles exactly that for the header.
        //
        // There is no partner button for coming back, and that is the point of
        // the comparison being a LEVEL: the way out of a level is the header's
        // own back chevron, which the kit draws, Escape and the phone Back
        // button already drive, and every other drilled deck in the estate
        // already means.
        if (this.items.length > 1) out.push({
          icon: 'ph-git-diff',
          title: 'Compare ' + this.readerPairLabel(n),
          onClick: () => this.openCompare(n),
        });
        const it = this.items[n];
        const kind = it && window.StageIntake.transformKindOf(it);
        if (kind) out.push({
          icon: 'ph-function',
          title: 'Open in the transform workbench ('
                 + { bundle: 'a saved bundle', rows: 'rows', fn: 'a transform', workbook: 'a workbook' }[kind] + ')',
          onClick: () => this.openTransform(it),
        });
        // THE CONVERSION RIDES THE HEADER TOO, for the reason the transform
        // offer does: a single arrival routes to the Stage and opens on itself,
        // so the reader is looking at the markup rather than at the row that
        // carries the pill. Recomputed per slide, since being markup is a
        // property of the ITEM. Staging the result replaces the deck rather
        // than stacking one, which readerAt already does for any changed set.
        const IN = window.StageIntake;
        if (it && it.local && it.isText && IN.isMarkup(it.name)) out.push({
          icon: 'ph-markdown-logo',
          title: 'Convert ' + it.name + ' to markdown',
          onClick: () => this.stageMd(it, { pill: false, focus: true }).catch(e =>
            Alpine.store('toast')('warning', 'Markdown: ' + (e?.message || e), 'alert-error', 5000)),
        });
        // NO DOOR TO THE SIDEBAR. The header held one until 2026-10-21, as
        // kits/file-deck.js did until 2026-09-07, and it went for the same
        // reason: the reader still announces (_rSay), so the sidebar is aimed
        // at the file in front of you whenever the floating button opens it,
        // and the door was a second way to the same place.
        // ── THE VIEWER'S OWN CHROME, carried by THIS header ────────────────
        //
        // The viewer is mounted with `identify: false`, so it draws no header
        // of its own: this deck's title already names the file being read and
        // changes on every swipe. What it does NOT already carry is what the
        // viewer alone knows, so that comes up here instead of into a second
        // band underneath.
        //
        // Order matters left to right: a mode's own controls (the table's
        // filters), then which reading, then where else the file opens. The
        // element form is used for the first because those buttons are already
        // built and are plain DOM; the other two are menus this builds.
        const v = this._rViewer(n);
        if (v) {
          const slot = document.querySelector(`[data-reader-slide="${n}"] [data-view-controls]`);
          if (slot && slot.childElementCount) out.push(slot);
          // THE READING IS NAMED, NOT ONLY DRAWN. Until 2026-10-23 this was an
          // icon button showing the current mode's glyph, which on a workbook
          // is the Excel logo: it read as "this is an Excel file", and a
          // reader looking for the Grid or the Structure reading did not find
          // them behind it. The label says which reading is on screen and the
          // caret says there are others.
          const modes = v.availableModes || [];
          // SHARE, ONE TAP. A workbook is shared from the Structure reading's
          // Overview, which sat behind the reading menu under a name that says
          // nothing about sharing; the first reader to look for it did not
          // find it. Offered while another reading is on screen, since on the
          // Overview it would point at itself.
          if (modes.some(m => m.id === 'xlsx-structure') && v.mode !== 'xlsx-structure') {
            const share = document.createElement('button');
            share.type = 'button';
            share.className = 'btn btn-ghost btn-sm shrink-0 gap-1 px-2 font-normal';
            share.setAttribute('aria-label', 'Pick what to share');
            share.setAttribute('data-title-tip', 'Pick what to share');
            share.innerHTML = '<i class="ph ph-share-fat text-base"></i><span class="hidden sm:inline">Share</span>';
            share.addEventListener('click', () =>
              Promise.resolve(v.switchMode('xlsx-structure')).finally(() => this._rSyncChrome(n)));
            out.push(share);
          }
          if (modes.length > 1) {
            const cur = modes.find(m => m.id === v.mode);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-ghost btn-sm shrink-0 gap-1 px-2 font-normal';
            btn.setAttribute('data-reader-modes', '');
            btn.setAttribute('aria-label', 'How to read this file: ' + (cur?.label || v.mode));
            btn.setAttribute('data-title-tip', 'How to read this file');
            btn.innerHTML = `<i class="ph ${v.modeIcon || 'ph-eye'} text-base"></i>` +
              '<span></span><i class="ph ph-caret-down text-xs opacity-60"></i>';
            btn.querySelector('span').textContent = cur?.label || v.mode;
            // Synced when the switch RESOLVES: switchMode sets `mode` after an
            // await, so a sync in the same turn would name the reading just left.
            btn.addEventListener('click', () => this._rMenu(btn, modes.map(m => ({
              label: m.label, icon: m.icon, active: m.id === v.mode,
              onClick: () => Promise.resolve(v.switchMode(m.id)).finally(() => this._rSyncChrome(n)),
            }))));
            out.push(btn);
          }
          const urls = v.fileUrls || [];
          if (urls.length) out.push({
            icon: 'ph-arrow-square-out',
            title: 'Where else this file opens',
            onClick: (deck, btn) => this._rMenu(btn, urls.map(u => ({
              label: u.l, icon: u.i, href: u.u,
            }))),
          });
        }
        // COPY, LAST, as it was in the viewer's own row before this header
        // replaced that row: it acts on the whole file and is not a menu. The
        // viewer's copy was the one control the move left behind, so a file
        // that arrived only to be pasted somewhere had no way out but a drag
        // selection. It copies the text the slide was GIVEN, not the viewer's:
        // the reader shows every file through `fmt`, which halves each run of
        // four spaces for the screen, so a copy of the viewer's content would
        // hand back a different file. _rDrive parks the unformatted text on the
        // slide before showing it.
        const slideEl = document.querySelector(`[data-reader-slide="${n}"]`);
        const copyText = v?.binaryMode ? null : slideEl?.__copyText;
        if (typeof copyText === 'string' && copyText) out.push({
          icon: 'ph-copy', title: 'Copy the text of this file',
          onClick: () => this._rCopy(n, copyText),
        });
        // AN IMAGE'S SLIDE IS ITS EDITOR (_rEdit), and reads two ways: the
        // image, and the text in it, read the first time it is asked for. The
        // editor draws no chrome, so on the image this header is its toolbar:
        // the brush is a menu of what to do (cover with rectangles, crop),
        // and while editing it shows the one being done; a selected box
        // brings its style and delete; the copy is of the image with whatever
        // covers it; and the check mark keeps the edits in the Stage, offered
        // once there are some. On the text, the copy is of the text. A copy
        // runs inside the tap, which Safari requires of a clipboard write.
        const ed = slideEl?.__redact;
        if (ed && ed.view === 'text') {
          out.push({ icon: 'ph-image', title: 'Show the image', onClick: () => { ed.view = 'image'; } });
          out.push({ icon: 'ph-copy', title: 'Copy the text', onClick: () => ed.copy() });
        } else if (ed) {
          if (!ed.active) out.push({ icon: 'ph-text-aa', title: 'Show the text in the image', onClick: () => ed.showText() });
          const modes = { box: ['ph-rectangle', 'Cover with a rectangle'], crop: ['ph-crop', 'Crop the image'] };
          const [icon, name] = modes[ed.mode] || modes.box;
          out.push({
            icon: ed.active ? icon + ' text-primary' : 'ph-paint-brush',
            title: ed.active ? 'Editing: ' + name.toLowerCase() : 'Edit the image',
            onClick: (deck, btn) => this._rDeck?.deck?.menu(btn, [
              ...Object.entries(modes).map(([m, [i, label]]) => ({
                icon: i, label, active: ed.active && ed.mode === m,
                onClick: () => { ed.mode = m; ed.active = true; },
              })),
              ...(ed.active ? [{ icon: 'ph-x', label: 'Stop editing', onClick: () => { ed.active = false; } }] : []),
            ], { width: 'w-56' }),
          });
          if (ed.active && ed.mode === 'box' && ed.selBox) {
            out.push({ icon: ed.styleOpen ? 'ph-palette text-primary' : 'ph-palette', title: 'Style the selected box',
                       onClick: () => { ed.styleOpen = !ed.styleOpen; } });
            out.push({ icon: 'ph-trash text-error', title: 'Delete the selected box', onClick: () => ed.removeBox(ed.sel) });
          }
          out.push({ icon: 'ph-copy', title: 'Copy the image', onClick: () => ed.copy() });
          if (ed.changed) out.push({ icon: 'ph-check', title: 'Keep the edits: replace ' + (it?.name || ''), onClick: () => ed.apply() });
        }
        return out;
      },
      async _rCopy(n, text) {
        const ok = await window.io?.copy?.(text);
        Alpine.store('toast')(ok ? 'success' : 'warning',
          ok ? 'Copied ' + this._rShortName(n) : 'Copy failed', ok ? 'alert-success' : 'alert-error', 2500);
      },

      // ── A slide ────────────────────────────────────────────────────────
      // Built with DOM rather than an Alpine subtree, because the deck's
      // overlay is appended to document.body and so sits outside this
      // component's tree: an x-data referring to these methods would not
      // resolve. The viewer is the one exception, since it is an Alpine
      // component of its own and initTree mounts it anywhere.
      _rRender(i, slide) {
        const it = this.items[i];
        if (it?.local && !it.isText && it.bytes && this.isBitmap(it)) return this._rEdit(i, slide);
        const el = document.createElement('div');
        el.className = 'flex flex-col h-full w-full min-w-0 overflow-hidden p-3';
        // The index is on the element so a slide's viewer is addressable from
        // outside: the deck mounts three at once, and "the one the reader is
        // on" is otherwise only findable by measuring scroll.
        el.setAttribute('data-reader-slide', String(i));
        // `identify: false`, because THIS DECK'S HEADER IS THE FILE HEADER.
        // Its title is set per slide to the file being read (_rSyncChrome), so
        // a viewer naming itself underneath printed the same name twice, once
        // at the top of the panel and once at the top of the slide. What the
        // viewer knows and the deck does not (the byte size, the reading mode,
        // where else the file opens) is carried up instead: the size into the
        // subtitle, the two menus into the header's action cluster.
        // A CONVERSION THIS STAGE MADE OPENS RAW; everything else answers to the
        // shared policy. See StageIntake.opensRaw: a `.md` document renders
        // because the question is what it says, and a `.md` payload does not
        // because the question is what it is.
        el.setAttribute('x-data', "viewer({ bindStore: false, fill: true, identify: false, "
          + "defaultMode: (f) => window.StageIntake.opensRaw(f.name) ? 'raw' : window.ViewRegistry.READ_MODE(f) })");
        slide.append(el);
        window.Alpine.initTree(el);
        this._rDrive(i, el, slide);
      },
      // Every outcome shows something: a binary local file and a failed fetch
      // replace the viewer with a note, so the counter stays truthful and a
      // swipe never lands on nothing.
      async _rDrive(i, el, slide) {
        const it = this.items[i];
        if (!it) return;
        const name = this._rName(i);
        const mark = (msg) => {
          this._rNotes[i] = msg;
          if (this.reader?.i === i) this.reader = { ...this.reader, note: msg };
        };
        // AFTER the viewer has the file, not before. Its modes, its links and
        // its byte size are all answers it can only give once it has fetched,
        // and this deck's header is where all three are now shown, so the
        // header has to be built again at exactly this moment. A poll was the
        // first attempt and it was the wrong shape: `show` already resolves
        // here, which is the event that was being polled for.
        const show = async (content, origin) => {
          mark('');
          await el.__viewer?.show(name, content, origin || null);
          if (this._rDeck && this._rDeck.deck.active() === i) this._rSyncChrome(i);
          // THE SIZE ARRIVES LATER THAN THE FILE, and still does. `show()`
          // now waits for the mode module's `after()` to settle, so most of
          // what a module produces is there by the line above; the image
          // module's is not, because it reports the pixel size from an
          // `img.onload` that its own promise does not await. That is the one
          // fact the viewer alone knows, and a subtitle built without it says
          // only the repo.
          //
          // A narrow effect rather than another sync: it reads `meta` and
          // nothing else, so it re-runs when that lands and never because
          // something unrelated moved. Registered once per slide.
          if (!el.__metaWatch && window.Alpine?.effect) {
            el.__metaWatch = true;
            window.Alpine.effect(() => {
              const m = el.__viewer?.meta;
              if (!m || !el.isConnected) return;
              if (this._rDeck && this._rDeck.deck.active() === i) {
                this._rDeck.setSubtitle(m + ' · ' + this._rWhere(i));
              }
            });
          }
        };
        const note = (msg) => { mark(msg); el.remove(); slide.append(this._rNote(msg, name)); };
        if (it.local) {
          if (it.isText) { el.__copyText = it.text || ''; return show(fmt(el.__copyText), { local: true }); }
          // A LOCAL IMAGE IS NOT AN UNVIEWABLE BINARY. The viewer's image mode
          // already accepts a data: URI as its content, which is the one form
          // a file with no repo behind it can supply: its fetch path reads
          // `f.repo`, and a dropped or pasted file has none. So the bytes are
          // handed over directly and every image extension the registry knows
          // renders. The alternative refuses by NAME rather than by capability,
          // which stages, deposits and never once shows a pasted screenshot.
          const src = this.dataUri(it);
          if (src) return show(src, { local: true });
          return note('Binary (' + this.fmtSize(it.size) + '). Staged for copy, not preview.');
        }
        try {
          const res = await this.srcGh(it.repo, it.ref).get(it.path);
          el.__copyText = res.text;
          show(fmt(res.text), { repo: it.repo, ref: it.ref });
        } catch (e) {
          note('Could not load it: ' + (e.message || e));
        }
      },
      // A STAGED IMAGE IS EDITED WHERE IT IS READ. Its slide is the image
      // editor (kits/redact.js, loaded on first use and left out of
      // dist/app.js by LAZY in node/build/build-app.mjs) rather than the
      // viewer's image mode, so covering part of a screenshot needs no second
      // screen: it shows the image as it is until the header's brush turns
      // its tools on. Bitmaps only, since the editor reads pixels and an SVG
      // is markup. The header also carries copy and, once there is an edit,
      // the check mark that keeps it (_rActions).
      async _rEdit(i, slide) {
        const it = this.items[i];
        const name = this._rName(i);
        const el = document.createElement('div');
        el.className = 'h-full w-full min-w-0';
        el.setAttribute('data-reader-slide', String(i));
        slide.append(el);
        try {
          if (!window.Redact && window.gh?.load) await window.gh.load('kits/redact.js');
          if (!window.Redact) throw new Error('the editor did not load');
        } catch (e) {
          el.remove();
          slide.append(this._rNote('Could not open the editor: ' + (e.message || e), name));
          return;
        }
        if (!el.isConnected) return;
        const ext = String(it.name).split('.').pop().toLowerCase();
        const toast = Alpine.store('toast');
        const active = () => this._rDeck && this._rDeck.deck.active() === i;
        window.Redact.mount(el, {
          blob: new Blob([it.bytes], { type: window.ViewRegistry?.mimeFor?.(ext) || it.type || '' }),
          name: it.name,
          toast: (text, bad) => toast(bad ? 'warning' : 'success', text, bad ? 'alert-error' : 'alert-success', bad ? 5000 : 3000),
          onChange: () => { if (active()) this._rSyncChrome(i); },
          onDone: (png) => this.keepEdit(it, png),
        });
        if (active()) this._rSyncChrome(i);
      },
      _rNote(msg, name) {
        const H = window.swipeDeck.h;
        return H('div', { class: 'flex flex-col items-center justify-center h-full gap-2 p-8 text-center' },
          H('i', { class: 'ph ph-file-dashed text-4xl opacity-25' }),
          H('p', { class: 'text-base text-base-content/60' }, msg),
          H('p', { class: 'font-mono text-base text-base-content/40' }, name));
      },

      // The diff slide, carrying everything a comparison needs: the tagged
      // rows, the copy, the hand-off to the Diff page, and the review prompts
      // (link-carried bespoke asks first, then the fixed set).
      async _cmpRender(i, slide) {
        const H = window.swipeDeck.h;
        const pr = this.readerPair(i);
        if (!pr) { slide.append(this._rNote('Stage two files to compare.', '')); return; }
        const [a, b] = pr;
        // THIS SLIDE'S COMPARE, held on this slide. See _rDiff for what the
        // shared fields did to three concurrent builders.
        let d = null;
        try {
          d = await this._rDiff(a, b);
        } catch (e) {
          Alpine.store('toast')('warning', 'Diff failed: ' + (e.message || e), 'alert-error', 5000);
        }
        if (!this._cmpDeck) return;   // backed out while loading
        this._cmpDiffs[i] = d;
        // Stored BEFORE the sync, since the sync publishes from this map and
        // would otherwise read the active slide as still unresolved and drop
        // the rows it had just computed.
        this._cmpSyncChrome(this._cmpDeck?.deck.active() ?? i);
        const box = H('div', { class: 'flex flex-col h-full w-full min-w-0 overflow-auto p-3 gap-2' });

        // ── THE PAIR, WITH ITS SECOND HALF PICKABLE ──────────────────────
        //
        // A is stated and B is a control, because that is the shape of the
        // question: you are reading this one, against what? The two halves
        // therefore do not look alike, and should not: a label that opened a
        // menu would be a control the reader has no reason to try.
        //
        // The list opens IN FLOW, under the bar, rather than floating over it.
        // The slide is an `overflow-auto` box, so an absolutely-positioned panel
        // is clipped by the very scroll container it sits in; and on a phone a
        // deck slide is the whole screen, where a floating menu anchored to a
        // button near the top edge is the harder thing to hit. Pushing the diff
        // down for as long as the list is open costs nothing, since the reader
        // opened it to choose rather than to read.
        const bar = H('div', { class: 'flex items-center gap-1.5 flex-wrap shrink-0' },
          H('span', { class: 'font-mono text-base truncate' }, this.itemName(a)),
          H('i', { class: 'ph ph-arrows-left-right opacity-40 shrink-0' }));
        const pickBtn = H('button', {
          class: 'flex items-center gap-1 min-w-0 rounded px-1 py-0.5 font-mono text-base '
               + 'hover:bg-base-200 transition-colors',
          'data-title-tip': 'Compare against another staged file',
        }, H('span', { class: 'truncate' }, this.itemName(b)),
           H('i', { class: 'ph shrink-0 text-xs opacity-50 '
                         + (this.compareOpen ? 'ph-caret-up' : 'ph-caret-down') }));
        pickBtn.addEventListener('click', () => {
          this.compareOpen = !this.compareOpen;
          this._cmpRebuild();
        });
        bar.append(pickBtn);
        // Only where the reader has actually chosen: the default pair is not a
        // state to be returned from, so offering the return would be one more
        // control saying nothing.
        if (this.compareIndex() >= 0) {
          const clear = H('button', { class: 'btn btn-ghost btn-xs px-1 shrink-0',
                                      'data-title-tip': 'Back to the next file along' },
            H('i', { class: 'ph ph-x' }));
          clear.addEventListener('click', () => this.compareWith(''));
          bar.append(clear);
        }
        bar.append(H('span', { class: 'grow' }));
        if (d) {
          // COPY WHAT YOU ARE LOOKING AT. In Patch it hands over the real
          // unified diff, which is the whole reason that view exists; in the
          // other two it hands over the tagged block. One button, and its title
          // says which, rather than two buttons for one verb.
          const patchView = this.cmpView === 'patch';
          const copy = H('button', { class: 'btn btn-ghost btn-sm gap-1',
            'data-title-tip': patchView ? 'Copy the unified patch' : 'Copy the compare as a tagged block' },
            H('i', { class: 'ph ph-copy' }), H('span', { class: 'hidden sm:inline' }, 'Copy'));
          // copyDiff reads the PUBLISHED pair, which is right rather than lax:
          // the only copy button a reader can reach is the one on the slide in
          // front of them, and that slide is what publishing follows.
          copy.addEventListener('click', () => {
            this.copyDiff();
            copy.firstChild.className = 'ph ph-check';
            setTimeout(() => { copy.firstChild.className = 'ph ph-copy'; }, 1200);
          });
          bar.append(copy);
        }
        // Built from THIS slide's pair rather than the published one, so a
        // neighbour's link addresses the neighbour's files.
        const handoff = this._diffHandoffFor(a, b);
        if (handoff) bar.append(H('a', {
          class: 'btn btn-ghost btn-sm gap-1', href: handoff, target: '_blank', rel: 'noopener',
          'data-title-tip': 'Open this pair in the Diff page: split view, word-level highlighting, folding, a real patch',
        }, H('i', { class: 'ph ph-arrow-square-out' }), H('span', { class: 'hidden sm:inline' }, 'Open in Diff')));
        box.append(bar);

        // The open list. Every other staged item, each with where it came from,
        // because two staged items can share a filename across repos or refs and
        // the name alone is then the one thing that cannot tell them apart.
        if (this.compareOpen) {
          const list = H('div', { class: 'border border-base-300 rounded-lg overflow-hidden shrink-0 max-h-[45vh] overflow-y-auto' });
          const opts = this.compareOptions(i);
          if (!opts.length) {
            list.append(H('div', { class: 'px-2.5 py-2 text-base opacity-50' },
              'Nothing else is staged to compare against.'));
          }
          for (const o of opts) {
            const on = o.key === this.compareKey;
            const row = H('button', {
              class: 'w-full flex items-center gap-2 px-2.5 py-2 text-left border-t border-base-200 '
                   + 'first:border-t-0 transition-colors '
                   + (on ? 'bg-primary/10' : 'hover:bg-base-200'),
            }, H('i', { class: 'ph shrink-0 ' + (o.note === 'local' ? 'ph-file-dashed text-warning' : 'ph-file-code opacity-40') }),
               H('span', { class: 'min-w-0 flex-1' },
                 H('span', { class: 'block truncate font-mono text-base' + (on ? ' font-semibold' : '') }, o.label),
                 H('span', { class: 'block truncate text-sm opacity-50' }, o.note)),
               ...(on ? [H('i', { class: 'ph ph-check text-primary shrink-0' })] : []));
            row.addEventListener('click', () => this.compareWith(on ? '' : o.key));
            list.append(row);
          }
          box.append(list);
        }

        // ── THE VIEW PICKER, and the three readings behind it ──────────
        //
        // One alignment, three ways to read it, which is why the ops are kept
        // rather than only the flattened rows. Unified is the reading surface's
        // default shape; split is what a wide screen buys; patch is the form
        // another tool will accept. A segmented pill, the same control the app
        // uses for its view switches, so nothing here is a new idiom.
        if (d) {
          const pill = H('div', { class: 'flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5 w-fit shrink-0', role: 'tablist' });
          for (const v of this.cmpViews) {
            const on = v.key === this.cmpView;
            const b = H('button', {
              role: 'tab',
              class: 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-base font-medium transition-colors '
                   + (on ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'),
            }, H('i', { class: 'ph text-lg ' + v.icon }),
               H('span', { class: 'hidden sm:inline' }, v.label));
            b.addEventListener('click', () => this.setCmpView(v.key));
            pill.append(b);
          }
          box.append(pill);
          // ONLY IN PATCH, because context is a property of a patch and not of
          // the other two: unified and split already show every line, so a
          // control that changed nothing would be a control that lies.
          if (this.cmpView === 'patch') {
            const ctx = H('div', { class: 'flex items-center gap-1.5 shrink-0 text-base' },
              H('span', { class: 'text-base-content/50' }, 'Context'));
            const grp = H('div', { class: 'flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5' });
            for (const n of this.cmpContexts) {
              const on = n === this.cmpContext;
              const b = H('button', {
                class: 'px-2 py-0.5 rounded-md font-mono transition-colors '
                     + (on ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'),
              }, n === 999 ? 'all' : String(n));
              b.addEventListener('click', () => this.setCmpContext(n));
              grp.append(b);
            }
            ctx.append(grp);
            box.append(ctx);
          }
        }

        // A block that could not be aligned is said, not swallowed: the kit
        // reports it and every view is drawn from the same compromised ops.
        if (d && d.warn) box.append(H('div',
          { class: 'flex items-center gap-1.5 text-base text-warning shrink-0' },
          H('i', { class: 'ph ph-warning shrink-0' }), H('span', {}, d.warn)));

        if (d && this.cmpView === 'unified') {
          const rows = H('div', { class: 'overflow-auto font-mono text-base leading-snug border border-base-300 rounded bg-base-200/40 whitespace-pre shrink-0' });
          for (const r of d.rows) rows.append(H('div', {
            class: 'px-2 ' + (r.t === 'add' ? 'bg-success/10 text-success' : r.t === 'del' ? 'bg-error/10 text-error' : 'text-base-content/50'),
          }, (r.t === 'add' ? '+ ' : r.t === 'del' ? '- ' : '  ') + r.line));
          box.append(rows);
        }

        if (d && this.cmpView === 'split') box.append(this._cmpSplit(d));

        if (d && this.cmpView === 'patch') {
          const text = window.textDiff.patch(d.ops, d.al, d.bl, {
            context: this.cmpContext, nameA: this.itemName(a), nameB: this.itemName(b),
          });
          const pre = H('div', { class: 'overflow-auto font-mono text-base leading-snug border border-base-300 rounded bg-base-200/40 whitespace-pre shrink-0' });
          if (!text) {
            pre.append(H('div', { class: 'px-2 py-1 opacity-50' }, 'The two sides are identical.'));
          } else {
            for (const r of window.textDiff.patchRows(text)) pre.append(H('div', {
              class: 'px-2 ' + (r.t === 'add' ? 'bg-success/10 text-success'
                              : r.t === 'del' ? 'bg-error/10 text-error'
                              : r.t === 'hunk' ? 'bg-info/10 text-info'
                              : r.t === 'meta' ? 'text-base-content/40' : 'text-base-content/50'),
            }, r.line || ' '));
          }
          box.append(pre);
        }

        if (d) {
          const list = H('div', { class: 'border border-base-300 rounded-lg overflow-hidden shrink-0' });
          (this.diffPrompts || []).forEach((p, idx) => {
            const mark = H('i', { class: 'ph ph-copy opacity-40 shrink-0' });
            const btn = H('button', {
              class: 'w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-base hover:bg-base-200 border-t border-base-300 first:border-t-0',
              'data-title-tip': p.ask,
            }, H('span', { class: 'flex items-center gap-1.5 min-w-0' },
                 ...(p.bespoke ? [H('i', { class: 'ph ph-sparkle text-primary/70 shrink-0', 'data-title-tip': 'Tailored to this edit, carried on the link' })] : []),
                 H('span', { class: 'font-semibold truncate' }, p.label)),
               mark);
            btn.addEventListener('click', () => {
              this.copyPrompt(p.ask, idx);
              mark.className = 'ph ph-check text-success shrink-0';
              setTimeout(() => { mark.className = 'ph ph-copy opacity-40 shrink-0'; }, 1200);
            });
            list.append(btn);
          });
          box.append(list);
        }
        slide.append(box);
      },


      // ── Split: the same alignment, two columns ─────────────────────────
      //
      // A CSS grid, not two scrolling panes, because the grid is what
      // guarantees the sides stay level: a row is one grid row, so a long line
      // on the left cannot slide the right out of step with it. Same reasoning
      // as pages/diff-tool.html's, expressed in Tailwind rather than a
      // stylesheet, since the house rule here is no vanilla CSS.
      //
      // Paired changes read as ONE row (a delete beside its insert), which is
      // what makes side-by-side worth the width; a run of deletes with no
      // matching insert leaves the other side blank. Inside such a pair the
      // word marks come from textDiff.wordParts, tokens rather than markup for
      // the same no-stylesheet reason.
      _cmpSplit(d) {
        const H = window.swipeDeck.h;
        const grid = H('div', {
          class: 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-px overflow-auto '
               + 'font-mono text-base leading-snug border border-base-300 rounded bg-base-300/40 shrink-0',
        });
        const TINT = { add: 'bg-success/10 text-success', del: 'bg-error/10 text-error',
                       ctx: 'bg-base-100 text-base-content/50', none: 'bg-base-200/30' };
        // TENS ONLY. This app's stylesheet generates opacity in multiples of
        // ten, so a `/25` background falls back to transparent and paints
        // nothing at all, which reads as "subtle" rather than as broken.
        const MARK = { del: 'bg-error/30 rounded-sm', add: 'bg-success/30 rounded-sm' };
        // One side of one row. `parts` renders a word-diffed pair; a plain line
        // is one unmarked part, so both go through the same builder.
        const cell = (kind, parts) => H('div',
          { class: 'px-2 whitespace-pre-wrap break-words ' + TINT[kind] },
          ...(parts.length ? parts : [{ text: ' ', mark: '' }]).map(pt =>
            pt.mark ? H('span', { class: MARK[pt.mark] }, pt.text) : H('span', {}, pt.text)));
        const plain = (t) => [{ text: t == null ? '' : t, mark: '' }];

        const ops = d.ops;
        for (let i = 0; i < ops.length;) {
          const op = ops[i];
          if (op.type === 'eq') {
            grid.append(cell('ctx', plain(d.al[op.a])), cell('ctx', plain(d.bl[op.b])));
            i++;
            continue;
          }
          const dels = [], adds = [];
          while (i < ops.length && ops[i].type === 'del') dels.push(d.al[ops[i++].a]);
          while (i < ops.length && ops[i].type === 'add') adds.push(d.bl[ops[i++].b]);
          for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
            const L = k < dels.length ? dels[k] : null;
            const R = k < adds.length ? adds[k] : null;
            // Both sides present is a CHANGED line, so the words inside it are
            // worth marking; one side alone is a whole line added or removed
            // and marking every word of it says nothing.
            const w = (L != null && R != null) ? window.textDiff.wordParts(L, R) : null;
            grid.append(
              L == null ? cell('none', plain('')) : cell('del', w ? w.lh : plain(L)),
              R == null ? cell('none', plain('')) : cell('add', w ? w.rh : plain(R)));
          }
        }
        return grid;
      },

      // Recent committed files across the estate's root repos, so the latest
      // thing is one tap from staged. One recentFiles() sweep per repo (a
      // commits list plus a batch of commit details), run in parallel; a repo
      // that fails just contributes nothing.
      async loadRecent(force) {
        if (this.recentLoading || (this._recentLoaded && !force)) return;
        this._recentLoaded = true;
        this.recentLoading = true;
        const repos = [...new Set(this.pickerRoots().map(r => r.repo))].slice(0, 4);
        const lists = await Promise.all(repos.map(async repo => {
          try {
            const files = await this.srcGh(repo, 'HEAD').recentFiles(12);
            return files.map(f => ({ repo, ref: '', path: f.path, date: f.date }));
          } catch { return []; }
        }));
        this.recent = lists.flat()
          .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
          .slice(0, 48);
        this.recentLoading = false;
      },
      pathStaged(it) {
        const key = window.StageLink.fmtItem({ repo: it.repo, ref: it.ref || '', path: it.path });
        return this.items.some(x => this.itemKey(x) === key);
      },
      // Tap to stage, tap again to unstage: the row is the whole affordance.
      toggleFile(it) {
        if (this.pathStaged(it)) this.rm({ repo: it.repo, ref: it.ref || '', path: it.path });
        else this.grab({ repo: it.repo, ref: it.ref || '', path: it.path });
      },
      baseName(p) { return (p || '').split('/').pop(); },
      // "web-tools · lib/alpineComponents": repo short name, then the folder.
      whereFrom(it) {
        const repo = (it.repo || '').split('/').pop();
        const dir = it.path.includes('/') ? it.path.slice(0, it.path.lastIndexOf('/')) : '';
        return repo + (dir ? ' · ' + dir : '');
      },
      ago(d) { return window.GH?.ago?.(d) || ''; },

      // ── The Add box: one field, one list ────────────────────────────────
      // Ranking, mirroring path-picker.js's rule so the two finders in this app
      // order alike: exact, then prefix, then substring, then no match; and at
      // equal score a container sorts before a leaf, so descending is never
      // buried under files. Kept as a local function rather than imported
      // because the picker's is internal to its component; if a third caller
      // ever wants it, that is the moment to lift it into a shared kit.
      addRank(text, q) {
        const t = (text || '').toLowerCase();
        if (!q) return 2;
        if (t === q) return 0;
        if (t.startsWith(q)) return 1;
        return t.includes(q) ? 2 : 3;
      },
      shortRepo(r) { return (r || '').split('/').pop(); },
      // The effective query. A leading '@' is eaten, not matched: this whole
      // field is a path finder, so the sigil that mention.js needs mid-prose to
      // say "now I mean a path" is redundant here. But the muscle memory is
      // real and arrives from the other field, and a reader who types it gets
      // a character that matches no filename and an empty list. Eating it makes
      // '@' behave as the picker it was reaching for.
      get addQuery() { return this.addQ.replace(/^@+/, '').trim().toLowerCase(); },

      addRoots() { return this.pickerRoots(); },
      // The repos with no tree read yet, which is what tapping Search has left
      // to fetch. Browsing a repo fills the same cache, so the two never read
      // the same tree twice and Search after browsing costs only the rest.
      addUnread() {
        return [...new Set(this.addRoots().map(r => r.repo))].filter(r => !this.trees[r]);
      },
      get addBusy() {
        if (this.addTab === 'browse') return !!this.treeBusy;
        if (this.addTab === 'recent') return this.recentLoading && !this.recent.length;
        return this.deepBusy;
      },
      get addTruncated() {
        const sc = this.addScope;
        return !!(sc && this.trees[sc.repo] && this.trees[sc.repo].truncated);
      },
      // One recursive tree per repo, cached. Both the descent and the deep
      // search fill this, so neither pays for what the other already read.
      async loadTree(repo) {
        if (this.trees[repo]) return this.trees[repo];
        this.treeBusy = repo;
        const { [repo]: _, ...errs } = this.treeErrs;
        this.treeErrs = errs;
        try {
          // 409 is GitHub's answer for a repo with no commits. Any other failure
          // is kept out of the cache, so opening the repo again reads it again.
          const res = await this.srcGh(repo, 'HEAD').req('git/trees/HEAD?recursive=1')
            .catch(e => { if (e?.status === 409) return {}; throw e; });
          const t = { paths: (res.tree || []).filter(e => e.type === 'blob').map(e => e.path),
                      truncated: !!res.truncated };
          this.trees = { ...this.trees, [repo]: t };
          return t;
        } catch (e) {
          this.treeErrs = { ...this.treeErrs, [repo]: String(e?.message || e) };
          return null;
        } finally { this.treeBusy = ''; }
      },
      // Read every root repo still unread, so Search can run across all of
      // them. One recursive tree call per repo: the expensive thing here, and
      // the reason it hangs off the pill tap rather than off a keystroke.
      async loadAllTrees() {
        if (this.deepBusy) return;
        this.deepBusy = true;
        try { await Promise.all(this.addUnread().map(r => this.loadTree(r))); }
        finally { this.deepBusy = false; }
      },

      // Descend into a repo (dir '') or a folder. Browse carries no query of
      // its own, so there is nothing to clear: the search box belongs to the
      // Search pane, which is the split this restores.
      async enter(repo, ref, dir) {
        this.addScope = { repo, ref: ref || '', dir: dir || '' };
        await this.loadTree(repo);
      },
      // Crumbs: the repo, then each folder. addUp(-1) is the root.
      addCrumbs() {
        const sc = this.addScope;
        if (!sc) return [];
        const out = [{ label: this.shortRepo(sc.repo), dir: '' }];
        let acc = '';
        for (const seg of (sc.dir ? sc.dir.split('/') : [])) {
          acc = acc ? acc + '/' + seg : seg;
          out.push({ label: seg, dir: acc });
        }
        return out;
      },
      addUp(i) {
        if (i < 0) { this.addScope = null; return; }
        const c = this.addCrumbs()[i];
        if (c) this.addScope = { ...this.addScope, dir: c.dir };
      },

      // The folder listing at a scope, derived from the flat path list rather
      // than a second API shape: the immediate next segment of every path under
      // this dir, folders first. One recursive read per repo answers every
      // level, so descending never costs another call.
      dirEntries(repo, ref, dir) {
        const t = this.trees[repo];
        if (!t) return [];
        const base = dir ? dir + '/' : '';
        const dirs = new Set(), files = [];
        for (const p of t.paths) {
          if (!p.startsWith(base)) continue;
          const rest = p.slice(base.length);
          const cut = rest.indexOf('/');
          if (cut < 0) files.push({ name: rest, path: p });
          else dirs.add(rest.slice(0, cut));
        }
        const rows = [];
        for (const d of [...dirs].sort())
          rows.push({ kind: 'dir', key: 'd:' + repo + ':' + base + d, repo, ref, dir: base + d,
                      label: d, sub: '', title: repo + ':' + base + d });
        for (const f of files.sort((a, b) => a.name.localeCompare(b.name)))
          rows.push(this.fileRow(repo, ref, f.path, ''));
        return rows;
      },
      fileRow(repo, ref, path, date) {
        return { kind: 'file', key: 'f:' + repo + ':' + path, repo, ref: ref || '', path,
                 label: this.baseName(path), sub: this.whereFrom({ repo, path }),
                 title: repo + ':' + path, date: date || '' };
      },

      // THE LIST, one renderer over three panes. Each reads only its own
      // state, so nothing is mixed: Browse never shows a recent file, Recent
      // never shows a repo to enter, Search never shows either.
      addRows() {
        if (this.addTab === 'browse') {
          const sc = this.addScope;
          if (!sc) return this.addRoots().map(r => ({
            kind: 'repo', key: 'r:' + r.repo, repo: r.repo, ref: r.ref || '',
            label: this.shortRepo(r.repo), sub: r.repo, title: r.repo }));
          return this.trees[sc.repo] ? this.dirEntries(sc.repo, sc.ref, sc.dir) : [];
        }

        if (this.addTab === 'recent') {
          return this.recent
            .filter(it => !this.pillSel || it.repo === this.pillSel)
            .map(it => this.fileRow(it.repo, it.ref, it.path, it.date));
        }

        // Search: filename-contains over every root repo's tree, ranked on the
        // basename so an exact hit is not buried under a path that merely
        // contains the string. The trees were read when the pill was tapped,
        // so this is local string work per keystroke.
        const q = this.addQuery;
        if (q.length < 2) return [];
        const hits = [];
        for (const repo of [...new Set(this.addRoots().map(r => r.repo))]) {
          for (const path of (this.trees[repo]?.paths || [])) {
            if (path.toLowerCase().includes(q)) hits.push({ repo, path });
            if (hits.length >= 300) break;
          }
        }
        return hits
          .sort((x, y) => this.addRank(this.baseName(x.path), q) - this.addRank(this.baseName(y.path), q)
                       || x.path.localeCompare(y.path))
          .slice(0, 100)
          .map(h => this.fileRow(h.repo, '', h.path, ''));
      },
      // The reads that failed behind the pane showing: Browse's own repo, or any
      // repo Search has to go without.
      get addErr() {
        const repos = this.addTab === 'browse' ? [this.addScope?.repo]
          : this.addTab === 'search' ? this.addRoots().map(r => r.repo) : [];
        return [...new Set(repos)].filter(r => this.treeErrs[r])
          .map(r => 'Could not read ' + r + ': ' + this.treeErrs[r]).join('\n');
      },
      get addEmpty() {
        if (this.addBusy || this.addErr || this.addRows().length) return '';
        if (this.addTab === 'browse')
          return this.addScope ? 'This folder is empty.' : 'No repos to browse.';
        if (this.addTab === 'recent')
          return this.recentLoading ? '' : 'Nothing recent yet.';
        return this.addQuery.length < 2 ? 'Type at least two characters.' : 'No matching files.';
      },
      addRowIcon(row) {
        if (row.kind === 'repo') return 'ph-git-branch text-primary/70';
        if (row.kind === 'dir') return 'ph-folder text-primary/70';
        return this.pathStaged(row) ? 'ph-check-circle text-success' : 'ph-plus-circle text-primary/70';
      },
      addPick(row) {
        if (row.kind === 'repo') return this.enter(row.repo, row.ref, '');
        if (row.kind === 'dir') return this.enter(row.repo, row.ref, row.dir);
        this.toggleFile(row);
      },
      // Recent's repo filter: single-select, tap again for all. A badge rather
      // than a tab, since it narrows one list instead of swapping panes.
      repoPills() {
        const counts = new Map();
        for (const it of this.recent) counts.set(it.repo, (counts.get(it.repo) || 0) + 1);
        return [...counts.entries()].map(([repo, n]) => ({ repo, n }));
      },
      togglePill(repo) { this.pillSel = this.pillSel === repo ? '' : repo; },

      // A file chosen in the grab picker joins the stage (deduped by key).
      grab(d) {
        if (!d || !d.repo || !d.path) return;
        const it = { repo: d.repo, ref: d.ref || '', path: d.path };
        const key = window.StageLink.fmtItem(it);
        if (this.items.some(x => this.itemKey(x) === key)) {
          return Alpine.store('toast')('stack', d.path + ' is already staged', 'alert-info', 2000);
        }
        Alpine.store('browser').stage = [...this.items, it];
        Alpine.store('toast')('plus-circle', 'Staged ' + d.path, 'alert-success', 2000);
      },

      // The repo set both pickers open at: the open repo (if any), the estate's
      // members, then configured transfer targets, deduped. Estate-level on
      // purpose: the stage belongs to no repo, so its reach is the estate.
      // Members come from the shell's estateRepos (each repo's own
      // `estate: true`, via the config cache), not the shell's quickLinks,
      // which is a second list and does not name every member.
      pickerRoots() {
        const s = Alpine.store('browser');
        const seen = new Set();
        const roots = [];
        const add = (repo, ref) => {
          if (!repo) return;
          const key = repo + '@' + (ref || '');
          if (seen.has(key)) return;
          seen.add(key);
          roots.push({ repo, ref: ref || '' });
        };
        add(s.repo, '');
        for (const r of (window.__app?.estateRepos || [])) add(r.repo, '');
        for (const t of this.targets) {
          const d = this.parseDest(t);
          if (d) add(d.repo, d.ref);
        }
        return roots;
      },

      // Local TEXT rides the link now, gzipped into its fragment, so a stage
      // that is nothing but a paste is still shareable. Only local BINARIES
      // are excluded, and the note says which rather than a blanket "local
      // files excluded" covering both.
      async copyLink() {
        const toast = Alpine.store('toast');
        const binaries = this.localItems.filter(it => !it.isText);
        const carried = this.items.filter(it => !it.local || it.isText);
        if (!carried.length) {
          return toast('warning', binaries.length
            ? 'Nothing to link: a local binary can\'t ride a link, send it to a repo instead'
            : 'Nothing to link: the stage is empty', 'alert-error', 5000);
        }
        let url;
        try {
          url = await window.StageLink.mintWithLocals(carried, location.origin + location.pathname,
            // A diff intent rides the link when this stage HAS been diffed,
            // which with no Diff tab to be showing is the honest signal.
            // The reading rides out as it rode in: what you were comparing
            // against, and how you were reading it. Without these the recipient
            // got the right refs pointed at the wrong pair.
            { prompts: this.linkPrompts, mode: this.diffRows ? 'diff' : '',
              cmp: this.compareKey, view: this.cmpView });
        } catch (e) {
          return toast('warning', 'Link too long: ' + (e?.message || e)
            + '. Send them to a repo and link the refs instead.', 'alert-error', 6000);
        }
        navigator.clipboard.writeText(url);
        this.linkCopied = true;
        setTimeout(() => { this.linkCopied = false; }, 1500);
        const note = binaries.length
          ? ' (' + binaries.length + ' local binar' + (binaries.length === 1 ? 'y' : 'ies') + ' excluded)'
          : '';
        toast('link', 'Stage link copied' + note, 'alert-success', 2500);
      },

      // The staged files spliced into one block, each under a `// === key ===`
      // header. Refs fetch (cached per item, so only new refs hit the network);
      // local text is inlined; a local binary shows a note, not bytes.
      async ensureBundle(force) {
        if (!this.items.length) { this.bundleText = ''; return; }
        this.bundleBusy = true;
        const parts = await Promise.all(this.items.map(async it => {
          const k = this.itemKey(it);
          let content;
          if (it.local) {
            content = it.isText ? (it.text || '') : '// (binary, ' + this.fmtSize(it.size) + ', staged for copy)';
          } else {
            content = force ? null : this._cache[k];
            if (content == null) {
              // A forced build reads past the browser's HTTP cache (GH.FRESH), so
              // the declared re-read returns what GitHub holds now. A failure is
              // not cached: a comparison reads this cache as the file's text.
              try { content = this._cache[k] = (await this.srcGh(it.repo, it.ref).get(it.path, force ? window.GH.FRESH : {})).text; }
              catch (e) { content = '// Could not read ' + k + ': ' + (e.message || e); }
            }
          }
          return '// === ' + this.bundleHeader(it) + ' ===\n' + content;
        }));
        this.bundleText = parts.join('\n\n');
        this.bundleBusy = false;
      },
      async rebuild() {
        this._cache = {};
        await this.ensureBundle(true);
      },
      async copyBundle() {
        if (!this.items.length) return;
        if (this.bundleBusy || !this.bundleText) await this.ensureBundle();
        try {
          await navigator.clipboard.writeText(this.bundleText);
          this.bundleCopied = true;
          setTimeout(() => { this.bundleCopied = false; }, 1500);
          Alpine.store('toast')('copy', 'Copied ' + this.items.length + ' file' + (this.items.length === 1 ? '' : 's') + ' as text', 'alert-success', 2500);
        } catch (e) {
          Alpine.store('toast')('warning', 'Copy failed: ' + (e.message || e), 'alert-error', 5000);
        }
      },
      async download() {
        if (!this.items.length) return;
        if (this.bundleBusy || !this.bundleText) await this.ensureBundle();
        const blob = new Blob([this.bundleText], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'stage-bundle.txt';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        Alpine.store('toast')('download-simple', 'Downloaded stage-bundle.txt', 'alert-success', 2500);
      },

      // "owner/repo", "owner/repo:dir", or "owner/repo@ref:dir". No dir = root,
      // and so is an empty one ("owner/repo:").
      parseDest(spec) {
        const s = String(spec || '').trim().replace(/:$/, '');
        const a = window.RepoAddress.parse(s) || window.RepoAddress.parseRepo(s);
        return a ? { repo: a.repo, ref: a.ref, dir: (a.path || '').trim() } : null;
      },

      // Line diff via kits/text-diff.js, which is patience diff, so no pair is
      // refused; a block past its cap degrades to a replacement run and sets
      // `lastWarning`, which the caller surfaces. Returns [{t:'ctx'|'add'|'del', line}]
      // with full context, since the row set here IS the whole compare.
      diffLines(aText, bText) {
        if (!window.textDiff) throw new Error('text-diff kit not loaded');
        const a = String(aText).split('\n'), b = String(bText).split('\n');
        return textDiff.rows(textDiff.lines(a, b), a, b);
      },

      // One side's text: a local text item reads its held text, a ref reads
      // from its origin. Reads the bundle's content cache first: it is keyed
      // by itemKey and holds exactly this, so a diff over a stage whose bundle
      // has already built costs nothing. That is what lets the diff just run
      // when the lens opens instead of waiting behind a button.
      async diffSide(it) {
        if (!it) throw new Error('nothing selected');
        if (it.correspondenceText != null) return it.correspondenceText;
        if (it.local) {
          if (!it.isText) throw new Error(it.name + ' is binary');
          return it.text || '';
        }
        const k = this.itemKey(it);
        if (this._cache[k] != null) return this._cache[k];
        return (await this.srcGh(it.repo, it.ref).get(it.path)).text;
      },
      // A change to the A/B selection makes the shown diff stale: its rows and
      // stored text are from the last runDiff, but the
      // copy actions label their header from the CURRENT selection, so a copy
      // taken without re-running would name one side and carry another's text.
      // Drop the shown diff on any such change; the copy buttons (x-show on
      // diffRows) go with it, forcing a re-run against what's actually picked.
      invalidateDiff() {
        this.diffRows = null;
        this.diffStat = '';
        this._diffTextA = '';
        this._diffTextB = '';
        this._diffOps = null; this._diffAl = null; this._diffBl = null;
      },
      // ONE PAIR'S COMPARE, ANSWERED ON ITS OWN. No component field is read or
      // written here, which is the whole point of splitting it out of runDiff.
      //
      // The deck builds the active slide AND ITS TWO NEIGHBOURS, each a diff of
      // a different pair. Anything in here writing diffA/diffB/diffRows lets
      // the last builder win, which publishes a pair nobody is looking at,
      // leaves a neighbour with no rows at all (its runDiff returns on
      // `diffBusy`), and draws a third slide's heading over the first pair's
      // rows. A STAGE OF TWO HIDES ALL OF IT, since readerPair clamps both
      // slides onto 0,1: coverage for this needs three.
      async _rDiff(a, b) {
        if (!window.textDiff) throw new Error('text-diff kit not loaded');
        const itemA = this.items[a], itemB = this.items[b];
        const [textA, textB] = await Promise.all([
          this.diffSide(itemA),
          this.diffSide(itemB),
        ]);
        const paired = (itemA.local && !itemB.local && itemA.correspondenceFor === this.itemKey(itemB))
          || (itemB.local && !itemA.local && itemB.correspondenceFor === this.itemKey(itemA));
        // Correspondence compares line content for display. Keep the originals
        // for review prompts and all actions that transfer a staged item.
        const displayA = paired ? String(textA).replace(/\r\n?/g, '\n') : String(textA);
        const displayB = paired ? String(textB).replace(/\r\n?/g, '\n') : String(textB);
        // The OPS are kept, not just the rows derived from them. Every view
        // this slide offers is a reading of one alignment: unified flattens it,
        // split walks it two columns at a time, and a patch cuts hunks out of
        // it. Diffing once and rendering three ways is what makes switching
        // views free, and it is also the only way the three can agree.
        const al = displayA.split('\n'), bl = displayB.split('\n');
        const ops = textDiff.lines(al, bl);
        const rows = textDiff.rows(ops, al, bl);
        if (!rows) throw new Error('files too large to diff');
        const add = rows.filter(r => r.t === 'add').length;
        const del = rows.filter(r => r.t === 'del').length;
        return { a, b, ops, al, bl, rows, textA, textB,
                 warn: textDiff.lastWarning || '',
                 stat: (add || del) ? ('+' + add + ' \u2212' + del) : 'identical' };
      },

      // WHAT THE READER IS LOOKING AT, published to the fields every control
      // outside the slide reads: the header's stat, the copy's header, the
      // review prompts' two texts, the Open in Diff address.
      //
      // The pair goes up from the POSITION immediately, before any content
      // lands, so the address is never a stale one; the rows follow only when
      // that slide's own compare has resolved. Where it has not (the slide is
      // still building, or its compare failed) the shown diff is dropped
      // rather than left behind, which is what keeps a copy from carrying one
      // pair's text under another's name.
      _rPublishDiff(n) {
        const pr = this.readerPair(n);
        if (!pr) { this.diffA = 0; this.diffB = 0; this.invalidateDiff(); return; }
        this.diffA = pr[0];
        this.diffB = pr[1];
        const d = this._cmpDiffs[n];
        if (!d) { this.invalidateDiff(); return; }
        this.diffRows = d.rows;
        this.diffStat = d.stat;
        this._diffTextA = d.textA;
        this._diffTextB = d.textB;
        // The alignment rides along so a copy in Patch view needs no second
        // diff. Recomputing would be deterministic and therefore agree, but it
        // would also be a second place the patch could be built from, which is
        // exactly what lifting the generator into the kit was for.
        this._diffOps = d.ops; this._diffAl = d.al; this._diffBl = d.bl;
      },

      // The published pair's compare, run and published. Kept as the component's
      // own verb for a caller that sets diffA/diffB and wants them resolved;
      // the deck goes through _rDiff and publishes per slide instead.
      async runDiff() {
        if (this.diffBusy) return;
        this.diffBusy = true;
        try {
          const d = await this._rDiff(this.diffA, this.diffB);
          this.diffRows = d.rows;
          this.diffStat = d.stat;
          this._diffTextA = d.textA;
          this._diffTextB = d.textB;
        } catch (e) {
          this.diffRows = null;
          this.diffStat = '';
          Alpine.store('toast')('warning', 'Diff failed: ' + (e.message || e), 'alert-error', 5000);
        }
        this.diffBusy = false;
      },

      // The Diff page's address for the current pair, or '' when it cannot be
      // built. Both sides have to be repo items: the Diff page takes addresses
      // (?a=&b=), and a dropped or pasted local file has no address to hand
      // over, so the link hides rather than half-working.
      _diffHandoffFor(ai, bi) {
        const a = this.items[ai], b = this.items[bi];
        if (!a || !b || a.local || b.local) return '';
        const spec = (it) => it.repo + (it.ref ? '@' + it.ref : '') + ':' + it.path;
        const q = new URLSearchParams({ a: spec(a), b: spec(b) });
        return new URL('../pages/diff-tool.html?' + q, location.href).href;
      },
      get diffHandoff() { return this._diffHandoffFor(this.diffA, this.diffB); },

      // A compare side's display label: repo@ref:path for a ref item, or
      // "(local) name" for a dropped or pasted one. Used by the diff dump and
      // the review prompts, so both name what was actually compared.
      diffLabel(it) {
        if (!it) return '?';
        if (it.local) return '(local) ' + it.name;
        return it.repo + '@' + (it.ref || 'default') + ':' + it.path;
      },

      // The diff as a copyable, patch-like text block: a header naming both
      // sides, then the tagged rows as +/-/context
      // lines. Not a real unified-diff hunk format (no @@ markers, no
      // surrounding-line trimming) \u2014 the row set already IS the full compare.
      get diffDump() {
        if (!this.diffRows) return '';
        const a = this.diffLabel(this.items[this.diffA]);
        const b = this.diffLabel(this.items[this.diffB]);
        const lines = this.diffRows.map(r => (r.t === 'add' ? '+ ' : r.t === 'del' ? '- ' : '  ') + r.line);
        return '--- A: ' + a + '\n+++ B: ' + b + '\n\n' + lines.join('\n');
      },

      // The unified patch for the published pair, built from the published
      // alignment. '' when there is nothing shown or the sides are identical.
      get diffPatch() {
        if (!this.diffRows || !this._diffOps || !window.textDiff) return '';
        return textDiff.patch(this._diffOps, this._diffAl, this._diffBl, {
          context: this.cmpContext,
          nameA: this.itemName(this.diffA),
          nameB: this.itemName(this.diffB),
        });
      },

      // COPY WHAT IS ON SCREEN. In Patch view that is the real unified diff,
      // which is the whole reason to be in that view; otherwise it is the
      // tagged block. One verb, one button, and the title says which.
      async copyDiff() {
        if (!this.diffRows) return;
        const text = this.cmpView === 'patch' ? this.diffPatch : this.diffDump;
        if (!text) return;
        try {
          await navigator.clipboard.writeText(text);
          this.diffCopied = true;
          setTimeout(() => { this.diffCopied = false; }, 1500);
        } catch (e) {
          Alpine.store('toast')('warning', 'Copy failed: ' + (e.message || e), 'alert-error', 5000);
        }
      },

      // The review-prompts list: the bespoke asks carried on the link first
      // (tailored to this edit), then the fixed general asks (DIFF_PROMPTS). A
      // getter, not a stored field, so it never needs its own reactivity wiring.
      get diffPrompts() {
        const bespoke = (this.linkPrompts || []).map(p => ({ label: p.label, ask: p.ask, bespoke: true }));
        const fixed = DIFF_PROMPTS.map(([label, ask]) => ({ label, ask, bespoke: false }));
        return [...bespoke, ...fixed];
      },

      // Copy one review prompt: both compared texts, the diff, and that
      // prompt's specific ask, assembled for pasting into a separate chat as
      // a second, independent review. Uses the text already fetched by the
      // last runDiff \u2014 no re-fetch, so this reflects exactly what's on screen.
      async copyPrompt(ask, idx) {
        if (!this.diffRows) return;
        const a = this.diffLabel(this.items[this.diffA]);
        const b = this.diffLabel(this.items[this.diffB]);
        const text = [
          'Reviewing an edit.',
          '',
          'A (' + a + '):',
          this._diffTextA,
          '',
          'B (' + b + '):',
          this._diffTextB,
          '',
          'DIFF:',
          this.diffDump,
          '',
          'REVIEW REQUEST: ' + ask,
        ].join('\n');
        try {
          await navigator.clipboard.writeText(text);
          this.promptCopiedIdx = idx;
          setTimeout(() => { if (this.promptCopiedIdx === idx) this.promptCopiedIdx = -1; }, 1500);
        } catch (e) {
          Alpine.store('toast')('warning', 'Copy failed: ' + (e.message || e), 'alert-error', 5000);
        }
      },

      // Two-tap confirm: first tap arms for 3s, second deposits. Cross-repo
      // write with the viewer's token, so the extra gesture stays deliberate.
      // Refs copy grouped by source repo@ref via gh.copyTo; local files write
      // their held bytes via gh.saveBytes/save. Both land in dest.dir (root when
      // empty) under their basenames, on the destination's default branch.
      // One commit needs one message, where the Contents API took one per file.
      // The subject says what landed and where; the body names each path, since
      // that list is the thing the per-file messages used to carry and the only
      // record of what a deposit contained once it is one commit. Capped, so a
      // hundred-file deposit does not write a hundred-line message.
      depositMessage(files, dest) {
        const n = files.length;
        const where = dest.repo + (dest.dir ? ':' + dest.dir : '');
        // `via Web Tools` marks a write a PERSON made by tapping in the app, as
        // against a Claude session, a hook, or the app's own crawl. The crawl's
        // cache refreshes carry no such trailer: their subject already names a
        // derived file, and claiming a person acted on 563 of them buried the
        // twenty that a person did.
        const subject = 'Add ' + n + ' file' + (n === 1 ? '' : 's') + ' to ' + where + ' via Web Tools';
        const CAP = 20;
        const lines = files.slice(0, CAP).map(f => '- ' + f.path);
        if (n > CAP) lines.push('- …and ' + (n - CAP) + ' more');
        return subject + '\n\n' + lines.join('\n') + '\n';
      },

      async send() {
        if (this.sending || !this.items.length) return;
        const toast = Alpine.store('toast');
        let dest = this.parseDest(this.destSpec);
        if (!dest) return toast('warning', 'Destination must be owner/repo, owner/repo:dir, or owner/repo@ref:dir', 'alert-error', 5000);

        if (this.gitChangeItem && this.gitChangeEnv) {
          if (!dest.ref) dest = { ...dest, ref: this.gitChangeEnv.proposed_branch };
          this.resolvedDest = dest;
          if (!this.sendArmed) {
            this.sendArmed = true;
            setTimeout(() => { this.sendArmed = false; }, 3000);
            return;
          }
          this.sendArmed = false;
          return this.executeGitChangeApply(dest);
        }
        // An unaddressed deposit (a repo, no dir) lands where the RECEIVER
        // says, not at its root: the destination repo's own .web-tools.json
        // may declare an `inbox`. One extra read, keyed to the picked repo,
        // and only when no dir was given. Root stays the fallback, so a repo
        // that declares nothing behaves exactly as before. The resolved
        // destination is shown on the armed button, so the second tap is a
        // confirm of where the files actually go.
        if (!dest.dir) {
          const box = await this.receiverInbox(dest.repo);
          if (box) dest = { ...dest, dir: box.dir, ref: box.ref || dest.ref };
        }
        this.resolvedDest = dest;
        // A ref copying onto itself (same repo/ref, no dir) is a no-op guard;
        // local files have no source, so they never trip it.
        const selfCopies = this.refItems.filter(it =>
          it.repo === dest.repo && !dest.dir && (dest.ref || '') === (it.ref || ''));
        if (selfCopies.length) {
          return toast('warning', selfCopies.length + ' staged file' + (selfCopies.length === 1 ? '' : 's') + ' would copy onto themselves — add a :dir or @ref', 'alert-error', 5000);
        }
        if (!this.sendArmed) {
          this.sendArmed = true;
          setTimeout(() => { this.sendArmed = false; }, 3000);
          return;
        }
        this.sendArmed = false;
        this.sending = true;
        this.sendStatus = '';
        this.lastSend = null;
        try {
          const gh = Alpine.store('browser').gh;
          const destGh = this.srcGh(dest.repo, dest.ref);
          // commitFiles is gh-transfer's, whatever is staged; the base64 encoder
          // it takes is gh-store's and is only needed for a pasted file, since a
          // ref arrives base64 from getRaw. Both live on the GH the deposit
          // writes through, the class as much as the instance.
          if (!destGh.commitFiles) await window.gh?.load('gh-transfer.js');
          if (!destGh.commitFiles) throw new Error('gh-transfer.js unavailable');
          if (this.localItems.length && !destGh.constructor.toBase64) await window.gh?.load('gh-store.js');
          const toBase64 = destGh.constructor.toBase64;
          if (this.localItems.length && !toBase64) throw new Error('gh-store.js unavailable');
          const total = this.items.length;
          let done = 0;
          const failures = [];
          // ONE COMMIT FOR THE WHOLE DEPOSIT, which is why the reads all happen
          // before any write. Sending eight files used to make eight commits at
          // the destination (one Contents PUT each, plus one more per local
          // file through save/saveBytes), so a deposit read as a burst in the
          // history rather than as the one thing it was. Everything is gathered
          // as base64 first, refs by reading the source and locals from the
          // bytes already in hand, then landed by gh.commitFiles.
          const files = [];
          for (const g of this.groups) {
            const src = this.srcGh(g.repo, g.ref);
            for (const it of g.items) {
              const to = joinDir(dest.dir, it.path);
              try {
                const raw = await src.getRaw(it.path);
                files.push({ path: to, content: raw.content });
              } catch (e) {
                // A source that cannot be read is reported and left out, the
                // same tolerance copyTo had. The WRITE is what became atomic.
                failures.push({ path: to, status: 'error', error: e.message || String(e) });
              }
              done++;
              this.sendStatus = 'reading ' + Math.min(done, total) + '/' + total + '…';
            }
          }
          for (const it of this.localItems) {
            const to = joinDir(dest.dir, it.name);
            try {
              files.push({ path: to, content: toBase64(it.isText ? it.text : it.bytes) });
            } catch (e) {
              failures.push({ path: to, status: 'error', error: e.message || String(e) });
            }
            done++;
            this.sendStatus = 'reading ' + Math.min(done, total) + '/' + total + '…';
          }
          let sha = '';
          if (files.length) {
            this.sendStatus = 'committing ' + files.length + ' file' + (files.length === 1 ? '' : 's') + '…';
            const res = await destGh.commitFiles(files, { message: this.depositMessage(files, dest) });
            sha = (res.sha || '').slice(0, 7);
          }
          const ok = files.length;
          this.lastSend = { ok, total, failures: failures.length, sha };
          this.sendStatus = ok + '/' + total + ' copied to ' + dest.repo
                          + (dest.dir ? ':' + dest.dir : '') + (sha ? ' in ' + sha : '');
          if (failures.length) {
            console.warn('copy failures:', failures);
            toast('warning', failures.length + ' file' + (failures.length === 1 ? '' : 's') + ' failed — see console', 'alert-error', 6000);
          } else {
            toast('paper-plane-tilt', 'Copied ' + ok + ' file' + (ok === 1 ? '' : 's') + ' to ' + dest.repo, 'alert-success', 4000);
          }
        } catch (e) {
          this.sendStatus = '';
          toast('warning', 'Copy failed: ' + (e.message || e), 'alert-error', 6000);
        }
        this.sending = false;
      },

    };
  });
});
