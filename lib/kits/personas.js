// kits/personas.js: every persona, joined from the records that hold them
// (window.Personas).
//
// A cabinet member's folder is personas/<name>/ in web-tools-private: persona.json,
// role.md and, where the member keeps one, memory.json. Its session, glyph and reloaded
// documents are its `standing` entry in that repository's .web-tools.json. The writing
// voices and the lenses are the sheets personas/README.md lists by group, a voice's
// line coming from personas/sparks.md and each one's short name from personas/short-names.csv. The subagents are docs/agents.csv's definitions
// in web-tools. A sheet or a subagent that a member's persona.json names is shown on
// that member's page and left out of its own group, so a persona is listed once. A
// program's standing session is listed too, from its entry in .web-tools.json.
//
//   Personas.read({ token, config })   -> { groups: [{ key, label, icon, rows }], unread }
//   Personas.groupsOf(raw)             the same from the texts already read, no network
// A row: { kind (member, program, subject, voice, lens or agent), name, label, short (voices and lenses), line, under, emoji, icon, member, motto, figure, programs,
// session, resources: [{ at, for, label, icon, reloads }], tabs: [{ k, n, i, at }] }.
// `at` is an address, owner/repo:path. personas/README.md, Cabinet
// members, says what persona.json holds.
(() => {
  const HUB = 'mehrlander/web-tools', HOME = 'mehrlander/web-tools-private', DIR = 'personas/';
  const ICONS = 'https://mehrlander.github.io/web-tools/';
  // A file's name for a reader: its folder's where the file is a folder's index.
  const labelOf = (at) => {
    const parts = at.split(/:(.*)/s)[1].split('/'), file = parts.pop();
    return /^(SKILL|README)\.md$/.test(file) && parts.length ? parts.pop() : file.replace(/\.md$/, '');
  };
  const iconOf = (at) => /\/SKILL\.md$/.test(at) ? 'ph-toolbox' : /\/agents\//.test(at) ? 'ph-robot' : 'ph-file-text';
  // A standing entry's `context` names a skill bare, or a file as owner/repo:path.
  const addressOf = (c) => c.includes(':') ? c : HUB + ':skills/' + c + '/SKILL.md';
  // The sheets README.md links in its tables, each under the heading or the first cell
  // that groups it: { file, label, group, line }.
  const sheetsOf = (md) => {
    const out = [];
    let head = '';
    for (const l of String(md || '').split('\n')) {
      if (/^#{2,3}\s/.test(l)) head = l.replace(/^#+\s*/, '').replace(/\s*\(.*\)$/, '');
      if (!l.trim().startsWith('|')) continue;
      const cells = l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const lens = /^\[[\w-]+\.md\]\([\w-]+\.md\)$/.test(cells[1] || '');
      for (const [, text, file] of (lens ? cells[1] : l).matchAll(/\[([^\]]+)\]\(([\w-]+)\.md\)/g))
        if (!out.some(s => s.file === file)) out.push(lens
          ? { file, lens, label: cells[0], group: head, line: cells[2] || '' } : { file, lens, label: text, group: cells[0], line: '' });
    }
    return out;
  };
  // sparks.md: each voice's attitude in a line, by its sheet's file name.
  const linesOf = (md) => Object.fromEntries(String(md || '').split(/^## /m).slice(1)
    .map(s => [(/^Sheet: \[[^\]]+\]\(([\w-]+)\.md\)/m.exec(s) || [])[1], (/^\*([^*\n]+)\*$/m.exec(s) || [])[1] || '']).filter(([k]) => k));

  const groupsOf = ({ config, members = [], files = [], readme = '', sparks = '', shorts = [], agents = [] }) => {
    const standing = Object.fromEntries((config?.standing || []).map(s => [s.name, s]));
    const programs = Object.fromEntries((config?.programs || []).map(p => [p.name, { name: p.name, label: p.label || p.name, emoji: p.emoji || '' }]));
    const definitions = agents.filter(a => a.kind === 'definition');
    const byId = new Map(definitions.map(a => [a.id.split(':').pop(), a]));
    const cabinet = members.map(m => {
      const s = standing[m.name] || {}, dir = DIR + m.name + '/', reload = new Set((s.context || []).map(addressOf));
      const resources = (m.resources || []).map(r => ({ ...r, label: labelOf(r.at), icon: iconOf(r.at), reloads: reload.has(r.at) }));
      const has = (f) => files.includes(dir + f), own = (m.programs || []).map(n => programs[n] || { name: n, label: n, emoji: '' });
      return { kind: 'member', name: m.name, member: true, label: s.label || m.label || m.name, emoji: s.emoji || m.emoji || '', icon: '', motto: m.motto || '', figure: m.figure || '',
        agent: m.agent && byId.get(m.agent.split(':').pop()),
        line: m.motto || m.figure || '', under: own.map(p => p.label).join(', '), programs: own, session: s.session || '', resources,
        tabs: [
          has('role.md') && { k: 'role', n: 'Role', i: 'ph-identification-card', at: HOME + ':' + dir + 'role.md' },
          resources.length && { k: 'resources', n: 'Resources', i: 'ph-books' },
          has('memory.json') && { k: 'memory', n: 'Memory', i: 'ph-brain', at: HOME + ':' + dir + 'memory.json' },
          m.sheet && { k: 'sheet', n: 'Sheet', i: 'ph-quotes', at: m.sheet },
          m.agent && { k: 'agent', n: 'Subagent', i: 'ph-robot', at: HUB + ':skills/agents/' + m.agent.split(':').pop() + '.md' },
        ].filter(Boolean) };
    }).sort((a, b) => a.label.localeCompare(b.label));
    // The sessions of the programs and, after them, of the subjects under Domain: each
    // standing entry that is no member's. A program's memory is the memory.json it reloads.
    const folk = new Set(members.map(m => m.name)), charter = (p) => HOME + ':programs/' + p + '/README.md';
    const seat = (s, at, more) => {
      const reads = (s.context || []).map(addressOf), memory = reads.find(a => /\/memory\.json$/.test(a));
      const resources = reads.filter(a => a !== memory).map(a => ({ at: a, for: '', label: labelOf(a), icon: iconOf(a), reloads: true }));
      return { kind: 'program', name: s.name, member: true, label: s.label || s.name, emoji: s.emoji || '', icon: '', motto: '', figure: '', line: '', under: '', session: s.session || '', resources, ...more,
        tabs: [
          { k: 'role', n: 'Charter', i: 'ph-scroll', at },
          resources.length && { k: 'resources', n: 'Resources', i: 'ph-books' },
          memory && { k: 'memory', n: 'Memory', i: 'ph-brain', at: memory },
        ].filter(Boolean) };
    };
    const seats = [
      ...(config?.programs || []).filter(p => p.session).map(p => seat(p, charter(p.name), { line: p.scope || p.note || '', programs: [programs[p.name]] })),
      ...(config?.standing || []).filter(s => !folk.has(s.name) && s.page).map(s => seat(s, addressOf(s.page.includes(':') ? s.page : HOME + ':' + s.page), { kind: 'subject', under: 'Domain', programs: programs.domain ? [programs.domain] : [] })),
    ];
    const shown = new Set(cabinet.flatMap(m => m.tabs.map(t => t.at)).filter(Boolean)), lines = linesOf(sparks), short = Object.fromEntries(shorts.map(s => [s.persona, s.short]));
    // One document, so one tab, which the page draws without a tab row.
    const one = (row, at) => ({ emoji: '', icon: '', resources: [], programs: [], ...row, tabs: [{ k: 'doc', n: 'Document', i: 'ph-file-text', at }] });
    const sheets = sheetsOf(readme).filter(s => !shown.has(HOME + ':' + DIR + s.file + '.md'));
    const sheet = (s) => one({ kind: s.lens ? 'lens' : 'voice', name: s.file, label: s.label, short: short[s.file] || '', line: lines[s.file] || s.line, under: s.group }, HOME + ':' + DIR + s.file + '.md');
    const rows = {
      cabinet, programs: seats,
      voices: sheets.filter(s => !s.lens).map(sheet),
      lenses: sheets.filter(s => s.lens).map(sheet),
      agents: definitions.filter(a => !shown.has(HUB + ':' + a.path)).map(a => {
        const name = a.id.split(':').pop();
        return one({ kind: 'agent', name, agent: a, label: (name[0].toUpperCase() + name.slice(1)).replace(/-/g, ' '),
          line: a.role, under: a.team, icon: a.icon ? ICONS + a.icon : '' }, HUB + ':' + a.path);
      }),
    };
    return window.MapUi.personaGroups.map(g => ({ ...g, rows: rows[g.key] }))
      .filter(g => g.rows.length || (g.key === 'agents' && cabinet.some(m => m.agent)));
  };

  window.Personas = {
    groupsOf,
    async read({ token, config }) {
      const home = new window.GH({ token, repo: HOME, ref: 'main' }), hub = new window.GH({ token, repo: HUB, ref: 'main' });
      const tree = await home.req('git/trees/main:personas?recursive=1');
      const files = (tree?.tree || []).filter(f => f.type === 'blob').map(f => DIR + f.path);
      const want = [...files.filter(f => /^personas\/[^/]+\/persona\.json$/.test(f)), DIR + 'README.md', DIR + 'sparks.md', DIR + 'short-names.csv', 'docs/agents.csv'];
      const { got, unread } = await window.GH.readEach(want, async (path) => ({ path, text: (await (path.startsWith(DIR) ? home : hub).get(path)).text }),
        { where: 'kits/personas.js', what: 'persona record' });
      const text = Object.fromEntries(got.filter(Boolean).map(g => [g.path, g.text]));
      const members = want.filter(f => f.endsWith('.json') && text[f]).map(f => JSON.parse(text[f]));
      return { unread, groups: groupsOf({ config, files, members, readme: text[DIR + 'README.md'], sparks: text[DIR + 'sparks.md'], shorts: window.Csv.rows(text[DIR + 'short-names.csv'] || ''), agents: window.Csv.rows(text['docs/agents.csv'] || '') }) };
    },
  };
})();
