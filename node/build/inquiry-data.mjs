// Rewrites an inquiry record from Markdown (inquiries/<id>.md in
// web-tools-private) as data (inquiries/<id>.json), by the inquiry page's own
// reading of it, InquiryRecords.read in lib/kits/inquiry-records.js.
//
//   node node/build/inquiry-data.mjs <record.md>...   writes the .json beside each
//
// What the reader cannot find stays absent: nothing is inferred to fill a gap.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';

const window = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/inquiry-records.js'), 'utf8'))(window);
export const R = window.InquiryRecords;

const SECTIONS = /^(?:(?:Open )?Questions|Positions|Decisions|Landing|Related|Progress log|Prior discussion|Where things stand.*)$/;
// The links in a position's heading that no field of it carries.
const headingLinks = (p) => {
  const kept = [p.note, ...p.general, ...p.parts.map((x) => x.text)].join('\n');
  return [...p.text.split('\n')[0].matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)].filter((m) => !kept.includes(m[2])).map((m) => ({ label: m[1], href: m[2] }));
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
    positions: r.positions.map((p) => lean({ date: p.date, time: p.time, author: p.who, note: p.note, sessions: p.by, links: headingLinks(p), general: p.general,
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

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  for (const f of process.argv.slice(2)) {
    const root = path.dirname(path.dirname(path.resolve(f)));
    let programs = [];
    try { programs = JSON.parse(readFileSync(path.join(root, '.web-tools.json'), 'utf8')).programs.map((p) => p.label).filter(Boolean); } catch {}
    const to = f.replace(/\.md$/, '.json');
    writeFileSync(to, print(toData(readFileSync(f, 'utf8'), programs)));
    console.log(to);
  }
}
