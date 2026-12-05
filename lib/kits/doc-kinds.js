// What kind of document a path names, in one place.
//
// A repository file's path often says what the file is: skills/x/SKILL.md is a
// skill, skills/agents/x.md an agent, tracker/inquiries/x.md an inquiry. Three
// surfaces asked that question separately: the sidebar finder's file kinds
// (alpineComponents/quick-find.js), the text label the watch feed and the Calls
// view gave a file (RepoAddress.label, retired here), and the Calls view's Docs
// list, which marks each held document by its kind. They read this table.
//
// A kind is { id, title, one, icon, tone, test, name, word? }:
//   id     the kind's key, also the finder's section id
//   title  the plural heading ("Skills"); `one` is the singular, lower case,
//          used where a mark is named in words (a title-tip, an aria-label)
//   icon   the Phosphor class
//   tone   a daisyUI colour token (primary, secondary, accent, info, success,
//          warning, error, neutral), so a surface writes text-<tone> or
//          bg-<tone>/15 from the literal class lists in CLS below, which the
//          Tailwind scan can see
//   test   a regex over the repo-relative path; the FIRST kind whose test
//          matches wins, so the order below is load-bearing: agents before
//          plain documents, a program's README before READMEs in general
//   name   (match) -> the bare name the file goes by, without the kind
//   byDir  true where the bare name is the file's folder (a skill, a README,
//          a program charter), so a list grouped by folder already shows it
//   word   the word label() appends to a folder-named file's bare name for a
//          surface that has only text ("user-calls skill", "node README")
//
// of(path) -> { kind, name } | null. label(path) -> the text label.
// Attaches to window.DocKinds; standing equipment in gh-boot.js's BOOT list,
// since the FAB's watch feed (kits/recent-renders.js) labels files on every page.
(() => {
  const KINDS = [
    { id: 'agents', title: 'Agents', one: 'agent', icon: 'ph-robot', tone: 'secondary',
      test: /(?:^|\/)agents\/(?!readme\.md$)([^/]+)\.md$/i, name: m => m[1] },
    { id: 'skills', title: 'Skills', one: 'skill', icon: 'ph-sparkle', tone: 'primary', byDir: true, word: 'skill',
      test: /(?:^|\/)([^/]+)\/SKILL\.md$/i, name: m => m[1] },
    { id: 'inquiries', title: 'Inquiries', one: 'inquiry', icon: 'ph-seal-question', tone: 'warning',
      test: /^tracker\/inquiries\/([^/]+)\.md$/, name: m => m[1] },
    { id: 'tasks', title: 'Tasks', one: 'task', icon: 'ph-check-square', tone: 'success',
      test: /(?:^|\/)tracker\/tasks\/([^/]+)\.md$/, name: m => m[1] },
    { id: 'calls', title: 'User calls', one: 'user call', icon: 'ph-scales', tone: 'error',
      test: /^user-calls\/([^/]+)\.json$/, name: m => m[1] },
    { id: 'programs', title: 'Program charters', one: 'program charter', icon: 'ph-flag-banner', tone: 'accent', byDir: true, word: 'README',
      test: /^programs\/([^/]+)\/README\.md$/i, name: m => m[1] },
    { id: 'envelopes', title: 'Envelope contracts', one: 'envelope contract', icon: 'ph-envelope-simple', tone: 'info',
      test: /(?:^|\/)envelopes\/(?!readme\.md$)([^/]+)\.md$/i, name: m => m[1] },
    { id: 'instructions', title: 'Agent instructions', one: 'agent instructions', icon: 'ph-terminal-window', tone: 'secondary',
      test: /(?:^|\/)((?:CLAUDE|AGENTS|GEMINI)\.md)$/, name: m => m[1] },
    { id: 'readmes', title: 'READMEs', one: 'README', icon: 'ph-book-open', tone: 'neutral', byDir: true, word: 'README',
      test: /(?:^|\/)([^/]+)\/README\.md$/i, name: m => m[1] },
    { id: 'data', title: 'Data files', one: 'data file', icon: 'ph-table', tone: 'neutral',
      test: /(?:^|\/)([^/]+\.(?:csv|tsv|json|jsonl|ya?ml))$/i, name: m => m[1] },
    { id: 'docs', title: 'Documents', one: 'document', icon: 'ph-file-text', tone: 'neutral',
      test: /(?:^|\/)([^/]+)\.(?:md|markdown)$/i, name: m => m[1] },
  ];

  // Literal class lists per tone, so Tailwind's source scan generates them:
  // `ink` for an icon alone, `chip` for a tinted circle or pill behind one.
  const CLS = {
    primary: { ink: 'text-primary', chip: 'bg-primary/15 text-primary' },
    secondary: { ink: 'text-secondary', chip: 'bg-secondary/15 text-secondary' },
    accent: { ink: 'text-accent', chip: 'bg-accent/15 text-accent' },
    info: { ink: 'text-info', chip: 'bg-info/15 text-info' },
    success: { ink: 'text-success', chip: 'bg-success/15 text-success' },
    warning: { ink: 'text-warning', chip: 'bg-warning/20 text-warning' },
    error: { ink: 'text-error', chip: 'bg-error/15 text-error' },
    neutral: { ink: 'text-base-content/60', chip: 'bg-base-200 text-base-content/70' },
  };

  const byId = id => KINDS.find(k => k.id === id) || null;

  function of(path) {
    const p = String(path || '');
    for (const kind of KINDS) {
      const m = p.match(kind.test);
      if (m) return { kind, name: kind.name(m) };
    }
    return null;
  }

  // A file's label where only text shows. SKILL.md and README.md say little
  // alone, since every skill and many folders have one, so they are named by
  // their folder and the kind's word: skills/user-calls/SKILL.md reads
  // "user-calls skill", node/README.md "node README". Any other file keeps
  // its file name. A root README.md keeps its name.
  function label(path) {
    const k = of(path), base = String(path || '').split('/').pop();
    return k && k.kind.word ? k.name + ' ' + k.kind.word : base;
  }

  // A tone's classes, for a surface that tints a mark.
  const cls = tone => CLS[tone] || CLS.neutral;

  window.DocKinds = { KINDS, byId, of, label, cls };
})();
