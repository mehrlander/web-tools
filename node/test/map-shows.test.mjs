// What a reader sees on each tab of the Map, over small made-up registries whose order, counts and labels are not the committed files': the rows and their order, each count, what a search or a filter leaves, one row's detail and what About says.

import test from 'node:test';
import assert from 'node:assert/strict';
import jsyaml from 'js-yaml';
import { readerSees, readerSettles, tick, until } from './bootstrap.mjs';
import { committed, HUB, mapPage, REGISTRY } from './map-page.mjs';

const { window, open } = await mapPage({ answers: { 'actions/workflows/*/runs': { workflow_runs: [] }, '/user/repos': ['home', 'yard', 'web-tools', 'den'].map((n) => ({ full_name: 'mehrlander/' + n, private: n !== 'web-tools', pushed_at: '2026-01-02T00:00:00Z' })) } });
const { document } = window;
window.jsyaml = jsyaml;
window.CSS ??= { escape: (s) => String(s).replace(/[^\w-]/g, (c) => '\\' + c) };
window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => k in t ? t[k] : () => ({ width: 0, data: [0, 0, 0, 0], addColorStop() {} }) });
const one = (s) => s.replace(/\s+/g, ' ').trim();
// An element's words on one line, a tip that repeats its label once.
const words = (el) => el ? one(readerSees(el)).replace(/(\[[^\]]*\]) (?=\1)/g, '') : '';
const drawn = (el) => { for (; el; el = el.parentElement) if (el.style.display === 'none') return false; return true; };
const hub = (files) => Object.fromEntries(Object.entries(files).map(([p, v]) => [HUB + ':' + p, v]));
// A CSV written with | between its cells.
const table = (text) => text.trim().split('\n').map((l) => l.split('|').map((c) => /[",]/.test(c) ? '"' + c.trim().replaceAll('"', '""') + '"' : c.trim()).join(',')).join('\n') + '\n';

// An open tab. `reads` waits until each part of the text it is given, split at ' ... ', stands in the page after the part before it.
async function see(tab, files, o = {}) {
  const m = await open(tab, { host: '', ...o, files });
  const reads = async (text, el = () => m.el) => {
    const parts = one(text).split(' ... ');
    const missing = () => { const s = words(el()); let at = 0; for (const p of parts) { const i = s.indexOf(p, at); if (i < 0) return p; at = i + p.length; } return ''; };
    await until(() => !missing(), '', 15000).catch(() => {});
    assert.equal(missing(), '', 'in order in: ' + words(el()));
  };
  const all = (sel) => [...m.el.querySelectorAll(sel)];
  const rows = async (want, sel = '[data-part="item"] [data-part="title"]') => {
    const now = () => all(sel).filter((e) => words(e)).map(words);
    await until(() => now().join('\n') === want.join('\n'), '', 15000).catch(() => {});
    assert.deepEqual(now(), want);
  };
  const type = (text) => { const i = m.el.querySelector('[data-find-input]'); i.value = text; i.dispatchEvent(new window.Event('input', { bubbles: true })); };
  const tap = async (sel, text = '') => { const b = await until(() => all(sel).find((e) => one(e.textContent).startsWith(text) && drawn(e)), 'a ' + sel + ' reading ' + text); b.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })); return b; };
  const choose = (sel, value) => { const s = m.el.querySelector(sel); s.value = value; s.dispatchEvent(new window.Event('change', { bubbles: true })); };
  const button = (text) => tap('button', text);
  // What a tap left for the next tick runs before the tab goes.
  const done = async () => { await tick(2); m.done(); };
  return { ...m, done, all, reads, rows, type, tap, choose, button, about: () => m.frame.about.notes[0], address: () => ({ ...window.__app.mapCtx }) };
}
// The deck on top: its head, then the words of the card it shows.
const deck = () => {
  const head = words([...document.querySelectorAll('.sd-header')].at(-1)), n = head.match(/(\d+) \/ \d+$/)?.[1];
  return head + ' ' + words([...document.querySelectorAll('.sd-track')].at(-1)?.children[n - 1]);
};
const deckReads = async (text) => { await until(() => deck().includes(text), '', 15000).catch(() => {}); assert.ok(deck().includes(text), text + ' in: ' + deck()); };
const deckShut = async () => { [...document.querySelectorAll('.sd-header')].at(-1).querySelector('[aria-label="Close"]').click(); await until(() => !document.querySelector('.sd-header'), 'the deck to close'); };
const PEEVES = hub({ 'skills/peeves/peeves.csv': table(`id|name|area|peeve|look_for|owner|detector|sessions|status|merged_into
A1|Slow start|code|It starts slowly.|a wait|docs/start.md (rule 1)|reader|3|active|
A2|Loud colour|page-design|Too bright.|red text|home notes/tone.md; docs/start.md|lint|40|active|
A3|Bare link|page-design|A link with no words.|a raw address||measure|9|active|
A4|Red alone|page-design|Red for all.|all red|lib/tint.js|hook|55|active|A2
A5|Quiet rule|code|Kept elsewhere.|x||reader|20|guidance|
A6|Zebra order|code|Rows out of order.|a bad sort||reader|3|active|`) });
const KITS = hub({ 'docs/kits.csv': table(`path|namespace|gloss|lines|boot|demo|users|used_by|tested
lib/kits/ash.js|Ash|Draws ash.|1200|no|yes|2|pages/a.html;lib/alpineComponents/x.js|yes
lib/kits/birch.js|Birch|Draws birch bark.|40|yes|no|3|pages/a.html;pages/b.html;app/index.html|no
lib/kits/cedar.js|||7|no|no|0||yes
lib/kits/dogwood.js|Dog|Draws ash too.|88|no|no|1|lib/kits/ash.js|no`) });
const POLICY = hub({ 'docs/house-policies.md': `# Policies

## Tools

### Sharp tools · \`h:sharp\`, \`h:edge\`

Keep them sharp.

- Oil the blade.
- Store it dry.

A closing word.

**Backed by:** the \`node/test/sharp.test.mjs\` check

## Words

### Plain words · \`h:plain\`

Say it plainly.

**Backed by:** [Qualified](https://x.test/docs/QUALIFIED-WRITING.md)

### Short words · \`h:short\`

Say less.

### Kept words · \`h:kept\`

Keep them.

**Backed by:** [a peeve](https://x.test/app/?view=map&tab=peeves)
`, 'docs/QUALIFIED-WRITING.md': '# Q\n\n## Reach\n\n1. **Name it.** Say what it is. And more.\n2. **Hold on.** Keep the point.\n\n## Weight\n\n3. **Weigh it.** Claim less.\n' });
const SHOWING = hub({ 'docs/routes.json': { grammar: { form: '#<route>=<owner/repo>', note: 'How it is read.' }, renderer: 'pages/show.html', showing: { note: 'Three ways to show a change.' } },
  'docs/showing-mechanisms.csv': table(`key|glyph|label|form|subject|opens|handles|use|reaches|misses|narrative
toss|disc|Toss it|pages/show.html#gh=x|file;page|branch|page;merge|A branch changed|Private pages|Old browsers|Long story.
live|diamond|Live page|https://x.test/a.html|page|tokenless||It has merged|Everyone|A branch||`),
  'docs/routes-modes.csv': table(`param|form|carries|trust|sandbox|reach|note
gh|#gh=<owner/repo>|address|trusted|same origin|a token|By address.
src|?src=<owner/repo>|address|n/a|none|a token|The older one.
<route>|#<route>=<x>|address|trusted|none|any|Per kind.`),
  'docs/routes-routes.csv': table(`key|repo|ref|path|renders|doc|example
memo|me/x|main|pages/memo.html|A memo.|docs/memo.md|a.json
call|me/x|main|pages/call.html|A call.||b.json`),
  'docs/routes-paste.csv': table(`surface|gesture|path|recognizes|becomes|declines_to|gate
Stage: files|both|lib/kits/s.js|any file|A held file|Nothing|node/test/t.test.mjs
Stage: a link|paste|lib/kits/l.js|a link|Its page|The words|
the search box|paste|lib/kits/f.js|words|A search||`),
  'docs/routes-kinds.csv': table(`kind|label|subject|detect|exclusive|view|route|shown_by|kit|unit|address|aim|aim_label|aim_hint|aim_icon
memo|Memo|file|ext json||code|memo|toss;live|||||||
sheet|Sheet|data|ext csv||table||live|lib/kits/csv.js||||||`),
  'docs/subjects.csv': 'key,icon,label\nfile,ph-file,Any file\npage,ph-browser,A page\ndata,ph-table,Data\n' });
const FAB = hub({ 'docs/fab-signals.csv': table(`key|facet|part|label|icon|tone|when|gloss|note|status
badge-newer|version|badge|Newer copy|ph-arrow-up|info|a newer one is out|Reload for it||live
glyph-sidebar|panel|glyph|Drawer|ph-sidebar||nothing else applies|Opens the drawer||live
glyph-pad-aim|panel|glyph|Pad|ph-hand||the pad is out|Aims it|A note|live
tint-default|version|tint|Home branch||primary|on main|The live copy||live
badge-late|jobs|badge|Late job|ph-clock|warning|a job is late|Soon||planned`) });
const THEMES = hub({ 'docs/themes.csv': table(`a|b|w|rule|quoted|shingle|scanned
docs/a.md|docs/b.md|3|true|one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty|10|7
skills/p/SKILL.md|skills/q/SKILL.md|30|true|red orange yellow green blue indigo violet black white grey pink brown gold silver bronze copper iron tin lead zinc nickel cobalt|10|7
docs/a.md|notes/c.md|2|false|short run of ten words that nobody will ever see|10|7`),
  'data/doc-overlap/docs.csv': 'path,sha,prose_words,passages,shingles\ndocs/a.md,1,100,2,9\nnotes/c.md,2,200,2,9\nnotes/d.md,3,50,1,9\nskills/p/SKILL.md,4,80,1,9\nskills/q/SKILL.md,5,80,1,9\n',
  'data/doc-overlap/matches.csv': table(`source|start|end|line|words|hash|target|target_start|target_end|target_line|target_words|target_hash|cosine
docs/a.md|0|9|1|25|x|notes/c.md|0|9|3|30|y|0.91
notes/c.md|0|9|1|30|x|notes/d.md|0|9|2|40|y|0.81
docs/a.md|12|20|4|22|x|notes/d.md|0|9|2|40|y|0.95
docs/a.md|12|20|4|22|x|notes/c.md|12|20|5|44|y|0.71
docs/a.md|30|40|9|9|x|notes/c.md|12|20|5|44|y|0.99`),
  'docs/a.md': 'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.\n', 'docs/b.md': 'Say: one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty!\n',
  'notes/c.md': 'A note that is long enough to cut.\n', 'notes/d.md': 'Another note that is long enough.\n',
  'skills/p/SKILL.md': 'Red orange yellow green blue indigo violet black white grey pink brown gold silver bronze copper iron tin lead zinc nickel cobalt.\n', 'skills/q/SKILL.md': 'Red orange yellow green blue indigo violet black white grey pink brown gold silver bronze copper iron tin lead zinc nickel cobalt.\n' });
const eff = (state, label, more) => ({ state, label, ...more });
const LIFE = hub({ 'docs/environment/lifetimes.json': {
  evidence: { seen: { glyph: '●', label: 'measured' }, said: { glyph: '○', label: 'documented' } },
  sources: { vm: { title: 'box.md', path: 'docs/box.md', anchor: 'vm' }, hook: { title: 'hook.sh', path: 'skills/hook.sh' } },
  arrivals: { copy: { icon: 'ph-copy', word: 'copied in', gloss: 'at the start' }, made: { icon: 'ph-hammer', word: 'made here', gloss: 'by the session' } },
  marks: { reverts: { icon: 'ph-arrow-u-up-left', word: 'reverts' } },
  layers: [{ id: 'disk', name: 'Disk', icon: 'ph-hard-drive', lifetime: 'a week or so', span: [{ from: 1, to: 24, style: 'solid' }], ticks: [{ at: 24, label: 'a day', evidence: 'seen' }] },
    { id: 'talk', name: 'Talk', icon: 'ph-chat', lifetime: 'for good', span: [{ from: 1, to: 'lasting', style: 'dashed' }], ticks: [] }],
  events: [{ id: 'nap', name: 'Nap', icon: 'ph-moon', trigger: 'an idle hour', effects: { disk: eff('kept', 'untouched', { evidence: 'said', source: 'vm' }), talk: eff('partial', 'trimmed') } },
    { id: 'wipe', name: 'Wipe', icon: 'ph-broom', trigger: 'a new box', effects: { disk: eff('lost', 'gone', { evidence: 'seen', source: 'hook' }), talk: eff('kept', 'still there', { evidence: 'said', source: 'vm' }) } }],
  items: [{ id: 'clone', layer: 'disk', name: 'Clone', arrives: 'copy', from: 'GitHub', path: '~/repo', gloss: 'the checkout', reverts: 'to main', effects: { nap: eff('kept', 'as it was'), wipe: eff('lost', 'lost unless pushed', { badge: 'lost' }) } },
    { id: 'notes', layer: 'disk', name: 'Notes', arrives: 'made', gloss: 'scratch', saved: 'copied to the log', place: 'log', effects: { nap: eff('partial', 'half kept', { badge: 'half' }), wipe: eff('lost', 'all gone', { badge: 'gone' }) } },
    { id: 'chat', layer: 'talk', name: 'Chat', arrives: 'made', gloss: 'the words', effects: { nap: eff('kept', 'whole'), wipe: eff('kept', 'whole') } }],
  levers: [{ goal: 'Keep a file', act: 'Push it', layer: 'disk' }, { goal: 'Keep a word', act: 'Say it', layer: 'talk' }],
  week: { days: ['Mon', 'Tue'], lanes: [{ id: 'github', name: 'Hub' }, { id: 'a', name: 'First' }, { id: 'c', name: 'Third' }],
    bars: [{ lane: 'a', from: 0, to: 1, label: 'work', ev: { nap: 'partial' } }, { lane: 'c', from: 1, to: 2, label: 'wait', kind: 'idle' }],
    links: [{ from: 'github', to: 'a', at: 0.2, kind: 'seed', label: 'cloned' }, { from: 'a', to: 'github', at: 0.8, kind: 'push', label: 'pushed' }, { from: 'a', to: 'c', at: 1.1, kind: 'never', label: 'never shared', ev: { wipe: 'lost' } }],
    marks: [{ lane: 'a', at: 0.5, kind: 'edit', label: 'edit' }] } } });
