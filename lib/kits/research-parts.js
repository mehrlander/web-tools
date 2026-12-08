// The kinds of file a research folder holds beside its write-up, in the order
// a list shows them. Pages and data take docs/subjects.csv's icons.
//
// Moved out of alpineComponents/map.js on 2026-12-08, where the Probes tab's
// cards were its only reader, so that pages/probe.html groups a probe's folder
// by the same kinds rather than by a copy of them.
//
//   PARTS                      [{ key, label, one, icon, test }]
//   group(readme, files)       the files beside `readme` (a .../README.md path)
//                              that match a kind, as [{ ...part, files }], in
//                              PARTS order; [] for anything but a README
//
// Pure. Attaches to window.ResearchParts, loaded via
// gh.load('kits/research-parts.js').
(() => {
  const PARTS = [
    { key: 'pages', label: 'pages', one: 'page', icon: 'ph-file-html', test: /\.html?$/i },
    { key: 'data', label: 'data', one: 'data', icon: 'ph-table', test: /\.(csv|tsv|json|jsonl|ndjson)$/i },
    { key: 'notes', label: 'notes', one: 'note', icon: 'ph-file-text', test: /\.md$/i },
    { key: 'scripts', label: 'scripts', one: 'script', icon: 'ph-file-code', test: /\.(py|js|mjs|ts|ps1|sh)$/i },
    { key: 'images', label: 'images', one: 'image', icon: 'ph-image', test: /\.(png|svg|jpe?g|gif|webp)$/i },
  ];

  function group(readme, files) {
    if (!/(^|\/)README\.md$/i.test(readme || '')) return [];
    const dir = readme.replace(/README\.md$/i, ''), groups = {};
    for (const f of files || []) {
      if (!f.startsWith(dir) || f === readme) continue;
      const kind = PARTS.find(p => p.test.test(f));
      if (kind) (groups[kind.key] ||= { ...kind, files: [] }).files.push(f);
    }
    return PARTS.filter(p => groups[p.key]).map(p => groups[p.key]);
  }

  window.ResearchParts = { PARTS, group };
})();
