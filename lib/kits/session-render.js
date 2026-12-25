// session-render.js — a session record as a readable conversation.
//
// The store in web-tools-private keeps one JSON record per Claude Code session
// (its sessions/README.md is the schema). Through schema 3 that record was a
// log: what was asked, what tools ran, and counts. Schema 4 added `replies`,
// the assistant's own prose, which is what makes the file a conversation and
// this file worth having.
//
// Framework-free and DOM-rendering, the same shape as chat-render.js and
// vanilla-demo.js, loaded via gh.load. It composes rather than duplicates:
// chat-render.js renders a turn and promotes fenced blocks to live artifacts,
// swipe-deck.js owns the track and the takeover, claude-mark.js owns the
// logomark on the header's session link. Load all three first; in this repo
// gh-boot already carries claude-mark, so a page's chain names only the two.
//
//   await sessionRender.ready()                  // chatRender.ready(), once
//   sessionRender.turns(record)   -> [{role, md, ts, label}]  one merged sequence
//   sessionRender.groups(turns)   -> [[turn]]    the deck's slide grouping
//   sessionRender.launchOf(record) -> {at,session,short,label,md}|null  the other
//                                  session's message the record opens on, before any ask
//   sessionRender.blocks(card)    -> [{turn}|{tools,…}|{steps,label}]  card layout
//   sessionRender.outline(record) -> [{i,title,source,kind,role,ts,ran,calls,turns,
//                                     compactions,exchange}]
//   sessionRender.find(record,q)  -> {terms,hits,total,occurrenceTotal,matchedTerms,allTerms}
//                                   hits carry card indices and prose snippets
//   sessionRender.findParts(text,terms) -> [{text,match}] literal excerpt spans
//   sessionRender.describe(record)-> {title, subtitle}
//   sessionRender.compactions(record) -> [turn]  the record's compaction summaries
//                                  as turns of role `compaction`; turns() merges them
//   sessionRender.compactionLabel(turn) -> string  the fold's one line
//   sessionRender.summaryRuns(text) -> [{text,kind}]  a summary's inline marks
//   sessionRender.compactionBody(text, o?) -> element  the summary, line for line
//   sessionRender.clockOf(at)     -> 'HH:MM:SS' in the reader's zone, or ''
//   sessionRender.isSend(call)    -> a message to another session (send_message)
//   await sessionRender.open(record, o?)  -> {el, close}   fullscreen takeover
//                                  o.parent drills from an open deck instead
//   await sessionRender.deck(record, o?)  -> element       inline deck
//
// kits/session-export.js is the optional fifth: load it after this one and the
// takeover grows an Export button, which opens the turn picker on the card the
// reader is looking at. Pass `export: false` to suppress it.
//
// ── Why the merge works, and why it is here rather than in the record ───────
//
// `prompts`, `replies` and `calls` are three parallel lists in the record, each
// carrying `at`. The record deliberately does not interleave them: each has its
// own caps and its own accounting, and a reader wanting only the asks should
// not have to filter a mixed list. So deciding what a "turn" is belongs to
// whatever renders one, which is this file.
//
// ── A card is one exchange, and the tool calls fold ────────────────────────
//
// A new card starts at each user ask, so a slide carries the whole of one
// exchange: the question, every sentence of the answer, and everything that
// ran in between. That is the unit a reader is looking for. Swiping lands on
// "the time I asked about X" rather than partway through answering it, and the
// contents list becomes a list of questions.
//
// It only works because the machinery folds. A run of tool calls plus the
// short assistant turn that announced it ("Now let me render it to check the
// pixels") is one STEP, and a run of adjacent steps collapses into ONE fold
// covering the whole of the preparation. So a card is the question, one line
// for everything done to answer it, and the reply. Opening that line lays the
// work out flat, sentence then calls, step after step. Measured over the 154
// schema-4 records in the store on 2026-08-26: 2,458 exchanges, median 10
// calls and 3 prose turns each, and 94% of the narrating turns fold. The tail
// is real and stays honest rather than being split: p90 is 44 calls, and the
// largest single exchange is 339, which is one line until someone opens it.
//
// This replaces the first grouping, which started a card at each ask AND at
// each assistant prose turn, with the calls attaching to the prose above them.
// That was the right call before the fold existed, since the alternative then
// was a slide carrying a hundred expanded tool entries. What it cost was the
// exchange: the same store came to 14,297 cards, so a question and its answer
// were five or six swipes apart and the pager clustered them with a margin.
// The fold buys the condensation the split was paying for, so the split is
// gone and the exchange is back.
//
// The prose turn still carries the reading: it is what a fold hangs under, and
// what titles a card when the ask says little. That remains the reason schema 4
// had to land before any of this.
(() => {
  const CR = () => {
    if (!window.chatRender) throw new Error('session-render: load chat-render.js first');
    return window.chatRender;
  };

  const num = n => Number(n || 0).toLocaleString();
  const isLocal = r => /^local-conversation\/\d+$/.test(r?.format || '');
  const providerName = r => ({ codex: 'Codex', gemini: 'Gemini', antigravity: 'Gemini' }
    [r?.assistant || r?.engine] || 'Assistant');
  const childKind = r => isLocal(r) && ['subagent', 'guardian_review'].includes(r.kind);
  const sourceIdentity = x => Object.fromEntries(['id', 'source_id', 'turn_id', 'ordinal', 'phase']
    .filter(k => x[k] != null).map(k => [k, x[k]]));
  const promptText = (p, r) => {
    const text = p.text || '';
    if (!isLocal(r) || String(text).trim()) return text;
    const count = Array.isArray(p.attachments) ? p.attachments.length : 0;
    return count ? '*' + num(count) + (count === 1 ? ' attachment*' : ' attachments*')
      : p.has_attachments ? '*Attachment input*' : text;
  };

  // Bytes, by the estate's one rule (Traffic.fmtBytes). A dropped body is
  // described by its size, so this is the whole of what such an entry says.
  const bytes = (n) => window.Traffic.fmtBytes(Number(n || 0));

  // The time a turn prints: the reader's own clock, as the outline's rail and
  // the search passages print theirs. `at` stays beside it for placing a turn.
  const clockOf = (at) => {
    const d = new Date(at || NaN);
    return Number.isNaN(d.getTime()) ? ''
      : [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
  };

  const fence = (lang, code) => '```' + (lang || '') + '\n' + String(code ?? '') + '\n```';

  // The command for Bash; everything else is a path, a pattern or a URL, which
  // reads better unhighlighted than mislabelled.
  const argLang = name => (name === 'Bash' ? 'bash' : '');

  // Only JSON is claimed, and only to unlock chat-render's Table view, whose
  // own test re-parses and simply offers no tab when the parse fails (a clipped
  // body being the common case). HTML is deliberately NOT claimed: a Render tab
  // over a body that may be missing its middle would draw a broken page and
  // present it as the thing the session saw.
  const bodyLang = body => (/^\s*[[{]/.test(body || '') ? 'json' : '');

  // ── One tool call as a turn ────────────────────────────────────────────────
  // The arg is what ran; the body is what came back. When no body was kept, the
  // entry still says how much there was, because `bytes` and `sha` ride every
  // call whether or not its body survived, and "4.2 KB not kept" is a different
  // statement from an empty result.
  // `parts` splits the same string two ways rather than building it twice: the
  // deck reads `md` and never looks at the halves, while session-export.js
  // emits the argument without the result body (the usual way an excerpt stays
  // small enough to paste). Keeping the split here rather than in the exporter
  // means the fencing heuristics above have one owner; a second reader deriving
  // its own would be a second answer to "is this JSON".
  // ── A dispatch shows the work, not the receipt (schema 8) ────────────────
  // An `Agent` call's own result is a launch receipt: an id, and a sentence
  // telling the main loop not to quote it. Rendering 124 of those renders
  // nothing, which is what this deck did for a fan-out before schema 8.
  //
  // The record now carries what each agent then DID, joined to its dispatch by
  // `tool_use_id`, so the dispatch turn shows that instead. Both fan-out
  // shapes are covered because they carry their work in different places: a
  // judgment agent's is its `returned` prose, a structured agent's is the
  // content of the files it wrote, and a run of 124 is legible only if the
  // label names which agent each one was.
  const DISPATCH = new Set(['Agent', 'Task']);

  const agentIndex = r => new Map(
    (r.agents || []).filter(a => a && a.tool_use_id).map(a => [a.tool_use_id, a]));

  const EXT_LANG = { json: 'json', md: 'markdown', markdown: 'markdown', py: 'python',
                     js: 'javascript', mjs: 'javascript', sh: 'bash', bash: 'bash',
                     html: 'html', css: 'css', yml: 'yaml', yaml: 'yaml', csv: '', txt: '' };

  const langOf = (path, text) => {
    const ext = String(path || '').split('.').pop().toLowerCase();
    return ext in EXT_LANG ? EXT_LANG[ext] : bodyLang(text);
  };

  const oneLine = (t, n = 120) => {
    const s = String(t || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  };

  const spanOf = (a, b) => {
    const s = Date.parse(a), e = Date.parse(b);
    if (!s || !e || e < s) return '';
    const sec = Math.round((e - s) / 1000);
    return sec < 60 ? sec + 's' : Math.floor(sec / 60) + 'm ' + (sec % 60) + 's';
  };

  // ── How much of an agent to draw ────────────────────────────────────────
  // A fan-out of three is READ; a fan-out of a hundred is SCANNED, and the
  // difference is arithmetic rather than taste. Measured on the two largest
  // records on file: 124 agents expand to 886 KB of markdown and 156 agents to
  // 8.0 MB, while the RETURNS, the part a reader opened the card for, are 12 KB
  // and 129 KB. So 1.5% of what expansion delivers is what expansion was for.
  //
  // Above the threshold an agent draws its return and its shape, and its call
  // list and the files it wrote stay in the record rather than in the card,
  // reachable with `search.py --agents`. Below it nothing changes: a review
  // panel's three agents still arrive whole, because there the authored file IS
  // the answer and the return is only its receipt.
  //
  // Reported 2026-09-08 from a phone, on a card whose single fold held 126
  // dispatches: "if I try to expand it, it gets overloaded."
  const AGENT_DENSE = 6;

  function agentBody(a, dense) {
    const parts = [];
    if (a.returned) parts.push(a.returned.trim());

    const calls = (a.calls || []).filter(c => c && c.name);
    const wrote = calls.filter(c => typeof c.content === 'string' && c.content.trim());
    const authored = wrote.reduce((n, c) => n + c.content.length, 0);
    const meta = [a.model, a.type && a.type !== 'general-purpose' ? a.type : '',
                  spanOf(a.started, a.ended),
                  a.tokens?.output ? num(a.tokens.output) + ' out' : '',
                  calls.length ? calls.length + (calls.length === 1 ? ' call' : ' calls') : '',
                  // Only in the dense case, where it stands in for the list.
                  dense && authored ? bytes(authored) + ' authored' : '',
    ].filter(Boolean).join('  ·  ');
    if (meta) parts.push('*' + meta + '*');

    // The paths still show when the content does not: a reader scanning a
    // hundred agents wants to know WHICH file each one produced, and a bare
    // byte count answers a different question.
    if (dense) {
      for (const c of wrote) parts.push('**Wrote** `' + (c.arg || '') + '`  ·  ' + bytes(c.content.length));
      return parts.filter(Boolean).join('\n\n');
    }

    if (calls.length) {
      parts.push(calls.map(c => {
        const bits = ['- `' + c.name + '`'];
        if (c.arg) bits.push(' — ' + oneLine(c.arg));
        if (c.content) bits.push('  ·  ' + bytes(c.content.length) + ' authored');
        if (c.ok === false) bits.push('  ·  **failed**');
        return bits.join('');
      }).join('\n'));
    }

    // The authored files last and in full, because for a structured fan-out
    // they ARE the output and the return above them is only a receipt. Fenced
    // so chat-render promotes each to a live artifact rather than a wall.
    for (const c of wrote) {
      parts.push('**Wrote** `' + (c.arg || '') + '`');
      parts.push(fence(langOf(c.arg, c.content), c.content)
        + (c.content_clipped ? '\n\n*Clipped to the per-file cap.*' : ''));
    }
    return parts.filter(Boolean).join('\n\n');
  }

  function callTurn(c, agents, dense) {
    const agent = c.agent && agents ? agents.get(c.agent) || null : null;
    // A dispatch's arg is the prompt the agent was given, and in a fan-out
    // being scanned it is the least of the three things on screen: chat-render
    // draws a fenced block as a live code card with its own chrome, which at
    // twenty agents is twenty cards standing above twenty returns. One quoted
    // line says the same thing at a fifth of the height. Below the density
    // threshold it stays a card, where a reader is reading it.
    const arg = !c.arg ? ''
      : (agent && dense) ? '> ' + oneLine(c.arg, 72)
      : fence(argLang(c.name), c.arg);
    let body;
    if (agent) {
      // The agent's work stands in for the launch receipt entirely. The
      // receipt says only that a dispatch succeeded, which `ok` already says.
      body = agentBody(agent, dense);
    } else if (c.body) {
      body = fence(bodyLang(c.body), c.body)
        + (c.clipped ? '\n\n*Clipped to the per-result cap; the elision is marked inline.*' : '');
    } else if (c.output_unprojected) {
      body = '*Result not shown here; see full record.*';
    } else if (DISPATCH.has(c.name) && c.ok === false) {
      // A refused dispatch: no agent ran, and saying so beats a raw receipt.
      body = '*Dispatch refused; no agent ran.*';
    } else if (c.bytes) {
      body = '*' + bytes(c.bytes) + ' returned, body not kept.*';
    } else {
      body = '*No output.*';
    }
    return {
      role: 'tool',
      ts: clockOf(c.at),
      // Naming the agent is what makes a folded run of 124 readable: "Agent"
      // repeated 124 times is a count, "Reader batch 28" is a list.
      label: agent
        ? [c.name, agent.label, agent.model].filter(Boolean).join(' · ')
        : c.name + (c.ok === false ? ' · failed' : ''),
      md: [arg, body].filter(Boolean).join('\n\n'),
      parts: { arg, body },
      src: c,
      agent,
      at: c.at || '',
      ...sourceIdentity(c),
    };
  }

  function localCaptureNote(r) {
    const c = r.capture || {};
    const kind = ({ user: 'User conversation', subagent: 'Subagent',
      guardian_review: 'Approval review', unknown: 'Unclassified thread' })[r.kind];
    const parts = [kind ? '**Thread:** ' + kind + '.' : ''];
    if (r.parent?.short) parts.push('**Parent:** [Open parent session](https://mehrlander.github.io/web-tools/pages/session.html#id='
      + encodeURIComponent(r.parent.short) + ').');
    else if (r.parent?.session_id) parts.push('**Parent thread:** `' + r.parent.session_id + '`.');
    if (r.format === 'local-conversation/1') {
      parts.push('**Capture:** Conversation text only. Tool results, reasoning and usage were outside this format\'s capture scope.');
    } else {
      const state = ({ complete: 'Complete for the available local sources.', partial: 'Partial.',
        unavailable: 'Source content unavailable.' })[c.state] || 'Coverage not reported.';
      parts.push('**Capture:** ' + state);
    }
    const sources = Array.isArray(c.sources) ? c.sources.map(s => [s.source || s.name, s])
      : Object.entries(c.sources || {});
    for (const [name, source] of sources) if (name && source?.state) {
      parts.push('- ' + name.replace(/[_-]/g, ' ') + ' source: ' + source.state.replace(/[_-]/g, ' ') + '.');
    }
    for (const gap of c.gaps || []) {
      if (typeof gap === 'string' && gap) parts.push('- ' + gap);
      else if (gap && typeof gap === 'object' && gap.reason) {
        parts.push('- ' + [gap.source, String(gap.reason).replace(/[_-]/g, ' ')].filter(Boolean).join(': ')
          + (gap.count != null ? ' (' + num(gap.count) + ')' : '')
          + (gap.scope ? '. Scope: ' + String(gap.scope).replace(/[_-]/g, ' ') : '') + '.');
      }
    }
    if (Array.isArray(c.omissions)) {
      for (const omission of c.omissions) if (typeof omission === 'string' && omission) parts.push('- ' + omission);
    } else {
      for (const [key, count] of Object.entries(c.omissions || {})) if (count) {
        const label = ({ media_bytes: 'Media items with omitted bytes', encrypted_content: 'Encrypted items omitted' })[key]
          || key.replace(/_/g, ' ');
        parts.push('- ' + label + ': ' + num(count) + '.');
      }
    }
    if (r.format !== 'local-conversation/1' && !r.tokens) {
      parts.push((r.usage_ledger || []).length
        ? '**Usage:** Native usage entries are retained in the record. Token totals and cost are not inferred.'
        : '**Usage:** No token totals or cost reported.');
    }
    return { role: 'meta', label: 'Local capture coverage', capture: true,
      md: parts.filter(Boolean).join('\n\n'), at: '' };
  }

  // ── What this record could not hold ────────────────────────────────────────
  // The same job the Sessions tab footnote does, carried into the deck, because
  // a deck is read one card at a time and a reader who lands mid-session should
  // still be able to tell a quiet session from a partial record. Only says
  // something when something IS missing: a complete schema-4 record gets no
  // note at all rather than a clean bill of health nobody asked for.
  function captureNote(r) {
    if (isLocal(r)) return localCaptureNote(r);
    const schema = r.schema || 1;
    const gaps = [];
    if (schema < 4) {
      gaps.push('**Assistant prose was not captured** at this schema. Every turn '
        + 'overwrote one variable, so only the last survives, cut to 500 characters. '
        + 'The answering half of this conversation is gone, not absent because it was quiet.');
    }
    if (schema < 3) gaps.push('File attention and the harness session link postdate this record.');
    if (schema < 2) gaps.push('Tool calls were not captured at all; only the histogram survives.');
    if (r.prompts_stored < r.exchanges)
      gaps.push(`${num(r.prompts_stored)} of ${num(r.exchanges)} asks stored; the rest hit the prompt cap.`);
    if (r.replies_elided) gaps.push(`${num(r.replies_elided)} prose turns elided at the record's prose budget.`);
    if (r.bodies_elided) gaps.push(`${num(r.bodies_elided)} result bodies elided at the record's body budget.`);
    if (r.bodies_dropped)
      gaps.push(`${num(r.bodies_dropped)} result bodies dropped by policy: a receipt, or a Read whose path is counted in \`files\` instead.`);
    // A fan-out this record cannot describe. Only for a record that actually
    // dispatched: saying "no subagents captured" on a session that ran none
    // would report a gap where there was no work, which is the opposite of
    // what this note is for.
    const dispatched = (r.tools || {}).Agent || (r.tools || {}).Task || 0;
    if (schema < 8 && dispatched) {
      gaps.push('**' + num(dispatched) + ' agents were dispatched and none of their '
        + 'work was captured.** Their prompts are here; what each returned, the calls '
        + 'it made and the files it wrote are not. They were never read rather than '
        + 'trimmed: the recorder did not open the directory they live in until '
        + 'schema 8. Those transcripts died with the container.');
    }
    if (!gaps.length) return null;

    return {
      role: 'meta',
      label: 'What this record does not hold',
      capture: true,
      md: gaps.map(g => '- ' + g).join('\n'),
      at: '',
    };
  }

  // ── The closing summary ───────────────────────────────────────────────────
  // What the session touched, as the deck's last card. This is the content the
  // Sessions pane used to carry in an inline expansion below the row, which
  // meant two detail surfaces for one record: the pane's, and this. Two
  // surfaces is what made the feature confusing to arrive at, so the expansion
  // is gone and its one piece of unique content lives here, at the end of the
  // reading rather than beside the list.
  //
  // `files` counts four file tools and nothing else. The caveat travels with
  // the numbers rather than sitting in a doc, because without it the ranking
  // says the opposite of the truth on exactly the documents that matter most:
  // one injected at session start reads zero while being among the most-read
  // files in the estate.
  const FILES_SHOWN = 30;
  const TOOLS_SHOWN = 10;

  function summaryTurn(r) {
    const parts = [];
    const files = Object.entries(r.files || {})
      .map(([p, k]) => [p, Object.values(k).reduce((a, b) => a + b, 0), k])
      .sort((a, b) => b[1] - a[1]);
    if (files.length) {
      parts.push((isLocal(r) ? '**Recorded file paths** (' : '**Files opened** (')
        + num(r.files_total || files.length) + ')');
      parts.push(files.slice(0, FILES_SHOWN)
        .map(([p, , k]) => '- `' + p + '` — '
          + Object.entries(k).sort().map(([kind, n]) => n + ' ' + kind).join(', '))
        .join('\n'));
      if (files.length > FILES_SHOWN)
        parts.push('*' + num(files.length - FILES_SHOWN) + ' more not shown.*');
      if (!isLocal(r)) parts.push('*Counts `Read`, `Edit`, `Write` and `NotebookEdit` only. A file read '
        + 'through a shell command, or a document injected at session start rather than '
        + 'opened, does not appear here at all.*');
    }
    const tools = Object.entries(r.tools || {}).sort((a, b) => b[1] - a[1]);
    if (tools.length) {
      parts.push('**Tools**');
      parts.push(tools.slice(0, TOOLS_SHOWN).map(([t, n]) => '- `' + t + '` — ' + num(n)).join('\n'));
    }
    // The fan-out, if there was one. Placed above Tokens because the next
    // block is the session's OWN spend and a reader needs to know an agent
    // total sits beside it rather than inside it.
    const ags = r.agents || [];
    if (ags.length || r.agents_dispatched) {
      const models = {};
      for (const a of ags) models[a.model || '?'] = (models[a.model || '?'] || 0) + 1;
      parts.push('**Agents** (' + num(r.agents_total || ags.length) + ')');
      const line = [
        Object.entries(models).sort((a, b) => b[1] - a[1])
          .map(([m, n]) => num(n) + ' ' + m).join(', '),
        r.agent_calls_total ? num(r.agent_calls_total) + ' calls' : '',
        r.agent_tokens?.output ? num(r.agent_tokens.output) + ' output tokens' : '',
      ].filter(Boolean).join('  ·  ');
      if (line) parts.push(line);
      const notes = [];
      if (r.agents_refused)
        notes.push(num(r.agents_refused) + ' dispatch'
          + (r.agents_refused === 1 ? ' was' : 'es were')
          + ' refused outright, usually the concurrency cap; no agent ran.');
      if (r.agents_unaccounted)
        notes.push('**' + num(r.agents_unaccounted) + ' launched and left no transcript.** '
          + 'That is the silent drop: dispatched, never reported.');
      if (r.agents_carried)
        notes.push(num(r.agents_carried) + ' of these were kept from the previous record '
          + 'because the agents\u2019 own transcripts had gone. This record is now the only copy.');
      if (notes.length) parts.push(notes.map(n => '- ' + n).join('\n'));
      parts.push('*Agent spend is counted apart from the session\u2019s own, below: '
        + 'one total could not be split back apart.*');
    }

    const tk = r.tokens || {};
    if (tk.output || tk.input) {
      parts.push('**Tokens**');
      parts.push(['output', 'input', 'cache_read', 'cache_write']
        .filter(k => tk[k]).map(k => '- ' + k.replace('_', ' ') + ' — ' + num(tk[k])).join('\n'));
    }
    if (!parts.length) return null;
    return { role: 'meta', label: 'What this session touched', md: parts.join('\n\n'), at: '￿￿', _card: true };
  }

  // ── The merged sequence ───────────────────────────────────────────────────
  // Sorted by `at`, then by a per-kind rank so that turns sharing a timestamp
  // land in the order they happened rather than the order the lists were
  // concatenated. The rank matters at one-second granularity: an assistant turn
  // and the tool calls it issued carry the SAME `at`, since both are read from
  // one transcript message, so without a rank the calls could sort above the
  // sentence that introduced them.
  //
  // A compaction ranks between the ask and the answer. It is the harness
  // writing in the user's role, and what follows it is the assistant carrying
  // on from it, so at a shared second the summary leads the work it resumed.
  // No compaction in the store shares a second with any other turn (166 on
  // 2026-10-30), so the rank settles a tie the data has not yet produced.
  const RANK = { user: 0, meta: 0.4, compaction: 0.5, assistant: 1, tool: 2 };

  // ── Compaction summaries (record schema 14) ──────────────────────────────
  // When a session runs out of context the harness replaces the conversation
  // so far with a summary and carries on from it. The record keeps each one
  // under `injected`, kind `compaction`: `at`, `chars`, and the summary whole
  // in `body`. Each becomes a turn here, so the merge below places it by `at`
  // and it lands inside the exchange it interrupted. Measured over the store on
  // 2026-10-30: all 166 fall mid-exchange, with work after them before the
  // next ask, so a compaction is never a card of its own.
  //
  // `head` is the opening of the same text, and stands in only where a record
  // kept no body; `chars` still says how long the whole was.
  function compactions(record) {
    return ((record || {}).injected || [])
      .filter(x => x && x.kind === 'compaction')
      .map(x => {
        const md = String(x.body || x.head || '');
        return { role: 'compaction', label: 'Context compaction', md,
                 chars: Number.isFinite(x.chars) ? x.chars : md.length,
                 ts: clockOf(x.at), at: x.at || '' };
      });
  }

  // ── What launched the session ─────────────────────────────────────────────
  // A session another session starts opens on that session's message, before
  // any owner prompt. The record names it in `launched_by` from schema 18, with
  // the sender's short id where the archive held its record; an older record
  // still has the message itself under `injected`, kind `harness`. It is no
  // prompt, so it takes no number: the work before the first ask is the launch
  // exchange, and Gemini's turns still count the owner's prompts from 0.
  const LAUNCH_RE = /^<cross-session-message from-session="(session_[A-Za-z0-9]+)">/;
  const LAUNCHES = new WeakMap();
  // The message without the harness's wrapper and preamble: the text after
  // the first blank line when every line of it is indented four spaces, as
  // record.py's message_text reads a relayed one.
  function launchText(body) {
    const inner = (/<cross-session-message[^>]*>([\s\S]*?)(?:<\/cross-session-message>|$)/.exec(String(body || '')) || [])[1] || '';
    const t = inner.replace(/^\n+|\n+$/g, ''), cut = t.indexOf('\n\n');
    const rest = cut < 0 ? '' : t.slice(cut + 2), lines = rest.split('\n');
    return cut >= 0 && lines.every(l => !l || l.startsWith('    ')) ? lines.map(l => l.slice(4)).join('\n').trim() : t.trim();
  }
  function launchOf(record) {
    if (!record || typeof record !== 'object') return null;
    if (LAUNCHES.has(record)) return LAUNCHES.get(record);
    const first = (record.prompts || []).map(p => p?.at || '').filter(Boolean).sort()[0] || '';
    const row = (record.injected || []).filter(x => x?.at && (!first || x.at < first))
      .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
      .find(x => LAUNCH_RE.test(x.head || x.body || ''));
    const lb = record.launched_by && typeof record.launched_by === 'object' ? record.launched_by : null;
    let out = null;
    if (lb?.at || row) {
      const short = typeof lb?.short === 'string' ? lb.short : '';
      out = { at: lb?.at || row.at, session: lb?.session || LAUNCH_RE.exec(row.head || row.body)[1], short,
              label: 'Launched by ' + (short || 'another session'), md: launchText(row?.body || '') };
    }
    LAUNCHES.set(record, out);
    return out;
  }

  function turns(record) {
    const r = record || {};
    const out = [];
    for (const p of r.prompts || [])
      out.push({ role: 'user', md: promptText(p, r), ts: clockOf(p.at), at: p.at || '',
                 ...sourceIdentity(p),
                 ...(childKind(r) ? { origin: r.kind,
                   technical: true,
                   label: r.kind === 'guardian_review' ? 'Review input' : 'Agent brief' } : {}),
                 ...(p.origin ? { origin: p.origin } : {}) });
    for (const x of r.replies || [])
      out.push({ role: 'assistant', md: x.text || '', ts: clockOf(x.at), at: x.at || '',
        ...sourceIdentity(x),
        ...(isLocal(r) ? { label: providerName(r) + (x.phase ? ' · ' + x.phase : '') } : {}) });
    const agents = agentIndex(r);
    // Density is a property of the RECORD, not of the run, because a turn is
    // built before the runs are grouped. That is also the truer unit: a session
    // that dispatched a hundred agents is one a reader scans throughout, not
    // one that switches register between two folds.
    const dense = agents.size > AGENT_DENSE;
    for (const c of r.calls || []) out.push(callTurn(c, agents, dense));
    out.push(...compactions(r));
    // The launch message heads the work before the first ask, as a note: no
    // ask, so the exchanges after it keep their numbers.
    const launch = launchOf(r);
    if (launch) out.push({ role: 'meta', label: launch.label, md: launch.md || '', launch: true,
                           session: launch.session || '', short: launch.short || '',
                           ts: clockOf(launch.at), at: launch.at || '' });
    if (isLocal(r)) for (const x of r.injected || []) {
      if (x.kind === 'compaction') continue;
      const md = x.text || x.body || x.head || '';
      if (!md) continue;
      const origin = x.origin?.kind || x.origin || x.kind;
      const label = origin === 'guardian_review' ? 'Review input'
        : origin === 'subagent' ? 'Agent brief' : 'Session context';
      out.push({ role: 'meta', label, md, context: true, chars: md.length,
        at: x.at || '', ts: clockOf(x.at), ...sourceIdentity(x) });
    }

    out.forEach((t, i) => { t._i = i; });
    out.sort((a, b) =>
      (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)
      || (Number.isFinite(a.ordinal) && Number.isFinite(b.ordinal) ? a.ordinal - b.ordinal : 0)
      || (RANK[a.role] - RANK[b.role])
      || (a._i - b._i));

    // A schema-1 through -3 record has no `replies`, so `last_message` is the
    // only assistant text on file. Show it as what it is rather than dropping
    // the one sentence that survived: placed at the end, where it was said.
    if (!(r.replies || []).length && r.last_message) {
      out.push({
        role: 'assistant', md: r.last_message, ts: '',
        label: 'Assistant · final turn only', at: '￿',
      });
    }

    const note = captureNote(r);
    const summary = summaryTurn(r);
    return [...(note ? [note] : []), ...out, ...(summary ? [summary] : [])];
  }

  // A card per ask: the question and everything the session did before the next
  // question. A leading meta note joins the first card rather than taking a
  // slide of its own, so the deck opens on the conversation and not on a
  // disclaimer. A turn marked `_card` forces its own slide: the closing summary
  // is not part of the last exchange and should not be read as its tail.
  //
  // A compaction ahead of the first ask, with nothing else before it, joins
  // that ask's card on the same terms as the note: alone it is not an exchange.
  function groups(list) {
    const out = [];
    for (const t of list) {
      if (!out.length || t._card || t.role === 'user') out.push([]);
      out[out.length - 1].push(t);
    }
    if (out.length > 1 && out[0].every(t => t.role === 'meta' || t.role === 'compaction')) {
      const [lead, ...rest] = out;
      rest[0] = [...lead, ...rest[0]];
      return rest;
    }
    return out;
  }

  // ── A card's layout ───────────────────────────────────────────────────────
  // Consecutive tool calls become one block, everything else stays a turn of
  // its own. The run is the unit because that is how the work arrives: a
  // sentence, then the several calls it introduced, then the next sentence. So
  // a fold per run keeps the prose sequence intact and hides only the
  // machinery, where a fold per call would leave one collapsed line per call
  // and condense nothing.
  //
  // Pure, and separate from the rendering, so the layout can be asserted
  // without a DOM.
  // A run carries its own `label`, since that line is the only thing a reader
  // sees on the way past a closed fold: the count, the tools in the order they
  // ran, and any failures. Deriving it here rather than in the renderer keeps
  // it assertable without a DOM.
  function runLabel(list) {
    const failed = list.filter(t => t.src?.ok === false).length;
    // A run that is all dispatches is a fan-out, and "20 calls" describes it
    // less well than "20 agents" does. blocks() guarantees the run is pure one
    // way or the other, so this is a property of its first turn.
    const dispatches = list.filter(t => DISPATCH.has(t.src?.name)).length;
    if (dispatches === list.length) {
      const ran = list.filter(t => t.agent).length;
      // A refused dispatch is not a failed agent: no agent ran, the harness
      // turned it away at the concurrency cap. Counting them together would
      // report 126 agents on a fan-out where 124 did the work.
      return [
        ran + (ran === 1 ? ' agent' : ' agents'),
        // The models, since "126× Agent" is the one fact the count already gave.
        modelsIn(list),
        dispatches > ran ? (dispatches - ran) + ' refused' : '',
      ].filter(Boolean).join('  ·  ');
    }
    return [
      list.length + (list.length === 1 ? ' call' : ' calls'),
      ranSummary(list),
      failed ? failed + ' failed' : '',
    ].filter(Boolean).join('  ·  ');
  }

  // Which models ran, in first-seen order with counts, the same shape
  // ranSummary gives tool names. A fan-out's interesting axis is who did the
  // work, not that every call was named Agent.
  function modelsIn(list) {
    const order = [], seen = new Map();
    for (const t of list) {
      const m = t.agent?.model;
      if (!m) continue;
      if (!seen.has(m)) { seen.set(m, 0); order.push(m); }
      seen.set(m, seen.get(m) + 1);
    }
    return order.map(m => (seen.get(m) > 1 ? seen.get(m) + '× ' : '') + m).join(', ');
  }

  // ── The step intro ────────────────────────────────────────────────────────
  // "Let me check the Sessions tab." "Now I'll make the change." "Now let me
  // render it." A short assistant turn immediately followed by tool calls is
  // not an answer, it is the sentence that introduces the work, and leaving it
  // expanded put three or four of them between the question and the reply that
  // actually answered it. So it folds WITH its calls and becomes the fold's
  // lead line, which is a better label than the tool names alone: "Now I'll
  // make the merged-is-purple change" places a run that "3 calls · Read, 2×
  // Edit" only describes.
  //
  // The cut is length, and the two populations barely overlap. Measured over
  // the store on 2026-08-26: 9,739 assistant turns are followed by calls and
  // run a median of 97 characters (p90 213); the 2,100 that are not run a
  // median of 3,499 (p10 660). At 300 characters, 94% of the narrating turns
  // fold. The rest are long enough to be saying something, so they stay
  // expanded with their calls folded beneath them, which is the shape a turn
  // that both reports and continues actually has.
  const STEP_INTRO = 300;

  // An empty run (an intro block that has not collected its calls yet) accepts
  // whatever comes first and takes its kind from it.
  const isDispatchTurn = t => DISPATCH.has(t.src?.name);
  const sameRun = (run, t) => !run.length || isDispatchTurn(run[0]) === isDispatchTurn(t);

  const blocks = card => cardBlocks(card);

  function cardBlocks(card, reveal) {
    const list = card || [];
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.role === 'tool') {
        const last = out[out.length - 1];
        // A DISPATCH RUN IS ITS OWN BLOCK. A fan-out interleaved with the main
        // loop's own Bash and Read calls otherwise merged into one fold whose
        // label said "173 calls", which names neither half, and whose single
        // toggle opened both at once. Splitting at the boundary is what lets
        // the label say "124 agents" and lets a reader open the fan-out
        // without also unrolling the shell work around it.
        if (last && last.tools && sameRun(last.tools, t)) last.tools.push(t);
        else out.push({ tools: [t] });
        continue;
      }
      if (t.role === 'assistant' && (t.md || '').length <= STEP_INTRO
          && list[i + 1]?.role === 'tool' && !reveal?.(t)) {
        out.push({ tools: [], intro: t });
        continue;
      }
      out.push({ turn: t });
    }
    for (const b of out) if (b.tools) {
      b.label = runLabel(b.tools);
      // The sentence, put through the same titler the outline uses, so a lead
      // that opens with chrome is skipped here too rather than labelling a
      // fold with a URL.
      if (b.intro) b.lead = leadTitle(b.intro.md).title;
    }
    return sequence(out);
  }

  // ── The sequence ──────────────────────────────────────────────────────────
  // Steps run in a row: check, then edit, then render, then check again. One
  // fold each still left seven or eight lines of preparation standing between
  // the question and the reply, which is the same complaint one level up. So a
  // RUN of adjacent steps collapses into one fold, and the per-step folds
  // become its contents.
  //
  // The steps stay in the DATA, since the label counts them and the render
  // needs their order, but they are not a second layer of folds: opening the
  // sequence lays every sentence and every call out in place. Nesting was
  // tried and it was a fold too many, a menu standing where the work should
  // be. One fold to open, and what is behind it is the thing itself.
  //
  // A lone step is not wrapped, so it keeps its own sentence as its label
  // rather than being counted as "1 step".
  // A FAN-OUT IS NOT A STEP. blocks() gives a dispatch run its own block, and
  // this pass would hand it straight back: adjacent tool blocks combine, so the
  // fan-out would become one step inside a sequence fold with the shell work on
  // either side of it, which is the fold the split exists to undo. So a
  // dispatch block neither joins a sequence nor starts one, and keeps a fold of
  // its own saying how many agents are behind it.
  const isFanOut = b => !!(b.tools && b.tools.length && isDispatchTurn(b.tools[0]));

  function sequence(list) {
    const out = [];
    for (const b of list) {
      const last = out[out.length - 1];
      if (isFanOut(b)) { out.push(b); continue; }
      if (b.tools && last?.steps) { last.steps.push(b); continue; }
      if (b.tools && last?.tools && !isFanOut(last)) { out[out.length - 1] = { steps: [last, b] }; continue; }
      out.push(b);
    }
    for (const b of out) if (b.steps) b.label = seqLabel(b.steps);
    return out;
  }

  // The tool list is capped here and nowhere else: a step's own label names two
  // or three tools, while a sequence of eight can name a dozen and push the
  // counts off the line that exists to carry them.
  const SEQ_TOOLS = 4;

  function seqLabel(steps) {
    const calls = steps.flatMap(s => s.tools);
    const failed = calls.filter(t => t.src?.ok === false).length;
    return [
      steps.length + ' steps',
      calls.length + (calls.length === 1 ? ' call' : ' calls'),
      ranSummary(calls, SEQ_TOOLS),
      failed ? failed + ' failed' : '',
    ].filter(Boolean).join('  ·  ');
  }

  // ── The outline ───────────────────────────────────────────────────────────
  // One line per card, so a session can be read as a list before it is read as
  // a conversation. Mechanical: a card's title is the first sentence of its
  // lead turn. No model is involved, and measured over the 1,242 card leads in
  // the store on 2026-08-09, that lands somewhere between half and 76% usable
  // (a pattern classifier says 76%, reading a sample by hand says about half;
  // the classifier can only catch failure shapes someone thought to write down).
  //
  // The residue splits four ways and only ONE of them is a model's problem:
  //
  //   markdown noise (5.2%)  a lead beginning with a branch anchor, a code
  //                          span, a heading, an upload path. An extraction
  //                          bug. Skipped, and the next sentence tried.
  //   too short (11.2%)      "Done." carries nothing. Also extraction: fall
  //                          through to the next sentence, and failing that,
  //                          say what the card DID from its tool calls.
  //   procedural ask (4.7%)  "Please proceed with the identified work." There
  //                          is nothing to summarize; a model would invent
  //                          something. Left as it is, honestly.
  //   result-only (3.3%)     "All five merged." The substance is in the body.
  //                          This one a model would genuinely improve.
  //
  // So this is the foundation and a label from a model is a later polish pass
  // on a minority. It is computed rather than committed for the same reason:
  // a deterministic derivation of data already in the record earns no second
  // copy. That changes the day something writes labels a rerun cannot
  // reproduce, which is when the index becomes a stored field with a `source`.

  // A lead that is chrome rather than content. The branch anchor is the big
  // one: every file-modifying reply opens with it, so it heads a card in most
  // working sessions.
  const NOISE_LEAD = /^\s*(?:working branch\b|[`*#>\[]|@"|https?:\/\/|\/[a-z])/i;
  const TITLE_CAP = 96;

  // Candidate titles, in the order they would be tried. A BLANK LINE splits
  // before a period does, and that ordering is the whole fix for the commonest
  // failure: a reply opens with the branch anchor on its own line, which has no
  // terminal punctuation, so collapsing whitespace first welds it to the
  // sentence after it and the noise test then rejects the pair rather than the
  // line. Splitting paragraphs first lets the anchor be skipped on its own.
  //
  // Within a paragraph, splitting on a period followed by a space over-splits
  // on "e.g." and on file names, which is what the minimum length is for: a
  // fragment that short is rejected and the next candidate tried, so an
  // over-split costs a retry rather than a wrong title.
  function sentences(text) {
    const out = [];
    for (const para of String(text || '').split(/\n\s*\n/)) {
      const t = para.replace(/\s+/g, ' ').trim();
      if (!t) continue;
      for (const s of t.split(/(?<=[.!?])\s+/)) { const x = s.trim(); if (x) out.push(x); }
    }
    return out;
  }

  const cap = s => s.length > TITLE_CAP ? s.slice(0, TITLE_CAP).replace(/\s+\S*$/, '') + '…' : s;

  // `ok` says whether a candidate actually qualified. The caller needs that as
  // a separate fact from the text: "Done." is the truest string available and
  // is still not a title, so a card with tool calls should be titled by what it
  // ran instead. Returning only a string collapsed those two cases and the
  // fallback could never fire.
  function leadTitle(text) {
    for (const s of sentences(text)) {
      if (NOISE_LEAD.test(s)) continue;
      if (s.length < 25) continue;
      return { title: cap(s), ok: true };
    }
    return { title: cap(sentences(text)[0] || ''), ok: false };
  }

  // What a card did, from its tool calls: the fallback title when the prose
  // gave nothing, and the subtitle otherwise. Counts by tool name in the order
  // they first ran, which reads as a sequence rather than a histogram.
  function ranSummary(card, limit) {
    const order = [], seen = new Map();
    for (const t of card) {
      if (t.role !== 'tool') continue;
      const n = (t.src?.name) || (t.label || '').split(' · ')[0];
      if (!n) continue;
      if (!seen.has(n)) { seen.set(n, 0); order.push(n); }
      seen.set(n, seen.get(n) + 1);
    }
    const named = order.map(n => (seen.get(n) > 1 ? seen.get(n) + '× ' : '') + n);
    return limit && named.length > limit
      ? named.slice(0, limit).join(', ') + ', +' + (named.length - limit) + ' more'
      : named.join(', ');
  }

  const outline = record => cardOutline(groups(turns(record)));

  function cardOutline(cards) {
    // `exchange` is which ask a card belongs to. A card IS an exchange now, so
    // it runs 1, 2, 3 down the conversation cards and reads as a number rather
    // than as a grouping: it is what lets a caller say "the fourth question"
    // about a deck whose slide numbers also count the meta cards.
    //
    // It used to be the pager's clustering key, back when several cards shared
    // one exchange. Passing it to the labeler now would put a margin before
    // every dot, which is a gap that separates nothing, so the deck no longer
    // asks for a group at all.
    //
    // Cards before the first ask (a leading note) are exchange 0, so the count
    // is of asks seen rather than of asks completed.
    let ex = 0;
    return cards.map((card, i) => {
      const ask = card.find(t => t.role === 'user' && !t.technical);
      // The first assistant turn that STAYS on the card, preferred over one
      // folded into a step: a title should name something the reader can see,
      // and "Let me check the Sessions tab" is the work rather than the
      // answer. Falls back to any assistant turn when every one of them folded.
      const say = blocks(card).find(b => b.turn?.role === 'assistant')?.turn
        || card.find(t => t.role === 'assistant');
      // A compaction leads only a card that holds nothing else, and then by
      // its label: its text opens on the harness's boilerplate sentence, which
      // is the same on every one of them and names nothing.
      const lead = ask || say || card.find(t => t.role !== 'compaction') || card[0] || {};
      const ran = ranSummary(card);
      // The ask titles the card, and the first reply is the understudy. That
      // second try is what a card-per-exchange needs and a card-per-turn did
      // not: a great many asks are "go", "please proceed", "yes do that", which
      // carry nothing and used to head a card of their own where the answering
      // card next to it said what happened. Now they are the same card, so the
      // prose is right there to be titled from instead.
      let title, derived;
      if (lead.role === 'meta' || lead.role === 'compaction') {
        title = lead.label || 'Note'; derived = 'lead-sentence';
      } else {
        const got = leadTitle(lead.md);
        const alt = (!got.ok && say && say !== lead) ? leadTitle(say.md) : null;
        if (got.ok) { title = got.title; derived = 'lead-sentence'; }
        else if (alt && alt.ok) { title = alt.title; derived = 'reply-sentence'; }
        else if (ran) { title = 'Ran ' + ran; derived = 'tool-calls'; }
        else if (got.title) { title = got.title; derived = 'lead-short'; }
        else { title = '(no text captured)'; derived = 'none'; }
      }
      const calls = card.filter(t => t.role === 'tool').length;
      // WHERE THIS EXCHANGE ARRIVED, as the conventions' own closing states.
      // Read off the card's assistant turns rather than joined from the
      // sessions cache: the cache keys states to the SESSION and carries the
      // gap between them in prompts, which is the sequence view; a card wants
      // its own, and the record already holds the text to find them in. Each
      // entry is `{key, glyph, text}`, carrying the closing block itself, so a
      // consumer can print what the exchange arrived at and not only that it
      // arrived. Order and duplicates are kept, since an exchange that closed
      // twice on one state did close twice; a consumer that wants one per key
      // takes it.
      //
      // Empty for every card in a record older than the convention (late July),
      // and for one whose reply the recorder dropped. Both are honest absences
      // and neither is worth a placeholder.
      const states = window.ClosingState
        ? card.filter(t => t.role === 'assistant')
              .flatMap(t => window.ClosingState.closings(t.md))
        : [];
      // `kind` says what the exchange WAS, which the title cannot be trusted
      // to and no other field carries: `work` ran tools, `answer` was settled
      // in prose alone, `ask` never got an answer on the record, `note` is the
      // renderer's own card. Measured over the store on 2026-08-26, the 2,458
      // conversation cards run about four in five `work`, which is the honest
      // shape of a coding session and the reason the other three are worth a
      // glyph: they are the rows a reader scanning for the discussion wants.
      //
      // The test is mechanical and exact, and it moved with the grouping. It
      // used to read an ASSISTANT card's calls, since an assistant card with
      // no calls was the formatted reply. A card now holds both halves, so it
      // reads the whole exchange's calls instead.
      const kind = lead.role === 'meta' || lead.role === 'compaction' ? 'note'
                 : calls ? 'work'
                 : say ? 'answer'
                 : 'ask';
      if (ask) ex++;
      return {
        i, title, source: derived, kind, states, exchange: ex,
        role: lead.role || 'meta',
        ts: lead.ts || '',
        // `ts` is a clock with no date on it, which is enough to PRINT beside
        // a row and not enough to place one: a session that ran past midnight
        // (one on file spans 27 hours) cannot be ordered on it. So the instant
        // rides along, off the same lead turn, and the two cannot disagree
        // about which turn they describe. The outline's rail reads it.
        at: lead.at || '',
        ran, calls,
        // A compaction is not counted as a turn: the harness wrote it, so the
        // row's count stays the conversation's own.
        turns: card.filter(t => t.role !== 'compaction').length,
        compactions: card.filter(t => t.role === 'compaction').length,
        start: 0,   // filled by the consumer that flattens; see session-export.model
      };
    });
  }

  // ── Find in the captured conversation ────────────────────────────────────
  // Search's session index ANDs whitespace-separated terms across a whole
  // record, not as a phrase. Keep the partial exchanges too: two words may
  // have been said on different cards, and hiding both would make a correct
  // session hit open on an unexplained zero. `allTerms` names the distinction
  // on each card and across the whole result; `matchedTerms` supplies evidence.
  //
  // The card number comes from the very groups the deck and exporter use.
  // Matching runs over each WHOLE prose turn before snippets are bounded, so
  // a paragraph break or a long middle cannot make captured text disappear.
  // `total` counts matching turns; `occurrenceTotal` counts literal spans.
  // Only three matching turns are previewed per card; the deck still carries
  // every one. Snippets are plain
  // text, never HTML, and retain their recorded wording apart from whitespace.
  const FIND_PASSAGES = 3;
  const FIND_CHARS = 240;
  // The origins the index (kits/session-index.js) leaves out of what a session
  // said, and no others, so a session its search lists has a passage to show
  // here. Session pages load this kit without the index, so the list is
  // written in both and a test holds the two equal.
  const FIND_TECHNICAL = new Set(['guardian_review', 'subagent', 'system', 'developer', 'harness']);
  // Who a passage came from. A prompt with an origin is another session's
  // brief or message, or, before record schema 12, a harness notification,
  // which opens on a tag.
  const findLabel = t => t.role !== 'user' ? 'Assistant'
    : !t.origin ? 'You' : /^\s*</.test(t.md || '') ? 'Notification' : 'Another session';

  function findTerms(query) {
    // Session pages can load this kit without the global index. The fallback
    // is its normalization contract, covered against the real kit in tests.
    const normalize = window.SessionIndex?.normalize
      || (term => String(term || '').toLowerCase().replace(/^[_.\-/]+|[_.\-/]+$/g, ''));
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const terms = [...new Set(words.map(normalize))];
    // One normalized-empty word invalidates the AND query in SessionIndex.
    return terms.some(t => !t) ? [] : terms;
  }

  function findPassage(turn, terms) {
    if (!terms.length || (turn.role !== 'user' && turn.role !== 'assistant')) return null;
    // Harness scaffolding keeps its place in the deck and answers no search.
    if (turn.role === 'user' && (turn.technical || FIND_TECHNICAL.has(turn.origin?.kind || turn.origin))) return null;
    const text = String(turn.md || '').replace(/\s+/g, ' ').trim();
    const lower = text.toLowerCase();
    const matchedTerms = terms.filter(t => lower.includes(t));
    return matchedTerms.length ? { text, lower, matchedTerms } : null;
  }

  // One literal span rule serves both the exact count and the highlighted
  // excerpts. At a shared start the longest term wins; overlapping terms do
  // not count the same captured characters twice. Keep only the next position
  // of each term, so a frequent word beside an absent one stays a linear scan.
  function findSpans(text, lower, terms, visit) {
    terms = terms.filter(term => typeof term === 'string' && term.length);
    const next = terms.map(term => lower.indexOf(term));
    let source = 0, folded = 0;
    const offset = (at, end) => {
      if (lower.length === text.length) return at;
      while (source < text.length) {
        const ch = String.fromCodePoint(text.codePointAt(source));
        const to = folded + ch.toLowerCase().length;
        if (to > at || (end && to === at)) return source + (end ? ch.length : 0);
        source += ch.length; folded = to;
      }
      return text.length;
    };
    let count = 0, pending = null;
    for (;;) {
      let pick = -1;
      for (let i = 0; i < next.length; i++) {
        if (next[i] < 0) continue;
        if (pick < 0 || next[i] < next[pick]
          || (next[i] === next[pick] && terms[i].length > terms[pick].length)) pick = i;
      }
      if (pick < 0) break;
      const start = next[pick], end = start + terms[pick].length;
      const span = [offset(start, false), offset(end, true)];
      // Lowercasing İ expands it into two code points. Two matches inside that
      // expansion still refer to one captured character, and count only once.
      if (pending && span[0] < pending[1]) pending[1] = Math.max(pending[1], span[1]);
      else {
        if (pending) { count++; visit?.(...pending); }
        pending = span;
      }
      for (let i = 0; i < next.length; i++) {
        if (next[i] >= 0 && next[i] < end) next[i] = lower.indexOf(terms[i], end);
      }
    }
    if (pending) { count++; visit?.(...pending); }
    return count;
  }

  function findParts(text, terms) {
    const value = String(text || ''), parts = [];
    let end = 0;
    findSpans(value, value.toLowerCase(), terms || [], (start, to) => {
      if (start > end) parts.push({ text: value.slice(end, start), match: false });
      parts.push({ text: value.slice(start, to), match: true });
      end = to;
    });
    if (end < value.length || !parts.length) parts.push({ text: value.slice(end), match: false });
    return parts;
  }

  function findSnippet(text, lower, terms) {
    let at = Math.min(...terms.map(t => lower.indexOf(t)));
    // Unicode lowercasing can grow a character (İ -> i + combining dot).
    // Translate that rare offset back before cutting the captured wording.
    if (lower.length !== text.length) {
      let source = 0, folded = 0;
      for (const ch of text) {
        const next = folded + ch.toLowerCase().length;
        if (next > at) break;
        folded = next; source += ch.length;
      }
      at = source;
    }
    let start = Math.max(0, at - 70);
    let end = Math.min(text.length, start + FIND_CHARS);
    // Do not cut a supplementary character in half at either edge.
    if (start && /[\uDC00-\uDFFF]/.test(text[start])) start++;
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }

  function find(record, query) {
    const terms = findTerms(query);
    const result = { terms, hits: [], total: 0, occurrenceTotal: 0, matchedTerms: [], allTerms: false };
    if (!terms.length) return result;

    const cards = groups(turns(record));
    const line = cardOutline(cards);
    const found = new Set();
    cards.forEach((card, i) => {
      const passages = [], inCard = new Set();
      let total = 0, occurrenceTotal = 0;
      for (const turn of card) {
        const match = findPassage(turn, terms);
        if (!match) continue;
        const { text, lower, matchedTerms } = match;
        total++;
        occurrenceTotal += findSpans(text, lower, matchedTerms);
        for (const term of matchedTerms) { inCard.add(term); found.add(term); }
        if (passages.length < FIND_PASSAGES) passages.push({
          role: turn.role, label: findLabel(turn),
          text: findSnippet(text, lower, matchedTerms), matchedTerms,
        });
      }
      if (!total) return;
      const row = line[i];
      result.hits.push({
        card: i, exchange: row.exchange, title: row.title, at: row.at,
        matchedTerms: terms.filter(t => inCard.has(t)), allTerms: inCard.size === terms.length,
        passages, total, occurrenceTotal,
      });
      result.total += total;
      result.occurrenceTotal += occurrenceTotal;
    });
    result.matchedTerms = terms.filter(t => found.has(t));
    result.allTerms = found.size === terms.length;
    return result;
  }

  // ── Header facts ──────────────────────────────────────────────────────────
  function describe(record) {
    const r = record || {};
    const repos = (r.repos || []).map(x => x.name).join(', ');
    const mins = (() => {
      const a = Date.parse(r.started), b = Date.parse(r.ended);
      if (!a || !b || b < a) return '';
      const m = Math.round((b - a) / 60000);
      return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
    })();
    // THE ATTACHMENTS COME OFF THE TITLE, for the reason they come off the
    // row's ask one kit over: a prompt opening with three attached files opens
    // with about 300 characters of machine-written upload path, so the header
    // of a brief read as a UUID. The rule lives in repo-sessions-cache
    // (askParts), which owns it because it owns the field, and is reached
    // through the global rather than imported: this kit renders on pages that
    // never load that one, and a title that keeps the paths is exactly the
    // behaviour before this, so a miss costs nothing.
    //
    // A prompt that was ONLY attachments has no prose to title with, so the
    // names stand in. That is a real case: 3 of the 7 such records on file
    // 2026-09-10 had their question past the row's cap, and one could yet be
    // written with no question at all.
    const opening = window.RepoSessionsCache?.askParts?.(r.opening_ask)
                 || { ask: r.opening_ask || '', files: [] };
    const asked = opening.ask.replace(/\s+/g, ' ').trim() || opening.files.join(', ');
    return {
      // Cut at a word boundary and say it was cut. The raw slice landed
      // mid-sentence and mid-word, so a header read as though the ask simply
      // ended somewhere odd ("...our repository today? Registry").
      title: isLocal(r) && r.title ? r.title : asked ? cap(asked) : (r.short || 'Session'),
      subtitle: [r.day, r.short, isLocal(r) && providerName(r),
        isLocal(r) && ({ subagent: 'Subagent', guardian_review: 'Approval review', unknown: 'Unclassified thread' })[r.kind],
        repos, mins,
        r.exchanges && `${num(r.exchanges)} asks`,
        r.calls_total && `${num(r.calls_total)} calls`,
        r.agents_total && `${num(r.agents_total)} agents`,
      ].filter(Boolean).join('  ·  '),
    };
  }

  const ready = () => CR().ready();

  const sd = () => {
    if (!window.swipeDeck) throw new Error('session-render: load swipe-deck.js first');
    return window.swipeDeck;
  };

  const cm = () => {
    if (!window.claudeMark) throw new Error('session-render: load claude-mark.js first');
    return window.claudeMark;
  };

  // ── What a card hands chat-render ────────────────────────────────────────
  // `collapse: 0` turns off chat-render's height clamp, which by default cuts a
  // message at 460px and offers "Show full message". That clamp is right in a
  // chat, where turns are stacked in one scroll and one long message buries
  // the rest. A deck is the opposite: a card is one message on its own slide,
  // the slide scrolls by itself, and there is nothing below to protect. So the
  // clamp bought nothing and cost a cut mid-sentence with the rest of the
  // slide left blank underneath it.
  //
  // It is also unnecessary rather than merely unwanted. Nothing reaching here
  // is unbounded: the record caps prompts at 400 characters, prose at 8 KB a
  // turn, and result bodies at 1 to 2 KB, so a card has a ceiling before it is
  // ever rendered. A caller can still pass its own `collapse` to put the clamp
  // back.
  const cardOpts = o => ({ collapse: 0, ...o });

  // ── The fold ──────────────────────────────────────────────────────────────
  // The work as a summary line that opens. This is what lets a whole exchange
  // be a card: the median exchange in the store carries 10 calls, and expanded
  // they bury the three sentences around them.
  //
  // Two things about it are load-bearing rather than decorative. The body is
  // built on FIRST OPEN, not at render time, so a card holding 300 calls costs
  // one line each until someone asks; chat-render's message() promotes fenced
  // blocks to live code cards, which is not a cost to pay for output nobody
  // looked at. And the summary line comes from blocks(), so what a closed fold
  // says is settled where the layout is, not where the markup is.
  const el = (tag, cls, ...kids) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    for (const k of kids) if (k) n.append(k);
    return n;
  };

  function fold(b, cr, mo) {
    const { label, lead } = b;
    const steps = b.steps || [b];
    const d = el('details', 'group border-l-2 border-info/40 pl-3.5 py-0.5');
    const cap = el('span', 'font-mono text-[9.5px] tracking-widest uppercase opacity-50 truncate');
    cap.textContent = label;
    const caret = el('i', 'ph ph-caret-right text-[12px] shrink-0 opacity-50 transition-transform group-open:rotate-90');
    const wrench = () => el('i', 'ph ph-wrench text-[12px] shrink-0 opacity-50');
    // A lone step has one sentence to show, so it goes on top with the counts
    // under it. A sequence covers several and shows counts alone.
    let sum;
    if (lead) {
      const line = el('span', 'truncate text-sm opacity-80');
      line.textContent = lead;
      sum = el('summary',
        'flex cursor-pointer select-none items-start gap-1.5 list-none [&::-webkit-details-marker]:hidden',
        el('span', 'flex items-center gap-1.5 pt-0.5', caret, wrench()),
        el('span', 'min-w-0 flex flex-col', line, cap));
    } else {
      sum = el('summary',
        'flex cursor-pointer select-none items-center gap-1.5 list-none [&::-webkit-details-marker]:hidden',
        caret, wrench(), cap);
    }
    const body = el('div', 'space-y-4 pt-2.5');
    d.append(sum, body);
    let built = false;
    d.addEventListener('toggle', () => {
      if (built || !d.open) return;
      built = true;
      // Flat: every step's sentence in full, then its calls, in order. The
      // steps were folds of their own for one round and it was a fold too
      // many. Opening the work should show the work, not a second menu; the
      // sentences are what carries the sequence, and stacked in place they
      // read as the narration they were, which is exactly what a reader who
      // opened this wanted.
      for (const st of steps) {
        if (st.intro) body.append(cr.message(st.intro, mo));
        for (const t of st.tools) body.append(cr.message(t, mo));
      }
    });
    return d;
  }

  // ── A compaction summary, read line for line ──────────────────────────────
  // The summary is model-written markdown, and marked reads it badly: over the
  // 166 in the store on 2026-10-30 it ran 441 paragraphs of two or more lines
  // into one line each ("Current Work:" welded to the sentence under it) and
  // passed 274 spans through as raw HTML, a bare `<id>` among them, which the
  // browser then draws as nothing. So the text is set as it
  // was written, every line break and indent kept, and only the two inline
  // marks that carry meaning are drawn: `**bold**` and `` `code` ``. A fenced
  // block is kept whole, markers and all, with nothing inside it read as a
  // mark. Pure, so the split is asserted without a DOM.
  function summaryRuns(text) {
    const out = [];
    const push = (t, kind) => {
      if (!t) return;
      const last = out[out.length - 1];
      if (last && last.kind === kind && kind !== 'strong' && kind !== 'code') last.text += t;
      else out.push({ text: t, kind });
    };
    let fence = false;
    for (const line of String(text || '').split(/(?<=\n)/)) {
      const marker = /^\s*```/.test(line);
      if (fence || marker) {
        push(line, 'fence');
        if (marker) fence = !fence;
        continue;
      }
      let at = 0;
      for (const m of line.matchAll(/\*\*([^*\n]+?)\*\*|`([^`\n]+)`/g)) {
        push(line.slice(at, m.index), 'text');
        if (m[1] != null) out.push({ text: m[1], kind: 'strong' });
        else out.push({ text: m[2], kind: 'code' });
        at = m.index + m[0].length;
      }
      push(line.slice(at), 'text');
    }
    return out;
  }

  const compactionLabel = t =>
    'Context compaction · ' + num(t.chars ?? String(t.md || '').length) + ' chars';

  // The reading size is the deck's prose (prose-sm, 14px on a 24px line);
  // `dense` is the outline panel's 13px, which its other contents use.
  function compactionBody(text, o = {}) {
    const box = el('div', 'whitespace-pre-wrap break-words text-base-content/85 '
      + (o.dense ? 'text-[13px] leading-5' : 'text-sm leading-6'));
    box.setAttribute('data-compaction-body', '');
    for (const r of summaryRuns(text)) {
      if (r.kind === 'text') { box.append(r.text); continue; }
      const n = el('span', r.kind === 'strong' ? 'font-semibold text-base-content'
        : 'font-mono text-[0.9em] text-base-content/75');
      n.textContent = r.text;
      box.append(n);
    }
    return box;
  }

  // The fold in the deck: one line where the compaction fell among the turns,
  // drawn like the work folds beside it, collapsed and quiet, on a grey rule
  // where theirs is tinted. Its body is built on first open, as theirs is, since
  // a summary runs up to 26,000 characters and most readers will pass it closed.
  function compactionFold(t) {
    const d = el('details', 'group border-l-2 border-base-300 pl-3.5 py-0.5');
    d.setAttribute(t.context ? 'data-session-context' : 'data-compaction', t.at || '');
    const cap = el('span', 'font-mono text-[9.5px] tracking-widest uppercase opacity-50 truncate');
    cap.textContent = t.context ? t.label + ' · ' + num(t.chars) + ' chars' : compactionLabel(t);
    const sum = el('summary',
      'flex cursor-pointer select-none items-center gap-1.5 list-none [&::-webkit-details-marker]:hidden',
      el('i', 'ph ph-caret-right text-[12px] shrink-0 opacity-50 transition-transform group-open:rotate-90'),
      el('i', 'ph ' + (t.context ? 'ph-info' : 'ph-arrows-in-line-vertical') + ' text-[12px] shrink-0 opacity-50'),
      cap);
    const body = el('div', 'pt-2.5');
    d.append(sum, body);
    d.addEventListener('toggle', () => {
      if (d.open && !body.firstChild) body.append(compactionBody(t.md));
    });
    return d;
  }

  // The turns of a card that hold the search, and the mark each one wears.
  const matchesOf = (card, mo) => {
    const terms = findTerms(mo.find);
    return new Set(card.filter(t => findPassage(t, terms)));
  };
  function markMatch(node) {
    node.setAttribute('data-session-prose-match', 'true');
    node.classList.add('bg-warning/10', 'ring-1', 'ring-[color-mix(in_oklab,var(--color-warning)_30%,transparent)]', 'rounded-lg');
    return node;
  }

  // A card: prose turns as messages, the work as folds.
  function renderCard(card, host, cr, mo) {
    const matched = matchesOf(card, mo);
    // A source hit must be visible when its card opens. Lift matching intro
    // prose out at its original position instead of opening the work fold:
    // expanding that fold would eagerly render every tool result around it.
    // blocks() still owns the grouping, so prose appears exactly once and all
    // unmatched narration and tool bodies retain their ordinary lazy folds.
    for (const b of cardBlocks(card, t => matched.has(t))) {
      if (!b.turn) { host.append(fold(b, cr, mo)); continue; }
      if (b.turn.role === 'compaction' || b.turn.context) { host.append(compactionFold(b.turn)); continue; }
      const message = cr.message(b.turn, mo);
      host.append(matched.has(b.turn) ? markMatch(message) : message);
    }
  }

  // ── A turn, lumped ────────────────────────────────────────────────────────
  // The Turns tab's card (o.lump): the ask and the final reply stand open,
  // and everything the session did between them is ONE fold per stretch,
  // "14 tool calls · 3 notes", opening onto the detail the deck shows. The
  // owner, 2026-11-27: consecutive calls and the narration between them read
  // as "several expandables in a row" and should be lumped together.
  //
  // Two things break a stretch, because they are events rather than churn:
  // a context compaction, drawn as a marker row across the card, and a
  // message between sessions (inbound rows the caller adds as role 'peer',
  // outbound send_message calls), drawn with a from-session or to-session
  // head. A spawn prompt, the first ask of a session another one started, is
  // drawn the same way when the caller marks it (o.spawn).
  // The session tool alone: a mail or chat connector has a send_message too.
  const SEND = /^(?:mcp__claude-code-remote__)?send_message$/;
  const isSend = call => SEND.test(String(call?.name || ''));
  const isSendTurn = t => t.role === 'tool' && isSend(t.src);
  const shortOf = id => String(id || '').replace(/^session_/, '').slice(-6);

  function peerRow(t, dir, who) {
    const out = dir === 'out';
    const row = el('div', 'flex flex-col gap-1 rounded-lg border-l-4 border-secondary bg-secondary/5 py-2 pl-3 pr-2');
    row.setAttribute('data-peer', dir);
    const head = el('div', 'flex items-center gap-1.5 text-xs text-base-content/70');
    head.append(el('i', 'ph ' + (out ? 'ph-paper-plane-tilt' : t.spawn ? 'ph-git-fork' : 'ph-arrow-bend-down-right') + ' text-sm text-secondary'));
    const word = el('span', 'font-semibold text-secondary');
    // The icon and the linked id say it is a session; the word says which way.
    word.textContent = out ? 'To' : t.spawn ? 'Launched by' : 'From';
    head.append(word);
    // `@parent` and any other address that is not a session's id opens nothing.
    if (who.peer && !who.short && !/^session_/.test(who.peer)) {
      const to = el('span');
      to.textContent = who.peer === '@parent' ? 'parent session' : who.peer;
      head.append(to);
    } else if (who.peer || who.short) {
      const a = el('a', 'link font-mono');
      const page = (id) => { a.textContent = id; a.href = 'https://mehrlander.github.io/web-tools/pages/session.html#id=' + id; };
      if (who.short) page(who.short);
      else {
        // The claude.ai session until the sessions index names its record;
        // then the session page (SessionRecords.shortOf).
        a.textContent = '…' + shortOf(who.peer);
        a.href = 'https://claude.ai/code/' + who.peer;
        window.SessionRecords?.shortOf?.(who.peer).then((id) => { if (id) page(id); }).catch(() => {});
      }
      a.target = '_blank'; a.rel = 'noopener';
      head.append(a);
    }
    if (t.ts) { const ts = el('span', 'ml-auto font-mono tabular-nums opacity-60'); ts.textContent = t.ts; head.append(ts); }
    // Clamped to six lines, with a More under it when the text runs past
    // them; More opens it in place and Less closes it again. Whether it runs
    // past is read from the text (lines and length, at a phone's width), not
    // measured after paint, so the row has its final height on first draw.
    const text = t.md || '';
    const long = text.split('\n').length > 6 || text.length > 240;
    const body = el('div', (long ? 'line-clamp-6 ' : '') + 'whitespace-pre-wrap break-words text-base leading-6');
    body.textContent = text;
    const more = el('button', 'btn btn-ghost btn-xs self-start cursor-pointer gap-1 px-1 font-normal text-secondary hover:text-primary'
      + (long ? '' : ' hidden'));
    more.type = 'button';
    more.setAttribute('data-peer-more', '');
    more.setAttribute('aria-expanded', 'false');
    const label = (open) => { more.replaceChildren(el('i', 'ph ' + (open ? 'ph-caret-up' : 'ph-caret-down')), document.createTextNode(open ? 'Less' : 'More')); };
    label(false);
    more.addEventListener('click', () => {
      const open = body.classList.toggle('line-clamp-6') === false;
      label(open);
      more.setAttribute('aria-expanded', String(open));
    });
    row.append(head, body, more);
    return row;
  }

  // The marker a compaction leaves: a row across the card, not a fold among
  // the folds, so a reader sees where the context was cut.
  function compactionMark(t) {
    const d = el('details', 'group rounded-lg border border-dashed border-warning/60 bg-warning/10 px-3 py-1.5');
    d.setAttribute('data-compaction', t.at || '');
    const cap = el('span', 'shrink-0 whitespace-nowrap text-sm font-semibold');
    cap.textContent = 'Context compacted';
    const n = el('span', 'min-w-0 truncate font-mono text-xs opacity-60');
    n.textContent = num(t.chars ?? String(t.md || '').length) + ' chars' + (t.ts ? ' · ' + t.ts : '');
    d.append(el('summary', 'flex cursor-pointer select-none items-center gap-2 list-none [&::-webkit-details-marker]:hidden',
      el('i', 'ph ph-arrows-in-line-vertical text-base text-warning'), cap, n,
      el('i', 'ph ph-caret-right ml-auto text-[12px] opacity-50 transition-transform group-open:rotate-90')));
    const body = el('div', 'pt-2');
    d.append(body);
    d.addEventListener('toggle', () => { if (d.open && !body.firstChild) body.append(compactionBody(t.md)); });
    return d;
  }

  // One fold over a stretch of churn, counted by what it holds.
  function lumpFold(list, cr, mo, matched) {
    const calls = list.filter(t => t.role === 'tool');
    const notes = list.filter(t => t.role === 'assistant');
    const failed = calls.filter(t => t.src?.ok === false).length;
    const label = [calls.length ? calls.length + (calls.length === 1 ? ' tool call' : ' tool calls') : '',
                   notes.length ? notes.length + (notes.length === 1 ? ' note' : ' notes') : '',
                   ranSummary(calls, SEQ_TOOLS), failed ? failed + ' failed' : ''].filter(Boolean).join('  ·  ')
      || list[0]?.label || '';
    const d = el('details', 'group border-l-2 border-info/40 pl-3.5 py-0.5');
    d.setAttribute('data-lump', String(list.length));
    const cap = el('span', 'truncate font-mono text-xs opacity-60');
    cap.textContent = label;
    d.append(el('summary', 'flex cursor-pointer select-none items-center gap-1.5 list-none [&::-webkit-details-marker]:hidden',
      el('i', 'ph ph-caret-right text-[12px] shrink-0 opacity-50 transition-transform group-open:rotate-90'),
      el('i', 'ph ph-stack text-[12px] shrink-0 opacity-50'), cap));
    const body = el('div', 'space-y-4 pt-2.5');
    d.append(body);
    d.addEventListener('toggle', () => {
      if (!d.open || body.firstChild) return;
      // A matching sentence stands out of its step's fold, as in the deck.
      for (const b of cardBlocks(list, t => matched.has(t))) {
        if (!b.turn) { body.append(fold(b, cr, mo)); continue; }
        const message = cr.message(b.turn, mo);
        body.append(matched.has(b.turn) ? markMatch(message) : message);
      }
    });
    return d;
  }

  // The reply's close, lifted out for a footer (mo.footer, the host's): the
  // session detail caption (a line opening on a `M/D h:mm` code span) and the
  // closing state, each taken out of the reply's own text so it shows once.
  // The caption drops its context figure (`816k`), which the head carries.
  const CAPTION = /^`\d{1,2}\/\d{1,2} [^`]+`.*$/m;
  const inline = (s) => window.esc(String(s || ''))
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a class="link" href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code class="font-mono text-xs">$1</code>');
  function liftClose(md) {
    let text = String(md || '');
    const cap = text.match(CAPTION);
    if (cap) text = text.replace(cap[0], '');
    const cs = window.ClosingState;
    let closing = null;
    const paras = text.split(/\n[ \t]*\n/);
    for (let i = paras.length - 1; i >= 0 && !closing; i--) {
      const c = cs?.closings ? cs.closings(paras[i]) : [];
      if (c.length) { closing = { ...c[c.length - 1], para: paras[i] }; paras.splice(i, 1); }
    }
    if (closing) text = paras.join('\n\n');
    return { text: text.replace(/\n{3,}/g, '\n\n').trim(), caption: cap ? cap[0].replace(/\s*`\d+k`/, '') : '', closing };
  }
  function fillFooter(el, lifted) {
    if (!el) return;
    const { caption, closing } = lifted;
    el.replaceChildren();
    el.classList.toggle('hidden', !caption && !closing);
    if (closing) {
      const row = el2('div', 'flex items-start gap-2 text-sm leading-6');
      row.setAttribute('data-turn-closing', closing.key || '');
      const g = el2('span', 'shrink-0'); g.textContent = closing.glyph || '';
      const t = el2('span', 'min-w-0 flex-1 line-clamp-2 [overflow-wrap:anywhere]');
      // The lead's link, where the closing state carried one.
      const url = (closing.para.match(/\*\*\]\((https?:[^)\s]+)\)/) || [])[1];
      const bold = (closing.text.match(/^\*\*[^*]+\*\*/) || [''])[0];
      t.innerHTML = url && bold
        ? '<a class="link link-hover" href="' + window.esc(url) + '" target="_blank" rel="noopener">' + inline(bold) + '</a>' + inline(closing.text.slice(bold.length))
        : inline(closing.text);
      row.append(g, t);
      el.append(row);
    }
    if (caption) {
      const c = el2('div', 'truncate text-xs text-base-content/60');
      c.setAttribute('data-turn-caption', '');
      c.innerHTML = inline(caption);
      el.append(c);
    }
  }
  const el2 = (tag, cls) => { const n = document.createElement(tag); n.className = cls; return n; };

  function lumpCard(card, host, cr, mo) {
    const list = card || [];
    const matched = matchesOf(list, mo);
    const put = (t, node) => host.append(matched.has(t) ? markMatch(node) : node);
    // The ask is the owner's message, or on a launched session's first card
    // the launch message, which leads the card as its own block, never lumped.
    const askAt = list.findIndex(t => t.role === 'user' || t.launch);
    let replyAt = -1;
    for (let i = list.length - 1; i > askAt; i--) if (list[i].role === 'assistant' && list[i].md) { replyAt = i; break; }
    const head = list.slice(0, askAt + 1), mid = list.slice(askAt + 1, replyAt < 0 ? list.length : replyAt);
    const reply = replyAt < 0 ? null : list[replyAt];
    for (const t of head) {
      if (t.launch) host.append(peerRow({ ...t, spawn: true }, 'in', { peer: t.session || '', short: t.short || '' }));
      else if (t.role === 'user' && mo.spawn) put(t, peerRow({ ...t, spawn: true }, 'in', mo.spawn));
      else if (t.role === 'compaction') host.append(compactionMark(t));
      else put(t, cr.message(t, mo));
    }
    let run = [];
    const flush = () => {
      if (!run.length) return;
      // A search hit lifts the stretch open, as the deck lifts a hit.
      const f = lumpFold(run, cr, mo, matched);
      if (run.some(t => matched.has(t))) f.open = true;
      host.append(f);
      run = [];
    };
    const work = (turns) => {
      for (const t of turns) {
        if (t.role === 'compaction') { flush(); host.append(compactionMark(t)); continue; }
        if (t.role === 'peer') { flush(); host.append(peerRow(t, t.dir || 'in', { peer: t.peer })); continue; }
        if (isSendTurn(t)) {
          flush();
          const inp = t.src?.input || {};
          host.append(peerRow({ md: inp.message || '', ts: t.ts }, 'out', { peer: inp.session_id || '' }));
          continue;
        }
        run.push(t);
      }
      flush();
    };
    work(mid);
    // With a footer, the final reply's caption and closing state move there.
    if (reply) {
      const lifted = mo.footer ? liftClose(reply.md) : null;
      if (lifted) fillFooter(mo.footer, lifted);
      if (!lifted || lifted.text) put(reply, cr.message(lifted ? { ...reply, md: lifted.text } : reply, mo));
    } else if (mo.footer) fillFooter(mo.footer, { caption: '', closing: null });
    // Calls issued with the reply, or after it, are work like the rest.
    work(replyAt < 0 ? [] : list.slice(replyAt + 1));
  }

  // ── One card, for anyone who is not the deck ──────────────────────────────
  //
  // The deck's own slide body, exported. session-export's picker was drawing
  // its own version of a turn, a role word and a timestamp over plain text with
  // a hand-rolled truncation, which is a SECOND representation of the thing
  // this kit already knows how to draw. Reported 2026-09-01: "I'm not sure why
  // we need these two different representations ultimately." There is no
  // reason, and this is the export that removes it.
  //
  // `collapse` is the one thing a caller reasonably differs on. A deck slide is
  // the whole screen and clamps nothing (cardOpts); a list of cards wants a
  // ceiling per turn, and chat-render's own clamp gives the fade and the "Show
  // full message" button rather than a preview invented per surface.
  async function card(turns, host, o = {}) {
    await ready();
    (o.lump ? lumpCard : renderCard)(turns || [], host, CR(), cardOpts(o));
    return host;
  }

  // The takeover. `link` goes to the harness session when the record recovered
  // one from its own commit trailers; a session that never committed has no
  // such address, and an absent button is the honest rendering of that.
  //
  // It carries the Claude logomark rather than the deck's default arrow, which
  // is the estate's standard way to say "this goes to a session" and the same
  // mark the Sessions rows, the branch rows and pages/session.html draw beside
  // one. The deck is generic and the mark is not, so the mark is supplied here:
  // a deck over a staged fileset gets the arrow, and this one names its exit.
  //
  // The Export action appears only when kits/session-export.js is loaded, which
  // is the dependency running the other way: that kit reads this one, so this
  // one may not require it. The check is at open() time rather than at load,
  // so the chain order is the caller's business and a page that never loads the
  // exporter simply gets a deck with no export button.
  // A mark per kind, so the list reads as a shape before it reads as text. The
  // titles are mechanical and land somewhere between half and 76% usable (see
  // the note over outline()), and the icon is the half that never misses: what
  // a card IS comes from whether its lead was an ask and whether it issued
  // calls, which is exact. So a row whose title came out badly still says "this
  // is where you asked something," and that is most of what a reader scanning
  // thirty cards is looking for.
  const KIND = {
    ask:    'ph-user',
    work:   'ph-wrench',
    answer: 'ph-chat-teardrop-text',
    note:   'ph-info',
  };

  async function open(record, o = {}) {
    await ready();
    const cr = CR();
    const g = groups(turns(record));
    const line = cardOutline(g);
    const d = describe(record);
    const mo = cardOpts(o);
    const actions = [];

    // READING IT ALOUD, which is the third way through a record beside the
    // outline and the deck, and the only one that does not need the screen. It
    // belongs in this header rather than on the brief for the reason the kit's
    // `actions` slot exists at all: the deck is the only thing that knows which
    // card the reader is on, and "read aloud" means "from here".
    //
    // One item per slide, so the voice and the deck share one index. A card is
    // an exchange, and only its ask and its prose replies are spoken: the tool
    // turns are the bulk of every session and are unlistenable by construction,
    // a fenced diff and a path and a JSON body. The deck still shows them.
    const speaker = window.readAloud?.supported && o.speak !== false
      ? window.readAloud.deckAction({
          items: g.map((card, i) => ({
            key: i,
            label: line[i]?.title || 'Card ' + (i + 1),
            md: card.filter(t => t.role === 'user' || t.role === 'assistant')
                    .map(t => t.md).filter(Boolean).join('\n\n'),
          })),
        })
      : null;
    if (speaker) actions.push(speaker.action);

    // NO COPY ACTION HERE. It opened session-export's takeover, which was this
    // session's card list a second time, so the deck offered a way forward that
    // led back to the surface the reader had just left. Copying belongs on the
    // list, and the way to the list is the way out of the deck.

    // ONE LEVEL DOWN when a deck already holds this session, top level
    // otherwise. `parent` is the same seam kits/file-deck.js takes and for the
    // same reason: a brief opened in a deck of briefs drills into its own
    // contents, so Back returns to the brief rather than closing everything,
    // and the crumb picks up the session's name from the deck above instead of
    // repeating it. A caller with no parent passes none and nothing changes.
    const deckOpts = {
      count: g.length,
      render: (i, slide, ctx) => {
        renderCard(g[i], slide, cr, mo);
        // The card's marks (o.marks, the host's: what the turn holds) beside
        // the deck's title while the card is in view.
        const marks = o.marks?.(i);
        // And the host's own buttons for this card (o.actions, as the deck's
        // actions: [{ icon, title, onClick }]), such as the turn page's Files.
        const acts = o.actions?.(i);
        if ((marks?.length || acts?.length) && ctx?.setChrome) {
          ctx.setChrome({ ...(marks?.length ? { note: window.swipeDeck?.marks?.(marks) || null } : {}),
                          ...(acts?.length ? { actions: acts } : {}) });
        }
      },
      innerClass: 'mx-auto space-y-4',
      title: o.title || d.title,
      subtitle: o.subtitle || d.subtitle,
      icon: 'ph-terminal-window',
      // Opening at a card rather than at slide 0: the outline hands over which
      // row was tapped, and landing on the first slide would discard it.
      start: Number.isInteger(o.start) ? o.start : undefined,
      // THE CONTENTS, and it is the outline read at deck scale. The rows are
      // not derived a second time: `outline` is computed from the same
      // `groups(turns(record))` this deck counts, so row `i` IS slide `i` by
      // construction rather than by a mapping that could drift.
      //
      // Pass the same cards to cardOutline() so large tool bodies are assembled
      // only once. Labels stay eager; rendering a slide remains lazy.
      index: (i) => {
        const row = line[i];
        if (!row) return {};
        return {
          icon: KIND[row.kind] || KIND.note,
          marks: o.marks?.(i) || null,
          title: row.title,
          // What the exchange DID, under what it was about. On a work card
          // this is the tool summary the outline already built ("3× Bash,
          // Read"), which is the line that tells a reader whether the card
          // they are looking for is this one. An exchange settled in prose has
          // no calls and gets its timestamp instead, since the other thing a
          // reader navigates a session by is when.
          subtitle: row.ran || row.ts || '',
        };
      },
      actions,
      link: record?.agent_session
        ? {
            href: record.agent_session,
            title: 'Open this session in Claude Code',
            svg: cm().svg({ cls: 'w-6 h-6 shrink-0' }),
          }
        : null,
      // Composed, because two things want to know: the caller, and the voice,
      // which follows the reader when the reader moves first.
      onSlide: (i) => { speaker?.onSlide(i); o.onSlide?.(i); },
      // A dismissed overlay takes its buttons with it and leaves the synth
      // talking, which is the one failure mode a reader cannot undo without
      // finding the tab again.
      onClose: () => { speaker?.stop(); o.onClose?.(); },
    };
    const handle = o.parent ? sd().drill(o.parent, deckOpts) : sd().open(deckOpts);
    // `speak()` on the handle, so a caller that opened this deck INSIDE a user
    // gesture can start the voice in that same gesture. Safari will not speak
    // otherwise, and the brief's Listen button is exactly that caller: without
    // it the reader taps once to open and again on the deck's own speaker,
    // which is the friction the button exists to remove.
    if (speaker) handle.speak = () => {
      speaker.adopt(speaker.button(handle.el));
      speaker.action.onClick(handle.deck, null);
    };
    return handle;
  }

  // Inline: the same slides in a fixed-height box, for a page that wants the
  // conversation in place rather than over everything.
  async function deck(record, o = {}) {
    await ready();
    const cr = CR();
    const g = groups(turns(record));
    const mo = cardOpts(o);
    const core = sd().core(g.length,
      (i, slide) => renderCard(g[i], slide, cr, mo),
      { innerClass: 'mx-auto space-y-4' });
    const wrap = document.createElement('div');
    if (o.fill) wrap.className = 'flex flex-col h-full min-h-0';
    const holder = document.createElement('div');
    holder.className = o.fill ? 'grow min-h-0' : '';
    if (!o.fill) holder.style.height = o.height || 'min(72vh, 640px)';
    holder.append(core.track);
    wrap.append(holder);
    if (core.count > 1) {
      const bar = document.createElement('div');
      bar.className = 'flex items-center justify-center gap-3 pt-2.5' + (o.fill ? ' pb-1 shrink-0' : '');
      const mk = (icon, fn) => {
        const b = document.createElement('button');
        b.className = 'btn btn-sm btn-circle btn-ghost border border-base-300';
        b.innerHTML = `<i class="ph ${icon} text-[15px]"></i>`;
        b.addEventListener('click', fn);
        return b;
      };
      const prev = mk('ph-caret-left', () => core.go(core.active() - 1));
      const next = mk('ph-caret-right', () => core.go(core.active() + 1));
      const count = document.createElement('span');
      count.className = 'font-mono text-[11px] opacity-60 tabular-nums min-w-16 text-center';
      count.textContent = `1 / ${core.count}`;
      bar.append(prev, count, next);
      wrap.append(bar);
      core.onSlide(a => {
        count.textContent = `${a + 1} / ${core.count}`;
        prev.disabled = a <= 0; next.disabled = a >= core.count - 1;
      });
    }
    return wrap;
  }

  window.sessionRender = { ready, turns, groups, launchOf, blocks, outline, find, findParts, describe, card, open, deck, bytes,
                           compactions, compactionLabel, summaryRuns, compactionBody, clockOf, isSend, FIND_TECHNICAL };
})();
