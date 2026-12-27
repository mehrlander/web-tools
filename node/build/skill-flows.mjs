#!/usr/bin/env node
// data/skill-flows/, written from the Process section of each skills/*/SKILL.md.
//
// A skill whose Process section is a numbered list, every item opening with a
// bold name, gets data/skill-flows/<skill>.json in the flow/1 format
// (pages/flow.html states it): one step per numbered item, labelled with the
// item's bold name, glossed with the item's first sentence, and one artifact
// per file the item links. `more` holds the rest of the item, a line each:
// its remaining sentences, then each nested bullet as `- words` and each line
// of nested code as a code span.
// Every word in a file is the skill's; the generator adds none. The one lane
// is the skill itself, since a Process section names no actors.
//
// data/skill-flows/index.json lists the skills drawn and, under `undrawn`,
// each skill that has a Process section and no file, with the reason, so a
// later edit to the skill can name its steps:
//   unnamed     a numbered list in which at least one item opens without a bold name
//   unnumbered  a Process section with no numbered list
//
// A flow file whose skill no longer qualifies is deleted.
//
// --check compares bytes and writes nothing, which is what
// derived-artifacts.test.mjs runs.

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const OUT = 'data/skill-flows';
const HUB = 'mehrlander/web-tools';

// The Process section's lines: from `## Process` to the next `## ` heading.
// A fence at the margin is left out (it holds a diagram or a sample, never a
// step); a fence indented under an item stays, for numbered().
export function processLines(text) {
  const out = [];
  let on = false, fence = false;
  for (const line of text.split('\n')) {
    if (/^```/.test(line)) { if (on) fence = !fence; continue; }
    if (!fence && /^## /.test(line)) { if (on) break; on = /^## Process\s*$/.test(line); continue; }
    if (on && !fence) out.push(line);
  }
  return on || out.length ? out : null;
}

// The numbered items at the list's top level: an item runs until the next
// item or a line that is not indented. `text` is the item's own paragraph on
// one line; `sub` holds what is nested under it, a bullet as `- words` and a
// line of fenced code as a code span, each continued line joined to its own.
export function numbered(lines) {
  const items = [];
  let cur = null, fence = false, bullet = false, plainSub = false;
  for (const line of lines) {
    const m = !fence && line.match(/^(\d+)\.\s+(.*)$/);
    if (m) { cur = { n: Number(m[1]), text: m[2].trim(), sub: [] }; items.push(cur); bullet = false; continue; }
    if (!cur) continue;
    if (!fence && !line.trim()) { bullet = false; plainSub = false; continue; }
    if (/^\s+```/.test(line)) { fence = !fence; bullet = false; continue; }
    if (fence) { if (line.trim()) cur.sub.push('`' + line.trim() + '`'); continue; }
    const b = line.match(/^\s+[-*]\s+(.*)$/);
    if (b) { cur.sub.push('- ' + b[1].trim()); bullet = true; plainSub = false; }
    else if (/^\s+\S/.test(line)) {
      if (bullet || plainSub) cur.sub[cur.sub.length - 1] += ' ' + line.trim();
      else if (cur.sub.length) { cur.sub.push(line.trim()); plainSub = true; continue; }   // a paragraph after the nested list
      else cur.text += ' ' + line.trim();
    }
    else if (line.trim()) cur = null;
  }
  return items;
}

// An item's bold opening: `**Name.** rest`, `**Name:** rest` or `**Name** rest`.
// A name that ends a sentence is left out of the gloss; one that starts the
// sentence stays in it, since the sentence does not read without it.
export function named(text) {
  const m = text.match(/^\*\*(.+?)\*\*\s*(.*)$/);
  if (!m) return null;
  const closed = /[.:]$/.test(m[1]);
  const label = m[1].replace(/[.:]$/, '').trim();
  return { label, body: closed ? m[2] : (m[1] + ' ' + m[2]).trim() };
}

// Markdown to the text a flow carries: links to their text, emphasis marks
// dropped, code spans kept (the Flow page draws them).
export const plain = s => s
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/\*\*([^*]+)\*\*/g, '$1')
  .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:]|$)/g, '$1$2')
  .replace(/\s+/g, ' ').trim();

