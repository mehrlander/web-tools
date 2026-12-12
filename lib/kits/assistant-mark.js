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

  // 4-parameter OpenAI blossom centerline generator in 24x24 space.
  // Full-bleed official defaults: h=3.146 (inner hex apothem), d=6.523 (outer
  // flank distance), R=5.273 (lobe radius), yT=-5.930 (flank tangency height),
  // scaled by 0.87 so the 1.55px stroke stays padded inside the 24x24 box and
  // stroke-linejoin="round" matches the official 0.77 elbow fillet.
  function codexBlossomPath({
    h = 3.146,
    d = 6.523,
    R = 5.273,
    yT = -5.930,
    scale = 0.87,
    rotDeg = 0,
    cx = 12,
    cy = 12,
  } = {}) {
    const rot = ([x, y], deg) => {
      const rad = (deg * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      return [x * c - y * s, x * s + y * c];
    };
    const s3 = Math.sqrt(3);
    const C0 = [-d + R, yT];
    const C1 = rot(C0, 60);
    const dx = C1[0] - C0[0];
    const dy = C1[1] - C0[1];
    const dist = Math.hypot(dx, dy);
    const mx = (C0[0] + C1[0]) / 2;
    const my = (C0[1] + C1[1]) / 2;
    const hPerp = Math.sqrt(Math.max(0, R * R - (dist / 2) ** 2));
    const candA = [mx + hPerp * (dy / dist), my - hPerp * (dx / dist)];
    const candB = [mx - hPerp * (dy / dist), my + hPerp * (dx / dist)];
    const P0 = Math.hypot(...candA) >= Math.hypot(...candB) ? candA : candB;

    const T0 = [-d, yT];
    const B0 = [-d, (h - 0.5 * d) / (s3 / 2)];
    const V0 = [0, (2 * h) / s3];

    let ccw = Math.atan2(P0[1] - C0[1], P0[0] - C0[0]) - Math.atan2(T0[1] - C0[1], T0[0] - C0[0]);
    while (ccw < 0) ccw += Math.PI * 2;
    const largeArc = ccw > Math.PI ? 1 : 0;

    const Rs = R * scale;
    const toAbs = (pt, deg) => {
      const [rx, ry] = rot(pt, deg);
      return [cx + rx * scale, cy + ry * scale];
    };
    const fmt = ([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`;

    const arms = [];
    for (let k = 0; k < 6; k++) {
      const deg = rotDeg + k * 60;
      const Pk = toAbs(P0, deg);
      const Tk = toAbs(T0, deg);
      const Bk = toAbs(B0, deg);
      const Vk = toAbs(V0, deg);
      arms.push(`M${fmt(Pk)} A${Rs.toFixed(2)},${Rs.toFixed(2)} 0 ${largeArc},0 ${fmt(Tk)} L${fmt(Bk)} L${fmt(Vk)}`);
    }
    return arms.join(' ');
  }

  // Minimalist geometric stroke paths in a 24x24 coordinate space.
  // Claude's 11-ray mark is owned by claude-mark.js and delegated to here.
  const PATH = {
    // 4-pointed curved star sparkle meeting at inward quadratic arc tangents
    gemini: 'M12,2 C12,8.5 15.5,12 22,12 C15.5,12 12,15.5 12,22 C12,15.5 8.5,12 2,12 C8.5,12 12,8.5 12,2 Z',
    // Orbital planet mark for Antigravity
    antigravity: 'M12,7 A5,5 0 1,0 12,17 A5,5 0 1,0 12,7 M2.6,16.5 A10.5,3.8 -28 1,0 21.4,7.5 A10.5,3.8 -28 1,0 2.6,16.5',
    // 6-loop geometric hexagonal blossom (OpenAI / Codex)
    codex: codexBlossomPath(),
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
    if (contributors(trailer).includes('codex')) return 'codex';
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
    codexBlossomPath,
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
