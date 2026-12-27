// assistant-mark.js: logomarks and attribution classifier for AI assistants
// and human contributors across the estate.
//
// The classifier reads DECLARATIONS and guesses nothing. A declaration is a row
// in docs/assistant-branches.csv (fed in through `declare`), a branch prefix, a
// session URL, or a commit trailer, in that order. A branch carrying none of
// them is `unknown`, which is the classifier finding no signal, never `human`,
// which would be a finding it did not make. The `agent/` prefix says nothing of
// which assistant, so it abstains unless a row names the branch.
//
// Extends the visual vocabulary established by claude-mark.js: each assistant
// receives a matching geometric stroke-based mark with stroke-width 2.2 in its
// brand color, sized to fit the standard 24x24 viewBox.
//
// Attaches to window.AssistantMark and window.assistantMark.
(() => {
  const COLOR = {
    claude: '#d97757',
    gemini: '#1a73e8',
    antigravity: '#4f46e5',
    codex: '#10a37f',
    grok: '#52525b',
    human: '#64748b',
    unknown: '#94a3b8',
    copilot: '#6e40c9',
  };

  const LABEL = {
    claude: 'Claude Code',
    gemini: 'Gemini',
    codex: 'ChatGPT',
    grok: 'Grok',
    human: 'Human',
    unknown: 'Unclassified',
    copilot: 'Copilot',
  };

  // Minimalist geometric stroke paths in a 24x24 coordinate space.
  // Claude's 11-ray mark is owned by claude-mark.js and delegated to here.
  const PATH = {
    // 4-pointed curved star sparkle meeting at inward quadratic arc tangents
    gemini: 'M12,2 C12,8.5 15.5,12 22,12 C15.5,12 12,15.5 12,22 C12,15.5 8.5,12 2,12 C8.5,12 12,8.5 12,2 Z',
    // Orbital planet mark for Antigravity
    antigravity: 'M12,7 A5,5 0 1,0 12,17 A5,5 0 1,0 12,7 M2.6,16.5 A10.5,3.8 -28 1,0 21.4,7.5 A10.5,3.8 -28 1,0 2.6,16.5',
    // 6-loop geometric hexagonal blossom (OpenAI / Codex)
    codex: 'M14.58,4.09 A4.59,4.59 0 0,0 6.32,6.84 L6.32,11.88 L12.00,15.16 M20.14,10.28 A4.59,4.59 0 0,0 13.63,4.51 L9.26,7.03 L9.26,13.58 '
      + 'M17.56,18.19 A4.59,4.59 0 0,0 19.31,9.66 L14.94,7.14 L9.26,10.42 M9.42,19.91 A4.59,4.59 0 0,0 17.68,17.16 L17.68,12.12 L12.00,8.84 '
      + 'M3.86,13.72 A4.59,4.59 0 0,0 10.37,19.49 L14.74,16.97 L14.74,10.42 M6.44,5.81 A4.59,4.59 0 0,0 4.69,14.34 L9.06,16.86 L14.74,13.58',
    // Mathematical slash mark with top and bottom terminals
    grok: 'M7,20 L17,4 M4.5,20 L9.5,20 M14.5,4 L19.5,4',
    // User silhouette outline (drawn only when an explicit human mark is requested)
    human: 'M12,11 A3.5,3.5 0 1,0 12,4 A3.5,3.5 0 1,0 12,11 Z M6,20 C6,16.5 8.7,14.5 12,14.5 C15.3,14.5 18,16.5 18,20',
    // Question mark: drawn only when an explicit mark is requested, as for human
    unknown: 'M9,9 A3,3 0 1,1 12,12 L12,14.5 M12,18.5 L12,18.6',
  };

  // Declared authorship, keyed `repo@branch` and by bare branch. A row is a
  // claim with its basis beside it. ANYWHERE holds the rows that name no
  // repository; a row that names one speaks for the same branch name elsewhere
  // only where the caller cannot say which repository it means.
  const DECLARED = new Map(), ANYWHERE = new Map();
  function declare(rows) {
    DECLARED.clear(); ANYWHERE.clear();
    for (const r of rows || []) {
      const branch = (r.branch || '').trim(), who = (r.assistant || '').trim();
      if (!branch || !who) continue;
      const repo = (r.repo || '').trim();
      if (repo) DECLARED.set(repo + '@' + branch, who); else ANYWHERE.set(branch, who);
      if (!DECLARED.has(branch)) DECLARED.set(branch, who);
    }
    return DECLARED.size;
  }
  function declared(name, repo) {
    if (!name) return '';
    return (repo ? DECLARED.get(repo + '@' + name) || ANYWHERE.get(name) : DECLARED.get(name)) || '';
  }

  // The branch prefixes, one list for a label and an attribution, and the ones
  // that are not their assistant's own name: `antigravity/` is Gemini's IDE
  // agent, per GEMINI.md, and `agent/` names nobody (see the header).
  const PREFIX_RE = /^(?:claude|codex|chatgpt|gemini|antigravity|grok|copilot|agent)\//i;
  const WHO = { chatgpt: 'codex', antigravity: 'gemini', agent: '' };

  const SESSION_RE = /https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]+/;

  // All explicitly declared contributors, for a file's commit history. A
  // branch classifier chooses one identity; a commit can name several.
  function contributors(item) {
    const text = typeof item === 'string' ? item : [item?.trailer, item?.message].filter(Boolean).join('\n');
    const found = new Set();
    for (const line of String(text || '').split(/\r?\n/)) {
      if (/^Claude-Session:\s*\S/i.test(line) || /^Co-Authored-By:\s*Claude\b/i.test(line)) found.add('claude');
      if (/^Codex-Session:\s*\S/i.test(line) || /^Co-Authored-By:\s*(?:Codex|ChatGPT)\b/i.test(line)) found.add('codex');
      if (/^Co-Authored-By:\s*Gemini\b/i.test(line)) found.add('gemini');
      if (/^(?:Signed:\s*Chief of Staff \(Grok\)|Co-Authored-By:\s*Grok\b)/i.test(line)) found.add('grok');
      if (/^Co-Authored-By:\s*(?:GitHub\s+)?Copilot\b/i.test(line)) found.add('copilot');
    }
    return [...found].sort();
  }

  // Classify branch or commit into an assistant key. `unknown` is the
  // answer when nothing declares an author; `human` is returned only when a
  // row declares it.
  function classify(item) {
    if (!item) return 'unknown';
    const name = typeof item === 'string' ? item : (item.name || item.head || '');
    const repo = typeof item === 'object' ? (item.repo || '') : '';
    const session = typeof item === 'object' ? (item.session || '') : '';
    // A declared row, then the prefix, then the session URL, which may be
    // inherited from an ancestor commit on the default branch.
    const row = declared(name, repo);
    if (row) return row;
    const prefix = (PREFIX_RE.exec(name)?.[0] || '').slice(0, -1).toLowerCase();
    return (WHO[prefix] ?? prefix) || (SESSION_RE.test(session) ? 'claude' : contributors(item)[0]) || 'unknown';
  }

  function svg(assistant, { cls = 'w-4 h-4 shrink-0', color, showHuman = false } = {}) {
    const key = assistant || 'human';
    if (key === 'claude') {
      if (window.claudeMark?.svg) {
        return window.claudeMark.svg({ cls, color: color || COLOR.claude });
      }
    }
    if ((key === 'human' || key === 'unknown') && !showHuman) return '';

    const strokeColor = color || COLOR[key] || COLOR.human;
    const pathD = PATH[key] || PATH.human;
    const width = key === 'codex' ? '1.55' : '2.2';
    return `<svg viewBox="0 0 24 24" class="${cls}" style="stroke:${strokeColor}" stroke-width="${width}"`
      + ` stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${pathD}"/></svg>`;
  }

  function el(assistant, opts) {
    const markup = svg(assistant, opts);
    if (!markup) return null;
    const box = document.createElement('div');
    box.innerHTML = markup;
    return box.firstElementChild;
  }

  // A branch name without its assistant prefix, for a label: `claude/x-ab12`
  // reads `x-ab12`. A trailing `-grok` is Grok's mark and goes with it.
  function shortBranch(name) {
    const s = String(name || '');
    return s.replace(PREFIX_RE, '').replace(/-grok$/i, '') || s;
  }

  const api = {
    COLOR,
    LABEL,
    PATH,
    PREFIX_RE,
    classify,
    contributors,
    shortBranch,
    declare,
    declared,
    svg,
    el,
    label: key => LABEL[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : ''),
    color: key => COLOR[key] || COLOR.human,
  };

  window.assistantMark = api;
  window.AssistantMark = api;
})();
