// Errands: one record for everything a session needs a person's browser to do.
//
// A session with limited reach files an errand in the registry repo; the Stage
// lists it, and a person completes it there. The request's and the result's
// fields are stated in docs/manifest.md, "Errands"; this kit reads, validates,
// grades and closes them.
//
// NOTHING THAT BORROWS YOUR TOKEN RUNS ON ITS OWN. Every errand the Stage
// performs waits for a tap, reads included, so each time a session borrows your
// token you see it. A record written straight to the registry's main, by a
// session that may be scoped away from the repo it names, never acts through
// the Stage without a person in between. Two methods sit outside the Stage and
// borrow nothing from it: `workflow-run` runs on a GitHub-hosted runner under
// the job's own read-only token, dispatched by the session, which files the
// result from the job log; `device-link` is a link a person opens on the
// device, where the page runs its steps and files the result with the token
// that device already holds. Opening that link is the tap. `step-form` is the
// same shape for a person rather than a driver: pages/shortcut-errand.html
// reads the errand's `steps`, the person runs each one and says what happened,
// and the page files the result, screenshots beside it. A third,
// `lenovo-daemon`, is run by the Gemini Lenovo daemon, which
// writes the result itself. Its main use is asking Gemini a prompt; a decline
// here cancels it (web-tools-private errands/README.md, "Gemini errands").
//
// EVERY ERRAND IS GRADED before it is closed. A read grades itself (a listing
// that is not truncated, every requested file read). Any other errand is graded
// against what is staged, by its `expect` field. The grade is what puts one
// green button on the card: `green` means it got what it came for, `amber` says
// what is missing and still lets you send, `red` has nothing yet.
//
// A SIGNED RESULT routes itself. A run with outputSigned true wraps its output
// in the errand-result/1 envelope, whose `errand` key names the errand, so a
// paste of it anywhere on the Stage lands on that errand's card. The committed
// script stays generic: withErrandId() puts the id in when the card copies it.
//
// STORAGE. One file per errand at errands/requests/<id>.json in the registry,
// closed by a same-named record at errands/results/<id>.json, so concurrent
// sessions each write their own file and never edit a shared list. Both sit on
// the registry's BRANCH, `background`, rather than main: since 2026-10-18 the
// errand records are kept off main, with the Gemini daemon's topics, after an
// errand's push emptied main (web-tools-private README, "Three layers"). The
// scripts errands run stay on main, where run.script addresses them. Results
// written before 2026-09-24 carry fulfilledAt rather than closedAt; only a
// result's presence is read, so both shapes close an errand.
//
// Pure helpers are unit-tested; fulfill takes an injected GH so it is tested
// against a stub. Attaches window.Errands, loaded via gh.load('kits/errands.js').
(() => {
  if (window.Errands) return;

  const DIR = { req: 'errands/requests', res: 'errands/results' };
  const BRANCH = 'background';
  const READS = ['tree', 'branches', 'fetch'];
  const PURPOSES = ['test-script', 'get-data'];
  // The machines some run method allows, as docs/machines.csv spells them
  // (machines.test.mjs). An errand names its machine in run.venue, the field's
  // name from before the registry, which the Lenovo's scripts still write.
  const MACHINES = ['lenovo', 'work-machine', 'actions-hosted', 'iphone', 'anthropic-cloud'];
  const OUTPUT_TYPES = ['json', 'text', 'csv'];
  const ENVELOPE = 'errand-result/1';

  // How a person runs code, one entry per method. A copy of docs/run-methods.csv,
  // which owns it; node/test/run-methods.test.mjs fails when the two differ.
  const METHODS = {
    'ise-f5': {
      machines: ['lenovo', 'work-machine'],
      outputReturn: 'direct-to-clipboard',
      rules: ['Windows PowerShell 5.1', 'no param block', 'runs unsaved',
              'settings as plain variables at the top', '"# @file <path>" first line',
              'no other comments', 'ends with Set-Clipboard'],
    },
    'console-enter': {
      machines: [],
      outputReturn: 'direct-to-clipboard',
      rules: ['plain expression or IIFE', 'no imports', 'no comments', 'ends with copy(...)'],
    },
    'courier-bookmark': {
      machines: [],
      outputReturn: 'courier-message',
      rules: ['the courier contract in courier/README.md: reads and returns, never navigates or writes',
              'no comments'],
    },
    'computer-use': {
      machines: ['lenovo'],
      outputReturn: 'report-pasted',
      rules: ['a prompt, not code', "self-contained: the goal, the steps, and the report's exact shape",
              'names no agent product', 'changes nothing in any repo', 'the report is the whole output'],
    },
    'workflow-run': {
      machines: ['actions-hosted'],
      outputReturn: 'job-log',
      rules: ['a script in mehrlander/web-tools run by .github/workflows/errand-browser.yml',
              "reads only what the job's own read-only token reaches", 'prints one RESULT {json} line',
              'exits nonzero on failure'],
    },
    'device-link': {
      machines: ['iphone'],
      outputReturn: 'self-filed',
      rules: ['a link to pages/scratch/toss-top-probe.html with probe=<errand id> and steps=',
              'the page drives every step itself',
              "closes the errand by writing errands/results/<id>.json with the device's stored token",
              'a banner says when it is done'],
    },
    'step-form': {
      machines: [],
      outputReturn: 'self-filed',
      rules: ['run.script is mehrlander/web-tools@main:pages/shortcut-errand.html, the form the Stage links as ?errand=<id>',
              'steps lists what to do, each {id, title, action, expect}: action is a link to open, often shortcuts://',
              'the person runs each step, marks it as expected or not, says what happened, and may add a screenshot',
              'the page closes the errand by writing errands/results/<id>.json with data.steps, and each screenshot under errands/output/<id>/',
              'a decline on the Stage cancels it'],
    },
    'lenovo-daemon': {
      machines: ['lenovo'],
      outputReturn: 'self-filed',
      rules: ['run.op names the operation, such as ping (a prompt for Gemini), and run.args holds its arguments, as listed in web-tools-private sessions/tools/errand_runner.py',
              'the daemon claims it in errands/claims/<id>.json, runs it and writes errands/results/<id>.json itself',
              'a decline on the Stage cancels it'],
    },
    'codex-errand': {
      machines: ['lenovo'],
      outputReturn: 'self-filed',
      rules: ['run.args.prompt holds the task: the goal, the steps and what to return',
              'nothing polls for it: Codex takes it when the owner asks it to do its errands, with web-tools-private sessions/tools/codex_errand.py',
              'Codex claims it in errands/claims/<id>.json and closes it by writing errands/results/<id>.json, with any returned files under errands/output/<id>/',
              'a decline on the Stage cancels it'],
    },
    'agent-ticket': {
      machines: [],
      outputReturn: 'self-filed',
      rules: ['run.args.prompt holds the task',
              'run.args.open_to names who may take it, out of gemini, claude and codex, and empty or absent is all three',
              'run.args.subject names what it is about, as owner/repo[@ref][:path]',
              'the Gemini daemon takes one open to Gemini within minutes',
              'Claude or Codex takes one when told to do its errands, with web-tools-private sessions/tools/agent_errand.py',
              'the taker works on a ticket/<id> branch, opens a draft pull request, and closes the ticket with that pull request\'s URL',
              'a taker that cannot do it hands it back to the others it is open to, recorded in errands/attempts/<id>/<agent>.json, and with none left it closes failed',
              'a decline on the Stage cancels it'],
    },
    'claude-errand': {
      machines: ['anthropic-cloud', 'lenovo'],
      outputReturn: 'self-filed',
      rules: ['run.args.prompt holds the task: the goal, the steps and what to return',
              "run.venue names the machine it needs: anthropic-cloud for a cloud session's GitHub access and connectors, lenovo for Claude Code on the Lenovo",
              'nothing polls for it: a Claude session takes it when the owner tells it to look for errands left for Claude, with web-tools-private sessions/tools/agent_errand.py --agent claude and the errands skill',
              'the session claims it in errands/claims/<id>.json and closes it by writing errands/results/<id>.json, with any returned files under errands/output/<id>/',
              'a decline on the Stage cancels it'],
    },
  };

  // Which request files lack a same-named result, so nothing is shown twice.
  const pending = (requestNames, resultNames) => {
    const done = new Set(resultNames);
    return requestNames.filter(n => n.endsWith('.json') && !done.has(n));
  };

  // 'owner/repo@ref:path' as its parts, or null when it is not that shape: the
  // grammar is lib/kits/repo-address.js's, held here to a stated ref and no
  // whitespace, since this validates a record rather than reading a paste.
  const parseScript = (s) => {
    const a = /\s/.test(String(s || '')) ? null : window.RepoAddress.parse(s);
    return a && a.ref ? a : null;
  };

  const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ''; } };

  // The run block with its method's defaults filled: a record that omits
  // outputReturn gets the one its method allows, so the card always shows it.
  function normalizeRun(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const method = String(raw.method || '');
    const m = METHODS[method];
    return {
      script: String(raw.script || ''),
      venue: String(raw.venue || (m && m.machines.length === 1 ? m.machines[0] : '')),
      method,
      outputReturn: String(raw.outputReturn || (m ? m.outputReturn : '')),
      outputType: String(raw.outputType || ''),
      outputSigned: raw.outputSigned === true,
    };
  }

  // Every shape, old and new, as one errand. `src` says where it was read, so
  // closing writes back to the same place; `name` is its file name there. The
  // older mailbox records name their read in `kind`; an `ask` is the plain case.
  function normalize(raw, src = {}) {
    if (!raw || typeof raw !== 'object') return null;
    const kind = raw.action || raw.kind || '';
    const action = READS.includes(kind) ? kind : (['ask', 'hand'].includes(kind) ? '' : kind);
    const note = String(raw.note || '');
    return {
      id: String(raw.id || ''),
      action,
      purpose: String(raw.purpose || ''),
      title: String(raw.title || note.split('\n')[0] || raw.id || ''),
      note,
      repo: raw.repo || '',
      ref: raw.ref || '',
      paths: Array.isArray(raw.paths) ? raw.paths : [],
      url: raw.url || '',
      host: raw.host || hostOf(raw.url),
      run: normalizeRun(raw.run),
      dest: typeof raw.dest === 'string' ? raw.dest : '',
      // The file the result is saved as, when the record names one.
      file: String(raw.file || ''),
      expect: raw.expect && typeof raw.expect === 'object' ? raw.expect : null,
      // A step-form errand's list: what to open, and what should happen.
      steps: Array.isArray(raw.steps) ? raw.steps.filter(x => x && typeof x === 'object') : [],
      for: raw.for || raw.task || '',
      createdAt: raw.createdAt || raw.opened || '',
      src,
    };
  }

  function validateRun(run) {
    const bad = (error) => ({ ok: false, error });
    if (!parseScript(run.script)) return bad('run.script must be owner/repo@ref:path');
    const m = METHODS[run.method];
    if (!m) return bad('unknown run.method: ' + (run.method || '(none)'));
    // A method that runs in a browser page names no machine, so its errand need not.
    if (m.machines.length && !m.machines.includes(run.venue)) return bad(run.method + ' runs on ' + m.machines.join(' or ') + ', not ' + (run.venue || '(none)'));
    if (run.outputReturn !== m.outputReturn) return bad(run.method + ' returns by ' + m.outputReturn + ', not ' + (run.outputReturn || '(none)'));
    if (run.outputType && !OUTPUT_TYPES.includes(run.outputType)) return bad('unknown run.outputType: ' + run.outputType);
    return { ok: true };
  }

  function validate(e) {
    if (!e || !e.id) return { ok: false, error: 'an errand needs an id' };
    if (!e.note.trim()) return { ok: false, error: 'an errand needs a note saying what is wanted' };
    if (e.action && !READS.includes(e.action)) return { ok: false, error: 'unknown action: ' + e.action };
    if (e.purpose && !PURPOSES.includes(e.purpose)) return { ok: false, error: 'unknown purpose: ' + e.purpose };
    if (e.action) {
      if (!String(e.repo).includes('/')) return { ok: false, error: 'a read needs repo (owner/name)' };
      if (e.action === 'fetch' && !e.paths.length) return { ok: false, error: 'fetch needs paths' };
      return { ok: true };
    }
    if (!String(e.dest).includes('/')) return { ok: false, error: 'this errand needs a destination (owner/repo[@ref]:dir)' };
    if (e.run) {
      const v = validateRun(e.run);
      if (!v.ok) return v;
      if (e.run.method === 'courier-bookmark' && !e.host) return { ok: false, error: 'a courier-bookmark errand needs the url of its page' };
      if (e.run.method === 'step-form') {
        if (!e.steps.length) return { ok: false, error: 'a step-form errand needs steps' };
        const ids = e.steps.map(x => String(x.id || ''));
        if (ids.some(x => !x)) return { ok: false, error: 'every step needs an id' };
        if (new Set(ids).size !== ids.length) return { ok: false, error: 'step ids repeat' };
        if (e.steps.some(x => !String(x.title || x.action || '').trim())) return { ok: false, error: 'every step needs a title or an action' };
      }
    }
    return { ok: true };
  }

  // The language a method's script is written in, which decides how the id is put in.
  // Named, not inferred from machines: a laptop method is not thereby PowerShell.
  const isPowerShell = (method) => method === 'ise-f5';

  // The script as the card copies it: the committed bytes with the errand's id
  // declared, as the first line after `# @file` in PowerShell and the first line
  // in JavaScript, so a signed envelope can name its errand.
  function withErrandId(text, method, id) {
    const src = String(text || '');
    const safe = String(id).replace(/'/g, '');
    if (method === 'computer-use') return 'Errand: ' + safe + '\n\n' + src;
    if (!isPowerShell(method)) return "const ErrandId = '" + safe + "';\n" + src;
    const line = "$ErrandId = '" + safe + "'";
    const lines = src.split('\n');
    const at = /^#\s*@file\b/.test(lines[0] || '') ? 1 : 0;
    lines.splice(at, 0, line);
    return lines.join('\n');
  }

  // A pasted errand-result/1 envelope, or null for any other text.
  function envelope(text) {
    const t = String(text || '').trim();
    if (!t.startsWith('{') || !t.includes(ENVELOPE)) return null;
    let o;
    try { o = JSON.parse(t); } catch { return null; }
    if (!o || o.envelope !== ENVELOPE || typeof o.errand !== 'string' || !o.errand || !('body' in o)) return null;
    return o;
  }

  // An envelope's body as the one staged file the errand is graded against.
  function envelopeFile(env, e) {
    const type = env.outputType || e?.run?.outputType || '';
    const ext = { json: 'json', csv: 'csv' }[type] || 'txt';
    const text = typeof env.body === 'string' ? env.body : JSON.stringify(env.body, null, 2);
    return { name: (e && e.file) || env.errand + '.' + ext, text };
  }

  const g = (text) => ({ level: 'green', text });
  const a = (text) => ({ level: 'amber', text });
  const r = (text) => ({ level: 'red', text });
  const n = (k, one, many) => k + ' ' + (k === 1 ? one : (many || one + 's'));

  // A glob of the only kind worth writing here: '*' is any run of characters.
  const globRe = (p) => new RegExp('^' + String(p).split('*')
    .map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i');

  // The grade. For a read, `outcome` is the fulfill result; for any other
  // errand, it is { files: [{ name, text }] }, the text items staged for it.
  function verdict(e, outcome) {
    if (READS.includes(e.action)) {
      if (!outcome) return r('Not run yet');
      if (!outcome.ok) return r(outcome.error || 'The read failed');
      const d = outcome.data || {};
      if (e.action === 'tree') {
        const k = (d.entries || []).length;
        if (!k) return a('The listing is empty');
        if (d.truncated) return a(n(k, 'entry', 'entries') + ', but GitHub truncated the listing');
        return g(n(k, 'entry', 'entries') + ' listed');
      }
      if (e.action === 'branches') {
        const k = (d.branches || []).length;
        return k ? g(n(k, 'branch', 'branches') + ' listed') : a('No branches returned');
      }
      const files = d.files || [];
      const got = files.filter(f => f.ok).length;
      if (!got) return r('None of the ' + n(files.length, 'file') + ' could be read');
      if (got < files.length) return a(got + ' of ' + files.length + ' read; missing ' + files.filter(f => !f.ok).map(f => f.path).join(', '));
      return g('All ' + n(got, 'file') + ' read');
    }
    const files = (outcome && outcome.files) || [];
    if (!files.length) return r(e.run?.method === 'courier-bookmark' ? 'Nothing from the page yet' : 'Nothing staged yet');
    const x = e.expect || {};
    const unmet = [];
    const min = Number.isFinite(x.files) ? x.files : 1;
    if (files.length < min) unmet.push('wanted ' + n(min, 'file') + ', have ' + files.length);
    for (const pat of Array.isArray(x.names) ? x.names : []) {
      if (!files.some(f => globRe(pat).test(f.name))) unmet.push('no file matching ' + pat);
    }
    if (x.match) {
      let re = null;
      try { re = new RegExp(x.match, 'gm'); } catch { unmet.push('the expected pattern does not compile'); }
      if (re) {
        const hits = files.reduce((k, f) => k + (String(f.text || '').match(re) || []).length, 0);
        const want = Number.isFinite(x.min) ? x.min : 1;
        if (hits < want) unmet.push(n(hits, 'match', 'matches') + ' for the expected pattern, wanted ' + want);
      }
    }
    if (unmet.length) return a(unmet.join('; '));
    return g('Got what we came for: ' + n(files.length, 'file'));
  }

  // ── Step forms ────────────────────────────────────────────────────────
  // Where a step-form errand is filled: the deployed form with the errand's
  // id. An opener running a ?use= ref gets that ref's form, run top-level by
  // toss-render's ?top so a shortcuts:// link can still fire; the deployed
  // site serves only main's pages. A request's own `url` wins.
  const FORM_PAGE = 'pages/shortcut-errand.html';
  const SITE = 'https://mehrlander.github.io/web-tools/';
  function formUrl(e, { site = SITE, use = '' } = {}) {
    if (e?.url) return e.url;
    const id = 'errand=' + encodeURIComponent(String(e?.id || ''));
    if (use) return site + 'pages/toss-render.html?top&gh=mehrlander/web-tools@' + use + ':' + FORM_PAGE + '&' + id;
    return site + FORM_PAGE + '?' + id;
  }

  // The grade of a filled form. `answers` maps a step id to { matched:
  // 'yes'|'no', observed, screenshot }. Green when every step went as
  // expected; amber names the steps that did not, or were left blank.
  function stepsVerdict(steps, answers = {}) {
    const all = (steps || []).map(x => String(x.id));
    if (!all.length) return r('No steps');
    const off = all.filter(id => answers[id]?.matched === 'no');
    const blank = all.filter(id => !answers[id]?.matched);
    if (!off.length && !blank.length) return g('All ' + n(all.length, 'step') + ' as expected');
    const parts = [];
    if (off.length) parts.push('not as expected: ' + off.join(', '));
    if (blank.length) parts.push('unmarked: ' + blank.join(', '));
    return a((all.length - off.length - blank.length) + ' of ' + all.length + ' as expected; ' + parts.join('; '));
  }

  // The record that closes an errand, at its own name in the results folder.
  // A decline is served, not failed, and needs its reason: "nothing references
  // that, stop looking" is often worth more to the next session than the file.
  function close(e, { answered, message = '', data, grade, now } = {}) {
    const msg = String(message || '').trim();
    if (!answered && !msg) return { ok: false, error: 'a decline needs a message saying why' };
    const rec = { id: e.id };
    if (e.action) rec.action = e.action;
    if (e.purpose) rec.purpose = e.purpose;
    Object.assign(rec, { closedAt: now || new Date().toISOString(), ok: true, answered: !!answered, message: msg });
    if (grade) rec.verdict = grade;
    if (data !== undefined) rec.data = data;
    return rec;
  }

  // Perform a read with an injected GH class and token. Returns an outcome and
  // never throws: errors land in it. Read-only, and called only from a tap.
  //
  //   tree     recursive Git-trees listing of a repo (paths, types, sizes)
  //   branches branch names and tip shas
  //   fetch    contents of specific text files (paths)
  async function fulfill(e, { GH, token, now }) {
    // main, not the selection: an errand is an operation, not a preview.
    const ref = e.ref || 'main';
    const base = { id: e.id, action: e.action, repo: e.repo, ref, ranAt: now || new Date().toISOString() };
    if (!READS.includes(e.action)) return { ...base, ok: false, error: 'not a read: ' + (e.action || '(none)') };
    if (!String(e.repo).includes('/')) return { ...base, ok: false, error: 'bad or missing repo (owner/name)' };
    if (e.action === 'fetch' && !(e.paths || []).length) return { ...base, ok: false, error: 'fetch needs paths' };
    try {
      const gh = new GH({ token, repo: e.repo, ref });
      if (e.action === 'tree') {
        const t = await gh.req(`git/trees/${encodeURIComponent(ref)}?recursive=1`);
        return { ...base, ok: true, data: {
          truncated: !!t.truncated,
          entries: (t.tree || []).map(x => ({ path: x.path, type: x.type, size: x.size, sha: x.sha })),
        } };
      }
      if (e.action === 'branches') {
        const b = await gh.branches();
        return { ...base, ok: true, data: { truncated: b.capped, branches: b.map(x => ({ name: x.name, sha: x.commit?.sha })) } };
      }
      const files = [];
      for (const p of e.paths) {
        try { const f = await gh.get(p); files.push({ path: p, ok: true, size: f.size, text: f.text }); }
        catch (err) { files.push({ path: p, ok: false, error: String(err?.message || err) }); }
      }
      return { ...base, ok: true, data: { files } };
    } catch (err) {
      return { ...base, ok: false, error: String(err?.message || err) };
    }
  }

  // ── Pinging Gemini ────────────────────────────────────────────────────
  // A lenovo-daemon `ping` errand filed by the app's Ping section, in the
  // shape web-tools-private sessions/tools/errand_runner.py files from a
  // session: daemon-<day>-ping-<base36 ms>. The Gemini Lenovo daemon
  // forwards `prompt` to Gemini and writes the reply to
  // errands/results/<id>.json as data.reply.
  const PING_NAME = /^daemon-\d{4}-\d{2}-\d{2}-ping-[a-z0-9]+\.json$/;
  const DAEMON_RUNNER = 'mehrlander/web-tools-private@main:sessions/tools/errand_runner.py';

  function pingRequest({ prompt, registry, now }) {
    const at = now ? new Date(now) : new Date();
    const id = 'daemon-' + at.toISOString().slice(0, 10) + '-ping-' + at.getTime().toString(36);
    const lead = String(prompt || '').replace(/\s+/g, ' ').trim();
    const title = 'Ping Gemini: ' + (lead.length > 60 ? lead.slice(0, 60) + '...' : lead);
    return {
      id, title,
      note: title + '. The Gemini Lenovo daemon answers it. Nothing to do here. Decline to cancel.',
      purpose: 'get-data',
      run: { method: 'lenovo-daemon', venue: 'lenovo', script: DAEMON_RUNNER,
             op: 'ping', args: { prompt: String(prompt || '') } },
      dest: (registry || 'mehrlander/web-tools-private') + '@' + BRANCH + ':' + DIR.res,
      createdAt: at.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
  }

  // A lenovo-daemon `call-check` errand, filed from the Waiting view: one user
  // call's id, the evidence the browser gathered from GitHub, and the owner's
  // question when the Ask form carried one. The daemon asks Gemini whether the
  // call still holds, and the question first if there is one, and appends the
  // verdict to the notes store as Gemini's note about the call, voting up or
  // down on it. An empty question is left out, so the errand reads as the
  // plain check it was before questions existed.
  function callCheckRequest({ call, evidence, question, title, registry, now }) {
    const at = now ? new Date(now) : new Date();
    const id = 'daemon-' + at.toISOString().slice(0, 10) + '-call-check-' + at.getTime().toString(36);
    const q = String(question || '').trim().slice(0, 1000);
    const name = (q ? 'Gemini question: ' : 'Gemini check: ') + String(title || call || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const reg = registry || 'mehrlander/web-tools-private';
    const args = { call: String(call || ''), evidence: String(evidence || '').slice(0, 60000) };
    if (q) args.question = q;
    return {
      id, title: name,
      note: name + '. The Gemini Lenovo daemon answers it with a note on the call. Nothing to do here. Decline to cancel.',
      purpose: 'get-data',
      run: { method: 'lenovo-daemon', venue: 'lenovo', script: DAEMON_RUNNER,
             op: 'call-check', args },
      dest: reg + '@' + BRANCH + ':' + DIR.res,
      createdAt: at.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
  }

  // A ticket (`agent-ticket`): the owner's request that any assistant it is
  // open to may take, the Gemini daemon included. The record web-tools-private
  // sessions/tools/agent_errand.py's build_ticket writes for `--agent ticket`,
  // so the daemon and `agent_errand.py --agent claude|codex next` take it like
  // one filed there. kits/md-track.js files one to have a tracked edit applied
  // on a branch, where the repository's hook and CI run.
  const AGENT_ERRAND = 'mehrlander/web-tools-private@main:sessions/tools/agent_errand.py';
  const TICKET_AGENTS = ['gemini', 'claude', 'codex'];
  function ticketRequest({ title, prompt, openTo, subject, note, registry, now }) {
    const task = String(prompt || '').trim(), name = String(title || '').replace(/\s+/g, ' ').trim();
    if (!task) throw new Error('a ticket needs a prompt');
    if (!name) throw new Error('a ticket needs a title');
    const bad = (openTo || []).filter(a => !TICKET_AGENTS.includes(a));
    if (bad.length) throw new Error('a ticket is open to ' + TICKET_AGENTS.join(', ') + ', not ' + bad.join(', '));
    const named = TICKET_AGENTS.filter(a => (openTo || []).includes(a));
    const args = { prompt: task };
    if (named.length) args.open_to = named;
    if (String(subject || '').trim()) args.subject = String(subject).trim();
    const at = now ? new Date(now) : new Date();
    return {
      id: 'ticket-' + at.toISOString().slice(0, 10) + '-' + at.getTime().toString(36),
      title: name,
      note: String(note || '').trim() || name + '. A ticket open to ' + (named.length ? named.join(', ') : 'any assistant') + '. Decline to cancel.',
      purpose: 'get-data',
      run: { method: 'agent-ticket', script: AGENT_ERRAND, args },
      dest: (registry || 'mehrlander/web-tools-private') + '@' + BRANCH + ':' + DIR.res,
      createdAt: at.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
  }

  // The ping errands among a requests/ listing, newest day first. Pings filed
  // from a session's command line match too, so Ping shows every question.
  const pingNames = (names) => names.filter(n => PING_NAME.test(n)).sort().reverse();

  // Result flags describe the outcome; a result filename alone cannot say
  // whether an arriving reply is final. Older results omit these flags.
  function resultState(result) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) return null;
    return result.ok === false ? 'failed' : result.answered === false ? 'declined'
      : result.data?.settled === false ? 'reply' : 'complete';
  }

  // A listing says which ping needs a result read, not whether that reply is final.
  const pingStage = (name, claims = [], results = []) =>
    results.includes(name) ? 'answered' : claims.includes(name) ? 'thinking' : 'sent';

  // A lenovo-daemon `status` errand: the daemon closes it at once with its
  // host and tools version, so an answer means it is running.
  function statusRequest({ registry, now }) {
    const at = now ? new Date(now) : new Date();
    const id = 'daemon-' + at.toISOString().slice(0, 10) + '-status-' + at.getTime().toString(36);
    return {
      id, title: 'Check that the Gemini Lenovo daemon is running',
      note: 'Check that the Gemini Lenovo daemon is running. Nothing to do here. Decline to cancel.',
      purpose: 'test-script',
      run: { method: 'lenovo-daemon', venue: 'lenovo', script: DAEMON_RUNNER, op: 'status', args: {} },
      dest: (registry || 'mehrlander/web-tools-private') + '@' + BRANCH + ':' + DIR.res,
      createdAt: at.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
  }

  // Whether the Gemini Lenovo daemon looks alive, from what it leaves on
  // BRANCH. It writes the topics rollup a minute or two after each session record
  // goes quiet, and it answers Pings and status checks. So:
  //   checking  a status check is out and unanswered
  //   behind    work has waited past the daemon's pace: a Ping unclaimed for
  //             5 minutes, a status check unanswered for 5, or a session record
  //             10 minutes old with no topics written since
  //   up        it did something in the last hour
  //   quiet     it did nothing for an hour, and nothing was waiting on it;
  //             silence cannot tell a running daemon from a stopped one
  //   unknown   nothing to read at all
  // Times are ISO strings; `at` is the moment the reading refers to.
  const MIN = 60000;
  function daemonHealth({ now, lastTopicsAt = '', lastRecordAt = '', pings = [], check = null } = {}) {
    const t = (iso) => (iso ? Date.parse(iso) : NaN);
    const n = now ? Date.parse(now) : Date.now();
    if (check && !check.closedAt) {
      if (n - t(check.createdAt) < 5 * MIN) return { level: 'checking', at: check.createdAt };
      return { level: 'behind', why: 'check', at: check.createdAt };
    }
    const waiting = pings.filter(p => p.stage === 'sent' && n - t(p.createdAt) >= 5 * MIN)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))[0];
    if (waiting) return { level: 'behind', why: 'ping', at: waiting.createdAt };
    if (lastRecordAt && !(t(lastTopicsAt) >= t(lastRecordAt)) && n - t(lastRecordAt) >= 10 * MIN)
      return { level: 'behind', why: 'topics', at: lastRecordAt };
    const seen = [lastTopicsAt, check?.outcome !== 'declined' && check?.closedAt,
                  ...pings.filter(p => p.outcome !== 'declined').map(p => p.at)]
      .filter(Boolean).sort().pop() || '';
    if (!seen) return { level: 'unknown', at: '' };
    return { level: n - t(seen) <= 60 * MIN ? 'up' : 'quiet', at: seen };
  }

  window.Errands = { DIR, BRANCH, READS, PURPOSES, MACHINES, OUTPUT_TYPES, METHODS, ENVELOPE,
                     pending, normalize, validate, parseScript, withErrandId, envelope,
                     envelopeFile, verdict, close, fulfill, pingRequest, callCheckRequest, ticketRequest, TICKET_AGENTS, pingNames, pingStage, resultState,
                     statusRequest, daemonHealth, FORM_PAGE, formUrl, stepsVerdict };
})();