const weeks = ['2026-01-01', '2026-01-08', '2026-01-15'];
const GROWTH = { ...hub({ 'data/doc-growth/web-tools.json': { repo: HUB, branch: 'main', ext: '.md', days: 7, generated: '2026-01-15', frames: weeks, groups: ['(root)', 'docs', 'skills'],
  files: [{ p: 'docs/a.md', g: 1, w: [10, 20, 1500], e: [1, 0, 4], born: 0, edits: 5, le: '2026-01-14' }, { p: 'docs/README.md', g: 1, w: [5, 5, 5], e: [1, 0, 0], born: 0, edits: 1, le: '2026-01-01' },
    { p: 'skills/x/SKILL.md', g: 2, w: [null, 200, 210], e: [0, 2, 1], born: 1, edits: 3, le: '2026-01-12' }, { p: 'CLAUDE.md', g: 0, w: [40, 40, 44], e: [6, 1, 2], born: 0, edits: 9, le: '2026-01-13' }] } }),
  [REGISTRY + ':state/configs.json']: { repos: {} }, [REGISTRY + '@background:state/doc-reads.json']: { from: '2026-01-05', to: '2026-01-20', sessions: 12, repos: { [HUB]: { 'docs/a.md': { opened: [1, 2, 9], context: [], via: {} }, 'CLAUDE.md': { opened: [2], context: [1, 2, 3], via: {} } } } } };
const COMMENTS = hub({ 'data/comments/web-tools.json': { files: [['lib/one.js', [['header', ['one.js: Draws the first', 'thing.'], ['docs/A.md'], []], ['comment', 'A tidy loop over the rows it has.', [], []]]],
  ['python/two.py', [['docstring', 'Two reads a loop of rows and hands each of them to the next one.', ['docs/A.md', 'notes/A.md'], []], ['comment', 'It is tidy first of all.', ['docs/B.md'], []], ['comment', 'And then the last one.', [], []]]], ['top.js', [['header', 'Top of it all.', [], []]]]] },
  'lib/one.js': '// one.js: Draws the first\n// thing.\nlet a;\n\n// A tidy loop over the rows it has.\nlet b;\n', 'python/two.py': '"""Two reads a loop of rows and hands each of them to the next one."""\n# It is tidy first of all.\na = 1\n# And then the last one.\nb = 2\n', 'top.js': '// Top of it all.\n' });
const HARNESS = hub({ 'docs/harness.csv': table(`path|role|layer|lines|invocation|callers|emits|named|tested
skills/hooks/greet.py|greets a session|skills/hooks|20|hook:SessionStart||no|yes|yes
python/count.py|counts the rows|python|90|cli|skills/hooks/greet.py|yes|yes|no
python/zip.py||python|5|cli||no|no|no
node/build/bundle.mjs|bundles it|node/build|300|npm:bundle|.githooks/pre-commit|yes|yes|yes
.githooks/pre-commit|runs the rules|.githooks|12|git:pre-commit||no|yes|yes
.claude/setup.sh|sets the box up|.claude|8|env:build||no|yes|no
.github/workflows/test.yml|tests a request|.github/workflows|40|ci:pull_request+push||no|yes|no`),
  'docs/commit-rules.csv': table(`order|rule|kind|sources|command|outputs|written|repair|description
2|late|build|lib/|npm run late|dist/b.js|commit|yes|the late one
1|early|generate|docs/a.csv|npm run early|docs/a.md|commit|yes|the early one`),
  'docs/hook-events.csv': table(`event|phase|summary|version|released|basis
Stop|turn|When it stops|1.0|2025-07-01|changelog
SessionStart|session|When it starts|1.2|2025-08-02|changelog
PreToolUse|tool|Before a tool|1.1|2025-06-03|changelog`),
  'skills/hooks/hooks.json': { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'python3 ${ROOT}/hooks/greet.py' }] }], PreToolUse: [{ matcher: 'Bash|Edit', hooks: [{ type: 'command', command: 'python3 ${ROOT}/hooks/greet.py' }, { type: 'command', command: 'echo hi' }] }] } } });
const DAY = (n) => new Date(Date.now() - n * 864e5).toISOString();
const SKILLS = { ...hub({ 'skills/manifest.csv': table(`name|group|description
zebra|web|Stripes a page. Use when it is plain.
ant|device|Carries a crumb. Use when it is small.
moth|web|Finds the light.
default|session|Loads the rules.`),
  'docs/portable.csv': table(`kind|command|path|title|role|use
skill|/portable:zebra|skills/zebra/SKILL.md|zebra|stripes pages|plugin
skill|/portable:default|skills/default/SKILL.md|default||plugin
doc||docs/STYLE.md||the style|live`),
  'docs/upstream-skills.csv': table(`id|author|upstream|status|pinned|digest|rationale|seen|ours|held|group
joe/moth|Joe|joe/tools:skills/moth|adapted|abc|x|A good lamp.|2026-01-01|skills/moth||web
amy/bee|Amy|amy/hive:skills/bee|referenced|def|y|Makes honey.|2026-01-02|||web
bob/wasp|Bob|bob/nest:skills/wasp|held|ghi|z|Stings.|2026-01-03||outside/bob/wasp|device`),
  'archive/skills/archive.csv': 'name,retired,reason,successor\ndodo,2026-02-01,Nobody called it.,moth\n', 'pages/pages.csv': 'href,title,label,top\nx.html,Zebra shown,zebra,skill-demos\n',
  'skills/default/SKILL.md': '---\nname: default\n---\nRead ../ant/SKILL.md first.\n', 'skills/zebra/SKILL.md': '---\nname: zebra\n---\n# Zebra\n\nStripes.\n', 'skills/ant/SKILL.md': '# Ant\n' }),
  [REGISTRY + ':state/configs.json']: { repos: { 'mehrlander/home': { config: { estate: true, skills: [{ name: 'fern', origin: 'local' }, { name: 'zebra', origin: 'forked' }] } } } },
  [REGISTRY + ':skill-outputs']: 404 };
const REGS = hub({ 'docs/registries.csv': table(`id|path|key|identity|membership|inherits|target|scope|span|fields|gate|key_primitive|title|gloss|renders_in
pots|docs/pots.csv|path|path|computed||a pot|every pot|hub|governed|node/test/pots.test.mjs|locator|Pots|Every pot there is.|lib/pots.js
kiln|docs/kiln.csv|name||curated||a firing: one|each firing|estate|governed|none|id|Kiln|Each firing.|
docs|docs/docs.csv|path|path|computed||a document: one|every document|hub|governed|node/test/d.test.mjs|locator|Documents|Every document.|lib/docs.js;app/d.js
glaze|docs/glaze.csv|path|path|curated|pots|a glaze|each glaze|hub|open|none|locator|Glazes|What covers a pot.|`),
  'docs/properties.csv': table(`registry|property|mode|deriver|required|form|exclusive|values|references|column_primitive|gloss
pots|size|computed|python/pots.py|value|column|yes|||value|how big
pots|maker|recorded||value|column|yes||kiln|id|who threw it
kiln|heat|recorded||counted|column|yes|low;high||value|how hot
docs|subject|recorded||value|column|yes|||label|what it is about
docs|state|computed|python/docs.py|value|column|yes|new;old||value|how old it is`),
  'docs/vocabularies.csv': table(`registry|property|value|label|gloss|icon
kiln|heat|low|Low|a slow fire|
kiln|heat|high|High|a fierce fire|
registries|key_primitive|id|Names|keyed by a name|
registries|key_primitive|locator|Places|keyed by a place|
properties|column_primitive|id|Name|names a thing|
properties|column_primitive|value|Value|a fact|`),
  'docs/docs.csv': 'path,subject,state\ndocs/a.md,Ash,new\ndocs/b.md,Birch,old\n', 'pages/pages.csv': 'href,title\na.html,Ash\n', 'docs/tools.csv': 'icon,path\nph-x,pages/a.html\n',
  '.web-tools.json': { estate: true, data: { census: 'data/csv-census.csv' } },
  'data/csv-census.csv': 'path,rows,columns,bytes,headers\ndata/csv-census.csv,4,5,300,"[""path"",""rows"",""columns"",""bytes"",""headers""]"\ndocs/pots.csv,12,3,2048,"[""path"",""size"",""stray""]"\ndata/loose.csv,7,1,90,"[""only""]"\n' });
const WATCH = { ...committed('docs/machines.csv'), [REGISTRY + ':data/design/triggers.csv']: table(`id|machine|path|starts|direct|indirect|limits|runs|as|worst|response|response_note|checked|sources
ping|lenovo|A ping errand|A request|Anyone|A note|A lock|A shell|you|Any command|accepted|Fine by me|2026-01-02|mehrlander/home:a.md
fork|actions-hosted|A fork|A pull request|A stranger||A sandbox|A test|a bot|A wasted hour||||`),
  [REGISTRY + ':state/watch.json']: { built: DAY(3), sources: { 'web-tools': 'origin/main', home: 'abcdef1234567890' }, marks: [{ key: 'repo', label: 'Private repo' }, { key: 'email', label: 'Address' }],
    public: { repo: HUB, ref: 'main', files: [{ path: 'docs/a.md', folder: 'docs', date: DAY(2), kind: 'text', marks: { repo: { n: 4, hits: [[3, 'mehrlander/home.'], [4, 'mehrlander/den'], [5, 'mehrlander/lab'], [6, 'mehrlander/hut']] } } },
      { path: 'pic.png', folder: '', date: DAY(1), kind: 'image' }, { path: 'docs/old.md', folder: 'docs', date: DAY(90), kind: 'text', marks: { email: { n: 1, hits: [[9, 'Ann@x.test']] } } }, { path: 'docs/plain.md', folder: 'docs', date: DAY(60), kind: 'text' }] },
    names: { 'web-tools': [{ text: 'Ann@x.test', domain: 'x.test', path: 'docs/old.md', line: 9 }], home: [{ text: 'ann@x.test', domain: 'x.test', path: 'b.md', line: 2 }, { text: 'bob@x.test', domain: 'x.test', path: 'b.md', line: 3 }, { text: 'cy@a.test', domain: 'a.test', path: 'c.md', line: 1 }, { text: 'no@z.test', domain: 'z.test', path: 'state/watch.json', line: 1 }] },
    names_total: { home: { 'b.md': 40 } } } };
const TOOLS = hub({ 'docs/harness-tools.csv': table(`harness|name|family|summary|version|arrived|basis|evidence|first_use|first_use_session
claude-code|Bash|built-in|Runs a command|1.0|2025-03-01|changelog|https://x.test/log|2026-01-01|aaaa1111
codex|shell|built-in|Runs one there||2025-06-01|first-use|https://x.test/s|2026-02-01|bbbb2222
claude-code|Fetch|connector|Gets a page|2.0|2026-01-05|changelog-mention|https://x.test/log||`),
  'docs/harness-limits.csv': table(`harness|name|subject|summary|arrived|checked|retired|basis|evidence|prose
claude-code|big-output|Bash|A long output is cut|2025-05-01|2025-06-01||observed|docs/a.md|docs/a.md#cut
claude-code|slow-start|Bash|It starts slowly|2025-02-01|2025-02-01|2025-09-01|observed|docs/a.md|`) });
const CLASSES = { ...hub({ 'docs/document-classes.csv': table(`class|family|zone|title|gloss|unit|properties|held_in|sections|contract|check
memo|talk||Memo|Says one thing.|file|to;from|front-matter|What it says;Copies?||
map|place||Map|Shows a place.|file|||||
log|talk|stream|Log|One line a day.|entry|day|json|||`), 'docs/document-families.csv': 'family,zone,title,gloss\nplace,garden,Places,Where things are.\ntalk,garden,Talk,What was said.\n' }),
  [REGISTRY + ':data/documents/tree.json']: 404, [REGISTRY + ':data/documents/paths.csv']: 404 };
