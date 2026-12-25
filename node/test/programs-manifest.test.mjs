// Programs are declared in a repo's .web-tools.json (docs/manifest-fields.csv,
// programs[]). A declaration is the one list the Programs tab, the programs
// skill and the program-files hook all read, so a path in it that no longer
// exists misleads all three at once. This holds every declaration to the
// files on disk: the program's folder and its README.md charter exist, every
// watched path exists, no file is listed by two programs, and every reviewer
// is an agent docs/agents.csv lists. A watched path is an entry of `watches`
// (`governs` is its deprecated alias; a declaration with both is an error),
// read by lib/kits/repo-address.js's RepoAddress.watches: a path in the
// declaration's `repo` when it names one, else in the declaring repository,
// or owner/repo:path in another. A path in a repository not checked out
// beside this one is skipped, and the test says so. Declarations are read
// from web-tools and the checkouts beside it, web-tools-private among them;
// a checkout behind its own origin/main is left out, and a skipped test names
// it (node/sibling-checkout.mjs).
// A program with status "proposed" has a folder and a mark but no charter,
// and watches nothing until it is adopted. Its `areas`, the Program view's
// tiles, name rows of its charter's Plots table, icons the font carries, and
// registries on disk whose header has every column a panel reads. A groups
// panel draws a chip a group, so it names an icon for every group it draws,
// and each row's `file` is a file on disk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateRoot, privateSkip } from '../private-root.mjs';
import { sibling, reportStale } from '../sibling-checkout.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { loadKit } from '../build/kit-shim.mjs';

// The component waits for a page; the reading of a declaration does not.
globalThis.document = { addEventListener() {} };
const { Programs, RepoAddress } = loadKit(repoRoot, 'lib/kits/repo-address.js', 'lib/alpineComponents/program.js');

const SIBLINGS = ['home', 'chat-histories', 'web-tools-private', 'shortcut-tools', 'fun'];

function declarations() {
  const found = [];
  const read = (repo, root) => {
    if (!root) return;
    const p = path.join(root, '.web-tools.json');
    if (!existsSync(p)) return;
    let m;
    try { m = JSON.parse(readFileSync(p, 'utf8')); } catch { return; }
    for (const e of Array.isArray(m.programs) ? m.programs : []) found.push({ repo, root, e });
  };
  read('mehrlander/web-tools', repoRoot);
  for (const name of SIBLINGS) read('mehrlander/' + name, checkoutOf('mehrlander/' + name));
  return found;
}

// Where a repository is checked out: this one for web-tools, the private
// checkout node/private-root.mjs finds, else a plain sibling; '' when absent
// or behind its origin/main.
function checkoutOf(repo) {
  if (repo === 'mehrlander/web-tools') return repoRoot;
  if (repo === 'mehrlander/web-tools-private') return privateRoot;
  return sibling(repo.split('/').pop()).root;
}
reportStale(test, SIBLINGS, 'program declarations');

// The declarations for a case that checks each one; with none to read, as in
// CI, the case skips rather than passing on nothing.
const declared = t => {
  const found = declarations();
  if (!found.length) t.skip(privateSkip('.web-tools.json'));
  return found;
};

// Every program is declared in web-tools-private (Programs.HOME in
// lib/alpineComponents/program.js, HOME in skills/programs/program.py). The
// app and program.py ignore a declaration anywhere else, so one here fails
// rather than vanishing from the sidebar.
test('only web-tools-private declares programs', () => {
  const stray = declarations().filter(d => d.repo !== 'mehrlander/web-tools-private')
    .map(d => `${d.repo}: ${d.e?.name || '(unnamed)'}`);
  assert.deepEqual(stray, [], 'move these declarations to web-tools-private\'s .web-tools.json');
});

const agents = new Set(parseCsv(readFileSync(path.join(repoRoot, 'docs', 'agents.csv'), 'utf8')).map(r => r.id));

test('at least one program is declared across the estate', (t) => {
  const found = declarations();
  if (!found.length && !privateRoot) {
    t.skip(privateSkip('.web-tools.json'));
    return;
  }
  assert.ok(found.length > 0);
});

