// Rewrites an inquiry record from Markdown (inquiries/<id>.md in
// web-tools-private) as data (inquiries/<id>.json), by the inquiry page's own
// reading of it, InquiryRecords.read in lib/kits/inquiry-records.js.
//
//   node node/build/inquiry-data.mjs <record.md>...     writes the .json beside each
//   node node/build/inquiry-data.mjs --all <inquiries>  every record of the folder:
//       writes each .json, removes its .md, and renames the links between records.
//       A record whose id is not its file's name, or whose data the page would
//       read differently, is named and left as it is, and the exit status is 1.
//       Words no field holds are listed by record.
//
// What the reader cannot find stays absent: nothing is inferred to fill a gap.
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { isMain, repoRoot } from '../repo-root.mjs';

const window = {};
for (const kit of ['repo-address', 'inquiry-records']) new Function('window', readFileSync(path.join(repoRoot, `lib/kits/${kit}.js`), 'utf8'))(window);
export const R = window.InquiryRecords;

const SECTIONS = /^(?:(?:Open )?Questions|Positions|Decisions|Landing|Related|Progress log|Prior discussion|Where things stand.*)$/;
// The links in a position's heading that no field of it carries.
const headingLinks = (p) => {
  const kept = [p.note, ...p.general, ...p.parts.map((x) => x.text)].join('\n');
  return [...p.text.split('\n')[0].matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)].filter((m) => !kept.includes(m[2])).map((m) => ({ label: m[1], href: m[2] }));
};
const words = (s) => new Set(s.replace(/(\d)Z\b/g, '$1').replace(/([\w-]+-[0-9a-z]{6})\.(?:md|json)\b/g, '$1').match(/[\p{L}\p{N}][\p{L}\p{N}_./#-]*[\p{L}\p{N}]/gu));
// A position's heading as written, up to its own text, where it says who or when
// in words the author, the date and the sessions do not hold.
const headingText = (p) => {
  const kept = [p.note, ...p.general, ...p.parts.map((x) => x.text)].filter(Boolean);
  let line = p.text.split('\n')[0].replace(/^(?:- |#+ )/, '');
  for (const t of kept) { const at = line.indexOf(t.split('\n')[0].slice(0, 30)); if (at > 0) line = line.slice(0, at); }
  const held = words([p.who, p.date, p.time, ...p.by, ...headingLinks(p).flatMap((l) => [l.label, l.href])].join(' '));
  const own = words(line.replace(/\]\([^)]*\)/g, ']'));
  return [...own].some((w) => !held.has(w) && !/^(?:the|session|sessions|standing|turn|and|for|at|Questions?|\d)$/i.test(w)) ? line.trim() : '';
};
const empty = (v) => v === '' || v == null || v === false || (Array.isArray(v) && !v.length);
const lean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => !empty(v)));

const LISTS = /^(?:Questions|Positions|Decisions|Landing|Related|Progress log)$/;
const ITEM = /^(?:[-*]|\d+\.)\s+/;

// The text the reader passes over: a section it has no field for, a second
// section under one heading, and, in a section it reads as a list, the prose
// before the first item and each `###` heading with the prose under it.
function passedOver(text) {
  const out = [], seen = new Set();
  let standing = false;
  for (const chunk of text.split(/^## /m).slice(1)) {
    const cut = chunk.indexOf('\n'), heading = chunk.slice(0, cut).trim(), body = chunk.slice(cut + 1);
    const again = seen.has(heading) || (/^Where things stand/.test(heading) && standing);
    seen.add(heading); standing ||= /^Where things stand/.test(heading);
    if (again || !SECTIONS.test(heading)) { if (body.trim()) out.push({ heading, body: body.trim() }); continue; }
    if (!LISTS.test(heading)) continue;
    for (const [i, part] of body.split(/^(?=### )/m).entries()) {
      const dated = /^### .*\d{4}-\d{2}-\d{2}/.test(part);
      if (heading === 'Positions' && dated) continue;
      const lines = part.split('\n'), first = lines.findIndex((l) => ITEM.test(l));
      const lead = (first < 0 ? lines : lines.slice(0, first)).join('\n').trim();
      if (lead) out.push({ heading, body: lead });
    }
  }
  return out;
}

export function toData(text, programs = []) {
  text = text.replace(/\r\n/g, '\n').replace(/^## Open questions$/m, '## Questions');
  const r = R.read(text, { programs }), other = passedOver(text);
  return lean({
    ...r.front, goal: r.goal, intro: r.intro, standing: r.standing, background: r.prior,
    questions: r.questions.map((q) => lean({ n: q.n, title: q.title, text: q.stem, options: q.options, after: q.after, route: q.route })),
    positions: r.positions.map((p) => lean({ date: p.date, time: p.time, author: p.who, note: p.note, sessions: p.by, links: headingLinks(p), heading: headingText(p), general: p.general,
      parts: p.parts.map((x) => ({ questions: x.qs, text: x.text })) })),
    decisions: r.decisions.map((d) => lean({ date: d.date, time: d.time, text: d.text, questions: d.qs, pending: d.pending })),
    landing: r.landing.map((l) => lean({ text: l.text, questions: l.qs, merged: l.merged })),
    related: r.related.map((x) => lean({ id: x.id, label: x.label === x.id ? '' : x.label, href: x.id ? '' : x.href, note: x.note })),
    other,
    log: r.log.map((l) => lean({ date: l.date, time: l.time, author: l.by, text: l.text, lead: l.lead, next: l.next, same: l.same,
      next_by: l.actors.map(({ then, ...a }) => (then ? { ...a, then } : a)), questions: l.qs })),
  });
}
export const print = (d) => JSON.stringify(d, null, 2) + '\n';


// The links from one record to another, `x-abc123.md` in either form, named as
// the records in `ids` are kept now. A link to any other file stays as written.
const relink = (text, ids) => text.replace(/(\]\(|"href": ")((?:\.\/|\.\.\/inquiries\/)?)([\w-]+)\.md(?=[#)"\s])/g,
  (all, open, dir, id) => (ids.has(id) ? open + dir + id + '.json' : all));

// What the page shows of a record, by its reader, which the data must keep.
const SHOWN = { questions: ['n', 'title', 'stem', 'options', 'after', 'route'], positions: ['who', 'date', 'time', 'note', 'by', 'parts', 'general', 'answers'],
  decisions: ['date', 'time', 'text', 'qs', 'calls', 'pending'], landing: ['text', 'prs', 'qs', 'merged'], related: ['id', 'label', 'note'],
  log: ['date', 'time', 'text', 'next', 'lead', 'by', 'same', 'qs', 'actors'] };
const shown = (r) => JSON.parse(JSON.stringify({ goal: r.goal, intro: r.intro, prior: r.prior, standing: r.standing, front: r.front,
  ...Object.fromEntries(Object.entries(SHOWN).map(([k, ks]) => [k, r[k].map((x) => Object.fromEntries(ks.map((f) => [f, x[f]])))])) }));

// The words of a record that its data holds nowhere, its headings and labels aside.
export function unkept(text, data) {
  const kept = words(JSON.stringify(data).replace(/\\n/g, '\n')), body = text.replace(/^## .*$/gm, '').replace(/\b(?:Goal|Route|Next):/g, '');
  return [...words(body)].filter((w) => !kept.has(w));
}

// One record's Markdown as data, { data, unkept }, or { why } where it cannot be converted.
export function convert(id, text, { programs = [], ids = new Set() } = {}) {
  let data;
  try {
    text = relink(text.replace(/\r\n/g, '\n').replace(/^## Open questions$/m, '## Questions'), ids);
    const named = R.front(text)?.id;
    if (named !== id) return { why: named ? `its id is ${named}` : 'it has no id' };
    data = toData(text, programs);
    const [md, js] = [R.read(text, { programs }), R.read(print(data), { programs })].map(shown);
    const moved = Object.keys(md).filter((k) => !isDeepStrictEqual(md[k], js[k]));
    if (moved.length) return { why: 'the page would read its data differently: ' + moved.join(', ') };
  } catch (e) { return { why: e.message }; }
  return { data, unkept: unkept(text, data) };
}

const programsOf = (dir) => {
  try { return JSON.parse(readFileSync(path.join(dir, '..', '.web-tools.json'), 'utf8')).programs.map((p) => p.label).filter(Boolean); } catch { return []; }
};

// Every record of a folder. Each converted record's Markdown is removed, and
// one that cannot be converted stays as it is, as do the links to it.
export function convertAll(dir) {
  const names = readdirSync(dir), stems = (ext) => names.filter((n) => n.endsWith(ext) && n !== 'README.md').map((n) => n.slice(0, -ext.length));
  const data = new Set(stems('.json')), programs = programsOf(dir), failed = {}, out = {};
  const both = stems('.md').filter((id) => data.has(id)), todo = stems('.md').filter((id) => !data.has(id));
  for (const id of both) failed[id] = 'its data is already there beside it';
  const read = (id) => readFileSync(path.join(dir, id + '.md'), 'utf8');
  // Which records convert is settled first, since a link is renamed only where its record is.
  for (const id of todo) { const { why } = convert(id, read(id), { programs }); if (why) failed[id] = why; }
  const ids = new Set([...data, ...todo.filter((id) => !failed[id])]);
  for (const id of todo.filter((x) => !failed[x])) {
    const got = convert(id, read(id), { programs, ids });
    if (got.why) throw new Error(`${id}: ${got.why}, once its links were renamed`);
    out[id] = got;
  }
  for (const [id, { data: d }] of Object.entries(out)) { writeFileSync(path.join(dir, id + '.json'), print(d)); rmSync(path.join(dir, id + '.md')); }
  for (const id of data) {
    const at = path.join(dir, id + '.json'), was = readFileSync(at, 'utf8'), now = relink(was, ids);
    if (now !== was) writeFileSync(at, now);
  }
  return { converted: Object.keys(out), failed, unkept: Object.fromEntries(Object.entries(out).filter(([, x]) => x.unkept.length).map(([id, x]) => [id, x.unkept])) };
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--all') {
    const { converted, failed, unkept: lost } = convertAll(path.resolve(args[1] || 'inquiries'));
    console.log(`${converted.length} converted, ${Object.keys(failed).length} left as they are`);
    for (const [id, why] of Object.entries(failed)) console.log(`  left ${id}: ${why}`);
    for (const [id, w] of Object.entries(lost)) console.log(`  ${id}, words in no field: ${w.join(' ')}`);
    if (Object.keys(failed).length) process.exitCode = 1;
  } else for (const f of args) {
    const got = convert(path.basename(f, '.md'), readFileSync(f, 'utf8'), { programs: programsOf(path.dirname(path.resolve(f))) });
    if (got.why) { console.error(`${f}: ${got.why}`); process.exitCode = 1; continue; }
    const to = f.replace(/\.md$/, '.json');
    writeFileSync(to, print(got.data));
    console.log(to);
  }
}
