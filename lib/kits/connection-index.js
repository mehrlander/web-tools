// ConnectionIndex: Map's grouped graph and the references behind each item.
// The snapshot lives only in web-tools-private. The builder assigns integer
// endpoints within a snapshot. Only stable keys ever enter an address.
(function () {
  const palette = ['#0d9488','#6366f1','#0284c7','#d97706','#52852c','#e05242','#7c3aed','#db2777'];
  // A role describes the job an item usually does. The object type and the
  // evidence for a subject remain available even when the role is a poor fit.
  const roles = [
    ['Knowledge', 'Markdown documents and threads explain or collect a subject.'],
    ['Inquiry', 'Inquiries frame questions to investigate.'],
    ['Evidence', 'Notes, finds, data tables, external sources and structured data supply evidence.'],
    ['Decisions', 'User calls record choices, including requests still awaiting an answer.'],
    ['Work', 'Tasks, programs and branches organize ongoing work.'],
    ['Conversation', 'Sessions and chats preserve discussions.'],
    ['Artifacts', 'Scripts, pages, pull requests and other outputs record what was made.'],
    ['Organization', 'Registries, policies, repositories and folders organize the collection.'],
  ];
  const roleKinds = [
    ['file:md','thread'], ['inquiry'], ['note','find','file:csv','file:json','external','github-other'],
    ['user-call'], ['task','program','branch'], ['chat','session'],
    ['file:script','file:html','file:image','file:other','file:other-repo','pr','artifact','page','app-view'],
    ['folder','repo','policy','registry'],
  ];
  const roleByType = new Map(roleKinds.flatMap((types,i) => types.map(t => [t,i])));
  const typeNames = new Map(Object.entries({
    'file:md':'Markdown', 'file:csv':'Tables', 'file:json':'JSON', 'file:html':'HTML', 'file:script':'Scripts',
    'file:image':'Images', 'file:other':'Other files', 'file:other-repo':'Outside files', 'user-call':'User calls',
    'github-other':'GitHub links', 'app-view':'App views', repo:'Repositories', policy:'Policies',
    pr:'Pull requests', registry:'Registry rows', inquiry:'Inquiries', external:'Web links', chat:'Chats',
    note:'Notes', find:'Finds', thread:'Threads', session:'Sessions', task:'Tasks', program:'Programs',
    branch:'Branches', folder:'Folders', page:'Pages', artifact:'Artifacts',
  }));
  // A type's mark, the same on a table row, a column head and a filter pill.
  const typeIcons = {
    Markdown:'ph-file-text', Tables:'ph-table', JSON:'ph-brackets-curly', HTML:'ph-browser', Scripts:'ph-file-code',
    Images:'ph-image', 'Other files':'ph-file', 'Outside files':'ph-file-dashed', 'User calls':'ph-scales',
    'GitHub links':'ph-github-logo', 'App views':'ph-app-window', Repositories:'ph-package', Policies:'ph-gavel',
    'Pull requests':'ph-git-pull-request', 'Registry rows':'ph-rows', Inquiries:'ph-seal-question', 'Web links':'ph-globe',
    Chats:'ph-chats', Notes:'ph-note', Finds:'ph-binoculars', Threads:'ph-needle', Sessions:'ph-chat-circle-text',
    Tasks:'ph-check-square', Programs:'ph-flag-banner', Branches:'ph-git-branch', Folders:'ph-folder', Pages:'ph-browsers',
    Artifacts:'ph-cube',
  };
  const normalize = s => s.toLowerCase().replace(/[-_/.\s]+/g,' ').trim();
  function describe(n, refs) {
    const type = n.kind.startsWith('row:') ? 'registry' : n.kind.includes('/') ? 'file:other-repo' : n.kind;
    const role = roleByType.get(type);
    n.color = palette[role] || '#64748b';
    n.role = roles[role]?.[0] || 'Unclassified';
    n.type = typeNames.get(type) || 'Other addresses';
    n.terms = normalize(n.name + ' ' + n.key);
    n.repo = Object.keys(refs).find(r => n.key === r || n.key.startsWith(r+':') ||
      (type === 'pr' && n.key.startsWith(r+'#')) ||
      (type === 'branch' && n.key.includes('/'+r+'@'))) || '';
    n.project = n.repo && n.key.match(/^[\w.-]+:projects\/([^/]+)/)?.[1] || '';
  }

  // A thread contributes its own page once, just as in scope(). When a
  // second thread cites that page it is a real member of the intersection.
  // An item in k threads contributes once to each of the k*(k-1)/2 pairs.
  function overlaps(threads, membership) {
    const subjects = new Map(threads.map(t => [t.key, {key:t.key, name:t.name, items:[], pairs:[]}]));
    const shared = [], links = new Map();
    const order = (a,b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key);
    for (const [node, owners] of membership) {
      if (owners.length < 2) continue;
      const parents = owners.slice().sort(order);
      const item = {node, parents, text:[node.text,...parents.map(t => t.name.toLowerCase())].join(' ')};
      shared.push(item);
      for (const [i, a] of parents.entries()) {
        subjects.get(a.key).items.push(item);
        for (const b of parents.slice(i+1)) {
          const id = a.id + ':' + b.id;
          if (!links.has(id)) {
            const pair = {id, a, b, items:[]};
            links.set(id, pair);
            for (const t of [a,b]) subjects.get(t.key).pairs.push(pair);
          }
          links.get(id).items.push(item);
        }
      }
    }
    const byBreadth = (a,b) => b.parents.length-a.parents.length || order(a.node,b.node);
    const byWeight = (a,b) => b.items.length-a.items.length || order(a.a,b.a) || order(a.b,b.b);
    const pairs = Array.from(links.values()).sort(byWeight);
    shared.sort(byBreadth);
    for (const pair of pairs) pair.items.sort(byBreadth);
    for (const s of subjects.values()) {
      s.items.sort(byBreadth);
      s.pairs.sort(byWeight);
    }
    return {subjects, pairs, shared};
  }

  function atlas(model, data) {
    const {ranked, edges} = model;
    const threads = ranked.filter(n => n.kind === 'thread');
    const manifests = new Map(threads.map(n => [n.key, new Set([n])]));
    const membership = new Map();
    for (const e of edges) {
      if (e.field === 'thread manifest link' && e.resolution !== 'missing') manifests.get(e.a.key)?.add(e.b);
    }
    for (const thread of threads) {
      thread.summary = data.subjects?.[thread.key] || '';
      for (const item of manifests.get(thread.key)) {
        if (!membership.has(item)) membership.set(item, []);
        membership.get(item).push(thread);
      }
    }
    // Each member has exactly one explanation. A one-hop expansion reads only
    // the original seeds, so results are independent of reference order.
    function scope(subject, term, expand) {
      const thread = threads.find(t => t.key === subject);
      const words = (term || '').split('|').map(normalize).filter(Boolean);
      const matched = new Map();
      if (thread) {
        for (const n of manifests.get(subject)) matched.set(n, n === thread ? 'Home thread' : 'Listed in the thread');
      } else if (words.length) {
        for (const n of ranked) {
          const hit = words.find(w => n.terms.includes(w));
          if (hit) matched.set(n, 'Name or address matches “' + hit + '”');
        }
      }
      const members = new Map(matched);
      if (expand) for (const {a,b,resolution} of edges) {
        if (resolution === 'missing') continue;
        if (matched.has(a) && !members.has(b)) members.set(b, 'Linked from ' + a.name);
        if (matched.has(b) && !members.has(a)) members.set(a, 'Links to ' + b.name);
      }
      const active = !!(subject || term);
      const items = active ? ranked.filter(n => members.has(n)) : ranked;
      return {thread, items, members, direct:matched.size, active, missing:!!subject && !thread};
    }

    // The overview shows up to eight groups at once. The selector reaches all
    // groups. Only written, resolved references draw chords between them.
    function partition(items, lens) {
      const buckets = new Map();
      const key = n => n[lens];
      if (lens === 'role') for (const [name] of roles) buckets.set(name, []);
      for (const n of items) {
        const k = key(n);
        if (!k) continue;
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(n);
      }
      const groupsBySize = Array.from(buckets, ([name,list]) => ({name,list,count:list.length,
        description: lens === 'role' ? roles.find(r => r[0] === name)?.[1] || 'No role rule covers these items.' : ''}));
      if (lens !== 'role') groupsBySize.sort((a,b) => b.count - a.count || a.name.localeCompare(b.name));
      const colors = new Map(groupsBySize.map((g,i) => [g.name,palette[i%palette.length]]));
      const covered = items.filter(n => key(n));
      const ids = new Set(covered);
      const pairs = new Map();
      for (const {a,b,resolution} of edges) {
        if (resolution === 'missing' || !ids.has(a) || !ids.has(b)) continue;
        const from = key(a), to = key(b);
        const id = JSON.stringify([from,to].sort());
        if (!pairs.has(id)) pairs.set(id,{from,to,count:0});
        pairs.get(id).count++;
      }
      return {buckets, covered, groups:groupsBySize, colors, pairs:Array.from(pairs.values())};
    }
    return {threads, membership, scope, partition, overlap:overlaps(threads, membership)};
  }
  // The inquiry records by program. `records` maps an inquiry's index key to its
  // front matter's { program, status }, read from the records themselves: the
  // index keeps no program. A pair is two inquiries where either one's
  // Related section names the other, counted once, with the reason each side gave.
  function related(edges, records) {
    const pairs = new Map();
    for (const e of edges) {
      if (e.field !== 'inquiry ## Related' || e.resolution === 'missing' || e.a === e.b) continue;
      if (!records.has(e.a.key) || !records.has(e.b.key)) continue;
      const [a, b] = e.a.id < e.b.id ? [e.a, e.b] : [e.b, e.a], id = a.id + ':' + b.id;
      if (!pairs.has(id)) pairs.set(id, {id, a, b, why:{}});
      if (e.why) pairs.get(id).why[e.a.key] ||= e.why;
    }
    return [...pairs.values()];
  }
  function url(key, kind) {
    const site = 'https://mehrlander.github.io/web-tools/';
    const enc = encodeURIComponent;
    // The index clips external keys at 120 characters. An incomplete
    // address could open a different document or drop a query parameter.
    if (kind === 'external') {
      if (key.length >= 120 || !/^https:\/\/[^/\\\s]/i.test(key) || /[\s\\\x00-\x1f\x7f]/.test(key)) return '';
      try {
        const u = new URL(key);
        return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
      } catch { return ''; }
    }
    const file = key.match(/^([\w.-]+):(.+)$/);
    if (kind === 'inquiry' && file) return site + 'app/?view=inquiries&item=' + enc(file[2].split('/').pop().replace(/\.(?:md|json)$/, ''));
    if (kind === 'user-call' && file) return site + 'pages/user-call.html#src=mehrlander/' + file[1] + ':' + window.GH.path(file[2]);
    // A program opens on its own view, whether the reference named the program
    // or the charter that declares it.
    const program = kind === 'program' ? key.match(/^program:([\w-]+)$/) : key.match(/^web-tools-private:programs\/([\w-]+)\/README\.md$/);
    if (program) return site + 'app/?view=program&program=' + enc(program[1]);
    if (kind === 'pr' && /^[\w.-]+#\d+$/.test(key)) return window.RepoAddress.github.pull('mehrlander/' + key.split('#')[0], key.split('#')[1]);
    if (kind === 'session' && /^session:([0-9a-f]{8}|session_\w+)$/.test(key)) return window.RepoAddress.session(key.slice(8));
    // The index assigns chat: keys to Claude conversation links.
    if (kind === 'chat' && /^chat:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key))
      return 'https://claude.ai/chat/' + key.slice(5);
    if (file && (kind.startsWith('file:') || ['task', 'thread', 'folder'].includes(kind)) && !['task','branch'].includes(file[1]))
      return site + 'app/?repo=mehrlander/' + enc(file[1]) + '&view=files&' + (kind === 'folder' ? 'path=' : 'file=') + enc(file[2]);
    return '';
  }

  const INVERSE = { 'registry harness.callers':'code-map calls', 'registry kits.used_by':'code-map loads', 'registry components.mounted_by':'code-map mounts' };
  const STATED = new Set(Object.values(INVERSE));

  function read(data) {
    if (data.schema !== 'connected-web-map/1') throw Error('Unknown connections snapshot');
    const byKey = new Map();
    const nodes = data.nodes.map(([key, kind, title], id) => {
      const name = title || key.replace(/\/$/, '').split('/').pop() || key;
      const n = { id, key, kind, name, count: 0, text: (name + ' ' + key + ' ' + kind).toLowerCase() };
      describe(n, data.refs || {});
      byKey.set(key, n);
      return n;
    });
    const missing = [];
    // A registry that lists a file's callers, users or mounts states from the
    // other end the use the code map reads from the code. The code map's
    // reference stands for both and names the registry in `also`.
    const uses = new Map(), used = (field, from, to) => field + ' ' + from + ' ' + to;
    const edges = [];
    for (const l of data.links) if (STATED.has(l[3])) uses.set(used(l[3], l[0], l[1]), null);
    for (const [i, [from, to, tier, field, resolution, why]] of data.links.entries()) {
      const a = nodes[from], b = nodes[to], twin = INVERSE[field] && used(INVERSE[field], to, from);
      if (resolution !== 'missing' && uses.has(twin)) { uses.set(twin, field); continue; }
      const e = { i, a, b, tier, field, resolution, why };
      a.count++;
      if (resolution === 'missing') missing.push(e);
      else b.count++;
      edges.push(e);
    }
    for (const e of edges) if (STATED.has(e.field)) { const also = uses.get(used(e.field, e.a.id, e.b.id)); if (also) e.also = also; }
    // A folder README describes the unlinked files under it. Nobody wrote that
    // reference, so it stays out of the links, their counts and the graph.
    for (const [readme, file] of data.folders || []) nodes[file].folder = nodes[readme];
    // The distinct items at the other end of an item's links, by type. A repeat,
    // a link to itself and a missing target add nothing, as in neighbors().
    const met = new Map();
    for (const {a,b,resolution} of edges) {
      if (resolution === 'missing' || a === b) continue;
      for (const [n, other] of [[a,b],[b,a]]) {
        if (!met.has(n)) met.set(n, new Set());
        met.get(n).add(other);
      }
    }
    for (const n of nodes) {
      n.linked = met.get(n)?.size || 0; n.kinds = {};
      for (const o of met.get(n) || []) n.kinds[o.type] = (n.kinds[o.type] || 0) + 1;
    }
    const ranked = nodes.filter(n => n.count).sort((a,b) => b.count - a.count || a.key.localeCompare(b.key));
    function neighbors(n) {
      const seen = new Map();
      for (const e of edges) {
        if (e.resolution === 'missing' || e.a === e.b || e.a !== n && e.b !== n) continue;
        const other = e.a === n ? e.b : e.a;
        if (!seen.has(other)) seen.set(other, { node: other, incoming: 0, outgoing: 0, first: e });
        const row = seen.get(other);
        const direction = e.a === n ? 'outgoing' : 'incoming';
        row[direction]++;
        if (e.why) ((row.reasons ||= {})[direction] ||= []).push(e.why);
      }
      if (n.folder && !seen.has(n.folder)) seen.set(n.folder, { node: n.folder, incoming: 1, outgoing: 0,
        first: { a: n.folder, b: n, tier: 4, field: 'folder README', resolution: 'direct', why: '' } });
      return [...seen.values()].sort((a,b) => a.first.tier - b.first.tier || b.incoming + b.outgoing - a.incoming - a.outgoing);
    }
    return { ...atlas({ranked,edges}, data), byKey, nodes, edges, ranked, missing, neighbors, related: records => related(edges, records),
      isolated: data.isolated.map(id => nodes[id]), refs: data.refs || {}, dates: data.dates || {}, skipped: data.skipped || [] };
  }
  window.ConnectionIndex = { read, url, roles: roles.map(([name]) => name), icon: type => typeIcons[type] || 'ph-map-pin' };
})();