test('every program names itself, an icon and a folder whose README.md is its charter', (t) => {
  const gaps = [], names = new Set();
  for (const { repo, root, e } of declared(t)) {
    const id = `${repo}: ${e?.name || '(unnamed)'}`;
    if (typeof e?.name !== 'string' || !/^[a-z0-9-]+$/.test(e.name)) gaps.push(`${id} needs a lowercase name`);
    else if (names.has(e.name)) gaps.push(`${id} is declared twice`);
    else names.add(e.name);
    // A ph- glyph, or an SVG file in the program's repository, as a project's icon may be.
    const icon = typeof e?.icon === 'string' ? e.icon : '';
    if (!icon.startsWith('ph-') && !(icon.endsWith('.svg') && existsSync(path.join(root, icon)))) gaps.push(`${id} needs a ph- icon or an SVG file`);
    if (e?.status !== undefined && e.status !== 'proposed') gaps.push(`${id} has status ${e.status}; only "proposed" is a status`);
    const proposed = e?.status === 'proposed';
    if (typeof e?.path !== 'string' || !existsSync(path.join(root, e.path, proposed ? '' : 'README.md'))) gaps.push(`${id}'s ${proposed ? 'folder' : 'charter'} ${e?.path}${proposed ? '' : '/README.md'} is missing`);
  }
  assert.deepEqual(gaps, []);
});

