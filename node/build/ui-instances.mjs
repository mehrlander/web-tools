#!/usr/bin/env node
// The UI patterns units declare in their markup, checked. One row per unit
// loaded: the pattern its markup declares, the body a reader coded, the parts
// found, and whether the pattern's promise holds when the page is driven.
//
//   node node/build/ui-instances.mjs [--only <text>] [--jobs N]
//
// A body code is treated as an interface (data/ui-units/codebook.md, "Declaring
// a pattern in markup"): data-pattern on the element holding the arrangement,
// data-part on its elements, the parts a code allows in codes.csv's parts
// column. Three sources can say a unit is an instance of a code, and this file
// reports where they agree:
//
//   declared   the markup's data-pattern, read headless
//   coded      the reader's body code in coded.csv
//   kit        a kit in the code's kits cell, among the unit's built_on
//
// and checks the declaration against the code's behavior:
//
//   list         at least one item is shown
//   card-grid    the same: at least one card is shown
//   list-detail  picking an item that is not selected changes (or first shows)
//                the detail, and the selection (aria-selected or aria-current)
//                moves to it
//
// A result reads `holds`, `fails`, or `unchecked`: a declaration hidden at the
// unit's address, or a list with nothing in it there, keeps or breaks no
// promise until a scenario script gives it stand-in rows to show.
//
// Which units are loaded: every coded unit whose code has parts (a reader may
// have coded what the markup never declared), and every unit whose files carry
// data-pattern. The rest are not instances of a declarable code and are not
// listed. Rows go to instances.csv beside each store's coded.csv, public units
// here and home's in home, split by visibility like the other tables.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { writeCsv } from './registries-load.mjs';
import { HUB, HOME, BUDGET_DRS, ESTATE, STORES, TOOL_ROOT, rowsOf, slug, codedUnits, evalFrom, shoot, head, needToolModules, stageOf, shotArgs, needHits, whyNot } from './ui-recipes.mjs';

