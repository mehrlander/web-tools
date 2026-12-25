// kits/review-target.js — parse and mint the address grammar for the review
// page (pages/review.html). Pure string logic, no DOM, no fetch: the page (and
// anything else that wants to speak the grammar) calls these; unit tests cover
// them via node/test/bootstrap.mjs loadKit.
//
// The grammar extends the family the repo already speaks — toss-render's
// #gh=owner/repo[@ref]:path address and the app's #stage= refs — with a
// comparison base:
//
//   #gh=owner/repo                       whole repo, ref/base resolved later
//   #gh=owner/repo@branch                changeset: base...branch
//   #gh=owner/repo@branch:path/to/file   one file at branch, diffed vs base
//   ...&base=main                        explicit base ref (else default branch)
//
// The ':' before the path is unambiguous because git forbids ':' in ref
// names. Pasted GitHub URLs are accepted too and normalize into the same
// shape: /compare/a...b, /blob/<ref>/<path>, /tree/<ref>, /commits/<ref>,
// /commit/<sha> (that commit against its parent), /pull/<n> (returned as
// kind:'pull' for the caller to resolve via the API), and a bare repo URL. A
// GitHub page that names none of these, an issue or a release, is null.
// A blob URL with a slashed branch name is ambiguous (the URL does not mark
// where the ref ends and the path begins); parse takes the first segment as
// the ref, so prefer the #gh= form for slashed branches. A /commits/ URL whose
// last segment is a file name is read the same way, as that file at the ref.
//
// parse(input) -> null | { kind:'ref', repo, ref?, path?, base? }
//              |        { kind:'pull', repo, number }
//   input may be a location.hash ('#gh=...&base=...'), a bare fragment body,
//   a 'gh=...' pair list, a github.com URL, or a bare 'owner/repo[@ref][:path]'.
//
// mint({ repo, ref?, path?, base? }) -> 'gh=owner/repo[@ref][:path][&base=...]'
//   (fragment body only; the caller prefixes '#' and the page URL). Path and
//   refs are encoded per segment with '/' left readable, same policy as
//   the app's #stage= links.

(() => {
  const enc = (s) => window.RepoAddress.github.enc(s);
  const dec = (s) => {
    try { return String(s).split('/').map(decodeURIComponent).join('/'); }
    catch { return String(s); }
  };

  // owner/repo[@ref][:path], read by lib/kits/repo-address.js, which owns the
  // grammar: a file address, or the same with no path.
  function parseSpec(spec) {
    const a = window.RepoAddress.parse(spec) || window.RepoAddress.parseRepo(spec);
    if (!a) return null;
    const out = { kind: 'ref', repo: a.repo };
    if (a.ref) out.ref = dec(a.ref);
    if (a.path) out.path = dec(a.path);
    return out;
  }

  function parseGithubUrl(u) {
    const seg = u.pathname.split('/').filter(Boolean).map(s => {
      try { return decodeURIComponent(s); } catch { return s; }
    });
    if (seg.length < 2) return null;
    const repo = seg[0] + '/' + seg[1];
    const rest = seg.slice(2);
    if (!rest.length) return { kind: 'ref', repo };
    const [verb, ...tail] = rest;
    if (verb === 'pull' && /^\d+$/.test(tail[0] || '')) {
      return { kind: 'pull', repo, number: Number(tail[0]) };
    }
    if (verb === 'compare' && tail.length) {
      const m = tail.join('/').match(/^(.+?)\.{2,3}(.+)$/);
      if (m) return { kind: 'ref', repo, base: m[1], ref: m[2] };
      return null;
    }
    if ((verb === 'blob' || verb === 'raw') && tail.length >= 2) {
      // Ambiguous when the branch name contains '/'; first segment wins.
      return { kind: 'ref', repo, ref: tail[0], path: tail.slice(1).join('/') };
    }
    if (verb === 'tree' && tail.length) {
      return { kind: 'ref', repo, ref: tail.join('/') };
    }
    if (verb === 'commit' && /^[0-9a-f]{7,40}$/i.test(tail[0] || '')) {
      return { kind: 'ref', repo, ref: tail[0], base: tail[0] + '^' };
    }
    if (verb === 'commits' && tail.length) {
      return tail.length > 1 && /\.[a-z]\w*$/i.test(tail[tail.length - 1])
        ? { kind: 'ref', repo, ref: tail[0], path: tail.slice(1).join('/') }
        : { kind: 'ref', repo, ref: tail.join('/') };
    }
    return verb === 'commits' ? { kind: 'ref', repo } : null;
  }

  function parse(input) {
    let s = String(input || '').trim();
    if (!s) return null;

    // Full URL: github.com normalizes into the grammar; a review-page URL
    // recurses on its own fragment/query.
    if (/^https?:\/\//i.test(s)) {
      let u;
      try { u = new URL(s); } catch { return null; }
      if (u.hostname === 'github.com' || u.hostname === 'www.github.com') return parseGithubUrl(u);
      if (u.hash && u.hash.includes('gh=')) return parse(u.hash);
      if (u.search && u.search.includes('gh=')) return parse(u.search);
      return null;
    }

    s = s.replace(/^[#?]/, '');

    // Pair-list form: gh=<spec>&base=<ref>&... (order-independent). Split by
    // hand rather than URLSearchParams: that class would decode a second time
    // (parseSpec/dec already decode) and turns '+' into a space, corrupting
    // paths that contain either.
    if (/(^|&)gh=/.test(s)) {
      let spec = null, base = null;
      for (const part of s.split('&')) {
        const i = part.indexOf('=');
        if (i < 0) continue;
        const k = part.slice(0, i), v = part.slice(i + 1);
        if (k === 'gh') spec = v;
        else if (k === 'base') base = v;
      }
      if (!spec) return null;
      const out = parseSpec(spec);
      if (!out) return null;
      if (base) out.base = dec(base);
      return out;
    }

    // Bare spec: owner/repo[@ref][:path]
    return parseSpec(s);
  }

  function mint(t) {
    if (!t || !t.repo) return '';
    let s = 'gh=' + t.repo;
    if (t.ref) s += '@' + enc(t.ref);
    if (t.path) s += ':' + enc(t.path);
    if (t.base) s += '&base=' + enc(t.base);
    return s;
  }

  window.reviewTarget = { parse, mint };
})();
