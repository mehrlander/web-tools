// kits/search-groups.js — the estate's search groups, in one table, and where
// the retired Search view's addresses land.
//
// Search lives in the floor panel (inquiry floor-consolidation-i43015,
// question 2, decided 2026-12-15): the panel holds the list, and the page area
// above it shows the item a tap opens. Two surfaces name the groups a search
// can answer under, and they must name the same ones:
//
//   the floor panel's Files page (alpineComponents/fab.js, key `search`), its
//     group select beside the search box
//   the sidebar finder (alpineComponents/quick-find.js), whose empty box drops
//     the same list down, a pick opening the floor on that group
//
// Each group's `covers` is the one line the floor shows under its pills, so
// what a search reached is said rather than left for an empty list to imply.
// A line that depends on what an index reports (the content index's file
// kinds, an index's age) is finished by the floor from the answer; the words
// here are what holds before any answer is in.
//
// fromSearchView(params) rewrites a ?view=search address in place, for the
// app's router (app/index.html, parseUrl and floorSpecOf), so that every link
// minted while the view existed (finds.json rows, pull request bodies, docs)
// still lands. It is pure over a URLSearchParams and needs no page.
//
// Attaches to window.SearchGroups; loaded by the app shell, and by the floor
// panel and the finder on demand elsewhere.
(() => {
  const GROUPS = [
    { key: 'files', label: 'Files', icon: 'ph-file-magnifying-glass',
      placeholder: 'A file name or words in a file…',
      covers: 'File names in every estate repo, and words inside indexed files; default branches.' },
    { key: 'sessions', label: 'Sessions', icon: 'ph-chat-circle-text',
      placeholder: 'Words said in a session…',
      covers: 'What was said in captured Claude Code sessions, and each session\'s title and opening ask.' },
    { key: 'chats', label: 'Chats', icon: 'ph-chats-circle',
      placeholder: 'What a chat was about…',
      covers: 'The chat archive\'s summaries of Claude, ChatGPT and Gemini chats, not their full text.' },
    { key: 'policies', label: 'Policies', icon: 'ph-tree-structure',
      placeholder: 'A policy\'s name or title…',
      covers: 'House policies by name and title, from the hub\'s docs/house-policies.md.' },
    { key: 'lists', label: 'Lists', icon: 'ph-list-bullets',
      placeholder: 'A list\'s title or an item\'s words…',
      covers: 'The Lists view\'s lists by title, then their items by text, your prompts and questions among them.' },
    { key: 'prs', label: 'Pull requests', icon: 'ph-git-pull-request',
      placeholder: 'Words in a pull request\'s title…',
      covers: 'Open pull requests by title, from the hourly activity cache.' },
  ];
  const byKey = (k) => GROUPS.find(g => g.key === k) || null;
  // The Search view's lanes (its ?smode=) by the group that answers them now.
  // Names and Contents were two lanes over one corpus; the Files group asks
  // both and marks each row by what matched.
  const MODE_GROUP = { names: 'files', contents: 'files', sessions: 'sessions', chats: 'chats' };
  const groupOf = (mode) => MODE_GROUP[mode] || (byKey(mode) ? mode : 'files');

  // The floor panel's search keys, beside ?floor=search (or its alias
  // ?floor=files): the ran query, the group when it is not Files, the Files
  // group's scope and the file ringed in its folder, and the Sessions group's
  // scope from the Activity view's Sessions pane (its Enter, estate.js
  // openSessionResults): `floor.sset`, the sessions the pane showed (present
  // and empty when it showed none), `floor.sscope`, the words naming that
  // scope (sessionScopeLabel), and `floor.sextra`, the sessions the pane
  // matched on a branch's name, which the index cannot.
  const FLOOR_KEYS = ['floor.q', 'floor.group', 'floor.repo', 'floor.ref', 'floor.path', 'floor.file',
                      'floor.sset', 'floor.sscope', 'floor.sextra'];

  // The Sessions pane's scope in words, for the floor's marker: its time
  // scope (left out when it is All), then the repo, the closing state and
  // the topic it was narrowed to.
  const SCOPE_WORDS = { day: 'Day', three: '3 days', week: 'Week', month: 'Month', all: 'All', list: 'Listed' };
  function sessionScopeLabel(s) {
    if (!s || typeof s !== 'object') return '';
    const time = s.scope && s.scope !== 'all' ? (SCOPE_WORDS[s.scope] || String(s.scope)) : '';
    const repo = String(s.repo || '').split('/').pop();
    return [time, repo, s.state || '', s.topic || ''].filter(Boolean).join(' · ');
  }
  const idList = (v) => String(v || '').split(',').map(x => x.trim()).filter(Boolean);

  // The Search view's keys, every one of which this rewrite takes out.
  const VIEW_KEYS = ['sq', 'smode', 'srepo', 'sref', 'spath', 'sfile', 'skind', 'sitem', 'sset', 'sscope', 'sextra'];

  // owner/repo[@ref]:path, read by the grammar's one owner (kits/repo-address.js,
  // standing equipment that gh-boot loads before any page chain).
  const parseAddr = (s) => {
    const a = window.RepoAddress?.parse?.(s);
    return a ? { repo: a.repo, ref: a.ref || '', path: String(a.path).replace(/^\/+/, '') } : null;
  };

  // ?view=search[&…] to its place now. Returns whether it rewrote anything.
  //
  //   tab=finds[&find=<id>], or a bare ?view=search (which opened Finds)
  //       the floor's Finds page, &floor.find=<id> naming the find
  //   sq, smode, srepo, sref, spath
  //       the floor's Search page on the lane's group, with the query and,
  //       for files, the scope
  //   sfile=owner/repo[@ref]:path
  //       that file opened above (?repo=&ref=&file=, the Files view)
  //   smode=sessions&sitem=<id>, or &sset=<ids>
  //       that session open in the Sessions view, or that list of sessions
  //
  // The page area otherwise shows whatever an address naming no view shows.
  function fromSearchView(p) {
    if (!p || p.get('view') !== 'search') return false;
    const g = (k) => (p.get(k) || '').trim();
    const v = Object.fromEntries(['tab', 'find', ...VIEW_KEYS].map(k => [k, g(k)]));
    const hasSet = p.has('sset');
    for (const k of ['view', 'tab', 'find', 'hit', ...VIEW_KEYS]) p.delete(k);
    const searched = VIEW_KEYS.some(k => v[k]) || hasSet;
    if (v.tab === 'finds' || (!searched && v.tab !== 'search')) {
      p.set('floor', 'finds');
      if (v.find) p.set('floor.find', v.find);
      return true;
    }
    const group = groupOf(v.smode || 'names');
    p.set('floor', 'search');
    if (v.sq) p.set('floor.q', v.sq);
    if (group !== 'files') p.set('floor.group', group);
    if (group === 'files') {
      if (v.srepo) p.set('floor.repo', v.srepo);
      if (v.sref) p.set('floor.ref', v.sref);
      if (v.spath) p.set('floor.path', v.spath);
    }
    const file = parseAddr(v.sfile);
    if (file) {
      p.set('repo', file.repo);
      if (file.ref) p.set('ref', file.ref);
      p.set('file', file.path);
    } else if (group === 'sessions' && (v.sitem || hasSet)) {
      p.set('view', 'sessions');
      if (v.sitem) p.set('item', v.sitem);
      else if (v.sset) p.set('list', v.sset);
    }
    return true;
  }

  // The floor's search spec from an address: { q, group, repo, ref, path,
  // file }, and for Sessions, when the address carries them, sessionIds,
  // sessionScope (the words) and sessionExtraIds.
  function floorSpecOf(p) {
    const g = (k) => (p?.get?.(k) || '').trim();
    const group = byKey(g('floor.group')) ? g('floor.group') : 'files';
    const files = group === 'files';
    const spec = { q: g('floor.q'), group, repo: files ? g('floor.repo') : '', ref: files ? g('floor.ref') : '',
                   path: files ? g('floor.path').replace(/^\/+|\/+$/g, '') : '', file: files ? g('floor.file') : '' };
    if (group === 'sessions') {
      if (p?.has?.('floor.sset')) {
        spec.sessionIds = idList(g('floor.sset'));
        if (g('floor.sscope')) spec.sessionScope = g('floor.sscope');
      }
      if (g('floor.sextra')) spec.sessionExtraIds = idList(g('floor.sextra'));
    }
    return spec;
  }
  // And back: sets or deletes every key, so the result does not depend on
  // what the address held.
  function floorParams(p, spec) {
    for (const k of FLOOR_KEYS) p.delete(k);
    if (!spec) return p;
    if (spec.q) p.set('floor.q', spec.q);
    if (spec.group && spec.group !== 'files') p.set('floor.group', spec.group);
    if (!spec.group || spec.group === 'files') {
      if (spec.repo) p.set('floor.repo', spec.repo);
      if (spec.ref) p.set('floor.ref', spec.ref);
      if (spec.path) p.set('floor.path', spec.path);
      if (spec.file) p.set('floor.file', spec.file);
    }
    if (spec.group === 'sessions') {
      if (Array.isArray(spec.sessionIds)) {
        p.set('floor.sset', spec.sessionIds.join(','));
        if (spec.sessionScope) p.set('floor.sscope', spec.sessionScope);
      }
      if (spec.sessionExtraIds?.length) p.set('floor.sextra', spec.sessionExtraIds.join(','));
    }
    return p;
  }

  window.SearchGroups = { GROUPS, byKey, MODE_GROUP, groupOf, FLOOR_KEYS, VIEW_KEYS, parseAddr, fromSearchView, floorSpecOf, floorParams, sessionScopeLabel };
})();