test('every watched path exists, and no file is listed by two programs', (t) => {
  // An entry ending in / covers everything under it, so two entries collide
  // when one equals the other or sits inside it, in the same repository.
  assert.equal(JSON.stringify(RepoAddress.watches({ governs: ['docs/a.md', 'o/x:b.md'] }, 'o/r')),
    '[{"repo":"o/r","path":"docs/a.md"},{"repo":"o/x","path":"b.md"}]', 'the paths are read under either name');
  const gaps = [], seen = [], skipped = new Set();
  const inside = (a, b) => a === b || (b.endsWith('/') && a.startsWith(b));
  for (const { repo, root, e } of declared(t)) {
    const id = `${repo}: ${e?.name}`;
    if (e && 'watches' in e && 'governs' in e) gaps.push(`${id} declares both watches and governs; governs is the old name of watches`);
    for (const k of ['watches', 'governs']) if (e && k in e && !Array.isArray(e[k])) gaps.push(`${id}: ${k} is not a list`);
    if (e?.repo !== undefined && !(typeof e.repo === 'string' && RepoAddress.parseRepo(e.repo) && !e.repo.includes('@')))
      gaps.push(`${id}: repo ${e.repo} is not owner/repo`);
    for (const x of RepoAddress.watchEntries(e)) if (typeof x !== 'string') gaps.push(`${id} watches ${x}, which is not a path`);
    const watched = RepoAddress.watches(e, repo);
    if (e?.status === 'proposed') { if (watched.length) gaps.push(`${id} is proposed and watches files`); continue; }
    if (!watched.length) gaps.push(`${id} watches nothing`);
    for (const { repo: r, path: g } of watched) {
      const where = r === repo ? root : checkoutOf(r);
      if (!where) { skipped.add(r); continue; }
      const name = r === repo ? g : `${r}:${g}`;
      if (!existsSync(path.join(where, g))) { gaps.push(`${id} watches missing ${name}`); continue; }
      // The overlap check compares strings, so an entry must already be in
      // canonical form: no leading ./, directories ending in /.
      const canon = path.posix.normalize(g).replace(/^\.\//, '') + (statSync(path.join(where, g)).isDirectory() && !g.endsWith('/') ? '/' : '');
      if (canon !== g) gaps.push(`${id} watches ${name}, which should be written ${canon}`);
      const clash = seen.find(x => x.repo === r && (inside(g, x.g) || inside(x.g, g)));
      if (clash) gaps.push(`${r}:${g} is listed by two programs, ${clash.name} (${clash.g}) and ${e.name}`);
      seen.push({ repo: r, g, name: e.name });
    }
  }
  if (skipped.size) t.diagnostic(`watched paths not checked, as no checkout sits beside this one: ${[...skipped].sort().join(', ')}`);
  assert.deepEqual(gaps, []);
});

test('reviewers are listed agents, measures are paths or locators, views are app addresses', (t) => {
  const gaps = [];
  for (const { repo, root, e } of declared(t)) {
    for (const r of e?.reviewers || []) if (!agents.has(r)) gaps.push(`${repo}: ${e.name} reviewer ${r} is not in docs/agents.csv`);
    for (const m of e?.measures || []) {
      const qualified = /^[\w.-]+\/[\w.-]+(@[\w./-]+)?:[^\s]+$/.test(m);
      if (!qualified && !existsSync(path.join(root, m))) gaps.push(`${repo}: ${e.name} measure ${m} is neither a locator nor a file`);
    }
    for (const v of e?.views || []) if (!/^\?view=[\w-]+/.test(v)) gaps.push(`${repo}: ${e.name} view ${v} is not an app address`);
  }
  assert.deepEqual(gaps, []);
});

// The Plots table's first column, as the Program view reads it (program.js,
// mdSectionTable): the rows of the first table under `## Plots`.
const charterAreas = md => {
  const lines = md.split('\n'), at = lines.findIndex(l => l.trim().toLowerCase() === '## plots');
  if (at < 0) return [];
  let i = at + 1;
  while (i < lines.length && !/^#{1,2}\s/.test(lines[i]) && !lines[i].trim().startsWith('|')) i++;
  const out = [];
  for (let j = i + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) out.push(lines[j].split('|')[1].trim());
  return out;
};
// The installed font's names, where it is installed; an icon class names
// one or draws nothing (python/blank-icons.py, which reads no JSON).
const FONT = path.join(repoRoot, 'node_modules', '@phosphor-icons', 'web', 'src', 'regular', 'style.css');
const glyphs = existsSync(FONT) ? new Set([...readFileSync(FONT, 'utf8').matchAll(/\.ph\.ph-([a-z0-9-]+):before/g)].map(m => 'ph-' + m[1])) : null;

// With no private checkout the cases here have few declarations to read, so
// what they ask of the Programs view's code is asked of a small one too.
test("a declaration's groups name their icon and the file each row opens", () => {
  const pn = { kind: 'groups', registry: 'a.csv', by: 'kind', label: 'name', icons: { one: 'ph-star' }, file: 'docs/{name}.md' };
  const { groups } = Programs.groups([{ kind: 'one', name: 'a' }, { kind: 'one', name: 'b' }], pn);
  assert.deepEqual(groups.map(g => [g.key, g.icon, g.rows.map(r => Programs.rowFile(pn.file, r)).join()]), [['one', 'ph-star', 'docs/a.md,docs/b.md']]);
  assert.equal(Programs.rowFile(pn.file, { name: '../x' }), '', 'a path that climbs out of the repository opens nothing');
});

test('every declared area names a charter row, an icon the font carries, and panels that read real columns', async (t) => {
  const gaps = [], unread = [], KINDS = ['measure', 'breakdown', 'gallery', 'groups', 'views'];
  for (const { repo, root, e } of declared(t)) {
    if (!Array.isArray(e?.areas)) continue;
    const id = `${repo}: ${e.name}`, charter = path.join(root, e.path || '', 'README.md');
    const rows = existsSync(charter) ? charterAreas(readFileSync(charter, 'utf8')) : [];
    for (const a of e.areas) {
      if (!rows.includes(a?.name)) gaps.push(`${id} declares area ${a?.name}, which its charter's Plots table does not name`);
      const icons = [a?.icon, ...(a?.panels || []).flatMap(pn => Object.values(pn?.icons || {}))].filter(x => x !== undefined);
      for (const i of icons) if (typeof i !== 'string' || !i.startsWith('ph-') || (glyphs && !glyphs.has(i))) gaps.push(`${id}: ${a.name} names icon ${i}, which the font does not carry`);
      for (const pn of a?.panels || []) {
        if (!KINDS.includes(pn?.kind)) { gaps.push(`${id}: ${a.name} has a panel of kind ${pn?.kind}`); continue; }
        for (const v of pn.views || []) if (!/^\?view=[\w-]+/.test(v)) gaps.push(`${id}: ${a.name} view ${v} is not an app address`);
        for (const re of Object.values(pn.where || {})) { try { new RegExp(re); } catch { gaps.push(`${id}: ${a.name} where ${re} is not a pattern`); } }
        if (pn.kind === 'gallery' && pn.source) {
          if (!['research', 'repos'].includes(pn.source)) gaps.push(`${id}: ${a.name} gallery source ${pn.source} is not research or repos`);
          continue;
        }
        if (!['breakdown', 'gallery', 'groups'].includes(pn.kind)) continue;
        if ((pn.kind === 'breakdown' || pn.kind === 'groups') && !pn.by) gaps.push(`${id}: ${a.name} ${pn.kind} names no column`);
        if ((pn.kind === 'gallery' || pn.kind === 'groups') && !pn.label) gaps.push(`${id}: ${a.name} ${pn.kind} names no label column`);
        if (!pn.registry || !/\.csv$/.test(pn.registry)) { gaps.push(`${id}: ${a.name} reads ${pn.registry}, which is not a CSV on disk`); continue; }
        let targetRoot = root;
        if (pn.repo && pn.repo !== repo) {
          targetRoot = checkoutOf(pn.repo);
          if (!targetRoot || !existsSync(path.join(targetRoot, pn.registry))) { unread.push(`${id}: ${pn.repo}:${pn.registry}`); continue; }
        }
        const file = path.join(targetRoot, pn.registry);
        if (!existsSync(file)) { gaps.push(`${id}: ${a.name} reads ${pn.registry}, which is not a CSV on disk`); continue; }
        const rows = parseCsv(readFileSync(file, 'utf8')), head = new Set(Object.keys(rows[0] || {}));
        const fileCols = [...String(pn.file || '').matchAll(/\{([^{}]+)\}/g)].map(m => m[1]);
        const cols = [pn.by, pn.label, pn.icon, pn.glyph, pn.thumb, pn.href, pn.text, ...fileCols, ...Object.keys(pn.where || {})].filter(Boolean);
        const missing = cols.filter(c => !head.has(c));
        for (const c of missing) gaps.push(`${id}: ${a.name} reads column ${c}, which ${pn.registry} does not have`);
        if (pn.kind !== 'groups' || missing.length) continue;
        for (const g of Programs.groups(rows, pn).groups) {
          if (!g.icon) gaps.push(`${id}: ${a.name} draws group ${g.key || '(empty)'} of ${pn.registry} with no icon`);
          if (pn.file) for (const r of g.rows) {
            const f = Programs.rowFile(pn.file, r);
            if (!f || !existsSync(path.join(targetRoot, f))) gaps.push(`${id}: ${a.name} opens ${f || 'nothing'} for a row of ${pn.registry}, which is not on disk`);
          }
        }
      }
    }
  }
  assert.deepEqual(gaps, []);
  // A panel reading another repo's registry is checked only where that repo
  // is checked out; say so rather than counting it as passed.
  if (unread.length) await t.test(`panels read from other repos: ${unread.join('; ')}`,
    { skip: 'no checkout of their repo beside web-tools (for web-tools-private, also WEB_TOOLS_PRIVATE_DIR)' }, () => {});
});

function outsideFences(md) {
  const out = [];
  let fenced = false;
  for (const line of md.split(/\r?\n/)) {
    if (/^```/.test(line.trim())) { fenced = !fenced; continue; }
    if (!fenced) out.push(line);
  }
  return out.join('\n');
}

function relativeLinks(md) {
  const targets = [];
  for (const m of outsideFences(md).matchAll(/\]\(([^)\s]+)\)/g)) {
    const raw = m[1].split('#')[0];
    if (!raw || /^(?:https?:|mailto:)/.test(raw)) continue;
    targets.push(raw);
  }
  return targets;
}

// A charter's processes sit in the README itself, one `### ` subsection per
// row of the table under `## Processes`.
test('each charter Processes table matches its ### steps, and relative links in charters resolve', (t) => {
  const gaps = [];
  for (const { repo, root, e } of declared(t)) {
    if (e?.status === 'proposed' || typeof e?.path !== 'string') continue;
    const dir = path.join(root, e.path);
    const charterPath = path.join(dir, 'README.md');
    if (!existsSync(charterPath)) continue;
    const charter = readFileSync(charterPath, 'utf8');
    for (const rel of relativeLinks(charter)) {
      if (!existsSync(path.resolve(dir, rel))) gaps.push(`${repo}:${e.path}/README.md links missing ${rel}`);
    }
    const procSection = outsideFences(charter).match(/^## Processes\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m);
    if (!procSection) continue;
    const table = procSection[1].split(/^### /m)[0];
    const rows = [...table.matchAll(/^\| ([^|\n]+?) \|/gm)]
      .map(m => m[1].trim())
      .filter(cell => cell !== 'Process' && !/^-+$/.test(cell));
    const headings = [...procSection[1].matchAll(/^### (.+)$/gm)].map(m => m[1].trim());
    if (JSON.stringify(rows) !== JSON.stringify(headings)) {
      gaps.push(`${repo}:${e.path} Processes rows ${JSON.stringify(rows)} != README.md ### headings under ## Processes ${JSON.stringify(headings)}`);
    }
  }
  assert.deepEqual(gaps, []);
});

// A declared diagram (`diagrams`) is drawn on a Map tab from two CSVs of the
// declaring repository: a Map tab reads its key, its icon is one the font
// carries, its layout is one the kit draws and its groups are declared, its
// nodes file has `id` and `label` with every id once, and every edge joins two
// of those ids. With `bands`, every node's `by` value is a declared band, and
// a `within` names another node.
test('every declared diagram reads a nodes and an edges CSV whose edges join its nodes', () => {
  const gaps = [];
  const drawn = [...readFileSync(path.join(repoRoot, 'lib/alpineComponents/diagram-map.js'), 'utf8')
    .match(/const TABS = \{([\s\S]*?)\};/)[1].matchAll(/'?([a-z-]+)'?: \{ tab:/g)].map(m => m[1]);
  assert.deepEqual(drawn, ['gemini', 'session-flow'], 'the diagrams the Map draws');
  for (const repo of ['web-tools', ...SIBLINGS].map(n => 'mehrlander/' + n)) {
    const root = checkoutOf(repo);
    if (!root || !existsSync(path.join(root, '.web-tools.json'))) continue;
    const manifest = JSON.parse(readFileSync(path.join(root, '.web-tools.json'), 'utf8'));
    for (const f of Array.isArray(manifest.diagrams) ? manifest.diagrams : []) {
      const id = `${repo}: diagram ${f?.key}`;
      if (!drawn.includes(f?.key)) gaps.push(`${id}: no Map tab draws this key`);
      if (f.icon !== undefined && (!String(f.icon).startsWith('ph-') || (glyphs && !glyphs.has(f.icon)))) gaps.push(`${id}: icon ${f.icon} is not in the font`);
      if (!['lanes', 'stages'].includes(f.layout) || !f[f.layout]?.by || !f[f.layout].rows?.length) gaps.push(`${id}: layout ${f.layout} needs its own field with a column (by) and rows`);
      const read = (p, cols) => {
        const file = path.join(root, String(p || ''));
        if (!/\.csv$/.test(String(p)) || !existsSync(file)) { gaps.push(`${id}: ${p} is not a CSV on disk`); return []; }
        const rows = parseCsv(readFileSync(file, 'utf8')), head = new Set(Object.keys(rows[0] || {}));
        for (const c of cols) if (!head.has(c)) gaps.push(`${id}: ${p} has no column ${c}`);
        return rows;
      };
      const nodes = read(f.nodes, ['id', 'label']), edges = read(f.edges, ['from', 'to']);
      const ids = nodes.map(r => r.id), known = new Set(ids);
      for (const k of ids.filter((k, i) => ids.indexOf(k) !== i)) gaps.push(`${id}: node ${k} is listed twice`);
      for (const r of edges) for (const end of [r.from, r.to]) if (!known.has(end)) gaps.push(`${id}: an edge names ${end}, which ${f.nodes} does not`);
      if (f.bands) {
        const keys = new Set((f.bands.rows || []).map(b => b.key));
        if (!f.bands.by || !keys.size) gaps.push(`${id}: bands need a column (by) and rows`);
        for (const r of nodes) if (!keys.has(r[f.bands.by])) gaps.push(`${id}: node ${r.id} has ${f.bands.by} "${r[f.bands.by] ?? ''}", not a declared band`);
      }
      for (const r of nodes) if (r.within && (!known.has(r.within) || r.within === r.id)) gaps.push(`${id}: node ${r.id} is within ${r.within}, which is not another node`);
      for (const r of nodes) {
        const refs = [
          ...(r.prompt ? [{ col: 'prompt', raw: r.prompt }] : []),
          ...String(r.resources || '').split(';').map(s => s.trim()).filter(Boolean).map(raw => ({ col: 'resources', raw })),
        ];
        for (const { col, raw } of refs) {
          const m = String(raw).trim().match(/^([\w.-]+\/[\w.-]+):(.+)$/);
          if (!m) { gaps.push(`${id}: node ${r.id} ${col} "${raw}" is not owner/repo:path`); continue; }
          const where = checkoutOf(m[1]);
          if (where && !existsSync(path.join(where, m[2]))) gaps.push(`${id}: node ${r.id} ${col} points to missing ${raw}`);
        }
      }
    }
  }
  assert.deepEqual(gaps, []);
});