// The first sentence, and the rest. A sentence ends at `.`, `?` or `!`, or at
// a `:` that closes a clause, followed by a space and a capital, a code span
// or a bracket; never inside a code span or parentheses.
export function sentences(text) {
  let code = false, depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '`') code = !code;
    else if (!code && c === '(') depth++;
    else if (!code && c === ')') depth = Math.max(0, depth - 1);
    else if (!code && !depth && /[.?!]/.test(c) && /^\s+[A-Z`[(]/.test(text.slice(i + 1)))
      return [text.slice(0, i + 1), text.slice(i + 1).trim()];
  }
  return [text, ''];
}

const KIND = [
  [/^skills\/agents\/[^/]+\.md$/, 'agent'],
  [/^skills\/[^/]+\/SKILL\.md$/, 'skill'],
  [/^inquiries\//, 'record'],
  [/\.(py|mjs|js|sh|ps1)$/, 'script'],
  [/\.(csv|json|jsonl|ya?ml)$/, 'data'],
  [/^(pages|app)\/.*\.html$|^app\/$/, 'page'],
  [/\.md$/, 'doc'],
];
const kindOf = p => (KIND.find(([re]) => re.test(p)) || [, 'doc'])[1];

// The files an item links: a relative link resolved against the skill's
// folder, a GitHub blob or tree link read as its repository and path. A link
// to anywhere else names no file and is left out.
export function artifacts(text, dir) {
  const out = [], seen = new Set();
  for (const m of text.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    const label = plain(m[1]).replace(/`/g, '');
    let href = m[2].replace(/#.*$/, ''), repo = '';
    if (!href || /[<>]/.test(href)) continue;   // an empty link or a placeholder such as <url>
    const gh = href.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|tree)\/[^/]+\/(.+)$/);
    if (gh) { repo = gh[1]; href = gh[2]; }
    else if (/^[a-z]+:/i.test(href)) continue;
    else href = path.posix.normalize(path.posix.join(dir, href));
    if (href.startsWith('..')) continue;
    const key = repo + ':' + href;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: kindOf(href), label, path: href, ...(repo && repo !== HUB ? { repo } : {}) });
  }
  return out;
}

const slug = (label, used) => {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'step';
  let id = base, n = 2;
  while (used.has(id)) id = base + '-' + n++;
  used.add(id);
  return id;
};

// One skill's flow, or the reason it has none; null when it has no Process section.
export function flowOf(name, text) {
  const lines = processLines(text);
  if (!lines) return null;
  const file = `skills/${name}/SKILL.md`;
  const items = numbered(lines);
  if (!items.length) return { skill: name, source: file, reason: 'unnumbered', steps: 0 };
  const parts = items.map(it => named(it.text));
  if (parts.some(p => !p)) return { skill: name, source: file, reason: 'unnamed', steps: items.length, unnamed: items.filter((_, i) => !parts[i]).map(it => it.n) };
  const h1 = (text.match(/^# (.+)$/m) || [])[1]?.trim() || name;
  const used = new Set();
  const steps = items.map((it, i) => {
    const [gloss, rest] = sentences(plain(parts[i].body));
    const more = [rest, ...it.sub.map(l => l.startsWith('`') ? l : l.startsWith('- ') ? '- ' + plain(l.slice(2)) : plain(l))].filter(Boolean).join('\n');
    const files = artifacts([it.text, ...it.sub].join(' '), `skills/${name}`);
    return { id: slug(parts[i].label, used), actor: 'skill', label: plain(parts[i].label), gloss, ...(more ? { more } : {}), ...(files.length ? { artifacts: files } : {}) };
  });
  return {
    skill: name,
    flow: { schema: 'flow/1', title: h1, repo: HUB, source: { path: file, section: 'Process' },
            actors: [{ id: 'skill', label: name, icon: 'ph-sparkle' }], steps },
  };
}

const json = v => JSON.stringify(v, null, 2) + '\n';

export function build(root = repoRoot) {
  const files = new Map(), drawn = [], undrawn = [];
  for (const name of readdirSync(path.join(root, 'skills')).sort()) {
    const file = path.join(root, 'skills', name, 'SKILL.md');
    if (!existsSync(file)) continue;
    const got = flowOf(name, readFileSync(file, 'utf8'));
    if (!got) continue;
    if (got.flow) {
      files.set(`${OUT}/${name}.json`, json(got.flow));
      drawn.push({ skill: name, title: got.flow.title, path: `${OUT}/${name}.json`, steps: got.flow.steps.map(s => s.label) });
    } else undrawn.push(got);
  }
  files.set(`${OUT}/index.json`, json({ schema: 'skill-flows/1', drawn, undrawn }));
  return { files, drawn, undrawn };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { files, drawn, undrawn } = build();
  const dir = path.join(repoRoot, OUT);
  const have = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')).map(f => `${OUT}/${f}`) : [];
  const stale = have.filter(f => !files.has(f));
  const behind = [...files].filter(([f, text]) => !existsSync(path.join(repoRoot, f)) || readFileSync(path.join(repoRoot, f), 'utf8') !== text).map(([f]) => f);
  if (process.argv.includes('--check')) {
    if (behind.length || stale.length) {
      console.error(`${OUT}/ is behind the skills' Process sections: ${[...behind, ...stale].join(', ')}\nrun 'npm run skill-flows' and commit the result`);
      process.exit(1);
    }
    process.exit(0);
  }
  mkdirSync(dir, { recursive: true });
  for (const f of behind) writeFileSync(path.join(repoRoot, f), files.get(f));
  for (const f of stale) unlinkSync(path.join(repoRoot, f));
  console.log(`skill-flows: ${drawn.length} processes drawn, ${undrawn.length} undrawn (${undrawn.map(u => `${u.skill}: ${u.reason}`).join('; ')})`);
}