const { only: FRAGMENTS, jobs: JOBS } = shotArgs('ui-instances');
const ONLY = FRAGMENTS.join(',');
const DESK = { width: 1280, height: 900 };
const COLS = ['unit', 'coded', 'declared', 'kit', 'parts', 'missing', 'stray', 'contract', 'slots', 'slots_missing', 'slots_stray', 'read_at'];
const TMP = path.join(HUB, 'node/.preview/ui-instances');
// The commit each repo's pages were read at: web-tools' app is served at HEAD,
// and home's and budget-drs's tools read their checkouts, which are HEAD once
// the markup is committed. A checkout that is not here was not read, and
// UI_WORKTREE=1 reads files no commit holds, so neither has one.
const headOf = (dir) => { try { return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const READ_AT = { 'web-tools': process.env.UI_WORKTREE ? '' : head, home: headOf(HOME), 'budget-drs': headOf(BUDGET_DRS) };
mkdirSync(TMP, { recursive: true });

// code -> { required: [...], optional: [...], kits: [...] }, for the codes that have parts.
const CODES = Object.fromEntries(rowsOf(path.join(HUB, 'data/ui-units/codes.csv'))
  .filter(c => c.axis === 'body' && c.parts)
  .map(c => {
    const parts = c.parts.split(';').filter(Boolean);
    return [c.code, { required: parts.filter(p => !p.endsWith('?')),
                      optional: parts.filter(p => p.endsWith('?')).map(p => p.slice(0, -1)),
                      kits: (c.kits || '').split(';').filter(Boolean) }];
  }));

// Run in the page: every shown declared pattern, its parts counted, and its
// code's promise tried. Answers a JSON string, like the focus eval.
const checkJs = (coded, stage) => `(async () => {
  const shown = (e) => e.getClientRects().length > 0;
  // Where the unit's slots may sit (ui-recipes.mjs, stageOf): inside the
  // stage, or for the shell everywhere but inside it, so the shell's own
  // slots never count for the units it holds, nor theirs for it.
  const STAGE = ${JSON.stringify(stage)};
  const inStage = (e) => STAGE.region ? !!e.closest(STAGE.region)
    : STAGE.outside ? !e.parentElement?.closest(STAGE.sel) : !!e.parentElement?.closest(STAGE.sel);
  const settle = () => new Promise((ok) => setTimeout(ok, 800));
  const marked = (e) => e.getAttribute('aria-selected') === 'true'
    || ['true', 'page', 'step', 'location'].includes(e.getAttribute('aria-current'));
  const out = [];
  // A unit's rows can arrive after the render tool's own wait, slower still
  // when the live API is rate-limited, so give a declared pattern up to
  // fifteen seconds to show an item before reading the page.
  const ready = () => [...document.querySelectorAll('[data-pattern]')].some((r) => shown(r) && [...r.querySelectorAll('[data-part="item"]')].some(shown));
  for (let t = 0; t < 30 && !ready(); t++) await new Promise((ok) => setTimeout(ok, 500));
  // A pattern inside another belongs to an item of the outer one (Sessions'
  // branch tiles), so only the outermost roots are the unit's own.
  // Nesting counts inside the unit's stage only: the shell's <main> is the
  // shell's host body, and every view's own body sits inside it.
  const outer = (r) => { const o = r.parentElement?.closest('[data-pattern]'); return o && inStage(o) ? o : null; };
  const tops = [...document.querySelectorAll('[data-pattern]')].filter((r) => inStage(r) && !outer(r));
  // The unit's own pattern is the one matching the reader's code where one
  // does; any other shown pattern is one the unit contains (Stage, coded a
  // tool, shows the errands list). Only the first is driven, so a pick in one
  // pattern cannot disturb the reading of another.
  const showing = tops.filter(shown);
  // The coded body may sit inside another unit's body (the Errands list
  // inside the Stage's tool), so it is looked for at any depth first.
  const deep = [...document.querySelectorAll('[data-pattern]')].filter((r) => inStage(r) && shown(r));
  const first = deep.find((r) => r.dataset.pattern === ${JSON.stringify(coded)}) || showing[0];
  for (const root of first ? [first] : []) {
    const own = (sel) => [...root.querySelectorAll(sel)].filter((e) => shown(e) && e.closest('[data-pattern]') === root);
    const counts = {};
    for (const e of [root, ...own('[data-part]')]) if (e.dataset.part) counts[e.dataset.part] = (counts[e.dataset.part] || 0) + 1;
    const pattern = root.dataset.pattern;
    const items = () => own('[data-part="item"]');
    let contract = 'no promise checked for this code';
    // An empty list keeps or breaks no promise: at this address there is
    // nothing to check, which a scenario script would change.
    if (pattern === 'list' || pattern === 'card-grid')
      contract = items().length ? 'holds: ' + items().length + ' items shown' : 'unchecked: no item shown at this address';
    if (pattern === 'list-detail') {
      const detail = () => own('[data-part="detail"]')[0];
      // The pick goes where a person would click: the item when it is itself a
      // control, else its title, else the first control inside it that is not
      // one of its actions. A pick handler on a button inside a row div never
      // hears a click dispatched on the div.
      const control = (e) => e.matches('button, a[href], [role="option"], [tabindex], [onclick]')
        || e.hasAttribute('@click') || e.hasAttribute('x-on:click');
      const target = (it) => control(it) ? it
        : [it.querySelector('[data-part="title"]'), ...it.querySelectorAll('button, a[href], [role="option"], [tabindex]')]
            .find((e) => e && !e.closest('[data-part="actions"]') && (control(e) || e.querySelector('button, a[href]'))) || it;
      const its = items();
      const i = its.findLastIndex((e) => !marked(e));
      if (its.length < 2) contract = 'unchecked: fewer than two items shown at this address';
      else if (i < 0) contract = 'fails: every item is marked selected';
      else {
        // A detail may be hidden until the first pick (Search's reader), so
        // its absence before the pick is not yet a failure.
        const before = detail() ? detail().textContent : null;
        target(its[i]).click();
        await settle();
        const after = items(), picked = after[i], now = after.filter(marked);
        const changed = !!detail() && detail().textContent !== before;
        const moved = !!picked && marked(picked) && now.length === 1;
        contract = (changed && moved ? 'holds' : 'fails') + ': the pick ' + (changed ? (before === null ? 'showed' : 'changed') : 'did not change')
          + ' the detail; the selection ' + (moved ? 'moved to it' : now.length ? 'did not move to it' : 'is not marked');
      }
    }
    const also = showing.filter((r) => r !== root).map((r) => r.dataset.pattern);
    out.push({ pattern, counts, contract, also });
  }
  // Declared but hidden here, where the declared element itself is what is
  // hidden (a board no project declares, a list waiting on a token). A pattern
  // whose parent is hidden too sits in another tab of the same page, which is
  // that tab's declaration, not this unit's.
  const own = tops.find((r) => !shown(r) && r.parentElement && shown(r.parentElement) && r.dataset.pattern === ${JSON.stringify(coded)});
  if (!out.length && own) out.push({ pattern: own.dataset.pattern, counts: {}, contract: 'unchecked: declared, but not shown at this address', also: [] });
  // The app's live GitHub reads are unauthenticated here, and past the hourly
  // limit the app swaps the unit for a token prompt: nothing was read, which
  // is not the same as nothing declared.
  if (!out.length && /API rate limit exceeded/.test(document.body.innerText)) out.push({ pattern: '', counts: {}, contract: "not read: GitHub's rate limit replaced the unit with a token prompt", also: [] });
  // The unit's frame slots shown here: each control declared with
  // data-slot="frame:<code>", counted once per code however many carry it.
  // A slot declared but hidden here (a box shown only on one pill) is told
  // apart from one never declared: hidden counts only where its parent shows,
  // since a slot under another tab's hidden section is that tab's.
  // A figure drawn in a same-origin frame (Atlas, Growth) has its controls in
  // the framed page, so the frame is read too; a host's frame holds another
  // unit, whose slots are its own.
  // Frames within frames too: under a ref, Growth frames its page through the
  // toss renderer, which frames it again.
  const docs = [document];
  for (let i = 0; i < docs.length; i++) for (const f of docs[i].querySelectorAll('iframe')) {
    if ((i === 0 && !inStage(f)) || !shown(f) || f.dataset.pattern === 'host') continue;
    try { if (f.contentDocument) docs.push(f.contentDocument); } catch { /* another origin */ }
  }
  const all = docs.flatMap((d) => [...d.querySelectorAll('[data-slot]')]).filter((e) => e.ownerDocument !== document || inStage(e));
  const slots = [...new Set(all.filter(shown).map((e) => e.dataset.slot))];
  const hidden = [...new Set(all.filter((e) => !shown(e) && e.parentElement && shown(e.parentElement)).map((e) => e.dataset.slot))]
    .filter((x) => !slots.includes(x));
  // A frame slot inside the list part of a code with parts: the frame
  // describes the whole list, so the part belongs on the element below its
  // controls. A List and detail may hold a filter over its list column; a
  // figure, a tool or a stack of lists holds controls by its own gloss.
  const lists = first && ${JSON.stringify(Object.keys(CODES))}.includes(first.dataset.pattern)
    ? [first, ...first.querySelectorAll('[data-part="list"]')].filter((e) => e.dataset.part === 'list' && e.closest('[data-pattern]') === first) : [];
  const nested = [...new Set(all.filter((e) => shown(e) && lists.some((l) => l.contains(e))).map((e) => e.dataset.slot))];
  return JSON.stringify({ found: out, slots, hidden, nested });
})()`;

const listParts = (counts) => Object.entries(counts).map(([p, n]) => `${p} ${n}`).join('; ');

const declaring = new Map();   // repo:file -> carries data-pattern
const carries = (repo, file) => {
  const k = repo + ':' + file;
  if (!declaring.has(k)) {
    const root = repo === 'web-tools' ? HUB : TOOL_ROOT[repo] || path.join(ESTATE, repo);
    const p = path.join(root, file);
    declaring.set(k, existsSync(p) && readFileSync(p, 'utf8').includes('data-pattern="'));
  }
  return declaring.get(k);
};
// Every coded unit is loaded: its slots are checked whatever its body code.
const work = codedUnits(ONLY);
needHits('ui-instances', FRAGMENTS, o => work.some(w => w.unit.includes(o)), 'coded unit that is checked out here');
needToolModules(work);
console.log(`${work.length} units to load, ${JOBS} at a time`);

const done = new Map(STORES.map(s => [s.name, []]));
const before = new Map(STORES.flatMap(s => rowsOf(path.join(s.tables, 'instances.csv')).map(r => [r.unit, r])));
const failed = [];
// A page that was not read says nothing new of its unit, so the earlier
// readings stay with their own commit, and the contract opens by saying so,
// which the Map draws as failing.
const UNREAD = /^not read: .*?(?:; last read: |$)/;
const keepRow = (old, note) => { const last = old.contract.replace(UNREAD, ''); return { ...old, contract: note + (last ? '; last read: ' + last : '') }; };
let n = 0;
const worker = async () => {
  for (let w = work.shift(); w; w = work.shift()) {
    // One retry for a page that did not answer: three headless browsers at
    // once, against a rate-limited API, now and then lose one.
    // Also once more when the unit's own files carry a declaration and the
    // page showed none: its rows were late, not absent.
    const declares = (w.u.files || '').split(';').some(f => f && carries(w.u.repo, f));
    const js = checkJs(w.c.body || '', { ...stageOf(w.u), region: w.r.region || '' });
    let res = await shoot(w.r, DESK, false, path.join(TMP, slug(w.unit) + '.png'), js);
    const blank = (r) => { const f = evalFrom(r.out); return !f || (declares && !f.found.length); };
    if (blank(res)) res = await shoot(w.r, DESK, false, path.join(TMP, slug(w.unit) + '.png'), js);
    const read = evalFrom(res.out);
    const found = read && read.found;
    const coded = w.c.body || '';
    const builtOn = (w.c.built_on || '').split(';');
    const row = { unit: w.unit, coded, declared: '', kit: '', parts: '', missing: '', stray: '', contract: '',
                  slots: '', slots_missing: '', slots_stray: '', read_at: (READ_AT[w.u.repo] || '').slice(0, 12) };
    // The frame slots: what the page declares against what the reader coded.
    // A page framed from another repo is drawn in a frame the check cannot
    // read into, so its slots are left unread rather than reported missing.
    if (read && !stageOf(w.u).framed) {
      const frame = (w.c.frame || '').split(';').map(x => x.trim()).filter(Boolean);
      const codes = (list) => (list || []).filter(s => s.startsWith('frame:')).map(s => s.slice(6));
      const seen = codes(read.slots), hid = codes(read.hidden), nested = codes(read.nested);
      row.slots = [...seen.map(s => nested.includes(s) ? s + ' (in body)' : s), ...hid.map(h => h + ' (hidden)')].join(';');
      row.slots_missing = frame.filter(f => !seen.includes(f) && !hid.includes(f)).join(';');
      row.slots_stray = seen.filter(f => !frame.includes(f)).join(';');
    }
    const unread = !found ? `not read: the page did not answer (${res.code})` : found[0]?.contract.startsWith('not read: ') ? found[0].contract : '';
    if (unread) {
      failed.push(`${w.unit}: ${found ? unread : whyNot(res)}`);
      const old = before.get(w.unit);
      if (old) {
        done.get(w.store.name).push(keepRow(old, unread));
        console.log(`[${++n}] ${w.unit}: ${unread}; kept the earlier row`);
        continue;
      }
    }
    if (!found) row.contract = `not read: the page did not answer (${res.code})`;
    const inst = (found || [])[0];
    if (inst && !inst.pattern) row.contract = inst.contract;
    else if (inst) {
      const spec = CODES[inst.pattern];
      row.declared = inst.pattern;
      row.parts = listParts(inst.counts);
      // A declaration unchecked here showed no parts, so none can be missing.
      if (!spec) row.stray = `${inst.pattern} is not a code with parts`;
      else if (!/^unchecked/.test(inst.contract)) {
        row.missing = spec.required.filter(p => !inst.counts[p]).join(';');
        row.stray = Object.keys(inst.counts).filter(p => !spec.required.includes(p) && !spec.optional.includes(p)).join(';');
      }
      row.contract = [inst.contract,
        inst.also?.length ? 'the unit also shows a declared ' + inst.also.join(', a declared ') : ''].filter(Boolean).join('; ');
    }
    const spec = CODES[row.declared || coded];
    row.kit = spec ? (spec.kits.find(k => builtOn.includes(k)) || (spec.kits.length ? 'none of ' + spec.kits.join(', ') : 'no kit draws this code')) : '';
    done.get(w.store.name).push(row);
    console.log(`[${++n}] ${w.unit}: coded ${coded || '-'}, declared ${row.declared || '-'}${row.contract ? ', ' + row.contract : ''}`
      + (row.slots_missing ? `; frame missing ${row.slots_missing}` : '') + (row.slots_stray ? `; frame stray ${row.slots_stray}` : '')
      + (/\(in body\)/.test(row.slots) ? `; frame in body ${row.slots}` : ''));
  }
};
await Promise.all(Array.from({ length: JOBS }, worker));

for (const store of STORES) {
  const fresh = done.get(store.name);
  if (!fresh.length) continue;
  const file = path.join(store.tables, 'instances.csv');
  const keep = ONLY ? rowsOf(file).filter(r => !fresh.some(f => f.unit === r.unit)) : [];
  const rows = [...keep, ...fresh].sort((a, b) => a.unit.localeCompare(b.unit));
  writeFileSync(file, writeCsv(rows, COLS));
  console.log(`${store.name}: ${rows.length} rows in ${path.relative(ESTATE, file)}`);
}
if (failed.length) {
  console.log(`${failed.length} not read:\n  ${failed.join('\n  ')}`);
  process.exitCode = 1;
}
