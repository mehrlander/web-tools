// Action icons: find each Phosphor glyph a control wears, pair it with the
// control's label, and hold the pair to docs/action-icons.csv, the family that
// gives each action one glyph.
//
// A use is a `ph-<name>` class on a glyph the family declares, found in one of
// two places: inside a <button> or <a> whose opening tag the scan can read, or
// in a JavaScript object that also has a `title:`, `label:` or `aria:` key
// (the shape swipe-deck actions and app.js toolbars take). The label is the
// control's aria-label, else its title, else its visible text; a bound label
// (`:title`, `x-text`) is read as written, which is still enough to find a
// literal word in it.
//
// Four findings, each chosen because it can be settled from the source alone:
//   other-action  the label names another member's action, by that member's
//                 `words` pattern, and not the glyph's own action;
//   in-app-link   the leaving-the-app glyph (the `leaves` member) sits on an
//                 <a> whose literal href stays in the app (relative, `#` or
//                 `?`) and that does not open a new tab. A JavaScript action
//                 has no href, so only its label is checked;
//   retired       a glyph a member retires, with a label naming that
//                 member's action;
//   status-mark   a member's glyph on a status mark: an icon outside any
//                 control that names itself to a reader, by role="img", an
//                 aria-label or a data-title-tip on its own tag or on a
//                 wrapper whose only child it is. A mark that wears an
//                 action's glyph reads as that action's button.
//
//   node node/build/action-icons.mjs [root] [--uses] [--json]
// prints the findings for a checkout (default: this one); --uses prints every
// use instead, as CSV, for an inventory.

import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from './registries-load.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const hub = path.resolve(here, '..', '..');

export const loadFamily = (root = hub) =>
  parseCsv(readFileSync(path.join(root, 'docs', 'action-icons.csv'), 'utf8'))
    .map(r => ({ ...r, re: new RegExp(r.words, 'i') }));

// Files a consumer's controls live in: HTML and JavaScript, less built,
// vendored and data bundles.
const SKIP = /(^|\/)(dist|node_modules|vendor|data)\/|\.min\.js$|(^|\/)data\.js$/;
// In this checkout, the app's own folders; in another, the whole tree.
export const HUB_DIRS = ['app', 'lib', 'pages'];
export const listFiles = (root, dirs = path.resolve(root) === hub ? HUB_DIRS : []) =>
  execFileSync('git', ['-C', root, 'ls-files', '-z', '--', ...(dirs.length ? dirs : ['.'])], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\0').filter(f => /\.(html|m?js)$/.test(f) && !SKIP.test(f));

// The opening tag that starts at i, read with quotes respected, since Alpine
// attributes carry `>` inside `=>`.
const openTag = (s, i) => {
  let q = null;
  for (let j = i + 1; j < s.length && j < i + 4000; j++) {
    const c = s[j];
    if (q) { if (c === q) q = null; }
    else if (c === '"' || c === "'" || c === '`') q = c;
    else if (c === '>') return s.slice(i, j + 1);
  }
  return null;
};
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)')`));
  return m ? (m[2] ?? m[3]) : null;
};
const text = h => h.replace(/<[^>]*>/g, ' ').replace(/icon\([^)]*\)|\bph-[\w-]+/g, ' ').replace(/\$\{[^}]*\}/g, ' ').replace(/\s+/g, ' ').trim();

// The <button> or <a> that contains position at, if its tag is still open there.
const container = (s, at) => {
  const back = s.slice(Math.max(0, at - 1500), at);
  const opens = [...back.matchAll(/<(button|a)(?=[\s>])/g)];
  for (let k = opens.length - 1; k >= 0; k--) {
    const o = opens[k], el = o[1], start = Math.max(0, at - 1500) + o.index;
    if (new RegExp(`</${el}>`).test(s.slice(start, at))) return null;
    const tag = openTag(s, start);
    if (!tag) return null;
    const end = s.indexOf(`</${el}>`, start + tag.length);
    const inner = end > 0 && end - start < 3000 ? s.slice(start + tag.length, end) : '';
    return { el, tag, inner };
  }
  return null;
};

// An object literal's label keys on the glyph's own line or the two after it.
const objectLabel = (s, at) => {
  const lineStart = s.lastIndexOf('\n', at) + 1;
  let end = lineStart;
  for (let n = 0; n < 3 && end >= 0; n++) end = s.indexOf('\n', end + 1);
  const span = s.slice(lineStart, end < 0 ? s.length : end);
  if (!/\bicon\s*:/.test(span)) return null;
  const m = span.match(/\b(?:aria|label|title)\s*:\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/);
  return m ? (m[1] ?? m[2] ?? m[3]) : null;
};

// The opening tag that contains position at, or null when at sits in text.
const ownTag = (s, at) => {
  const lt = s.lastIndexOf('<', at);
  if (lt < 0 || s.lastIndexOf('>', at) > lt || !/^<[a-z]/i.test(s.slice(lt, lt + 2))) return null;
  return openTag(s, lt);
};
// A wrapper whose opening tag ends just before the icon's, with nothing but
// space between, and whose next tag after the icon closes it.
const soleWrapper = (s, at) => {
  const lt = s.lastIndexOf('<', at), gt = s.lastIndexOf('>', lt - 1);
  if (gt < 0 || s.slice(gt + 1, lt).trim()) return null;
  const open = s.lastIndexOf('<', gt);
  if (open < 0 || s[open + 1] === '/') return null;
  const tag = openTag(s, open);
  if (!tag || open + tag.length !== gt + 1) return null;
  const el = (tag.match(/^<([a-z][\w-]*)/i) || [])[1];
  if (!el || /^(button|a|template)$/i.test(el)) return null;
  const close = s.indexOf('>', at), after = s.slice(close + 1, close + 200);
  return new RegExp(`^\\s*(</i>)?\\s*</${el}>`, 'i').test(after) ? tag : null;
};
// In order of preference for the label: a mark's words before its role.
const MARK = [['title-tip', t => attr(t, 'data-title-tip') ?? attr(t, ':data-title-tip')],
  ['aria-label', t => attr(t, 'aria-label') ?? attr(t, ':aria-label')],
  ['role', t => attr(t, 'role') === 'img']];
