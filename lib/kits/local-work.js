// Observations establish file presence and Git relationships, never a backup.
(() => {
  const labels = { 'local-commits': 'Ahead of the checked branch',
    pushed: 'Committed content pushed', unknown: 'Publication unknown' };
  const syncReasons = {
    'fetch-stale': 'Automatic update blocked: GitHub fetch is no longer fresh',
    'invalid-source': 'Automatic update blocked: GitHub source could not be validated',
    'no-default-worktree': 'Automatic update blocked: no local default-branch folder found',
    'ambiguous-default-worktree': 'Automatic update blocked: multiple default-branch folders',
    'identity-changed': 'Automatic update held: repository or branch changed',
    'refs-unavailable': 'Automatic update blocked: Git references unavailable',
    'refs-changed': 'Automatic update held: Git references changed',
    'git-unavailable': 'Automatic update failed: Git unavailable',
    'git-operation': 'Automatic update held: Git operation in progress',
    'updater-busy': 'Automatic update held: another update is in progress',
    'local-changes': 'Automatic update held: folder has local changes',
    'ignored-collision': 'Automatic update held: ignored local data would be overwritten',
    'index-flags': 'Automatic update held: special Git index settings',
    'sparse-checkout': 'Automatic update held: sparse checkout active',
    'local-commits': 'Automatic update held: local branch has unpushed commits',
    'history-unavailable': 'Automatic update blocked: commit history unavailable',
    'active-session': 'Automatic update held: active assistant session in folder',
    'worker-active': 'Automatic update held: Gemini worker is active',
    'worker-settling': 'Automatic update held: Gemini worker quiet period pending',
    'gemini-scope-unknown': 'Automatic update held: Gemini active with unknown folder',
    'activity-unavailable': 'Automatic update blocked: session activity unavailable',
    'activity-process-unavailable': 'Automatic update blocked: process activity unavailable',
    'activity-provider-unavailable': 'Automatic update blocked: session records unavailable',
    'activity-uncertain': 'Automatic update held: assistant activity uncertain',
    'workspace-maintenance': 'Automatic update held: workspace layout maintenance',
    'workspace-layout-unavailable': 'Automatic update blocked: workspace layout unavailable',
    'fetch-failed': 'Automatic update failed: GitHub check failed',
    'checkout-content-unavailable': 'Automatic update failed: update files unavailable',
    'checkout-content-limit': 'Automatic update failed: update exceeded file limit',
    'update-unavailable': 'Automatic update failed: result could not be confirmed',
    'merge-failed': 'Automatic update failed: merge did not finish',
    'verification-failed': 'Automatic update failed: resulting checkout unverified',
    'post-update-changes': 'Automatic update failed: local changes appeared after update',
  };
  // The observation's age once it is past half an hour, and '' while it is fresh.
  function stale(snapshot, now = Date.now()) {
    const at = Date.parse(snapshot?.observedAt || '');
    if (!Number.isFinite(at) || at > now + 60000) return 'age unknown';
    const min = Math.floor((now - at) / 60000);
    return min <= 30 ? '' : (min < 120 ? window.plural(min, 'minute') : min < 2880 ? window.plural(Math.floor(min / 60), 'hour') : window.plural(Math.floor(min / 1440), 'day')) + ' old';
  }
  function preservation(row) {
    return labels[row?.publication] || labels.unknown;
  }
  function integration(row) {
    return row?.integration === 'incorporated' ? 'Committed content is in the default branch'
      : row?.main?.state === 'fetch-needed' ? 'Fetch needed' : row?.main?.state === 'incomplete-history' ? 'Incomplete history'
      : 'Not established as in the default branch';
  }
  function isRepositoryCheckout(row) {
    // Match workspace_layout's supported gh-relative shapes. A saved row
    // passing this filter is still an observation, not a current disk check.
    const path = row?.path;
    if (row?.scope !== 'repositories' || typeof path !== 'string' || !path || path.length > 768 || path.includes('\\')) return false;
    const parts = path.split('/');
    if (parts.some(part => !part || part === '.' || part === '..' || part.length > 256
      || /[\x00-\x1f:\\]/.test(part) || /[ .]$/.test(part)
      || part.toLowerCase() === '_archive' || part.startsWith('.workspace-migration-'))) return false;
    return parts.length === 1 || (parts.length === 2 && parts[1] === 'main')
      || (parts.length === 3 && parts[1] === 'worktrees');
  }
  function scopeNotice(snapshot) {
    if (!snapshot) return '';
    const checkouts = Array.isArray(snapshot.checkouts) ? snapshot.checkouts : [];
    const omitted = checkouts.filter(row => !isRepositoryCheckout(row)).length;
    const olderCoverage = Array.isArray(snapshot.coverage?.roots) && snapshot.coverage.roots.some(root => root !== 'repositories');
    if (!omitted && !olderCoverage) return '';
    return 'Showing gh checkouts only. ' + (omitted ? window.plural(omitted, 'saved entry', 'saved entries') + ' omitted. ' : '')
      + 'A fresh companion observation is needed to update coverage.';
  }
  function rows(snapshot, query = '') {
    const hit = window.hasWords(query);
    return (Array.isArray(snapshot?.checkouts) ? snapshot.checkouts : []).filter(r =>
      isRepositoryCheckout(r) && hit(
        r.repo, r.path, r.displayName, r.branch, r.scope,
        r.branchStatus?.title,
        Number.isInteger(r.branchStatus?.number) ? '#' + r.branchStatus.number : '',
        (r.sessions || []).map(s => s.title)))
      .sort((a, b) => Number(Boolean(b.changed || b.untracked)) - Number(Boolean(a.changed || a.untracked)));
  }
  function isMain(row) {
    return Boolean(row && row.branch && row.branch !== '(detached)'
      && (row.branch === row.main?.branch || (!row.main?.branch && row.branchStatus?.state === 'main')));
  }
  function groups(list) {
    const byRepo = new Map();
    for (const row of Array.isArray(list) ? list : []) {
      const key = row.repo || row.path || row.id;
      if (!byRepo.has(key)) byRepo.set(key, []);
      byRepo.get(key).push(row);
    }
    const out = [];
    for (const [repoKey, members] of byRepo) {
      const primary = members.find(r => isMain(r) && (r.path === 'main' || (r.path || '').endsWith('/main')))
        || members.find(isMain)
        || members.find(r => r.branchStatus?.state === 'snapshot')
        || members[0];
      const others = members.filter(r => r !== primary)
        .sort((a, b) => Number(Boolean(b.changed || b.untracked)) - Number(Boolean(a.changed || a.untracked))
          || (a.path || '').localeCompare(b.path || ''));
      const name = primary.repo || primary.displayName || (primary.path || '').split('/').pop() || repoKey;
      out.push({
        key: primary.repo || primary.id || primary.path || repoKey,
        name,
        repo: primary.repo || '',
        primary,
        others,
      });
    }
    return out.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  }
  function branchStatus(row) {
    const meta = row?.branchStatus;
    const state = meta?.state;
    if (!state || state === 'unknown' || state === 'main') return null;
    const number = Number.isInteger(meta.number) && meta.number > 0 ? meta.number : null;
    const rawUrl = typeof meta.url === 'string' ? meta.url : '';
    const url = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(rawUrl) ? rawUrl : '';
    const label = state === 'open' ? (number ? `PR #${number} open` : 'Open PR')
      : state === 'merged' ? (number ? `PR #${number} merged` : 'Merged PR')
      : state === 'incorporated' ? 'In default branch'
      : state === 'snapshot' ? 'Default-branch snapshot'
      : state === 'review' ? 'Branch needs review'
      : '';
    return label ? { state, label, url } : null;
  }
  function syncStatus(row) {
    const sync = row?.mainSync;
    if (!sync || (sync.state !== 'blocked' && sync.state !== 'failed')) return null;
    const reason = typeof sync.reason === 'string' ? sync.reason : '';
    const text = Object.hasOwn(syncReasons, reason)
      ? syncReasons[reason]
      : (sync.state === 'failed' ? 'Automatic update failed' : 'Automatic update blocked')
        + (reason ? ': ' + reason.replace(/-/g, ' ') : '');
    return { state: sync.state, tone: sync.state === 'failed' ? 'text-error' : 'text-warning', text };
  }
  function sessionUrl(id, path) {
    if (/^sessions\/\d{4}\/\d{2}\/\d{4}-\d{2}-\d{2}-[a-f0-9]+\.json$/.test(path || ''))
      return 'https://mehrlander.github.io/web-tools/pages/session.html#gh=mehrlander/web-tools-private@main:' + path;
    return /^[a-f0-9]{8,64}$/.test(id || '') ? 'https://mehrlander.github.io/web-tools/app/?view=sessions&item=' + id : '';
  }
  window.LocalWork = { stale, preservation, integration, isRepositoryCheckout, scopeNotice, rows, isMain, groups, branchStatus, syncStatus, sessionUrl };
})();
