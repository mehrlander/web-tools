// Associate submitted text with one file at one repository revision. The
// declaration names a PowerShell file; a selected XAML file supplies its own
// address. The pair opens on the Stage, and nothing is stored.
(() => {
  const POWERSHELL = /\.(?:ps1|psm1|psd1|ps1xml)$/i;
  const COMPARABLE = /\.(?:ps1|psm1|psd1|ps1xml|xaml)$/i;
  const validPath = (path, types = POWERSHELL) => !!path && !/^(?:\/|\\|[a-z]+:)/i.test(path)
    && !/[\\:#?\x00-\x1f]/.test(path) && !path.split('/').some(s => !s || s === '.' || s === '..')
    && types.test(path);
  const declaration = text => {
    const paths = new Set();
    // Recognize physical lines without changing the supplied source. A BOM
    // is already whitespace to this pattern. Repeated signatures may name
    // the same file; different identities must not silently choose the first.
    for (const line of String(text || '').split(/\r\n?|\n/)) {
      if (!/^\s*#\s*@file\b/i.test(line)) continue;
      const path = (line.match(/^\s*#\s*@file\s+(.+?)\s*$/i) || [])[1] || '';
      if (!validPath(path)) throw new Error('The # @file line needs a PowerShell file path relative to the repository root.');
      paths.add(path);
    }
    if (paths.size > 1) throw new Error('The text contains conflicting # @file declarations. Keep one repository-relative file identity before comparing.');
    return paths.values().next().value || '';
  };
  const applies = target => !!target?.repo && validPath(target.path, COMPARABLE);
  const same = (a, b) => !!a && !!b && a.repo === b.repo && a.path === b.path
    && (a.ref || '') === (b.ref || '');
  const normalizedLines = text => text.replace(/\r\n?/g, '\n');
  // Windows-1252 by table, not by TextDecoder: a Node built without full ICU
  // reads the label as ISO-8859-1, so 0x80 to 0x9F come back as C1 controls
  // where every browser gives punctuation (the snag
  // node-decodes-windows-1252-as-latin1). The five bytes the WHATWG table
  // leaves unassigned keep their own code point, as browsers do.
  const CP1252 = [0x20AC, 0x81, 0x201A, 0x192, 0x201E, 0x2026, 0x2020, 0x2021, 0x2C6, 0x2030, 0x160, 0x2039,
    0x152, 0x8D, 0x17D, 0x8F, 0x90, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x2DC, 0x2122,
    0x161, 0x203A, 0x153, 0x9D, 0x17E, 0x178];
  const windows1252 = bytes => {
    let out = '';
    for (const b of bytes) out += String.fromCharCode(b >= 0x80 && b < 0xa0 ? CP1252[b - 0x80] : b);
    return out;
  };
  const decodeBytes = (bytes, encoding = 'auto') => {
    if (!bytes) throw new Error('No file bytes were supplied.');
    if (!bytes.length) throw new Error('The comparison file is empty.');
    const bom = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : '';
    const chosen = encoding === 'auto' ? bom || 'utf-8' : encoding;
    if (!['utf-8', 'utf-16le', 'utf-16be', 'windows-1252'].includes(chosen))
      throw new Error('Unsupported comparison file encoding.');
    try {
      const text = chosen === 'windows-1252' ? windows1252(bytes) : new TextDecoder(chosen, { fatal: true }).decode(bytes);
      if (text.includes('\u0000')) throw new Error('The decoded file contains NUL characters.');
      return text;
    } catch (e) {
      throw new Error('Could not decode comparison file as ' + chosen
        + '. Choose its encoding and try again. ' + (e?.message || e));
    }
  };
  const stagePair = (target, sha, file, local) => {
    const store = window.Alpine.store('browser');
    const candidate = { repo: target.repo, ref: sha, path: target.path,
      correspondenceText: file.text, correspondenceBlob: file.sha };
    const key = window.StageIntake.keyOf(candidate);
    let refItem = (store.stage || []).find(it => !it.local && window.StageIntake.keyOf(it) === key);
    if (refItem) {
      refItem.correspondenceText = file.text;
      refItem.correspondenceBlob = file.sha;
    } else {
      refItem = candidate;
      store.stage = [...(store.stage || []), refItem];
    }
    local.correspondenceFor = key;
    store.stageCompare = { a: key, b: window.StageIntake.keyOf(local) };
    store.stageFocus = '';
    return refItem;
  };
  const open = (opts) => window.GH.job('file comparison', 'tap', () => compare(opts));
  // A lookup that fails leaves the submitted text on the Stage and throws an error
  // marked `staged`.
  const compare = async ({ target, text, name = '' }) => {
    if (!applies(target)) throw new Error('Choose a repository PowerShell or XAML file first.');
    if (typeof text !== 'string' || !text.length) throw new Error('No text was supplied for comparison.');
    const store = window.Alpine.store('browser');
    const local = window.StageIntake.textItem(name || target.path.split('/').pop(), text);
    store.stage = [...(store.stage || []), local];
    let sha, file;
    try {
      const gh = new window.GH({ token: window.TOKEN, repo: target.repo });
      const commits = await gh.req('commits?' + (target.ref ? 'sha=' + encodeURIComponent(target.ref) + '&' : '') + 'per_page=1');
      sha = commits?.[0]?.sha;
      if (!sha) throw new Error('Could not resolve the repository revision.');
      gh.ref = sha;
      file = await gh.get(target.path);
    } catch (e) {
      store.stageFocus = window.StageIntake.keyOf(local);
      throw Object.assign(new Error(e?.message || String(e)), { staged: true });
    }
    const observation = text === file.text ? 'Submitted text matched this repository revision exactly.'
      : normalizedLines(text) === normalizedLines(file.text) ? 'Submitted text differed only in line endings from this repository revision.'
        : 'Submitted text differed from this repository revision.';
    return { observation, refItem: stagePair(target, sha, file, local), local };
  };
  window.FileCorrespondence = { declaration, validPath, applies, same, decodeBytes, windows1252, open };
})();
