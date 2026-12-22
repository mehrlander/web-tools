// kits/skill-outputs.js — pure helpers for private skill-output bundles
// stored in mehrlander/web-tools-private under skill-outputs/<skill>/<folder>/.
//
// Each bundle folder holds output.json (schema: "skill-output/1"), a primary
// entry artifact (.html, .json, or .md), and optional sibling files. Naming
// the shared manifest output.json leaves run.json free for page-design-loop.
//
// Zero DOM or network dependencies so Node tests can load it directly.
// Attaches to window.SkillOutputs, loaded via gh.load('kits/skill-outputs.js').
(() => {
  const ROOT = 'skill-outputs';
  const SCHEMA = 'skill-output/1';
  const MANIFEST = 'output.json';
  const FALLBACK_ENTRIES = ['index.html', 'diff.html'];

  function isRunDirName(name) {
    return typeof name === 'string' && name.length > 0 && !name.startsWith('.') && !name.includes('/');
  }

  function sortRunDirs(names) {
    return (Array.isArray(names) ? names : [])
      .filter(isRunDirName)
      .slice()
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  }

  function pickFallbackEntry(files) {
    const list = (Array.isArray(files) ? files : []).filter(f => typeof f === 'string' && f && f !== MANIFEST);
    for (const want of FALLBACK_ENTRIES) {
      if (list.includes(want)) return want;
    }
    const html = list.find(f => /\.html?$/i.test(f));
    if (html) return html;
    const json = list.find(f => /\.json$/i.test(f));
    if (json) return json;
    return list[0] || '';
  }

  function cleanRelPath(p) {
    if (typeof p !== 'string') return '';
    return p.replace(/^\/+/, '').replace(/\\/g, '/');
  }

  function dateFromFolder(folder) {
    const m = /^(\d{4}-\d{2}-\d{2})\b/.exec(folder || '');
    return m ? m[1] : '';
  }

  function normalizeManifest(raw, { skill = '', folder = '', files = [] } = {}) {
    let parsed = null;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      parsed = raw;
    } else if (typeof raw === 'string' && raw.trim()) {
      try {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) parsed = obj;
      } catch {}
    }

    const dir = skill && folder ? `${ROOT}/${skill}/${folder}` : '';
    const hasManifest = !!parsed;
    const entry = cleanRelPath(parsed?.entry) || pickFallbackEntry(files);
    const entryPath = dir && entry ? `${dir}/${entry}` : '';
    const manifestPath = dir ? `${dir}/${MANIFEST}` : '';
    const date = (typeof parsed?.date === 'string' && parsed.date) || dateFromFolder(folder);
    const title = (typeof parsed?.title === 'string' && parsed.title.trim()) || folder || entry || skill;
    const status = (typeof parsed?.status === 'string' && parsed.status.trim()) || '';

    const rawArtifacts = Array.isArray(parsed?.artifacts) ? parsed.artifacts : [];
    const artifacts = rawArtifacts
      .filter(a => a && typeof a.path === 'string' && cleanRelPath(a.path))
      .map(a => {
        const rel = cleanRelPath(a.path);
        return {
          path: rel,
          fullPath: dir ? `${dir}/${rel}` : rel,
          role: typeof a.role === 'string' ? a.role : '',
          label: typeof a.label === 'string' && a.label.trim() ? a.label.trim() : rel,
        };
      });

    if (!hasManifest && Array.isArray(files)) {
      for (const f of files) {
        const rel = cleanRelPath(f);
        if (!rel) continue;
        artifacts.push({ path: rel, fullPath: dir ? `${dir}/${rel}` : rel, role: rel === entry ? 'primary' : '', label: rel });
      }
    }

    const inputs = (Array.isArray(parsed?.inputs) ? parsed.inputs : [])
      .filter(i => i && typeof i.addr === 'string' && i.addr.trim())
      .map(i => ({ addr: i.addr.trim(), note: typeof i.note === 'string' ? i.note : '' }));

    return {
      schema: typeof parsed?.schema === 'string' ? parsed.schema : (hasManifest ? '' : ''),
      skill: (typeof parsed?.skill === 'string' && parsed.skill) || skill,
      folder,
      dir,
      title,
      date,
      status,
      session: typeof parsed?.session === 'string' ? parsed.session : '',
      entry,
      entryPath,
      artifacts,
      inputs,
      manifestPath,
      hasManifest,
    };
  }

  function outputHref(bundle, { registry = 'mehrlander/web-tools-private', hub = 'mehrlander/web-tools', ref = '' } = {}) {
    const entryPath = cleanRelPath(bundle?.entryPath);
    if (!entryPath) return '';
    const label = bundle?.title || bundle?.folder || entryPath.split('/').pop();
    if (/\.html?$/i.test(entryPath)) {
      const p = new URLSearchParams({ view: 'app', appRepo: registry, appPath: entryPath, appLabel: label });
      return '?' + p.toString();
    }
    if (/\.json$/i.test(entryPath)) {
      const p = new URLSearchParams({ view: 'app', appRepo: hub, appPath: 'pages/open.html', appLabel: label });
      if (ref && ref !== 'main') p.set('appRef', ref);
      return '?' + p.toString() + '#src=' + registry + ':' + entryPath;
    }
    return '';
  }

  window.SkillOutputs = {
    ROOT,
    SCHEMA,
    MANIFEST,
    isRunDirName,
    sortRunDirs,
    pickFallbackEntry,
    normalizeManifest,
    outputHref,
  };
})();
