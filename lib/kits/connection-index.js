// ConnectionIndex: Map's grouped graph and the references behind each item.
// The snapshot lives only in web-tools-private. The builder assigns integer
// endpoints within a snapshot. Only stable keys ever enter an address.
(function () {
  const groups = [
    ['Inquiries', '#0d9488'], ['Decisions', '#d97706'], ['Writing', '#6366f1'],
    ['Files', '#0284c7'], ['Code', '#7c3aed'], ['Changes', '#db2777'],
    ['Sessions', '#e05242'], ['Records', '#52852c'],
  ];
  function group(k) {
    if (k === 'inquiry') return 0;
    if (k === 'user-call' || k === 'task') return 1;
    if (['file:md', 'note', 'find', 'thread'].includes(k)) return 2;
    if (k === 'file:script') return 4;
    if (/^(file:|folder$|repo$)/.test(k)) return 3;
    if (k === 'pr' || k === 'branch') return 5;
    return k === 'session' ? 6 : 7;
  }
  function url(key, kind) {
    const site = 'https://mehrlander.github.io/web-tools/';
    const enc = encodeURIComponent;
    const file = key.match(/^([\w.-]+):(.+)$/);
    if (kind === 'inquiry' && file) return site + 'app/?view=inquiries&item=' + enc(file[2].split('/').pop().replace(/\.md$/, ''));
    if (kind === 'user-call' && file) return site + 'pages/user-call.html#src=mehrlander/' + file[1] + ':' + file[2].split('/').map(enc).join('/');
    if (kind === 'pr' && /^[\w.-]+#\d+$/.test(key)) return window.RepoAddress.github.pull('mehrlander/' + key.split('#')[0], key.split('#')[1]);
    if (kind === 'session' && /^session:[0-9a-f]{8}$/.test(key)) return site + 'pages/session.html#id=' + key.slice(8);
    if (kind === 'session' && /^session:session_\w+$/.test(key)) return 'https://claude.ai/code/' + key.slice(8);
    if (file && (kind.startsWith('file:') || ['task', 'thread', 'folder'].includes(kind)) && !['task','branch'].includes(file[1]))
      return site + 'app/?repo=mehrlander/' + enc(file[1]) + '&view=files&' + (kind === 'folder' ? 'path=' : 'file=') + enc(file[2]);
    return '';
  }

  function read(data) {
    if (data.schema !== 'connected-web-map/1') throw Error('Unknown connections snapshot');
    const byKey = new Map();
    const nodes = data.nodes.map(([key, kind, title], id) => {
      const name = title || key.replace(/\/$/, '').split('/').pop() || key;
      const g = group(kind);
      const n = { id, key, kind, name, g, color: groups[g][1], count: 0, text: (name + ' ' + key + ' ' + kind).toLowerCase() };
      byKey.set(key, n);
      return n;
    });
    const pairs = new Map(), missing = [];
    const edges = data.links.map(([from, to, tier, field, resolution, why], i) => {
      const a = nodes[from], b = nodes[to];
      const e = { i, a, b, tier, field, resolution, why };
      a.count++;
      if (resolution === 'missing') missing.push(e);
      else {
        b.count++;
        const key = Math.min(a.g, b.g) * groups.length + Math.max(a.g, b.g);
        pairs.set(key, (pairs.get(key) || 0) + 1);
      }
      return e;
    });
    const ranked = nodes.filter(n => n.count).sort((a,b) => b.count - a.count || a.key.localeCompare(b.key));
    const kinds = groups.map(([name,color], g) => ({ g, name, color, count: ranked.filter(n => n.g === g).length }));
    const chords = [...pairs].map(([key,count]) => ({ from: Math.floor(key / groups.length), to: key % groups.length, count }));
    function neighbors(n) {
      const seen = new Map();
      for (const e of edges) {
        if (e.resolution === 'missing' || e.a !== n && e.b !== n) continue;
        const other = e.a === n ? e.b : e.a;
        if (!seen.has(other)) seen.set(other, { node: other, incoming: 0, outgoing: 0, first: e });
        const row = seen.get(other);
        row[e.a === n ? 'outgoing' : 'incoming']++;
      }
      return [...seen.values()].sort((a,b) => a.first.tier - b.first.tier || b.incoming + b.outgoing - a.incoming - a.outgoing);
    }
    return { byKey, nodes, kinds, chords, edges, ranked, missing, neighbors,
      isolated: data.isolated.map(id => nodes[id]), refs: data.refs, dates: data.dates, skipped: data.skipped };
  }
  window.ConnectionIndex = { read, url };
})();