const GLOSS = hub({ 'docs/glossary/terms.csv': table(`term|general|variants|cf|note
kiln|qualify|oven;stove|clay|Hot.
clay|yes|||
bowl|qualify||kiln|`), 'docs/glossary/senses.csv': table(`term|sense|domain|gloss|home|status|replaced_by
kiln|room|craft|a hot room|docs/a.md|current|
kiln|firm|trade|a maker of bricks|docs/b.md|retired|works
clay|soil|craft|wet earth|docs/a.md|current|
bowl|dish|craft|a round pot|docs/a.md|current|`), 'docs/glossary/stats.csv': 'term,uses,files,areas,marked,importance,scanned\nkiln,12,3,2,0.1,1.5,40\nclay,30,9,4,0.2,5.5,40\nbowl,2,1,1,0,0.4,40\n' });
const HOME = 'mehrlander/home', csv = (rows) => rows.map((r) => r.map((c) => /[",]/.test(c) ? '"' + c.replaceAll('"', '""') + '"' : c).join(',')).join('\n') + '\n';
const UNITS = [['unit', 'at', 'repo', 'app_ring', 'host', 'kind', 'view', 'label', 'address', 'files'],
  ['web-tools:map/one', 'aaa1111', 'web-tools', '0', 'Web Tools app', 'tab', 'map', 'Map: Set › One', '?view=map&tab=one', 'lib/map.js;lib/one.js'],
  ['web-tools:map/two', 'aaa1111', 'web-tools', '0', 'Web Tools app', 'tab', 'map', 'Map: Two', '?view=map&tab=two', 'lib/map.js'],
  ['web-tools:view/three', 'aaa1111', 'web-tools', '0', 'Web Tools app', 'view', 'three', 'Three', '?view=three', 'lib/three.js'],
  ['web-tools:pages/four', 'aaa1111', 'web-tools', '3', '', 'page', '', 'Four', '', 'pages/four.html'],
  ['web-tools:pages/five', 'aaa1111', 'web-tools', '3', '', 'page', '', 'Five', '', 'pages/five.html'],
  ['web-tools:pages/six', 'aaa1111', 'web-tools', '3', '', 'page', '', 'Six', '', 'pages/six.html'],
  ['web-tools:shell', 'aaa1111', 'web-tools', '0', 'Web Tools app', 'shell', '', 'Shell', '', 'app/index.html']];
const CODED = [['unit', 'frame', 'body', 'phone', 'job', 'answer', 'built_on', 'hand_evidence', 'form', 'style', 'notes', 'confidence', 'coder', 'at'],
  ['web-tools:map/one', 'tabs;lede;search', 'list-detail', 'stack', 'respond;explore', 'approval', 'map.js;linkedSwiper.attach', '', 'session', 'house', 'A list, drawn at one.js:12 and by lib/other.js; see gone.js.', 'high', 'reader-1', 'bbb2222'],
  ['web-tools:map/two', '', 'list', 'same', 'explore', '', 'map.js;hand', 'lib/map.js:40; lib/map.js:55', 'memo?', 'own', '', '', '', ''],
  ['web-tools:view/three', 'tabs', 'list', 'hide:sidebar', 'follow', '', '', '', '', 'house', 'Plain.', '', '', ''],
  ['web-tools:pages/four', '', 'grid', 'switch', 'explore', '', 'tabulator', '', '', 'house', '', '', '', ''],
  ['web-tools:pages/five', '', 'tool', 'takeover', 'make', '', '', '', '', 'house', '', '', '', ''],
  ['web-tools:pages/six', '', 'tool', 'wrap-cost', 'make', '', '', '', '', 'house', '', '', '', ''],
  ['web-tools:shell', '', 'host', 'squeeze', '', '', '', '', '', 'house', '', '', '', '']];
const INSTANCES = [['unit', 'coded', 'declared', 'kit', 'parts', 'missing', 'stray', 'contract', 'slots'],
  ['web-tools:map/one', 'list-detail', 'list-detail', '', 'list 1; item 3', '', '', 'holds: a pick redraws the card', 'tabs; lede (hidden)'],
  ['web-tools:map/two', 'list', 'list', '', 'list 1', 'item', '', 'fails: no item', '']];
const UFILES = { ...committed('data/ui-units/dimensions.csv', 'data/ui-units/codes.csv', 'data/ui-units/parts.csv'),
  [HUB + ':data/ui-units/units.csv']: csv(UNITS), [HUB + ':data/ui-units/coded.csv']: csv(CODED), [HUB + ':data/ui-units/instances.csv']: csv(INSTANCES) };
const COMPS = { ...UFILES, ...hub({ 'docs/components.csv': table(`path|names|source|gloss|lines|routes|views|leads|loads|mounts|mounted_by|pages|patterns|kits|events|options|hears|codes|parts|setups|seen_at|seen_label|tested
lib/alpineComponents/pad.js|pad|library|A pad to write on.|300|2|three|three|1|1|app/index.html|web-tools:view/three|0|csv|saved|size|||list;item|||Three|yes
lib/alpineComponents/bell.js|bell|library|Rings twice.|40|0||||1|lib/alpineComponents/pad.js||0||||||||||no
app/index.html#row|row|shell|A row of facts.|90|1|map|map|0|1|app/index.html|web-tools:map/two|0||||||||||yes
lib/alpineComponents/cup.js|cup|library|Holds a sip.|12|0|||0|0|||0||||||||||yes
pages/four.html#dial|dial|page|Turns.|25|0|||0|1|pages/four.html|web-tools:pages/four|0||||||||||no`) }) };
const SET = hub({ 'docs/writers.csv': table(`writer|name|kind|machine|credential|model|starts|started_by_writer|polls|sets_on|mode|write_kind|defined_in|gloss
clock|The clock|process|lenovo|key|claude|time|||main|replace|authored|docs/clock.md|Ticks once a day.
page|A page|person|||||clock|yes|branch;main|append;propose||docs/page.md|A form you fill in.
box|A box|agent|anthropic-cloud|key||you;event|page;clock||local|replace|session|docs/box.md|Works in a box.`),
  'docs/intents.csv': table(`intent|label|path|caveat|caveat_at|doc
late|How is it late?|start:time;clock;dest:main|only at night|clock|docs/clock.md
fill|How do I fill it?|clock;page;dest:branch|||docs/page.md`),
  'docs/credentials.csv': table(`credential|label|kind|held_at|commits_as|gloss
key|The one key|app|lenovo|Keyholder|Opens it.`),
  'docs/direct-to-main.csv': table(`process|target_repo|path_pattern|writer|sync_discipline|gloss
ticks|all|ticks/*.md|clock;box|push|A tick.`) });
const CTX = { ...hub({ 'docs/context-sources.csv': table(`id|circle|item|repo|path|defined_in|link|arrives|when|reach|read|change|evidence|status|tally|topics|gloss|assistant|discretion|role
tail|session|The tail|||in the harness||notice|event|some|no|vendor|none|current||rules|Comes last.|codex|reactive|automation
rules|repo|The rules|mehrlander/web-tools|docs/rules.md|||instructions|start|every|yes|pr|receipt|current||rules;shape|What to do.|claude|injected|content
kit|environment|A kit|mehrlander/web-tools|kit.sh|||install|build|every|yes|pr|receipt|current|||Sets it up.|claude|outside|configuration
ask|plugin|An ask|mehrlander/web-tools|skills/ask/SKILL.md|||skill-listing|invoke|every|yes|pr|receipt|current||shape|Asks once.|all|instructed|content`),
  'docs/context-topics.csv': table(`topic|label|verdict|gloss
shape|What shapes it?|layered|Two of them do.
rules|Who rules?|conflicting|They disagree.`),
  'docs/context-links.csv': table(`from|to|kind|gloss
kit|rules|installs|Puts them in place.
rules|ask|names|Names the ask.`),
  'skills/hooks/hooks.json': { hooks: {} }, 'skills/manifest.csv': 'name,group,description\nask,web,Asks.\n' }) };
const CONFIGS = { ...hub({ '.web-tools.json': { estate: true, order: 2, icon: 'ph-wrench', pages: [{ appView: 'a' }, {}, { appView: 'b' }], projects: [{ path: 'projects/zinc', label: 'Zinc', icon: 'ph-flask', inbox: 'in' }, { path: 'projects/amber', label: 'Amber' }],
    research: [{ path: 'projects/zinc/research/2026-01-02-tin/README.md', label: 'Tin', kind: 'probe', lifecycle: 'investigating' }, { path: 'research/lead/README.md', label: 'Lead', kind: 'exploration', lifecycle: 'concluded' }, { path: 'research/iron/README.md', label: 'Iron', kind: 'case-study' }] },
  'docs/portable.csv': table(`kind|command|path|title|role|use
skill|/portable:zebra|skills/zebra/SKILL.md|zebra|stripes pages|plugin
dir||skills/hooks/|Hooks|what runs|plugin
doc||docs/STYLE.md||the style|live
skill||skills/ant/SKILL.md|ant||plugin
script||python/cite.py|cite|prints a link|on-demand
doc||docs/ADOPT.md|Adopt|the first step|adopt
doc||docs/LIVE.md|Live|the news|live`),
  'docs/outposts.csv': table(`id|title|gloss|declared|observed|reports|cadence|check|record|outpost_protocol|upkeep|doc
shed|The shed|out the back|mehrlander/home:projects/shed/data/o.json|a copy pasted in|owner|weekly|mehrlander/web-tools:lib/kits/s.js|mehrlander/home:projects/shed/data/|by hand|review it|docs/shed.md
attic|The attic|up the stairs|mehrlander/den:a.json|a list|outpost|daily|mehrlander/web-tools:lib/kits/a.js|mehrlander/den:|by link|tap it|docs/attic.md`),
  'docs/account-skills.csv': 'name,origin\n', 'skills/manifest.csv': 'name,group,description\nant,web,Carries a crumb.\n' }),
  [REGISTRY + ':state/configs.json']: { repos: { [HOME]: { config: { estate: true, order: 1, note: 'Where it is kept.', projects: [{ path: 'projects/shed', label: 'Shed' }], research: [{ path: 'research/gold.md', label: 'Gold', kind: 'probe' }], landing: 'index.html' }, align: { marketplace: true, plugins: ['portable@web-tools'], conventionsWired: false, verdict: 'partly' } },
    'mehrlander/yard': { config: { estate: true, order: 1 }, align: { marketplace: false, plugins: [], conventionsWired: true, verdict: 'behind' } } } } };
const PLACED = { ...CLASSES, [REGISTRY + ':data/documents/paths.csv']: 'pattern,class\na/*,memo\nb/*,map\n',
  [REGISTRY + ':data/documents/tree.json']: { repos: ['web-tools', 'home'], near: { talk: { example: 'a note to a friend', near_miss: 'a chart of the hall (Places)' } },
    classes: { memo: { docs: [[1, [['a/old.md', 'archived', '', 'An old one', '']]], [0, [['a/new.md', '', '', 'A new one', 'Says hello']]], [0, [['a/two.md', '', '', '', ''], ['a/two.b.md', '', '', '', '']]]] }, log: { docs: [[1, [['l/x.md', '', '', 'Days', '']]]] }, unsorted: { docs: [[0, [['odd.md', '', '', '', '']]]] } } } };
test('Peeves lists the active ones by area, the area with most sessions first, and a merged one counts in the entry it joined', async () => {
  const m = await see('peeves', PEEVES);
  await m.reads(`4 peeves and 1 more marked guidance [Peeves by area, each as wide as its sessions] ... Pages [Loud colour, ~55 sessions] [Bare link, ~9 sessions] ... Code [Slow start, ~3 sessions] [Zebra order, ~3 sessions]
    ... [Pages] Pages Loud colour [tone] ~55 sessions Bare link ~9 sessions [Code] Code Slow start [start] ~3 sessions Zebra order ~3 sessions
    ... A2 Loud colour ... 1/4 ... Too bright. References tone · start · tint Looks like red text; all red Combined entries A2 Loud colour ~40 sessions A4 Red alone ~55 sessions Checked by Lint; Hook`);
  assert.deepEqual(m.all('[data-row] [style*="width"]').map((b) => Math.round(parseFloat(b.style.width))), [100, 16, 5, 5], 'against the most of any');
  await m.tap('[data-row="A6"]');
  await m.reads('A6 Zebra order ... 4/4');
  assert.equal(m.address().peeve, 'A6');
  m.type('all red');
  await m.reads('1 peeve ... A2 Loud colour');
  await m.rows(['Loud colour']);
  m.type('');
  await m.reads('4 peeves ... /4');
  await m.tap('[data-node="A3"]');
  await m.reads('4 peeves ... A3 Bare link ... 2/4');
  assert.equal(m.address().peeve, 'A3');
  // The chart holds every peeve, so a tap reaches one the search hides.
  m.type('all red');
  await m.reads('A2 Loud colour [Read 1 peeve one at a time]');
  await m.tap('[data-node="A6"]');
  await m.reads('4 peeves ... A6 Zebra order ... 4/4');
  assert.equal(m.address().peeve, 'A6');
  await m.done();
});

test('Kits draws which folders load them, and a warning, a segment or a word leaves its kits', async () => {
  const m = await see('kits', KITS);
  await m.reads(`4 kits ... on every page 1 ... demo 1 ... nothing loads it 1 ... no gloss 1 ... untested 2 ... Kits loaded by On every page 1 On request 3
    ... [pages/] Pages [1 kit loaded on every page, Pages] [1 kit loaded on request, Pages] 2 ... Components [1 kit loaded on request, Components] 1 ... App shell [1 kit loaded on every page, App shell] 1 ... Other kits [1 kit loaded on request, Other kits] 1 Nothing [1 kit loaded on request, Nothing] 1
    ... [Loaded on request] ash Draws ash. ... [Loaded by 2 files] loaded by 2 1,200 lines [Loaded on every page] birch Draws birch bark. untested ... loaded by 3 40 lines ... cedar ... [Nothing loads it] loaded by 0 7 lines ... dogwood Draws ash too. untested ... [Loaded by 1 file] loaded by 1 88 lines
    ... 1/4 ... Draws ash. Run the demo Read the source GitHub Namespace window.Ash Loaded on request Length 1,200 lines Pages 1 a.html Components 1 x.js`);
  await m.button('untested');
  await m.rows(['birch Draws birch bark.', 'dogwood Draws ash too.']);
  await m.reads('2 of 4 kits ... Kits loaded by On every page 1 On request 1 ... Pages [1 kit loaded on every page, Pages] 1');
  await m.tap('[data-node="lib/kits/|no"]');
  await m.rows(['dogwood Draws ash too.']);
  await m.button('Loaded by Other kits, on request');
  await m.button('untested');
  m.type('ash');
  await m.rows(['ash Draws ash.', 'dogwood Draws ash too.']);
  await m.tap('[data-kit-source="lib/kits/ash.js"]');
  await deckReads('Open lib/kits/ash.js on GitHub] 1 / 2');
  await deckShut();
  await m.done();
});

test('Policies stand under their groups with what backs each, and a group recounts the backing', async () => {
  const m = await see('policy', POLICY);
  await m.reads(`4 policies Group All 4 Tools 1 Words 3 Backing ... Every session 1 ... Check 1 ... Peeve 1 ... Document 0 ... None 1
    ... Tools 1 [Backed by a check] Sharp tools h:sharp Words 3 [Backed by a document every session loads] Plain words h:plain [Names nothing that backs it] Short words h:short [Backed by peeves] Kept words h:kept
    ... 1/4 ... /h:sharp ... /h:edge Keep them sharp. Oil the blade. Store it dry. A closing word. Backed by the node/test/sharp.test.mjs check`);
  await m.button('Words');
  await m.reads('3 of 4 policies ... Every session 1 ... Check 0 ... Peeve 1 ... Document 0 ... None 1 ... Plain words h:plain ... Short words h:short ... Kept words h:kept');
  await m.button('None');
  await m.reads('1 of 4 policies ... Short words h:short ... Say less.');
  await m.button('None');
  await m.reads('3 of 4 policies ... Short words ... /3');
  await m.button('All');
  await m.reads('4 policies ... Short words ... /4');
  m.type('h:edge');
  await m.reads('1 of 4 policies ... Sharp tools');
  m.type('');
  await m.reads('4 policies ... /4');
  await m.tap('[data-row="kept"]');
  await m.reads('Kept words ... 4/4 ... Keep them. Backed by a peeve');
  assert.equal(m.address().h, 'kept');
  await m.done();
});

test('Showing answers its three questions from the made-up rows, and a form or a page opens its card', async () => {
  const m = await see('showing', SHOWING);
  await m.reads(`Send a link Open a file Paste ... Toss it Use it when A branch changed Shows Private pages Can't show Old browsers Unmerged work No token needed: no
    Address #gh= #<route>= #<route>=<owner/repo> Reader pages #memo= #call= ... ?src= ... Live page Use it when It has merged Shows Everyone Can't show A branch Unmerged work: no No token needed`);
  assert.equal(m.about(), 'Three ways to show a change.');
  assert.ok(m.frame.mapSources.some((s) => s.path === 'pages/show.html' && s.role === 'Renderer'));
  await m.button('Open a file');
  await m.reads('Memo Links that show it 🥏 Toss it 🔷 Live page Opens as code, in memo.html ... Sheet Links that show it 🔷 Live page Opens as table');
  await m.button('Paste');
  await m.reads('Stage Files Picks up any file Turns into A held file A link Picks up a link Turns into Its page A place that reads a paste The search box Picks up words Turns into A search');
  await m.button('Send a link');
  for (const [form, card] of [['#gh=', '4 / 13 #gh=<owner/repo>'], ['#<route>=<owner/repo>', '3 / 13 #<route>=<owner/repo>'], ['#call=', '8 / 13 #call=']]) {
    await m.button(form);
    await deckReads(card);
    await deckShut();
  }
  await m.done();
});

test('FAB groups its signals by the part they change, a glyph in the order it is tried, and what is planned last', async () => {
  const m = await see('fab', FAB);
  await m.reads(`Colour Home branch ... Glyph, the first that applies Drawer Pad ... Drawer ... Badge Newer copy ... Planned Late job
    ... Colour Home branch ... 1/5 ... The live copy When on main`);
  await m.tap('[data-fab-signal="glyph-pad-aim"]');
  await m.reads('Pad ... 2/5 ... Aims it When the pad is out Letting go A note');
  await m.done();
});

test('Themes puts identical passages before similar wording, the longest and the closest first', async () => {
  const m = await see('themes', THEMES, { host: 'docs' });
  await m.reads(`2 groups 3 pairs ... To review 1 ... Folder Identical words ... skills [p/SKILL.md · q/SKILL.md, ~57 identical words] ~57 docs [a.md · b.md, 20 identical words] 20
    ... Identical passages words ... p/SKILL.md · q/SKILL.md [to review] ~57 [docs/a.md · docs/b.md] a.md · b.md 20 Similar wording passages [docs/a.md · notes/d.md] a.md · d.md ≈ 1 [docs/a.md · notes/c.md] a.md · c.md = ~20 ≈ 1 [notes/c.md · notes/d.md] c.md · d.md ≈ 1
    ... 1/5 ... Red orange yellow`);
  assert.equal(m.about(), '7 Markdown files, runs of 10 identical words; similar wording from cosine 0.78, passages of 20 words or more.');
  await m.tap('[data-node="' + m.all('[data-themes-list] [data-row]')[1].dataset.row + '"]');
  await m.reads('a.md · b.md ... 2/5');
  const slide = () => m.el.querySelector('.swiper-slide-active, [data-part="detail"]'), view = () => slide().querySelector('[data-theme-view][aria-checked="true"], [data-theme-view][aria-pressed="true"]');
  const other = [...slide().querySelectorAll('[data-theme-view]')].find((b) => b !== view());
  other.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await until(() => view()?.dataset.themeView === other.dataset.themeView, 'the other view of the passage');
  await m.done();
});

test('Lifetimes tells what the picked event does to each layer and to what it holds, and the week it happens in', async () => {
  const m = await see('lifetimes', LIFE);
  const matrix = 'Event ... Disk ... Talk ... [an idle hour] Nap [Disk: untouched] [Talk: trimmed] ... [a new box] Wipe [Disk: gone] [Talk: still there] ... kept kept, partly lost new or replaced read untouched not measured ... copied in ... made here reverts ● measured ○ documented ... may last';
  await m.reads(matrix + ` ... Nap ... Two days in one environment ... Mon Tue Hub First Third cloned work wait pushed never shared edit ... trigger an idle hour sources box.md
    ... [a week or so] Disk [a week or so · a day (measured)] ... untouched [documented · box.md] ○ [made here: by the session] [scratch] Notes [copied to the log] → log [half kept] half [Clone: as it was] Clone [reverts: to main] ... [for good] Talk [for good] ... trimmed [Chat: whole] Chat
    ... Levers Keep a file Push it Keep a word Say it`);
  await m.tap('[aria-label="Next event"]');
  await m.reads(matrix + ` ... trigger a new box sources hook.sh ↗ box.md
    ... Disk ... gone [measured · hook.sh] ● [copied in: copy of GitHub] [~/repo: the checkout] Clone [reverts: to main] [lost unless pushed] lost unless pushed [made here: by the session] [scratch] Notes ... [all gone] gone ... Talk ... still there [documented · box.md] ○ [Chat: whole] Chat`);
  // The lanes in the order given, and only a link past the seed one stands between two of them.
  const svg = m.el.querySelector('[data-diagram="map-lifetimes-week"] svg'), text = (t) => [...svg.querySelectorAll('text')].find((e) => e.textContent.trim() === t);
  assert.deepEqual(['Hub', 'First', 'Third'].map((t) => +text(t).getAttribute('y')).map((y, i, a) => !i || y > a[i - 1]), [true, true, true]);
  await m.done();
});

test('Growth ranks the documents by sessions, words or commits, and a file\'s panel gives its counts', async () => {
  const m = await see('growth', GROWTH, { host: 'docs', token: true });
  const table = (rows) => m.reads('Document Kind ... Words ... Commits ... Opened ' + rows);
  await m.reads('4 documents ... Kind All Instructions 1 Skill 1 README 1 Doc 1 ... Folder All docs 2 (root) 1 skills 1 sessions that opened it ... words commits');
  await m.reads('sessions from 2026-01-05 [Words and commits to this date; openings to 2026-01-20] 2026-01-15 opened to 01-20');
  await table('docs/ a.md Doc 1.5k 5 3 CLAUDE.md Instructions 44 9 1 skills/x/ SKILL.md Skill 210 3 0 docs/ README.md README 5 1 0');
  await m.button('Words');
  await table('docs/ a.md Doc 1.5k 5 3 skills/x/ SKILL.md Skill 210 3 0 CLAUDE.md Instructions 44 9 1 docs/ README.md README 5 1 0');
  await m.button('Words');
  await table('docs/ README.md README 5 1 0 CLAUDE.md');
  await m.button('Commits');
  await table('CLAUDE.md Instructions 44 9 1 docs/ a.md Doc 1.5k 5 3');
  await m.button('docs2');
  await table('docs/ a.md Doc 1.5k 5 3 docs/ README.md README 5 1 0');
  await m.reads('2 of 4 documents ... Kind All Instructions 0 Skill 0 README 1 Doc 1 ... Folder All docs 2');
  const name = await m.tap('[data-growth-tip-trigger][data-part="title"]', 'docs/a.md');
  const panel = () => words(document.querySelector('[data-growth-tip-panel]'));
  await until(() => panel().endsWith('a.md Doc · 1 of 2 in this order · last edited 2026-01-14 1,500 words · 5 commits in 2 weeks · opened in 3 sessions'), 'the panel', 15000).catch(() => assert.fail(panel()));
  name.click();
  await until(() => !panel(), 'the panel to close');
  await m.tap('[data-growth-tip-trigger][data-part="title"]', 'docs/README.md');
  await until(() => panel().includes('2 of 2 in this order'), 'the other panel', 15000);
  document.querySelector('[data-growth-file-panel] [aria-label="Read it in the file deck"]').click();
  await deckReads('2 / 2');
  assert.match(deck(), /^\[Close\] \[Contents\] docs\/README\.md/, 'the document asked for');
  await deckShut();
  await m.done();
});

test('Growth at an earlier week tips the counts of that week, and another repository is read with no folder picked', async () => {
  const HOME = 'mehrlander/home', AT = 'data/growth.json';
  const m = await see('growth', { ...GROWTH, [REGISTRY + ':state/configs.json']: { repos: { [HUB]: { config: { estate: true, growth: 'data/doc-growth/web-tools.json' } }, [HOME]: { config: { estate: true, growth: AT } } } },
    [HOME + ':' + AT]: { repo: HOME, branch: 'main', ext: '.md', days: 7, generated: '2026-01-15', frames: weeks, groups: ['(root)', 'chron'],
      files: [{ p: 'chron/day.md', g: 1, w: [30, 30, 30], e: [1, 0, 0], born: 0, edits: 1, le: '2026-01-02' }, { p: 'top.md', g: 0, w: [8, 8, 9], e: [1, 1, 0], born: 0, edits: 2, le: '2026-01-08' }] } }, { host: 'docs', token: true });
  await m.reads('4 documents');
  await m.reads('2026-01-15 opened to 01-20');
  const slider = m.el.querySelector('[aria-label="sample"]');
  slider.value = '1'; slider.dispatchEvent(new window.Event('input', { bubbles: true }));
  await m.reads('2026-01-08');
  const over = new window.MouseEvent('pointerenter'); Object.defineProperty(over, 'pointerType', { value: 'mouse' });
  m.el.querySelector('[data-growth-row="docs/a.md"]').dispatchEvent(over);
  await m.reads('docs/a.md 20 words · 1 commit · opened in 2 sessions · docs');

  await m.button('docs2');
  await m.reads('2 of 4 documents');
  await m.button('home');
  await m.reads('2 documents ... Folder All (root) 1 chron 1 ... Document ... top.md Doc 9 2 chron/ day.md Log entry 30 1');
  await m.done();
});

test('Comments lists the files with most blocks first, and a kind, a folder, a cited document or a word leaves theirs', async () => {
  const m = await see('comments', COMMENTS, { host: 'docs' });
  await m.reads(`3 files with comments 6 comment blocks Kind Header 2 [Functions and classes; a module's own is under Header] Docstring 1 [Three words or more; a run of comment lines is one block] Inline 3 Folder python 3 lib 2 (root) 1 Cites [docs/A.md] docs/A.md 2 [docs/B.md] B.md 1 [notes/A.md] notes/A.md 1
    [Files] python/ two.py 3 lib/ one.js 2 top.js 1 ... python/two.py ... 3 [Comments fill 60% of its non-blank lines] ... 1/3 ... 1 """ Two reads a loop of rows and hands each of them to the next one. 2 # It is tidy first of all. 3 a = 1`);
  assert.equal(m.about(), '3 code files with comments and 6 comment blocks in mehrlander/web-tools, as python/comment-blocks.py found them; 3 documents named.');
  await m.button('Header');
  await m.reads('2 files with comments 2 comment blocks ... Header 2 ... Docstring 1 ... Inline 3 Folder (root) 1 lib 1 ... lib/ one.js Draws the first thing. top.js Top of it all.');
  await m.button('Header');
  await m.button('lib');
  await m.reads('1 file with comments 2 comment blocks ... [Files] lib/ one.js 2');
  await m.button('lib');
  await m.button('notes/A.md');
  await m.reads('1 file with comments 1 comment block ... [Files] python/ two.py 1');
  await m.done();
});
test('Automation counts the files by folder and by what starts them, and an event lists what it runs', async () => {
  const m = await see('harness', HARNESS);
  await m.reads(`Undescribed 1 1 run both on demand and on an event ... All files 7 ... On demand 1 ... No route 1 ... Event ... Schedule ... All folders 7 [6 of 7 described] ... .claude 1 [1 of 1 described] ... .githooks 1 ... .github 1 ... workflows 1 ... node 1 ... build 1 ... python 2 [1 of 2 described] ... skills 1 ... hooks 1
    ... node/ 1 ... node/build/ 1 [emits: writes a file] [Read node/build/bundle.mjs here] bundle.mjs npm:bundle [a Markdown file names this file] bundles it`);
  await m.button('python');
  await m.reads('python/ 2 ... count.py cli [a Markdown file names this file] [no file under node/test/ names it] no test counts the rows ... zip.py cli [no file under node/test/ names it] no test');
  await m.button('No route');
  await m.reads('Undescribed 1 ... All folders 1 [0 of 1 described] ... python 1 [0 of 1 described]');
  await m.done();
  const e = await see('events', HARNESS);
  await e.reads(`Environment build ... build · When the cloud environment is built, before any session starts .claude/setup.sh Claude Code ...
    turn 0 of 1 event ... Stop · When it stops Session 1 of 1 event ... SessionStart · When it starts greet.py runs count.py
    Tool calls 1 of 1 event ... PreToolUse · Before a tool Bash · Edit greet.py runs count.py echo hi Git pre-commit · Before a commit is recorded .githooks/pre-commit
    2 [build rule; runs when lib/ changes; runs npm run late; writes dist/b.js] late · the late one 1 [generate rule; runs when docs/a.csv changes; runs npm run early; writes docs/a.md] early · the early one
    GitHub Actions push · A push to the repository test.yml pull_request · A pull request opens or gets a new commit test.yml`);
  await e.done();
});

test('Skills stand under their subjects, and a source, a subject or a word leaves its own', async () => {
  const m = await see('skills', SKILLS, { token: true });
  await m.reads(`8 skills ... Web [amy/bee] [moth] [zebra] 3 ... Device [ant] [bob/wasp] 2 ... Session [default] 1 ... Unsorted [fern] [zebra] 2 ... All 8 ... Yours 4 ... Estate 2 ... Third-party 2
    ... Web 3 amy/bee Makes honey. moth zebra [Has a page] [has a page] stripes pages ... Device 2 ant bob/wasp Stings. ... Session 1 default ... Unsorted 2 fern home zebra home · forked ... Retired 1 dodo Nobody called it.
    ... amy/bee ... 1/8 ... Referenced Amy Makes honey.`);
  assert.equal(m.about(), 'Every skill the estate holds or follows: yours, the ones other repos commit, and third parties. A greyed name is one no session loads.');
  await m.button('Yours');
  await m.reads('4 skills ... Web [moth] [zebra] 2 ... Device [ant] 1 ... Session [default] 1 ... Web 2 moth zebra');
  assert.match(m.about(), /^Created or adapted here, one folder each under skills\//);
  m.type('stripes');
  await m.reads('1 of 4 skills ... Web 1 zebra');
  await m.done();
});

test('Registries counts its gaps and groups the tables by what their key is, each column by what it holds', async () => {
  const m = await see('registries', REGS);
  await m.reads(`4 of 6 tables Registries 4 no gate 2 no app surface 2 ... All columns 10 ... id 2 label 1 locator 3 ... value 3 ... undeclared 1
    ... [keyed by a place] Places 3 tables pots.csv Pots ~12 rows [Gated by node/test/pots.test.mjs] [Read by lib/pots.js] read by 1 path size stray maker docs.csv Documents not in a census [Gated by node/test/d.test.mjs] [Read by lib/docs.js, app/d.js] read by 2 path subject state glaze.csv Glazes not in a census no gate no app surface path [keyed by a name] Names 1 table kiln.csv Kiln not in a census no gate no app surface name heat`);
  assert.equal(m.about(), '4 registries: 2 computed, 2 curated · 1 inheriting · 2 gated · 1 of 4 span the estate · 5 properties, 2 with a closed domain · 2 with no app surface');
  await m.button('no gate');
  await m.reads('2 of 6 tables ... Places 1 table glaze.csv ... Names 1 table kiln.csv');
  await m.done();
  const d = await see('data', REGS);
  await d.reads(`6 tables Registries 4 ... All columns 16 ... id 2 label 1 locator 3 ... value 3 ... undeclared 7
    docs 4 tables docs.csv ... glaze.csv ... kiln.csv ... pots.csv ... data 2 tables csv-census.csv 4 rows not a registry path rows columns bytes headers [The other 2 columns] +2 loose.csv 7 rows not a registry only`);
  // A narrow pane shows the key and what fits beside it, and the count unfolds the rest.
  const census = d.part.tableAll.find((t) => t.name === 'csv-census.csv'), folded = () => [...d.part.tableFold(census)].map((i) => census.cols[i].name);
  assert.deepEqual(folded(), ['bytes', 'headers']);
  d.el.querySelector('[data-table="' + census.path + '"] [data-cols-more]').click();
  await until(() => !folded().length, 'the columns unfolded');
  await d.reads('headers [Fewer columns] fewer');
  d.type('threw');
  await d.reads('1 of 6 table ... pots.csv');
  await d.done();
});

test('Watch shows each way in by machine, the public files by their marks and the addresses by domain', async () => {
  const m = await see('watch', WATCH, { token: true });
  await m.reads(`All 2 undecided 1 accepted 1 ... Local computer Anyone Text that reaches it: A note A ping errand Any command accepted Fine by me ... GitHub-hosted runner undecided 1 A stranger A fork A wasted hour`);
  await m.done();
  const p = await see('public', WATCH, { token: true });
  await p.reads(`2 files web-tools, scanned 3 days ago at main Marked 2 Private repo 1 Address 1 Last 30 days 2 Images 1 All 4 docs 2 ... a.md not on main now [Private repo] home, den, lab +1 ... old.md not on main now [Address] Ann@x.test`);
  const docs = () => p.el.querySelector('[data-watch-folder="docs"] button');
  docs().click();
  await until(() => docs().getAttribute('aria-expanded') === 'false', 'the folder closed');
  p.type('old');
  await until(() => docs().getAttribute('aria-expanded') === 'true', 'a search opens every folder, one the reader closed too');
  p.type('');
  await p.button('All');
  await p.reads('4 files ... (root) 1 ... docs 3');
  assert.equal(docs().getAttribute('aria-expanded'), 'false', 'All opens on its folders');
  await p.done();
  const n = await see('names', WATCH, { token: true });
  await n.reads(`3 addresses Scanned 3 days ago [Repository] All 3 home 3 web-tools 1 [Domains] x.test [2 addresses] 2 [Public] web-tools home a.test [1 address] 1 home
    ... x.test ... 1/2 ... ann@x.test 2 lines [Public] web-tools docs/old.md L9 home b.md L2 first 2 of 40 addresses in the file kept bob@x.test 1 line home b.md L3`);
  await n.button('web-tools');
  await n.reads('1 address ... x.test [1 address] 1 [Public] web-tools');
  await n.done();
});

test('Glossary gives each term its senses and what to read beside it, in the order asked for', async () => {
  const m = await see('glossary', GLOSS, { host: 'docs' });
  await m.reads(`3 terms plain sense safe 1 qualify 2 ... [Terms to read beside one another] kiln [beside] bowl clay
    [2 uses of the word in 1 file and 1 top-level folder, in any sense; 0% in a defining form] bowl [Read beside] kiln craft a round pot docs/a.md
    [30 uses of the word in 9 files and 4 top-level folders, in any sense; 20% in a defining form] clay [Read beside] kiln craft wet earth docs/a.md
    [12 uses of the word in 3 files and 2 top-level folders, in any sense; 10% in a defining form] kiln [Read beside] bowl clay craft a hot room docs/a.md trade a maker of bricks → works docs/b.md Hot.`);
  m.choose('select', 'uses');
  await m.reads('in a defining form] clay ... in a defining form] kiln ... in a defining form] bowl');
  await m.button('qualify');
  await m.reads('2 of 3 terms ... in a defining form] kiln ... in a defining form] bowl');
  await m.done();
});

test('Tools lists what each harness offers, the latest first, with where its date comes from', async () => {
  const m = await see('tools', TOOLS);
  await m.reads(`3 tools ... [Kind] Tools 3 Environment limits 2 [Harness] Claude Code 2 Codex 1 ... Built-in 2 [From an account connector or app, such as Gmail or a ChatGPT app.] Connector 1
    Claude Code 2 [Connector] [Read Fetch here] Fetch Gets a page [Changelog mention 2.0: The earliest changelog line names or describes the tool without announcing it, so the date is an upper bound.] ≤2026-01-05
    [Built-in] [Read Bash here] Bash Runs a command [First called 2026-01-01 in session aaaa1111] ... [Changelog 1.0: A Claude Code changelog line announces the tool; dated by that release's npm publish.] 2025-03-01
    Codex 1 [Built-in] [Read shell here] shell Runs one there`);
  await m.button('Codex');
  await m.reads('1 tool ... Codex 1 ... shell');
  await m.button('Codex');
  await m.button('Environment limits');
  await m.reads('2 limits ... big-output');
  await m.done();
});

test('Components says what each draws and holds, and its card what it takes, places and sends', async () => {
  const m = await see('components', COMPS);
  await m.reads(`Kind All 5 ... app views 2 ... library pieces 2 ... on-page 1 Filter ... nothing loads it 1 ... untested 2 ... pages lines
    [Draws 1 app view whole (three)] pad [holds 1 page] draws 1 300 [Draws 1 app view whole (map)] row [holds 1 page] draws 1 90 [Library piece · mounted by 1 file] bell untested [Mounted by pad. Go to it] in pad 40 ... dial untested ... 25 ... cup ... 12
    ... whole view ... Summary ... Live ... 1/5 ... A pad to write on. ... Mounted by app/index.html pad() 300 lines ... Takes ... size ... Parts list item ... Mounts ... bell ... Draws the view ... three ... Dispatches saved ... Kits loaded csv`);
  await m.button('library pieces');
  await m.reads('bell ... cup');
  await m.button('nothing loads it');
  await m.reads('cup ... Holds a sip.');
  await m.done();
});

test('Views says what each view shows, and its card the note kept for it', async () => {
  const route = (key, label, o) => ({ key, label, address: '?view=' + key, stop: label, group: 'g', what: label + ' in rows.', files: ['lib/' + key + '.js'], tabs: [], note: '', ...o });
  const routeManifest = { shell: 'app/index.html', groups: [{ key: 'g', label: 'Estate' }], routes: [route('one', 'One', { note: 'Its tab <b> is &tab=list.' }), route('two', 'Two')] };
  const m = await see('views', hub({ 'docs/map-tabs.csv': 'tab,gloss,refs\n' }), { token: true, app: { routeManifest, routeBranchFiles: [], routeJoinRef: 'main', routesRef: 'main', ROUTES_REPO: HUB,
    loadRouteJoin: async () => ({ lastCommits: async (paths) => paths.map((p) => [p, { committedDate: '2026-12-01T00:00:00Z', oid: 'a'.repeat(40), messageHeadline: 'Move ' + p, url: '#' }]) }) } });
  const card = (key) => until(() => m.el.querySelector(`[data-view-card="${key}"]`), 'the card ' + key);
  await until(() => m.el.querySelector('[data-row="one"]'), 'the rows');
  assert.match(words(await card('one')), /^One in rows\. .*Note Its tab <b> is &tab=list\. .*Last change/);
  m.el.querySelector('[data-row="two"]').click();
  assert.doesNotMatch(words(await card('two')), /Note/);
  await m.done();
});

test('Views: a view tapped while the dates are still being read is the one whose card opens', async () => {
  const route = (key, label) => ({ key, label, address: '?view=' + key, stop: label, group: 'g', what: label + ' in rows.', files: ['lib/' + key + '.js'], tabs: [], note: '' });
  await window.gh.load('kits/route-activity.js');
  let answer;
  const routeManifest = { shell: 'app/index.html', groups: [{ key: 'g', label: 'Estate' }], routes: [route('one', 'One'), route('two', 'Two')] };
  const dates = new Promise((r) => { answer = r; });
  const m = await see('views', hub({ 'docs/map-tabs.csv': 'tab,gloss,refs\n' }), { token: true, app: { routeManifest: null,
    routeBranchFiles: [], routeJoinRef: 'main', routesRef: 'main', ROUTES_REPO: HUB,
    loadRouteJoin: async () => (window.__app.routeManifest = routeManifest, { lastCommits: async (paths) => { await dates; return paths.map((p) => [p, { committedDate: '2026-12-01T00:00:00Z', oid: 'a'.repeat(40), messageHeadline: 'Move', url: '#' }]); } }) } });
  const row = await until(() => m.el.querySelector('[data-row="two"]'), 'the rows');
  await readerSettles(m.el);
  row.click();
  assert.equal(m.el.querySelector('[data-view-card]'), null, 'the dates are still being read');
  answer();
  await until(() => m.el.querySelector('[data-row="two"][aria-selected="true"]') && m.el.querySelector('[data-view-card="two"]'), 'the card tapped');
  await m.done();
});

test('Pages puts the coded pages in sections by job, and a code or a warning leaves its pages', async () => {
  const m = await see('units', UFILES);
  await m.reads(`7 web-tools ... 1 redo a kit's job ... 4 own phone layout ... 2 tabs · 1 view · 3 pages · 1 shell ... Job All 7 ... Explore 3 ... Make 2 ... Follow 1 ... Respond 1 ... None 1
    ... Body All 7 ... List 2 ... Tool 2 ... Grid 1 ... Host 1 ... List and detail 1 ... Frame All 7 ... Tabs 2 ... Lede 1 ... Search box 1 ... None 5
    ... Explore 3 2 tabs · 1 page ... [tab, ring 0] Map: Set › One ?view=map&tab=one [tab, ring 0] Map: Two [its own code does a job a shared kit already does] [Declares data-pattern="list". fails: no item] ?view=map&tab=two [page, ring 3] Four pages/four.html web-tools
    ... Make 2 2 pages ... Five ... Six ... Respond 1 1 tab ... Map: Set › One ... Follow 1 1 view ... [view, ring 0] Three ... None 1 1 shell ... [shell, ring 0] Shell app/index.html No page is coded Read.`);
  await m.tap('[data-at="chip-body-list"]');
  await m.reads('1 tab · 1 view ... Job All 2 ... Explore 1 ... Make 0 ... Follow 1 ... Follow 1 / 1 ... Three ... Explore 1 1 tab ... Map: Two');
  await m.button('1 redo a kit\'s job');
  await m.reads('1 tab ... Explore 1 1 tab ... Map: Two');
  await m.done();
});
test('Writers draws each writer by its machine, and a pick or a question says what starts it and where its changes go', async () => {
  const m = await see('set', SET);
  await m.reads(`How do I… How is it late? fill it? ... [Process] The clock Claude Time main ... [Agent] A box ... You, An event, A page, The clock Local copy Browser or unspecified [Person] A page The clock Working branch, main`);
  await m.tap('[data-part="item"]', 'The clock');
  await m.reads(`The clock [Code decided what the commit contains, with no model deciding.] Process Claude docs/clock.md Ticks once a day. Writes with The one key, committing as Keyholder Starts A page , A box ... In the Writes view Authored, the residual`);
  await m.reads('Changes on main directly (docs/direct-to-main.csv) ticks ticks/*.md');
  await m.button('A box');
  await m.reads('A box ... Agent docs/box.md Works in a box. ... Started by A page , The clock');
  // The ends are the columns' heads, and a strip of chips where there are no columns.
  m.el.querySelector('[data-at="set-ends"] button:last-child').click();
  await until(() => m.part.writersPick === 'dest:main', 'the writers that land on main');
  assert.deepEqual(m.all('[data-part="item"]').filter((r) => !/max-3xl:hidden/.test(r.className)).map((r) => words(r).match(/The clock|A box|A page/)[0]).sort(), ['A page', 'The clock']);
  await m.tap('[data-intent="late"]');
  await m.reads('The clock ... only at night');
  // own way: a step off the path is dimmed, and nothing else on the row says so.
  assert.deepEqual(m.all('[data-part="item"]').filter((r) => !/opacity-35/.test(r.className)).map((r) => words(r).match(/The clock|A box|A page/)[0]), ['The clock'], 'the path of the question');
  assert.equal(m.address().setintent, 'late');
  await m.done();
});

test('Context puts its sources at the moment each arrives, and a question or an assistant leaves its own', async () => {
  const m = await see('context', CTX);
  await m.reads(`All assistants Codex Claude Code ... Content 2 Automation 1 Configuration 1 ... Environment build [A kit] ... 1 ... Session start [The rules] ... 1 ... On an event [The tail] ... 1 ... When invoked [An ask] ... 1
    ... conflicting two sources disagree, and either may win Who rules? layered several sources on purpose, each a backstop for another What shapes it? All sources 4
    ... Environment build 1 [Configuration] A kit Sets it up. Cloud environment Session start 1 [Content] The rules What to do. Checked-out repos On an event 1 [Automation] The tail Comes last. The session When invoked 1 [Content] An ask Asks once. Portable plugin`);
  await m.button('Codex');
  await m.reads('Content 1 Automation 1 ... All sources 2');
  await m.button('All assistants');
  await m.tap('[data-context-question="shape"]');
  await m.reads('What shapes it? ... Two of them do. ... The rules ... An ask');
  assert.equal(m.address().ctxtopic, 'shape');
  await m.done();
});

test('Projects, Probes, Routes, Distribution and Outposts tell what each repository holds and what the hub sends it', async () => {
  const m = await see('projects', CONFIGS, { token: true, app: { goMapTab(t) { this.mapTab = t; } } });
  await m.reads(`3 projects ... web-tools 2 projects App 2 probe write-ups 1 exploration Zinc projects/zinc 1 probe write-up Amber projects/amber home 1 project App 1 probe write-up Shed projects/shed yard`);
  m.type('amber');
  await m.reads('1 project ... web-tools 2 projects ... Amber projects/amber');
  m.type('');
  await m.tap('button[data-map-part]', '1 probe write-up');
  await m.reads('1 research account Clear project: projects/zinc ... All 3 ... web-tools 2 ... home 1 ... yard 0 Tin [Open the probe\'s page] web-tools 2026-01-02 investigating Zinc');
  await m.button('Clear project');
  await m.reads('2 research accounts ... Tin ... Iron web-tools research/iron/README.md');
  await m.done();
  const r = await see('reach', CONFIGS, { token: true });
  await r.reads(`web-tools Plugin package 2 skills 1 directory Enabled in 1 repositories Fetched live 2 documents Adopt once 1 document On demand 1 script Plugin enabled · 1 home [Private] Plugin not enabled · 1 yard [Private] No record · 1 den [Private]
    Plugin package Copied with the installed plugin. A skill is typed as /portable:<name>. Open in Distribution 2 skills zebra ant 1 directory Hooks`);
  await r.tap('[data-reach-route="live"]');
  await r.reads('No record · 1 den [Private] Fetched live Read from the hub when the convention is needed. Takers not recorded Open in Distribution 2 documents docs/STYLE.md Live');
  await r.done();
  const d = await see('distribution', CONFIGS, { token: true });
  await d.reads(`7 artifacts [Artifact type] Document 3 Skill 2 Directory 1 Script 1 ... Plugin package [Plugin package, Skill, 2] [Plugin package, Directory, 1] 3 ... Fetched live [Fetched live, Document, 2] 2 ... Adopt once [Adopt once, Document, 1] 1 ... On demand [On demand, Script, 1] 1
    Plugin package 3 ... zebra stripes pages ... Hooks what runs ... ant Carries a crumb. ... Fetched live 2 ... the style ... Live the news ... Adopt once 1 ... Adopt the first step ... On demand 1 ... cite prints a link`);
  await d.button('Document');
  await d.reads('3 of 7 artifacts ... Fetched live 2 ... Adopt once 1');
  await d.done();
  const o = await see('outposts', CONFIGS, { token: true });
  await o.reads(`The shed [The document that owns this outpost: docs/shed.md] Last reading [Not compared here] Not read out the back [The home repository] home [Not compared here] Not read you report weekly Declared, Observed, Check, Record Declared home:projects/shed/data/o.json Observed a copy pasted in Check lib/kits/s.js Record home:projects/shed/data/ How files arrive by hand When it is behind review it
    The attic ... up the stairs [The den repository] den [Not compared here] Not read reports itself daily Declared, Observed, Check, Record Declared den:a.json`);
  await o.done();
});

test('Classes counts the documents of each class by repository, and a pick lists them, the archived ones last', async () => {
  const m = await see('classes', PLACED, { host: 'docs', token: true });
  await m.reads(`Garden ... Places Where things are. Map Shows a place. ... Talk What was said. Memo [archived] 1 Says one thing. [Memo in web-tools: 2] 2 [Memo in home: 0] 2 1 Log One line a day. [Log in web-tools: 0] [Log in home: 1] 1 1
    ... Beside the tree Unsorted [Unsorted in web-tools: 1] 1 [Unsorted in home: 0] 1`);
  await m.button('Talk');
  await m.reads('Talk Garden ... What was said. ... a note to a friend ... a chart of the hall Places ... Memo 3 ... a/ new.md A new one. Says hello ... a/ two.md 2 ... a/ old.md [archived]');
  await m.button('Memo');
  await m.reads('Memo Garden · Talk ... Says one thing. ... to from ... What it says Copies ... All 3 ... web-tools 2 ... home 1');
  m.type('days');
  await m.reads('Memo Says one thing. ... 0 Log ... days [Documents] 1 [Repository] All 1 home 1 home/l/ x.md');
  await m.done();
});

test('Classes lays what each class asks for side by side: header fields, sections, and fields kept outside the document', async () => {
  const m = await see('classes', PLACED, { host: 'docs', token: true });
  await m.button('Interface');
  await m.reads('Front matter ... Text ... Kept outside it ... Every Markdown document ... title opening ... Places Map ... Talk Memo ... to from ... What it says [Copies, optional] Copies ... Log ... [Kept outside it] day');
  await m.done();
});

// The inventory's four files, one a browser check without a count, and what explains two of them.
const TESTS = hub({ 'docs/tests-authored.csv': table(`path|kind|protects
node/test/pine.test.mjs|behavior|A pine tree stands.
node/test/oak.test.mjs|gate|An oak is counted.
node/test/view.mjs|behavior|A page is drawn.
node/test/elm.test.mjs|behavior|An elm runs.
node/test/fig.test.mjs|gate|A fig is read.`),
  'docs/tests.csv': table(`path|test_count|method|runner|boot_smoke|test_names
node/test/pine.test.mjs|3|pure|suite|1|Grows;Mounts;Falls
node/test/oak.test.mjs|1200|read|suite||Counts
node/test/view.mjs||read|npm run view||
node/test/elm.test.mjs|2|kit|suite||Runs;Stops
node/test/fig.test.mjs|5|read|suite||Ripens`),
  'node/test/fig.test.mjs': 'test("Ripens", () => {});\n', 'data/tests/reach.json': 404,
  '.web-tools.json': { estate: true },
  'data/checks-reading/explanations.csv': table(`script|kind|term|requirement|a|a_mode|b|b_mode|failure|limit|script_sha
node/test/oak.test.mjs|parity|same|Both agree|the list|run|the folder|read|one is longer|that either is right|x
node/test/oak.test.mjs|bound|under|It is short|the cell|read|a number|given|it grows|that it is good|x
node/test/oak.test.mjs|parity|same|Both sort|the rows|read|the names|read|one is late|a reason|x
node/test/pine.test.mjs|parity|same|One tree|a|run|b|run|c|d|x`) });
// A row's name also says which file it opens.
const testRows = (m, ...names) => m.rows(names.map((n) => `[Read node/test/${n}${n === 'view' ? '' : '.test'}.mjs here] ${n}`), '[data-test-row] [data-part="title"]');

test('Tests counts its files, and a filter or a tap on the chart leaves its rows', async () => {
  const m = await see('tests', TESTS), list = (...names) => testRows(m, ...names);
  await m.reads(`5 files ... gate 2 files, 1,205 tests ... behavior 3 files, 5 tests ... runner method ... suite 4 files, 1,210 tests declared [About this count] npm test ... browser 1 file
    ... calls the kit 2 tests [calls the kit, run by suite: 1 file] 1 ... reads the file 1,205 tests [reads the file, run by suite: 2 files] 2 [reads the file, run by browser: 1 file] 1 ... calls the function, or drives a page 3 tests [calls the function, or drives a page, run by suite: 1 file] 1
    ... calls the kit ... An elm runs. ... reads the file ... [1,200 tests in oak: view details] 1,200 An oak is counted. ... [Test count unavailable in view: view details] — A page is drawn. npm run view ... 1 smoke [3 tests in pine: view details] 3 A pine tree stands.`);
  await list('elm', 'oak', 'view', 'fig', 'pine');
  // own way: jsdom lays nothing out, and without this class the row's text runs past a phone's edge
  assert.deepEqual(m.all('[data-test-row] > p').filter((p) => !p.classList.contains('min-w-0')).map(words), [], 'a long address in a row breaks at the edge of the screen');
  assert.equal(m.el.querySelector('[data-node="read|suite"] [style*="width"]').style.width, '100%', 'the fullest cell fills its column');
  const clear = () => m.all('button').some((b) => one(b.textContent) === 'clear filters' && drawn(b));
  assert.equal(clear(), false, 'nothing to clear');
  await m.tap('[data-test-dim]', 'gate');
  await list('oak', 'fig');
  await until(clear, 'a filter to clear');
  await m.tap('[data-test-dim]', 'behavior');
  await m.tap('[data-test-dim]', 'suite');
  await list('elm', 'pine');
  await m.reads('runner suite: globbed by node --test');
  await m.button('clear filters');
  await list('elm', 'oak', 'view', 'fig', 'pine');
  await m.tap('[data-node="read|browser"]');
  await list('view');
  await m.tap('[data-node="read|browser"]');
  await list('elm', 'oak', 'view', 'fig', 'pine');
  await m.done();
});

test('Tests lists a test file whose counts are not measured yet, as a suite file', async () => {
  const added = 'node/test/yew.test.mjs|behavior|A yew is evergreen.', key = Object.keys(TESTS).find((k) => k.includes('tests-authored.csv'));
  const m = await see('tests', { ...TESTS, [key]: TESTS[key] + table('path|kind|protects\n' + added).split('\n').slice(1).join('\n') });
  await m.reads('6 files ... suite 5 files, 1,210 tests declared ... npm test ... browser 1 file ... measured once on main [measured once on main, run by suite: 1 file] 1 ... measured once on main ... [Test count unavailable in yew: view details] — A yew is evergreen.');
  await testRows(m, 'elm', 'oak', 'view', 'fig', 'pine', 'yew');
  await m.tap('[data-test-metric="files"]');
  await m.reads('6 files ... 5 Suite files 1 Browser checks', () => m.el.querySelector('[data-test-tip-panel]'));
  await m.done();
});

test("Tests: a count opens what it counts, and a name opens its file among those shown", async () => {
  const m = await see('tests', TESTS), panel = (text) => m.reads(text, () => m.el.querySelector('[data-test-tip-panel]'));
  await until(() => m.part.testExplain, 'what is explained');
  await m.tap('[data-test-count="node/test/pine.test.mjs"]');
  await panel('pine 3 tests behavior ... Test names Grows Mounts [ ... smoke Falls');
  await m.tap('[data-test-count="node/test/oak.test.mjs"]');
  await panel('oak 1,200 tests gate ... parity same 2 comparisons Both agree ... fails when one is longer ... Both sort ... fails when one is late ... bound under It is short');
  await m.tap('[data-test-count="node/test/view.mjs"]');
  await panel('view Test count unavailable ... This browser');
  await m.tap('[data-test-metric="files"]');
  await panel('5 files ... 4 Suite files 1 Browser checks');
  await m.tap('[data-test-files-summary] button', '1');
  await testRows(m, 'view');
  await m.button('clear filters');
  await m.tap('[data-test-dim]', 'gate');
  await testRows(m, 'oak', 'fig');
  await m.tap('[data-test-row] [data-part="title"]', 'fig');
  await deckReads('2 / 2');
  await deckReads('test("Ripens", () => {});');
  await deckShut();
  await m.done();
});

test("Tests lists the runs the repositories declare, and what other repositories' checks compare", async () => {
  const none = await see('tests', { ...TESTS, [REGISTRY + ':state/configs.json']: { repos: {} } }, { token: true });
  await none.reads('How checks run ... No workflow runs are declared in the repositories read.');
  await none.done();
  const m = await see('tests', { ...TESTS, [REGISTRY + '@background:data/tests/latest.json']: 404,
    [REGISTRY + ':state/configs.json']: { repos: { 'mehrlander/home': { config: { estate: true, checking: { files: 'f.csv', comparisons: 'c.csv', as_of: '2026-12-03' } } } } },
    'mehrlander/home:.web-tools.json': { estate: true }, 'mehrlander/home:tools/ash.py': 'x', 
    'mehrlander/home:f.csv': table(`path|oracle|scope|blocks|stop_sites
tools/ash.py|a list|every row|the save|3
tools/fir.py|none|one file|nothing|0
tools/yew.py|a sum|every file|the merge|2`),
    'mehrlander/home:c.csv': table(`script|kind|term|requirement|a|a_mode|b|b_mode|failure|limit|unit
tools/ash.py|parity|same|Both agree|the rows|read|the names|read|one is late|a reason|stop site
tools/ash.py|bound|under|It is short|the cell|read|a number|given|it grows|that it is good|stop site
tools/box.py|parity|same|One box|a|run|b|run|c|d|stop site`),
    ...hub({ '.web-tools.json': { estate: true, checking: { execution: [{ workflow: '.github/workflows/grow.yml', job: 'one', step: 'Grow', purpose: 'Grows it.', limits: 'No fruit.', checks: [{ path: 'tools/leaf.py', purpose: 'a leaf' }] }] } },
      '.github/workflows/grow.yml': 'name: Grow\non: push\njobs:\n  one:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Grow\n        run: npm run grow\n' }) }, { token: true });
  await m.reads(`In the estate home 3 comparisons under 2 files · 3 files in its reading · unit: stop site · read 2026-12-03
    ash.py tools a list every row the save 3 stop sites [2 comparisons for tools/ash.py: view details] 2 comparisons ... box.py tools not in this repo's reading ... 1 comparison
    1 file in the reading has no comparison rows yet ... 1 file stops nowhere, so there is nothing to compare: fir.py
    How checks run ... Grow / one ... Grows it. ... Triggers: push npm run grow leaf.py : a leaf`);
  const link = (text) => m.all('a').find((a) => words(a) === text)?.href;
  assert.equal(link('Results on GitHub'), 'https://github.com/mehrlander/web-tools/actions/workflows/grow.yml');
  await m.tap('[data-estate-test-details]');
  await m.reads('ash.py ... Both agree the rows (read) against the names (read) fails when one is late ... It is short', () => m.el.querySelector('[data-test-tip-panel]'));
  await m.done();

  // A branch the reader names in the address, its file opened on that branch.
  const was = window.location.href;
  window.history.replaceState({}, '', '?checking=mehrlander/yard@draft:f.csv,c.csv');
  try {
    const o = await see('tests', { ...TESTS, 'mehrlander/yard@draft:.web-tools.json': { estate: true }, 'mehrlander/yard@draft:f.csv': 'path,oracle,scope,blocks,stop_sites\n',
      'mehrlander/yard@draft:c.csv': table(`script|kind|term|requirement|a|a_mode|b|b_mode|failure|limit|unit
tools/box.py|parity|same|One box|a|run|b|run|c|d|stop site`) });
    await o.reads('In the estate yard@draft laid over from the address, not the crawl 1 comparison');
    assert.match(o.all('a').map((a) => a.href).find((h) => h.endsWith('tools/box.py')), /^https:\/\/github\.com\/[^/]+\/yard\/blob\/draft\/tools\/box\.py$/);
    await o.done();
  } finally { window.history.replaceState({}, '', was); }
});

test('Tests: a lookup lists the files that read a path twelve at a time, each with its last cost', async () => {
  const names = Array.from({ length: 30 }, (_, i) => 'node/test/t' + String(i + 1).padStart(2, '0') + '.test.mjs'), path = 'lib/kits/sap.js';
  const run = { schema: 'web-tools-test-run/1', source: { repo: HUB, checkout_sha: 'a'.repeat(40), dirty: false }, runtime: { platform: 'linux', arch: 'x64', node: '22.0.0', concurrency: 2 },
    mode: 'full', complete: true, exit_code: 0, finished_at: '2026-12-01T12:00:00Z', wall_ms: 90000, sum_process_wall_ms: 120000,
    tests: names.map((p, i) => ({ path: p, elapsed_ms: 1500 + i, complete: true, exit_code: 0, files: [p, path], directories: [], missing: [], opaque: [] })) };
  const record = 'data/tests/runs/2026-12/1-1.json';
  const m = await see('tests', { ...TESTS, ...hub({ 'docs/tests-authored.csv': 'path,kind,protects\n' + names.map((p) => p + ',behavior,Holds.').join('\n') + '\n',
    'docs/tests.csv': 'path,test_count,method,runner,boot_smoke,test_names\n' + names.map((p) => p + ',1,pure,suite,,One').join('\n') + '\n', 'data/tests/reach.json': run }),
    [REGISTRY + ':state/configs.json']: { repos: {} }, [REGISTRY + '@background:data/tests/latest.json']: { schema: 'web-tools-test-measures/1', record }, [REGISTRY + '@background:' + record]: run }, { token: true });
  const look = (text) => { const i = m.el.querySelector('[data-test-observations] input'); i.value = text; i.dispatchEvent(new window.Event('input', { bubbles: true })); };
  const shown = (n) => until(() => m.all('[data-test-observed-row]').length === n, n + ' rows').catch(() => assert.equal(m.all('[data-test-observed-row]').length, n));
  await m.reads('30 suite files');
  look(path);
  await m.reads('30 linked test files, 0 more always run ... t01 ... 1.50 s');
  await shown(12);
  await m.button('Show 12 more');
  await shown(24);
  look('lib/kits/sap');
  await shown(12);
  await m.done();
});

// Six families of icons over three groups: one that does not read, a glyph three families share, a drawn mark with two others in its folder.
const MARK = (d, fill = 'currentColor') => `<svg xmlns="http://www.w3.org/2000/svg"><desc>${d}</desc><path fill="${fill}" d="M0 0h1v1z"/></svg>`;
const ICONS = { ...hub({ 'docs/icon-families.csv': table(`family|group|label|source|icon_column|name_column|doc
signs|emoji|Signs|docs/signs.csv|glyph|label|docs/SIGNS.md#the-signs
tools|phosphor|Tools|docs/tools.csv|icon|path|docs/tools.csv
moods|phosphor|Moods|docs/moods.csv|icon|value|
lost|phosphor|Lost ones|docs/lost.csv|icon|name|
marks|drawn|Marks|docs/marks/|||
projects|drawn|Projects|.web-tools.json|||`),
  'docs/vocabularies.csv': table(`registry|property|value|label|gloss
icon-families|group|drawn|Drawn marks|a picture
icon-families|group|phosphor|Phosphor glyphs|a font
icon-families|group|emoji|Emoji|a character
signs|glyph|disc|Toss|a render of a branch
signs|glyph|♥️|Heart|a kind word`),
  'docs/registries.csv': 'id,path\nsigns,docs/signs.csv\n', 'docs/properties.csv': 'registry,property\n',
  'docs/signs.csv': 'glyph,label\ndisc,Throw it\n♥️,Thank you\ndisc,Pack it\n', 'docs/SIGNS.md': '# Signs\n\n## The signs\n\nWhat each is.\n',
  'docs/tools.csv': 'icon,path\nph-saw,pages/cut.html\nph-leaf,tools/rake.py\n♥,tools/love.py\nph-saw,tools/trim.py\n',
  'docs/moods.csv': 'scale,value,icon\nday,calm,ph-leaf\nnight,calm,ph-moon\nday,brisk,ph-saw\n', 'docs/lost.csv': 502,
  'pages/pages.csv': 'href,title,note\ncut.html,Cutting board,Cuts to size.\n', 'docs/outposts.csv': 'id,title\n', 'docs/CONVERSATION.md': '# C\n',
  'docs/marks/barn.svg': MARK('A barn.'), 'docs/marks/pond.svg': MARK('A pond.', '#08f'),
  'docs/marks/alternatives/barn.tall.svg': MARK('A taller barn.'), 'docs/marks/alternatives/barn.red.svg': MARK('A red one.', 'red'),
  '.web-tools.json': { estate: true, projects: [{ path: 'projects/zinc', label: 'Zinc', icon: 'ph-flask' }, { path: 'projects/amber', label: 'Amber' }] } }),
  [REGISTRY + ':state/configs.json']: { repos: {} } };

test('Icons lists each family under its group, what shares a glyph first, and a search leaves the families it finds', async () => {
  const m = await see('icons', ICONS, { token: true });
  await m.reads(`8 icons 12 uses 3 icons with more than one use ... Cutting board , tools/trim.py Tools brisk Moods ... Heart Signs tools/love.py Tools ... tools/rake.py Tools calm Moods
    Drawn marks Marks 2 marks/ barn [2 alternatives] pond Projects 1 .web-tools.json web-tools Zinc
    Phosphor glyphs Tools 4 tools.csv ... Cutting board +2 others tools/rake.py +1 other ♥ tools/love.py +1 other tools/trim.py +2 others Moods 3 moods.csv calm day +1 other calm night brisk +2 others Lost ones 0 lost.csv Not read.
    Emoji Signs 2 signs.csv ... Toss ... Heart +1 other`);
  const to = (sel) => m.all(sel).map((a) => a.getAttribute('href').replace('https://github.com/mehrlander/web-tools/', ''));
  assert.deepEqual(to('[data-icon-family-source]').slice(0, 2), ['blob/main/docs/marks', 'blob/main/.web-tools.json'], 'a folder and a file');
  assert.ok(to('[data-icon-doc]').includes('blob/main/docs/SIGNS.md#the-signs'), 'the section that says what the signs are');
  m.type('cut.html');
  await m.reads('1 icon 1 use ... Phosphor glyphs Tools 1 tools.csv [About these icons: tools.csv] Cutting board +2 others');
  assert.ok(!/Moods \d|Marks|Emoji/.test(words(m.el)), 'no family without a match: ' + words(m.el));
  await m.done();
});

test("An icon's card says what it is, where it stands, what it is used for and what else wears it", async () => {
  const m = await see('icons', ICONS, { token: true }), card = () => m.el.querySelector('#map-icon-tip');
  await m.reads('barn [2 alternatives] ... web-tools Zinc ... Heart +1 other');
  const opens = async (family, name, text) => {
    await until(() => m.all(`[data-at="icons-${family}"] [data-part="item"]`).find((b) => words(b).includes(name)), name).then((b) => b.click());
    await m.reads(text, card);
    return [...card().querySelectorAll('a')].map((a) => a.getAttribute('href').replace('https://github.com/mehrlander/web-tools/blob/main/', ''));
  };
  await opens('signs', 'Toss', 'Toss Signs · U+1F94F a render of a branch signs.csv Used for Throw it Pack it Find in code');
  await opens('signs', 'Heart', 'Heart Signs · U+2665 U+FE0F a kind word signs.csv Used for Thank you Also used by Tools: tools/love.py Find in code');
  assert.deepEqual(await opens('tools', 'Cutting', 'Cutting board Tools · ph-saw Cuts to size. tools.csv Also used by Tools: tools/trim.py Moods: brisk'),
    ['https://phosphoricons.com/?q=saw', 'docs/tools.csv']);
  assert.ok((await opens('moods', 'brisk', 'brisk Moods · ph-saw moods.csv Also used by Tools: Cutting board Tools: tools/trim.py')).includes('docs/moods.csv?plain=1#L4'), 'the row it stands in');
  assert.deepEqual(await opens('marks', 'barn', 'barn Marks barn.svg Alternatives tall A taller barn. red A red one.'),
    ['docs/marks/barn.svg', 'docs/marks/alternatives/barn.tall.svg', 'docs/marks/alternatives/barn.red.svg']);
  await opens('marks', 'pond', 'pond Marks pond.svg');
  await until(() => [...card().querySelectorAll('img')].some((i) => drawn(i) && i.src.startsWith('data:image/svg')), 'a picture in its own colours');
  await opens('projects', 'Zinc', 'Zinc Projects · web-tools · ph-flask .web-tools.json');
  await m.done();
});

// Thirty-one lists beside the coded units, two of them out of the alphabet's order.
const MANY = Array.from({ length: 30 }, (_, i) => String(30 - i).padStart(2, '0'));
const LISTS = { ...UFILES, [HUB + ':data/ui-units/units.csv']: csv([...UNITS, ...MANY.map((n) => ['web-tools:pages/n' + n, 'aaa1111', 'web-tools', '3', '', 'page', '', 'Note ' + n, '', 'pages/n' + n + '.html'])]),
  [HUB + ':data/ui-units/coded.csv']: csv([...CODED, ...MANY.map((n) => ['web-tools:pages/n' + n, 'tabs;lede', 'list', 'same', 'make', '', '', '', '', 'house', '', '', '', ''])]) };

test('Model lists its terms as a tree over their cards: a tap, a swipe and full screen move both', async () => {
  const m = await see('model', LISTS, { app: { goMapTab(t) { this.mapTab = t; } } });
  await m.reads('Shell bars and buttons around a page Page has one pattern Pattern parts, arranged Single object List and detail ... Host Part objects, arranged Frame eleven controls List Detail ... Object in or over the page Simple Figure Document Fields Tool Collection of objects List Card grid Grid Deck page');
  const root = await until(() => m.el.querySelector('[data-model-root]'), 'the strip');
  const strip = await until(() => m.frame.stripAt(root), 'the cards');
  // The rows in reading order: each has a card, and each card a row.
  assert.deepEqual(m.all('[data-model-root] [data-row]').map((r) => r.dataset.row), [...strip.slides()].map((c) => c.id));
  assert.deepEqual(m.all('[data-model-root] [data-row]:not([data-row^="level:"])').filter((r) => !r.querySelector('svg')?.childElementCount).map(words), [], 'a named term without its sketch');
  const picked = () => m.all('[data-model-root] [aria-selected="true"]').map((r) => r.dataset.row);
  const label = m.all('[role="treeitem"]').find((r) => words(r).startsWith('Shell'));
  assert.deepEqual([label.hasAttribute('data-row'), label.getAttribute('aria-disabled')], [false, 'true'], 'Shell is a label');
  const card = () => [...m.el.querySelectorAll('[data-model-card]')].find((c) => c.dataset.modelCard === m.part.modelSel);
  const shows = async (key, text) => {
    await until(() => m.part.modelSel === key && card(), key + ' picked');
    await m.reads(text, card);
    await until(() => picked().join() === key, key + ' marked alone in the tree');
  };
  const pick = (key) => m.tap(`[data-model-root] [data-row="${key}"]`);
  await shows('level:pattern', 'the setup of a whole page');
  assert.equal(m.address().term, undefined, 'the first card leaves the address alone');
  await pick('dim:frame');
  await shows('dim:frame', 'Eleven parts how the reader chooses ... Controls pages and tabs with it Tabs ... Lede ... Test: it names the rows ... 31 Search box ... 1 Count chips ... 0');
  assert.equal(m.address().term, 'dim:frame');
  await pick('level:collection');
  await shows('level:collection', 'a run of items, each an object Items Object each item ... List 32 Card grid 0');
  const lit = () => m.all('[data-model-root] [data-lit]').map((e) => e.dataset.row || e.dataset.modelGo);
  const over = (el) => el.dispatchEvent(Object.assign(new window.Event('pointerover', { bubbles: true }), { pointerType: 'mouse' }));
  over(card().querySelector('[data-model-go="body:grid"]'));
  assert.deepEqual([...new Set(lit())], ['body:grid'], 'the row and the chip of the term under the mouse');
  assert.ok(lit().length > 1);
  (await until(() => card().querySelector('[data-model-go="body:list"]'), 'the chip List')).click();
  await shows('body:list', `Collection rows or entries, read by scanning
    ... 32 pages and tabs hold this object alone Show on the Pages tab Map: Two Note 01 Note 02 Note 03 ... Note 23 and 8 more`);
  // A swipe, once the strip has come to the card picked.
  const track = card().closest('section').parentElement, at = strip.slides().findIndex((c) => c.id === 'body:list');
  await until(() => track.scrollLeft === at * track.clientWidth, 'the strip at List');
  track.scrollTo({ left: (at + 1) * track.clientWidth });
  await shows('body:card-grid', 'one card per item ... 0 pages and tabs hold this object alone');
  assert.equal(card().querySelector('[data-model-units]'), null, 'no way to pages there are none of');
  // Full screen: a slide moves the list, and closing leaves the last card read.
  m.el.querySelector('[data-model-root] [data-swipe-cards]').click();
  await deckReads('Card grid');
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await until(() => picked().join() === 'body:grid', 'the row of the card slid to');
  await deckShut();
  await shows('body:grid', 'column headers');
  await pick('body:list');
  await shows('body:list', 'Show on the Pages tab');
  card().querySelector('[data-model-units]').click();
  await m.reads('Job All 32');
  // A link made to a term the tree had before opens the one that took its place.
  window.__app.mapTab = 'model';
  m.part.addressed({ term: 'part:item' });
  await shows('level:collection', 'a run of items');
  // A link to a control of the frame opens Frame's card at it.
  window.__app.mapTab = 'model';
  m.part.addressed({ term: 'frame:lede' });
  await shows('dim:frame', 'Lede');
  assert.match(words(await until(() => card().querySelector('[data-model-at]'), 'the control named')), /^Lede/);
  card().querySelector('[data-model-units="frame:lede"]').click();
  await m.reads('Job All 31');
  await m.done();
});

// The panel a tapped mark opens, and a tap on the mark of that key in a chart.
const mark = (m, chart, key) => m.tap(`[data-diagram="${chart}"] [data-node="${key}"]`);
const markTip = (m, text) => m.reads(text, () => m.el.querySelector('[data-map-node-tip]'));
const names = (m, chart, sel = '[data-node]') => m.all(`[data-diagram="${chart}"] ${sel}`).map((e) => e.getAttribute('aria-label') || words(e));
// What the page scrolls to for `act`.
async function scrollsTo(act) {
  const P = window.Element.prototype, was = P.scrollIntoView, went = [];
  P.scrollIntoView = function () { went.push(this); };
  try { await act(); return words(await until(() => went[0], 'the page to scroll')); } finally { P.scrollIntoView = was; }
}
// Some charts are drawn once their column has a width.
const widths = (t) => {
  globalThis.ResizeObserver = window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  t.after(() => { delete globalThis.ResizeObserver; delete window.ResizeObserver; });
};
// How far along its row a mark or a label stands.
const across = (el) => +(el.querySelector('circle, path')?.getAttribute('cx') || el.querySelector('path')?.getAttribute('d').match(/M([\d.]+)/)[1]);

test('a chart in time stands each thing at its own hour or month, and a tap says what it is', async (t) => {
  widths(t);
  const TZ = process.env.TZ;
  t.after(() => { if (TZ === undefined) delete process.env.TZ; else process.env.TZ = TZ; });
  process.env.TZ = 'Etc/GMT+3';
  const m = await see('scheduled', { [REGISTRY + ':data/design/scheduled-tasks.csv']: table(`id|keeps|watches|runner|entry|schedule|with|authority|budget|findings_to|status
dawn|k|w|hosted|${HUB}@main:.github/workflows/test.yml|0 6 * * *||ingest||none|on
weekly|k|w|hosted|${HUB}@main:.github/workflows/test.yml|0 18 * * 1||ingest||none|off
often|k|w|daemon|x|30 0,12 * * *||observe||none|on
ready|k|w|session-start|x|||observe||none|on`), [REGISTRY + ':data/design/scheduled-task-stages.csv']: 'task,order,stage\n', [REGISTRY + ':state/scheduled-tasks.json']: { tasks: {} },
    [REGISTRY + '@background:state/scheduled-daemon.json']: {}, ...committed('.github/workflows/test.yml', 'docs/harness.csv', 'docs/commit-rules.csv') }, { token: true });
  const chart = 'map-scheduled-day', task = (id) => m.el.querySelector(`[data-diagram="${chart}"] [data-node="task:${id}"]`);
  await m.reads('on 3 ... off 1 every day some days ... GitHub Actions 2 due times, each started within the hour [dawn] [weekly] Lenovo 1 [often] often ... Claude Code SessionStart hook 1 ready');
  // This reader's hours are three behind UTC: 6 there is 3 here, 18 is 15.
  const hour = (el) => { const [six, noon] = ['6 AM', '12 PM'].map((h) => +[...m.el.querySelectorAll(`[data-diagram="${chart}"] text`)].find((t) => t.textContent === h).getAttribute('x') - 3); return Math.round(6 + (el - six) / (noon - six) * 6); };
  assert.equal(hour(across(task('dawn'))), 3);
  assert.equal(hour(across(task('weekly'))), 15);
  const filled = (id) => [...task(id).querySelectorAll('circle')].at(-1).getAttribute('fill') === 'currentColor';
  assert.deepEqual([filled('dawn'), filled('weekly')], [true, false], 'a ring where it runs on some days');
  assert.equal(task('often').querySelectorAll('path').length, 2, 'a tick at each start');
  await mark(m, chart, 'task:often');
  await markTip(m, 'often ... Lenovo · on ... Show in the list');
  // A press between dots takes the nearest, and its card names the others in reach.
  const at = (id, left) => task(id).querySelectorAll('circle').forEach((c) => { c.getBoundingClientRect = () => ({ left, top: 0, width: 20, height: 20 }); });
  at('dawn', 0); at('weekly', 14);
  task('weekly').dispatchEvent(new window.MouseEvent('click', { bubbles: true, clientX: 14, clientY: 10 }));
  await markTip(m, 'dawn ... weekly ... Show in the list');
  m.el.querySelector('[data-node-near]').click();
  await markTip(m, 'weekly ... dawn ... Show in the list');
  // A Tuesday: the weekly task leaves the chart, its key and the list.
  m.part.schedDate = '2026-12-29';
  await m.reads('Tuesday, 3 tasks ... on 3 ... GitHub Actions 1');
  assert.deepEqual(m.all('[data-sched-task]').map((r) => r.dataset.schedTask).sort(), ['dawn', 'often', 'ready']);
  await m.done();

  const h = await see('tools', { ...TOOLS, ...hub({ 'docs/harness-tools.csv': table(`harness|name|family|summary|version|arrived|basis|evidence|first_use|first_use_session
claude-code|Bash|built-in|Runs a command|1.0|2025-03-01|changelog|https://x.test/log||
claude-code|Read|built-in|Reads a file||2025-03-09|first-use|https://x.test/s||
claude-code|Fetch|connector|Gets a page|2.0|2026-01-05|changelog-mention|https://x.test/log||
claude-code|Lost|built-in|Has no date||||||
codex|shell|built-in|Runs one there||2025-06-01|first-use|https://x.test/s||`) }) });
  await h.reads('Tools a month Released, or first mentioned No release date, first called');
  assert.deepEqual(names(h, 'map-tools-arrivals').map((n) => n.replace(/ tools?/, '')), ['Claude Code, Mar 2025: 2, 1 by release or first mention, 1 by first call', 'Claude Code, Jan 2026: 1, 1 by release or first mention', 'Codex, Jun 2025: 1, 1 by first call']);
  await h.reads('1 undated');
  await mark(h, 'map-tools-arrivals', 'claude-code|2025-03');
  await markTip(h, 'Claude Code · Mar 2025 2 tools Read, Bash Show in the list');
  await h.done();

  const life = LIFE[HUB + ':docs/environment/lifetimes.json'];
  const w = await see('lifetimes', { [HUB + ':docs/environment/lifetimes.json']: { ...life, week: { ...life.week, bars: [...life.week.bars, { lane: 'github', from: 0, to: 2, label: 'rest', ev: { nap: 'kept' } }] } } });
  await w.reads('Two days in one environment ... rest');
  const [mon, tue] = ['Mon', 'Tue'].map((d) => +w.all('[data-diagram="map-lifetimes-week"] text').find((e) => e.textContent === d).getAttribute('x'));
  const long = (label) => +w.all('[data-diagram="map-lifetimes-week"] text').find((e) => e.textContent === label).parentElement.querySelector('rect').getAttribute('width') / (tue - mon);
  assert.deepEqual([long('work'), long('rest')], [1, 2], 'one day and two');
  await w.done();
});

test('a chart of the harness counts each file and session once, and a tap goes to what it names', async (t) => {
  widths(t);
  // One file on two tools of an event, beside a command of its own.
  const greet = { type: 'command', command: 'python3 ${ROOT}/hooks/greet.py' };
  const m = await see('events', { ...HARNESS, ...hub({ 'skills/hooks/hooks.json': { hooks: { SessionStart: [{ hooks: [greet] }], PreToolUse: [{ matcher: 'Bash', hooks: [greet, { type: 'command', command: 'echo hi' }] }, { matcher: 'Read', hooks: [greet] }] } } }) });
  await m.reads('Environment build 1 file build · 1 ... Claude Code 2 files SessionStart · 1 PreToolUse · 2 ... Git');
  assert.match(await scrollsTo(() => mark(m, 'map-events-chain', 'git')), /^Git .*pre-commit/);
  await m.done();

  const s = await see('skills', { ...SKILLS, [REGISTRY + ':state/sessions.json']: { count: 40, rows: [], skillAttention: [{ path: 'zebra', count: 9, sessions: 7, last: '2026-12-03T00:00:00Z' }, { path: 'ant', count: 1, sessions: 1, last: '2026-12-02T00:00:00Z' }] } }, { token: true });
  await s.reads('Latest 40 sessions 10 or more 0 2 to 9 2 1 1 none 4 not loadable 1');
  await mark(s, 'map-skills-use', 'yours:zebra');
  await markTip(s, 'zebra Invoked in 7 of the latest 40 sessions, last 2026-12-03 stripes pages Show its card');
  await mark(s, 'map-skills-use', 'yours:moth');
  await markTip(s, 'moth Not invoked in the latest 40 sessions');
  await s.tap('[data-diagram="map-skills-use"] [data-pick="device"]');
  await s.reads('Latest 40 sessions 10 or more 0 2 to 9 0 1 1 none 0 not loadable 1');
  await s.done();

  const c = await see('context', CTX);
  await c.reads('When invoked [An ask]');
  await mark(c, 'map-context-moments', 'kit');
  await c.reads('A kit ... Sets it up.', () => c.el.querySelector('#map-ctx-tip'));
  await c.done();
});

test('a bar is as long as what it counts against the longest, and split by what it holds', async () => {
  const bars = (m, chart) => m.all(`[data-diagram="${chart}"] [style*="width"]`).map((e) => Math.round(parseFloat(e.style.width)));
  const parts = (m, chart) => m.all(`[data-diagram="${chart}"] [data-node]`).map((e) => +e.getAttribute('style').match(/flex: ?(\d+)/)[1]);
  const m = await see('peeves', PEEVES);
  await m.reads('Pages [Loud colour, ~55 sessions] [Bare link, ~9 sessions]');
  assert.deepEqual([bars(m, 'map-peeves-areas'), parts(m, 'map-peeves-areas')], [[100, 9], [55, 9, 3, 3]]);
  await m.done();
  const k = await see('kits', KITS);
  await k.reads(`On every page 1 On request 3 ... Pages [1 kit loaded on every page, Pages] [1 kit loaded on request, Pages] 2 ... Components [1 kit loaded on request, Components] 1 ... App shell ... 1 ... Other kits ... 1 Nothing`);
  await mark(k, 'map-kits-loaders', 'lib/alpineComponents/|no');
  await k.reads('1 of 4 kits ... Loaded by Components, on request');
  await mark(k, 'map-kits-loaders', 'lib/alpineComponents/|no');
  await until(() => !/Loaded by Components, on request/.test(words(k.el)), 'the pick let go');
  await k.done();
  const g = await see('glossary', { ...GLOSS, ...hub({ 'docs/glossary/terms.csv': table(`term|general|variants|cf|note
kiln|qualify|oven;stove|clay;bowl|Hot.
clay|yes|||
bowl|qualify||kiln|
rain|yes||snow|
snow|yes|||`), 'docs/glossary/stats.csv': 'term,uses,files,areas,marked,importance,scanned\n' + ['kiln', 'clay', 'bowl', 'rain', 'snow'].map((t) => t + ',2,1,1,0,0.4,40\n').join('') }) }, { host: 'docs' });
  await g.reads('kiln [beside] bowl clay rain [beside] snow');
  assert.deepEqual(g.all('[data-diagram="map-glossary-beside"] [role="group"] > div').map(words), ['kiln [beside] bowl clay', 'rain [beside] snow'], 'each term with those to read beside it');
  assert.match(await scrollsTo(() => mark(g, 'map-glossary-beside', 'clay')), /clay .*wet earth/);
  // On a phone the same tap leaves that box's terms, the one tapped first, until its chip is pressed.
  const wide = window.innerWidth, terms = () => g.all('[data-gloss-term]').map((e) => e.dataset.glossTerm);
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
  try {
    await mark(g, 'map-glossary-beside', 'clay');
    await until(() => terms().join() === 'clay,kiln,bowl', 'the box alone').catch(() => assert.deepEqual(terms(), ['clay', 'kiln', 'bowl']));
    await g.tap('[data-gloss-set]');
    await until(() => terms().length === 5, 'every term again');
  } finally { Object.defineProperty(window, 'innerWidth', { value: wide, configurable: true }); }
  await g.done();
});

test('Glossary shows a term nobody has counted yet, last when terms stand by use', async () => {
  const key = HUB + ':docs/glossary/stats.csv';
  const m = await see('glossary', { ...GLOSS, [key]: GLOSS[key].replace(/^clay,.*\n/m, '') });
  await m.reads('clay');
  m.choose('select', 'uses');
  await m.reads('kiln ... 12 uses ... bowl ... 2 uses ... clay');
  await m.done();
});

test('Relations draws the group of the pick, counts two joins of one pair, and a box opens its registry', async (t) => {
  widths(t);
  const m = await see('relations', hub({ 'docs/registries.csv': 'id,title,path,key\npages,Pages,p.csv,path\nkinds,Kinds,k.csv,kind\nroles,Roles,r.csv,role\nduo,Duo,d.csv,id\nmate,Mate,m.csv,id\n',
    'docs/properties.csv': 'registry,property,references,gloss\npages,kind,kinds,\npages,role,roles,\nduo,left,mate,\nduo,right,mate,\n' }));
  const lit = () => m.all('[data-diagram="map-relations"] text').filter(t => /primary/.test(t.getAttribute('class'))).map(t => t.textContent);
  await m.tap('[data-rel="e:duo:mate"]');
  await until(() => lit().join() === 'left → Mate,right → Mate', 'the lines of the mark picked');
  const cells = () => m.all('[data-node], td, button').filter((e) => e.getAttribute('aria-label') === 'Duo, left → Mate; Duo, right → Mate').map((e) => e.textContent.trim());
  assert.deepEqual(cells(), ['2']);
  assert.deepEqual(names(m, 'map-relations'), ['Duo ↗', 'Mate ↗']);
  const opened = [], open0 = window.open;
  window.open = (url) => { opened.push(url); };
  try { await mark(m, 'map-relations', 'mate'); await until(() => opened.length, 'the registry'); } finally { window.open = open0; }
  assert.deepEqual(opened, ['https://github.com/mehrlander/web-tools/blob/main/m.csv']);
  await m.done();
});

test('a policy backed by the writing rules draws each rule of the document in the circle of its section', async () => {
  const text = POLICY[HUB + ':docs/house-policies.md'].replace('QUALIFIED-WRITING.md)', 'QUALIFIED-WRITING.md#reach)');
  const m = await see('policy', { ...POLICY, [HUB + ':docs/house-policies.md']: text });
  await m.tap('[data-part="item"]', 'Plain words');
  const figure = () => m.el.querySelector('[data-diagram="map-qw-venn"] svg');
  await until(figure, 'the figure');
  assert.match(one([...figure().querySelectorAll('text')].map((e) => e.textContent).join(' ')), /Reach 1 Name it 2 Hold on Weight 3 Weigh it$/);
  await m.done();
});

// jsdom lays nothing out, so each box is given its place: a pane 700px tall
// whose content ends in 32px of padding, and a strip `over` px down it.
test('A strip takes what the pane has left under a notice that arrives late, down to the pane\'s end', async () => {
  const seen = [], RO = window.ResizeObserver;
  window.ResizeObserver = class { constructor(fn) { this.fn = fn; } observe(el) { seen.push([el, this.fn]); } disconnect() {} };
  const m = await see('peeves', PEEVES);
  try {
    const pane = document.body.appendChild(document.createElement('div'));
    pane.dataset.mapPane = '';
    pane.innerHTML = '<div style="padding-bottom: 32px"><section><div></div></section></div>';
    const root = pane.querySelector('section > div');
    let over = 100;
    root.getBoundingClientRect = () => ({ top: over });
    root.getClientRects = () => [1];
    Object.defineProperty(pane, 'clientHeight', { value: 700 });
    const now = () => [root.style.height, root.style.marginBottom];
    m.frame.fitOnResize(root, 320);
    assert.deepEqual(now(), ['600px', '-32px'], 'to the end of the pane, over its padding');
    const heard = seen.filter(([el]) => el === pane || pane.contains(el));
    assert.ok(heard.some(([el]) => el === pane.firstElementChild), 'what the pane holds is watched');
    over = 196;
    heard[0][1]();
    await until(() => now()[0] === '504px', 'the notice to take its height from the strip');
    over = 500;
    heard[0][1]();
    await until(() => now()[0] === '320px', 'the least height it takes');
    pane.remove();
  } finally { window.ResizeObserver = RO; await m.done(); }
});