// A tag that takes a tap although it is neither <button> nor <a>: a click
// handler, a button role, a tab stop, a <label for> (a drawer toggle) or a
// pointer cursor (a handler bound from script, as repo-atlas's export chip).
const tappable = t => /(^|\s)(@click|x-on:click|onclick|tabindex|for)\s*=|role\s*=\s*["']button|\bcursor-pointer\b/.test(t);
// How a glyph outside a control names itself, or null. A tappable own tag or
// wrapper makes the glyph a control's, so it is not a mark.
const markLabel = (s, at) => {
  const tags = [ownTag(s, at), soleWrapper(s, at)].filter(Boolean);
  if (tags.some(tappable)) return null;
  for (const [by, get] of MARK) for (const tag of tags) { const v = get(tag); if (v) return { by, label: v === true ? '' : v }; }
  return null;
};

const lineOf = (s, at) => s.slice(0, at).split('\n').length;

export const glyphsOf = family => [...new Set(family.flatMap(f => [f.glyph, ...(f.retires ? f.retires.split(';') : [])]))];
export function scan(root, family = loadFamily(), dirs) {
  const names = glyphsOf(family).map(g => g.replace(/^ph-/, '')).join('|');
  const re = new RegExp(`\\bph-(${names})(?![\\w-])`, 'g');
  const uses = [];
  for (const file of listFiles(root, dirs)) {
    const s = readFileSync(path.join(root, file), 'utf8');
    for (const m of s.matchAll(re)) {
      const glyph = 'ph-' + m[1], line = lineOf(s, m.index);
      const c = container(s, m.index);
      let label = null, href = null, via = null;
      if (c) {
        via = c.el;
        label = attr(c.tag, 'aria-label') ?? attr(c.tag, 'title') ?? attr(c.tag, ':aria-label') ?? attr(c.tag, ':title') ?? (text(c.inner) || null);
        href = c.el === 'a' ? attr(c.tag, 'href') : null;
        if (href != null && attr(c.tag, 'target') === '_blank') href = null;
      } else {
        label = objectLabel(s, m.index);
        if (label != null) via = 'object';
        else {
          const mk = markLabel(s, m.index);
          if (mk) { via = 'mark'; label = mk.label || `(${mk.by})`; }
        }
      }
      if (!via) continue;
      uses.push({ file, line, glyph, via, label: label ?? '', href: href ?? '' });
    }
  }
  return uses;
}

const IN_APP = /^(#|\?|\.{0,2}\/(?!\/)|[\w.-]+\.html)/;
// A label that switches with state (a ternary) names two actions by design.
const switches = l => /\?[^?]*:/.test(l) && /['"`]/.test(l);
export function findings(uses, family = loadFamily()) {
  const byGlyph = Object.fromEntries(family.map(f => [f.glyph, f]));
  const out = [];
  for (const u of uses) {
    const own = byGlyph[u.glyph], label = switches(u.label) ? '' : u.label;
    if (u.via === 'mark') {
      if (own && !switches(u.label)) out.push({ ...u, kind: 'status-mark', action: own.action, names: 'a status, not the action' });
      continue;
    }
    if (own && label && !own.re.test(label)) {
      const other = family.find(f => f !== own && f.re.test(label));
      if (other) out.push({ ...u, kind: 'other-action', action: own.action, names: other.action });
    }
    if (!own && label) {
      const from = family.find(f => f.retires.split(';').includes(u.glyph) && f.re.test(label));
      if (from) out.push({ ...u, kind: 'retired', action: from.action, names: `${from.action}, whose glyph is ${from.glyph}` });
    }
    if (own?.leaves === 'yes' && u.via === 'a' && u.href && IN_APP.test(u.href))
      out.push({ ...u, kind: 'in-app-link', action: own.action, names: 'an address in the app' });
  }
  return out;
}

export const key = f => `${f.file}:${f.glyph}:${f.kind}:${f.label}`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const root = path.resolve(args.find(a => !a.startsWith('--')) ?? hub);
  if (!existsSync(root)) throw new Error(`${root} does not exist`);
  const uses = scan(root);
  const csv = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  if (args.includes('--uses')) {
    console.log('file,line,glyph,via,label,href');
    for (const u of uses) console.log([u.file, u.line, u.glyph, u.via, u.label, u.href].map(csv).join(','));
  } else {
    const f = findings(uses);
    if (args.includes('--json')) console.log(JSON.stringify(f, null, 2));
    else for (const x of f) console.log(`${x.file}:${x.line} ${x.glyph} (${x.action}) ${x.kind}: "${x.label}"${x.href ? ` href=${x.href}` : ''} names ${x.names}`);
    console.error(`${f.length} finding(s) over ${uses.length} use(s) in ${root}`);
  }
}
