// assistant-mark.js: logomarks and attribution classifier for AI assistants
// and human contributors across the estate.
//
// The classifier reads DECLARATIONS and guesses nothing. A declaration is a
// branch prefix, a commit trailer, a session URL, or a row in
// docs/assistant-branches.csv (fed in through `declare`). A branch carrying
// none of them is `unknown`, which is the classifier finding no signal. It
// used to be `human`, and that stated a finding the classifier never made:
// on 2026-09-18 four Gemini branches went out without the prefix and the
// Activity view reported them as a person's work. The `agent/` prefix was
// mapped to Gemini by name until 2026-09-20 with three hardcoded exceptions;
// nothing declares what that prefix means, so it now abstains unless a row
// names the branch.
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
    // 6-loop geometric hexagonal knot (OpenAI / Codex)
    codex: 'M12.00,7.80 L13.13,2.67 Q19.11,3.09 20.85,8.83 L15.64,14.10 M15.64,9.90 L20.64,8.31 Q23.27,13.70 19.17,18.08 L12.00,16.20 M15.64,14.10 L19.52,17.64 Q16.16,22.61 10.32,21.25 L8.36,14.10 M12.00,16.20 L10.87,21.33 Q4.89,20.91 3.15,15.17 L8.36,9.90 M8.36,14.10 L3.36,15.69 Q0.73,10.30 4.83,5.92 L12.00,7.80 M8.36,9.90 L4.48,6.36 Q7.84,1.39 13.68,2.75 L15.64,9.90',
    // Mathematical slash mark with top and bottom terminals
    grok: 'M7,20 L17,4 M4.5,20 L9.5,20 M14.5,4 L19.5,4',
    // User silhouette outline (drawn only when an explicit human mark is requested)
    human: 'M12,11 A3.5,3.5 0 1,0 12,4 A3.5,3.5 0 1,0 12,11 Z M6,20 C6,16.5 8.7,14.5 12,14.5 C15.3,14.5 18,16.5 18,20',
    // Question mark: drawn only when an explicit mark is requested, as for human
    unknown: 'M9,9 A3,3 0 1,1 12,12 L12,14.5 M12,18.5 L12,18.6',
  };

  // Declared authorship, keyed `repo@branch` and by bare branch. Rows come
  // from docs/assistant-branches.csv through `declare`; a row is a claim with
  // its basis beside it, which is what separates it from the prefix guesses
  // this kit used to hardcode.
  const DECLARED = new Map();
  function declare(rows) {
    DECLARED.clear();
    for (const r of rows || []) {
      const branch = (r.branch || '').trim(), who = (r.assistant || '').trim();
      if (!branch || !who) continue;
      const repo = (r.repo || '').trim();
      if (repo) DECLARED.set(repo + '@' + branch, who);
      if (!DECLARED.has(branch)) DECLARED.set(branch, who);
    }
    return DECLARED.size;
  }
  function declared(name, repo) {
    if (!name) return '';
    return (repo && DECLARED.get(repo + '@' + name)) || DECLARED.get(name) || '';
  }

  const SESSION_RE = /https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]+/;

  // Classify branch or commit into an assistant key. `unknown` is the
  // answer when nothing declares an author; `human` is returned only when a
  // row declares it.
  function classify(item) {
    if (!item) return 'unknown';
    const name = typeof item === 'string' ? item : (item.name || item.head || '');
    const repo = typeof item === 'object' ? (item.repo || '') : '';
    const session = typeof item === 'object' ? (item.session || '') : '';
    const subject = typeof item === 'object' ? (item.subject || item.title || item.message || '') : '';
    const trailer = typeof item === 'object' ? (item.trailer || '') : '';

    // A declared row outranks every inference below it.
    const row = declared(name, repo);
    if (row) return row;

    // Branch prefixes take precedence over session URLs or commit trailers,
    // which may be inherited from ancestor commits on the default branch.
    // `antigravity/` is Gemini's IDE agent, per GEMINI.md.
    if (name.startsWith('gemini/') || name.startsWith('antigravity/')
        || trailer.includes('Co-Authored-By: Gemini')
        || trailer.includes('Gemini')) {
      return 'gemini';
    }
    if (name.startsWith('codex/') || name.startsWith('chatgpt/')) {
      return 'codex';
    }
    if (name.startsWith('grok/') || name.endsWith('-grok') || subject.includes('Grok') || trailer.includes('Grok')) {
      return 'grok';
    }
    if (name.startsWith('copilot/')) {
      return 'copilot';
    }
    if (name.startsWith('claude/') || SESSION_RE.test(session) || trailer.includes('Claude-Session')) {
      return 'claude';
    }
    return 'unknown';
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
    const width = key === 'codex' ? '1.85' : '2.2';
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
  // reads `x-ab12`. The prefixes are the ones classify() reads above, plus
  // `agent/`, which attributes nothing (see the header) but is still not part
  // of the name; a trailing `-grok` is Grok's mark and goes with them. One
  // list, so a label and an attribution cannot disagree about which part of a
  // branch name names the assistant.
  const PREFIX_RE = /^(?:claude|codex|chatgpt|gemini|antigravity|grok|copilot|agent)\//i;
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
