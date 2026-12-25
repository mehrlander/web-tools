// gh-boot.js's pageLoads: the files a page's boot block names, which the boot
// requests together with its own. Run against a stand-in for the document, and
// against every page here that boots through lib/entry.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { repoRoot } from '../repo-root.mjs';

const boot = readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8');
const src = /^function pageLoads\(doc\) \{[\s\S]*?^\}/m.exec(boot)?.[0];
const pageLoads = new Function(`${src}; return pageLoads;`)();
const read = (html) => pageLoads(new JSDOM(html).window.document);

test('it reads the boot block, in order, and leaves out what may not run', () => {
  assert.deepEqual(read(`<script type="module">
  await gh.load('before/entry.js');
  await import('https://mehrlander.github.io/web-tools/lib/entry.js');
  await gh.load('kits/a.js');   // a note
  await gh.load("alpineComponents/b.js");
  await gh.load('kits/a.js');
  // await gh.load('kits/commented.js');
  if (!gh.save) await gh.load('gh-store.js');
  async function later() {
    await gh.load('kits/later.js');
  }
  await gh.load(\`kits/\${name}.js\`);
  await gh.load('alpine-bundle.js');
</script>`), ['kits/a.js', 'alpineComponents/b.js', 'alpine-bundle.js']);
});

test('a page with no boot block gives nothing', () => {
  assert.deepEqual(read('<script>await gh.load("kits/a.js")</script><script type="module" src="x.js"></script>'), []);
  assert.deepEqual(pageLoads(null), []);
});

test('the boot requests them once gh-auth.js has loaded, and never waits on them', () => {
  const at = boot.indexOf("if (step.path === 'gh-auth.js')"), block = boot.slice(at, at + 500);
  assert.match(block, /pageLoads\(document\)/);
  // `run`, or a pre-build whose files carry no comments would leave each to the network.
  assert.match(block, /gh\.get\(gh\.loadBase \+ p, \{ run: true \}\)\.catch\(\(\) => \{\}\)/);
});

test('every path it reads from a page here is a file under lib/', () => {
  const walk = (d) => readdirSync(path.join(repoRoot, d), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith('.html') ? [`${d}/${e.name}`] : []);
  let pages = 0;
  for (const p of [...walk('pages'), ...walk('lib/kits/demos')]) {
    const html = readFileSync(path.join(repoRoot, p), 'utf8');
    if (!html.includes('lib/entry.js')) continue;
    const found = read(html);
    if (found.length) pages++;
    for (const f of found) assert.ok(existsSync(path.join(repoRoot, 'lib', f)), `${p} loads ${f}`);
  }
  assert.ok(pages > 20, `${pages} pages read`);
});
