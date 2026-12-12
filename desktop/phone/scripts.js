/* Private, local PowerShell scripts. Reading or opening a file never runs it. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  const statuses = ['queued','running','succeeded','failed','timedOut','cancelled','interrupted'];
  const live = value => value && ['queued','running'].includes(value.status);
  const label = value => ({queued:'Queued',running:'Running',succeeded:'Succeeded',failed:'Failed',timedOut:'Timed out',cancelled:'Cancelled',interrupted:'Interrupted'})[value] || 'Unknown';
  const tone = value => value === 'succeeded' ? 'text-emerald-800' : ['failed','timedOut','interrupted'].includes(value) ? 'text-amber-800' : ['running','queued'].includes(value) ? 'text-sky-800' : 'text-stone-500';
  const stamp = value => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : '';
  const seconds = value => value < 60 ? `${value}s` : `${Math.floor(value / 60)}m ${value % 60}s`;
  const elapsed = run => {
    const start = Date.parse(run.startedAt || run.createdAt), end = Date.parse(run.finishedAt) || Date.now();
    return Number.isFinite(start) ? seconds(Math.max(0, Math.floor((end - start) / 1000))) : '';
  };
  const blank = () => ({name:'',script:'',workingRoot:'home',workingPath:'',timeoutSeconds:300});
  const rootsDefault = [{key:'home',label:'Home'},{key:'gh',label:'Repositories'},{key:'downloads',label:'Downloads'},{key:'outputs',label:'Assistant outputs'}];
  const button = 'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-lg border border-stone-200 bg-white px-3 text-sm font-medium text-emerald-800 disabled:cursor-default disabled:opacity-40';
  const primaryButton = 'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1 rounded-lg border border-emerald-700 bg-emerald-700 px-3 text-sm font-medium text-white disabled:cursor-default disabled:opacity-40';
  const input = 'block w-full min-w-0 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-stone-900';
  let root, active = false, connected = false, denied = false, busy = false, polling = false, timer;
  let catalog, historyData, tab = 'scripts', screen = 'list', selected = '', draft, original = '', run, note = '', error = '', requestVersion = 0;
  let pendingStart = null, deferredRun = null, lastCatalogAt = 0, lastRunSignature = '';
  const canRead = () => connected && !denied;
  const canRun = () => canRead() && catalog?.available === true && !busy && !pendingStart;
  const config = value => ({name:value.name || '',script:value.script || '',workingRoot:value.workingRoot || 'home',workingPath:value.workingPath || '',timeoutSeconds:Number(value.timeoutSeconds)});
  const dirty = () => !!draft && JSON.stringify(config(draft)) !== original;
  const validScript = value => value && uuid(value.id) && typeof value.name === 'string' && typeof value.revision === 'string';
  const validRun = value => value && uuid(value.id) && statuses.includes(value.status) && typeof value.scriptName === 'string';
  const viewport = () => window.NowViews?.scrollPosition('scripts') ?? window.scrollY;
  const restore = top => window.NowViews?.scrollTo ? window.NowViews.scrollTo(top,'scripts') : window.scrollTo(0,top);
  const resetScroll = () => restore(0);

  function connection() {
    if (!active) return;
    const target = document.getElementById('connection');
    if (!target) return;
    target.textContent = denied ? 'Access unavailable' : connected ? 'Connected' : catalog ? 'Offline' : 'Connecting…';
    target.className = 'ml-auto text-[10px] ' + (connected ? 'text-emerald-800' : 'text-stone-500');
    target.setAttribute('data-title-tip', connected ? 'Scripts and output stay on Lenovo' : 'Connect to Lenovo to run scripts');
  }
  function stampRoute() {
    const params = new URLSearchParams(location.hash.slice(1));
    if (params.get('view') !== 'scripts') return;
    for (const key of ['script','run','tab','new']) params.delete(key);
    if (screen === 'editor') { if (draft?.id) params.set('script',draft.id); else params.set('new','1'); }
    else if (screen === 'run' && run?.id) params.set('run',run.id);
    else if (tab === 'history') params.set('tab','history');
    const hash = '#' + params.toString();
    if (hash !== location.hash) history.replaceState(history.state,'',hash);
  }
  async function api(path, options = {}) {
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(),8000);
    try {
      const response = await fetch(path,{cache:'no-store',...options,signal:controller.signal});
      if (response.status === 403) { denied = true; connected = false; throw Object.assign(new Error('Access unavailable. Connect through your private Tailscale address.'),{status:403}); }
      connected = true; denied = false;
      let value;
      try { value = await response.json(); } catch {}
      if (!response.ok) {
        const message = typeof value?.message === 'string' ? value.message : typeof value?.error === 'string' ? value.error : ({400:'Check the script and working folder.',404:'The saved item was not found.',409:'The saved version changed. Reopen the script before saving.',413:'The script is too large.',429:'The queue is full. Wait for a run to finish.',503:'The script runner is unavailable.'})[response.status] || 'The request could not be completed.';
        throw Object.assign(new Error(message),{status:response.status});
      }
      return value;
    } catch (failure) {
      if (!failure.status) connected = false;
      throw failure;
    } finally { clearTimeout(timeout); connection(); }
  }
  const post = (path, body) => api(path,{method:'POST',headers:{'X-WebTools-Action':'1',...(body === undefined ? {} : {'Content-Type':'application/json'})},...(body === undefined ? {} : {body:JSON.stringify(body)})});
  function header() {
    return `<div class="sticky top-0 z-10 border-b border-stone-200 bg-stone-100 px-3 py-0"><div role="tablist" aria-label="Scripts and history" class="grid h-8 grid-cols-2 rounded-lg bg-stone-200 p-0.5">${['scripts','history'].map(value => `<button role="tab" data-sc-tab="${value}" aria-selected="${tab === value}" tabindex="${tab === value ? '0' : '-1'}" class="min-h-0 cursor-pointer rounded-md px-3 py-0 text-sm ${tab === value ? 'bg-white font-semibold text-stone-900 shadow-sm' : 'text-stone-600'}">${value === 'scripts' ? 'Scripts' : 'History'}</button>`).join('')}</div></div>`;
  }
  function messages() {
    const unavailable = catalog?.available === false ? catalog.reason || 'PowerShell is unavailable on Lenovo.' : '';
    return `${!connected && catalog ? '<p class="border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Offline. Saved information is still shown; connect to Lenovo to run scripts.</p>' : ''}${unavailable ? `<p class="border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">${esc(unavailable)}</p>` : ''}<div data-sc-feedback role="status" aria-live="polite">${error ? `<p class="border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">${esc(error)}</p>` : note ? `<p class="px-3 py-2 text-sm text-emerald-800">${esc(note)}</p>` : ''}</div>${pendingStart ? `<section aria-label="Unconfirmed run" class="border-b border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900"><p>The run request is unconfirmed. Check its status before starting another run.</p><div class="mt-2 flex flex-wrap gap-2"><button data-sc-check class="${button}" ${busy || !canRead() ? 'disabled' : ''}>Check status</button><button data-sc-retry class="${button}" ${busy || !canRead() ? 'disabled' : ''}>Retry same request</button></div></section>` : ''}`;
  }
  function scriptsList() {
    const scripts = (catalog?.scripts || []).filter(validScript);
    return `<div class="flex items-center justify-between gap-3 px-3 py-3"><h2 class="text-sm font-semibold">PowerShell <span class="font-normal text-stone-500">· Lenovo</span></h2><button data-sc-new class="${button}" ${busy || pendingStart ? 'disabled' : ''}>＋ New script</button></div>${!catalog ? `<p class="px-3 py-3 text-sm text-stone-500">${denied ? 'Access unavailable.' : connected ? 'No script catalog available.' : 'Connecting to Lenovo…'}</p>` : scripts.length ? `<ul class="divide-y divide-stone-100 border-y border-stone-200 bg-white">${scripts.map(item => `<li><button data-sc-script="${esc(item.id)}" class="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left"><span class="font-mono text-sm text-sky-700" aria-hidden="true">&gt;_</span><span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium">${esc(item.name)}</span><span class="block truncate text-xs text-stone-500">${esc(workingLabel(item))} · ${esc(stamp(item.updatedAt))}</span></span>${item.lastRun && validRun(item.lastRun) ? `<span class="shrink-0 text-xs ${tone(item.lastRun.status)}">${esc(label(item.lastRun.status))}</span>` : ''}<span aria-hidden="true" class="text-stone-400">›</span></button></li>`).join('')}</ul>` : '<p class="px-3 py-3 text-sm text-stone-500">No saved scripts. Create a script or use “Review and run” on a .ps1 file.</p>'}<p class="px-3 py-3 text-xs text-stone-500">Runs on Lenovo as your Windows account. Scripts and output stay on Lenovo.</p>`;
  }
  function workingLabel(item) {
    const rootLabel = (catalog?.workingRoots || rootsDefault).find(value => value.key === item.workingRoot)?.label || item.workingRoot;
    return rootLabel + (item.workingPath ? ' / ' + item.workingPath : '');
  }
  function historyList() {
    const runs = (historyData?.runs || []).filter(validRun);
    return `<div class="flex items-center justify-between gap-3 px-3 py-3"><h2 class="text-sm font-semibold">Run history <span class="font-normal tabular-nums text-stone-500">${runs.length || ''}</span></h2><button data-sc-refresh class="cursor-pointer text-sm text-emerald-800" ${busy ? 'disabled' : ''}>Refresh</button></div>${runs.length ? `<ul class="divide-y divide-stone-100 border-y border-stone-200 bg-white">${runs.map(item => `<li><button data-sc-run="${esc(item.id)}" class="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left"><span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium">${esc(item.scriptName)}</span><span class="block text-xs text-stone-500">${esc(stamp(item.createdAt))}${item.startedAt ? ' · ' + esc(elapsed(item)) : ''}</span></span><span class="shrink-0 text-sm ${tone(item.status)}">${esc(label(item.status))}</span><span aria-hidden="true" class="text-stone-400">›</span></button></li>`).join('')}</ul>` : `<p class="px-3 py-3 text-sm text-stone-500">${historyData ? 'No runs yet.' : 'Reading run history…'}</p>`}`;
  }
  function editor() {
    const roots = catalog?.workingRoots || rootsDefault;
    return `<div class="px-3 py-3"><div class="mb-3 flex items-center justify-between gap-2"><button data-sc-back class="cursor-pointer text-sm text-emerald-800">‹ Scripts</button><span data-sc-draft-status class="text-xs text-stone-500">${draft.id ? dirty() ? 'Unsaved changes' : 'Saved on Lenovo' : 'New script'}</span></div><form data-sc-editor><label class="block text-xs text-stone-500">Name<input data-sc-field="name" value="${esc(draft.name)}" maxlength="128" autocomplete="off" class="${input} mt-1" placeholder="Script name"></label><label class="mt-3 block text-xs text-stone-500">PowerShell<textarea data-sc-field="script" data-no-swipe spellcheck="false" autocomplete="off" autocapitalize="off" rows="10" class="${input} mt-1 min-h-48 resize-y font-mono leading-5" placeholder="Get-Date">${esc(draft.script)}</textarea></label><div class="mt-3 grid grid-cols-[minmax(0,1fr)_6rem] gap-3"><label class="min-w-0 text-xs text-stone-500">Working folder<select data-sc-field="workingRoot" class="${input} mt-1">${roots.map(value => `<option value="${esc(value.key)}" ${draft.workingRoot === value.key ? 'selected' : ''}>${esc(value.label)}</option>`).join('')}</select></label><label class="text-xs text-stone-500">Timeout · sec<input data-sc-field="timeoutSeconds" type="number" min="1" max="3600" step="1" inputmode="numeric" value="${esc(draft.timeoutSeconds)}" class="${input} mt-1"></label></div><label class="mt-2 block text-xs text-stone-500">Folder within <span data-sc-root-label>${esc(roots.find(value => value.key === draft.workingRoot)?.label || draft.workingRoot)}</span><input data-sc-field="workingPath" value="${esc(draft.workingPath)}" autocomplete="off" autocapitalize="off" class="${input} mt-1" placeholder="Root folder"></label><p class="mt-3 text-xs text-stone-500">Runs on Lenovo as your Windows account. Review the script before running.</p><div class="mt-3 flex gap-2"><button type="button" data-sc-save class="${button}" ${busy || !canRead() || pendingStart ? 'disabled' : ''}>Save</button><button type="button" data-sc-start class="${primaryButton} flex-1" ${canRun() ? '' : 'disabled'}>${busy ? 'Working…' : dirty() || !draft.id ? 'Save and run' : 'Run'}</button></div></form></div>`;
  }
  function runDetail() {
    if (!run) return '<p class="px-3 py-3 text-sm text-stone-500">Reading run…</p>';
    return `<div class="px-3 py-3"><div class="mb-3 flex items-center justify-between gap-2"><button data-sc-back class="cursor-pointer text-sm text-emerald-800">‹ History</button><button data-sc-copy class="cursor-pointer text-sm text-emerald-800">Copy output</button></div><div class="flex items-start justify-between gap-3"><h2 class="min-w-0 break-words text-base font-semibold">${esc(run.scriptName)}</h2><span class="shrink-0 text-sm font-medium ${tone(run.status)}">${esc(label(run.status))}</span></div><p class="mt-1 text-xs text-stone-500">${esc(stamp(run.createdAt))} · ${esc(elapsed(run))}${Number.isInteger(run.exitCode) ? ' · Exit ' + esc(run.exitCode) : ''}</p><p class="mt-1 break-words text-xs text-stone-500">${esc(workingLabel(run))} · Timeout ${esc(seconds(run.timeoutSeconds))}</p>${run.message ? `<p class="mt-2 text-sm ${tone(run.status)}">${esc(run.message)}</p>` : ''}<div class="mt-3 flex gap-2">${live(run) ? `<button data-sc-cancel class="${button} text-amber-800" ${busy || !canRead() ? 'disabled' : ''}>${run.status === 'queued' ? 'Cancel queued run' : 'Stop run'}</button>` : `<button data-sc-rerun class="${button}" ${canRun() && uuid(run.scriptId) ? '' : 'disabled'}>Open script</button>`}<button data-sc-refresh class="${button}" ${busy ? 'disabled' : ''}>Refresh</button></div>${output('Output',run.stdout,run.stdoutTruncated)}${output('Errors',run.stderr,run.stderrTruncated)}${!run.stdout && !run.stderr ? `<p class="mt-4 text-sm text-stone-500">${live(run) ? 'Waiting for output…' : 'No output recorded.'}</p>` : ''}</div>`;
  }
  function output(name, text, truncated) {
    if (!text && !truncated) return '';
    return `<section aria-label="${name}" class="mt-4 border-t border-stone-200 pt-2"><h3 class="text-xs font-medium ${name === 'Errors' ? 'text-amber-800' : 'text-stone-500'}">${name}${truncated ? ' · recording limit reached' : ''}</h3><pre data-no-swipe class="mt-2 whitespace-pre-wrap break-all font-mono text-sm leading-5 ${name === 'Errors' ? 'text-amber-900' : 'text-stone-800'}">${esc(text)}</pre></section>`;
  }
  function render() {
    if (!active) return;
    root ||= document.getElementById('scripts-view');
    if (!root) return;
    const top = viewport();
    root.innerHTML = header() + messages() + (screen === 'editor' && draft ? editor() : screen === 'run' ? runDetail() : tab === 'history' ? historyList() : scriptsList());
    for (const field of root.querySelectorAll('[data-sc-field]')) field.disabled = busy || !!pendingStart;
    for (const control of root.querySelectorAll('[data-sc-tab],[data-sc-back]')) control.disabled = busy;
    root.setAttribute('aria-busy',String(busy));
    restore(top); connection();
  }
  function updateDraftControls() {
    const status = root?.querySelector('[data-sc-draft-status]'), start = root?.querySelector('[data-sc-start]');
    if (status) status.textContent = draft.id ? dirty() ? 'Unsaved changes' : 'Saved on Lenovo' : 'New script';
    if (start) start.textContent = dirty() || !draft.id ? 'Save and run' : 'Run';
    const rootLabel = root?.querySelector('[data-sc-root-label]');
    if (rootLabel) rootLabel.textContent = (catalog?.workingRoots || rootsDefault).find(value => value.key === draft.workingRoot)?.label || draft.workingRoot;
  }
  async function loadCatalog() {
    const value = await api('/api/v1/scripts');
    if (value?.schemaVersion !== 1 || !Array.isArray(value.scripts) || !Array.isArray(value.workingRoots)) throw Error('Unsupported script catalog.');
    catalog = value; lastCatalogAt = Date.now();
  }
  async function loadHistory() {
    const value = await api('/api/v1/script-runs');
    if (value?.schemaVersion !== 1 || !Array.isArray(value.runs)) throw Error('Unsupported run history.');
    historyData = value;
  }
  async function readRun(id) {
    const value = await api('/api/v1/script-runs/' + encodeURIComponent(id));
    if (!validRun(value)) throw Error('Unsupported run record.');
    return value;
  }
  async function poll() {
    clearTimeout(timer);
    if (!active || document.hidden || polling || busy) return;
    polling = true;
    const beforeScreen = screen, version = requestVersion;
    try {
      if (!catalog || Date.now() - lastCatalogAt > 15000 || !connected) await loadCatalog();
      if (!historyData || tab === 'history' || screen === 'run' || catalog?.scripts?.some(item => live(item.lastRun))) await loadHistory();
      if (screen === 'run' && run?.id) {
        const value = await readRun(run.id);
        if (version === requestVersion && screen === 'run' && run.id === value.id) {
          const signature = JSON.stringify(value);
          if (signature !== lastRunSignature || live(value)) { run = value; lastRunSignature = signature; render(); }
        }
      } else if (screen === 'list' && beforeScreen === 'list' && version === requestVersion) render();
      if (error === 'Cannot reach Lenovo. Current information is retained.') { error = ''; if (screen !== 'editor') render(); }
      updateOnlineControls(); connection();
    } catch (failure) {
      if (version === requestVersion) {
        if (screen !== 'editor') { error = failure.status === 403 ? failure.message : 'Cannot reach Lenovo. Current information is retained.'; render(); }
        else { updateOnlineControls(); connection(); }
      }
    } finally {
      polling = false;
      if (active && !document.hidden) timer = setTimeout(poll, screen === 'run' && live(run) ? 2000 : 10000);
    }
  }
  function updateOnlineControls() {
    for (const node of root?.querySelectorAll('[data-sc-start],[data-sc-rerun]') || []) node.disabled = !canRun();
    for (const node of root?.querySelectorAll('[data-sc-save],[data-sc-cancel],[data-sc-check],[data-sc-retry]') || []) node.disabled = busy || !canRead() || node.hasAttribute('data-sc-save') && !!pendingStart;
  }
  function newScript() {
    ++requestVersion; screen = 'editor'; tab = 'scripts'; selected = ''; draft = blank(); original = JSON.stringify(config(draft)); note = ''; error = '';
    render(); stampRoute(); resetScroll();
  }
  async function openScript(id) {
    if (!uuid(id) || busy) return;
    const version = ++requestVersion; error = ''; note = '';
    try {
      const value = await api('/api/v1/scripts/' + encodeURIComponent(id));
      if (!validScript(value) || typeof value.script !== 'string') throw Error('Unsupported saved script.');
      if (version !== requestVersion) return;
      draft = value; original = JSON.stringify(config(draft)); screen = 'editor'; tab = 'scripts'; selected = id;
      render(); stampRoute(); resetScroll();
    } catch (failure) { if (version === requestVersion) { error = failure.message; render(); } }
  }
  async function openRun(id) {
    if (!uuid(id) || busy) return;
    const version = ++requestVersion; error = ''; note = '';
    try {
      const value = await readRun(id);
      if (version !== requestVersion) return;
      run = value; screen = 'run'; tab = 'history'; selected = id; lastRunSignature = JSON.stringify(value);
      render(); stampRoute(); resetScroll(); poll();
    } catch (failure) { if (version === requestVersion) { error = failure.message; render(); } }
  }
  function validateDraft() {
    if (!draft.name.trim()) throw Error('Give the script a name.');
    if (!draft.script.trim()) throw Error('Enter a PowerShell script.');
    if (new TextEncoder().encode(draft.script).length > (catalog?.maxScriptBytes || 65536)) throw Error('The script exceeds the 64 KB limit.');
    if (!Number.isInteger(Number(draft.timeoutSeconds)) || draft.timeoutSeconds < 1 || draft.timeoutSeconds > 3600) throw Error('Set a timeout from 1 to 3600 seconds.');
  }
  async function saveDraft() {
    validateDraft();
    const sourceRoute = location.hash;
    const body = {...config(draft),name:draft.name.trim()};
    if (draft.id) { body.id = draft.id; body.expectedRevision = draft.revision; }
    const value = await post('/api/v1/scripts',body);
    if (!validScript(value?.script) || typeof value.script.script !== 'string') throw Error('The save response could not be verified. Reopen the script before running.');
    draft = value.script; original = JSON.stringify(config(draft)); selected = draft.id;
    if (location.hash === sourceRoute) stampRoute();
    return draft;
  }
  async function save() {
    if (busy || !canRead() || pendingStart || !draft) return;
    busy = true; error = ''; note = ''; render();
    try { await saveDraft(); note = 'Saved on Lenovo.'; lastCatalogAt = 0; }
    catch (failure) { error = failure.message; }
    finally { busy = false; render(); applyRoute(); poll(); }
  }
  function presentStartedRun(value, sourceRoute) {
    const origins = [sourceRoute,'#' + new URLSearchParams({view:'scripts',script:value.scriptId})];
    run = value; selected = value.id; error = ''; note = '';
    if (!active) deferredRun = {value,origins};
    else if (origins.includes(location.hash)) { screen = 'run'; tab = 'history'; stampRoute(); resetScroll(); }
  }
  async function recoverStart() {
    if (!pendingStart) return false;
    try {
      const value = await readRun(pendingStart.requestId);
      if (value.scriptId !== pendingStart.scriptId || value.revision !== pendingStart.revision) throw Object.assign(new Error('The run record does not match this request.'),{status:409});
      const sourceRoute = pendingStart.sourceRoute;
      pendingStart = null; presentStartedRun(value,sourceRoute);
      return true;
    } catch (failure) {
      if (failure.status === 409) error = failure.message;
      return false;
    }
  }
  async function submitStart() {
    const attempt = pendingStart;
    if (!attempt) return;
    try {
      const value = await post('/api/v1/scripts/' + encodeURIComponent(attempt.scriptId) + '/runs',{requestId:attempt.requestId,revision:attempt.revision});
      if (!validRun(value?.run) || value.run.id !== attempt.requestId) throw Error('The run response could not be verified.');
      pendingStart = null; presentStartedRun(value.run,attempt.sourceRoute);
    } catch (failure) {
      if (failure.status && failure.status >= 400 && failure.status < 500) { pendingStart = null; error = failure.message; }
      else if (!await recoverStart()) error = 'The run request is unconfirmed. Checking or retrying the same request will not create another run.';
    }
  }
  async function start() {
    if (!canRun() || !draft) return;
    const sourceRoute = location.hash;
    busy = true; error = ''; note = ''; render();
    try {
      validateDraft();
      if (dirty() || !draft.id) await saveDraft();
      pendingStart = {scriptId:draft.id,revision:draft.revision,requestId:crypto.randomUUID(),sourceRoute};
      await submitStart(); lastCatalogAt = 0;
    } catch (failure) { error = failure.message; }
    finally { busy = false; render(); applyRoute(); poll(); }
  }
  async function checkStart(retry) {
    if (!pendingStart || busy || !canRead()) return;
    busy = true; error = ''; render();
    try {
      if (!await recoverStart() && retry) await submitStart();
      else if (pendingStart) error = 'No matching run is visible yet. Retry the same request when connected.';
    } finally { busy = false; render(); applyRoute(); poll(); }
  }
  async function cancel() {
    if (!live(run) || busy || !canRead()) return;
    busy = true; error = ''; render();
    try {
      const value = await post('/api/v1/script-runs/' + encodeURIComponent(run.id) + '/cancel');
      if (!validRun(value?.run)) throw Error('The cancellation response could not be verified. Refresh the run status.');
      run = value.run;
    } catch (failure) { error = failure.status ? failure.message : 'The stop request is unconfirmed. Refresh to check the run.'; }
    finally { busy = false; render(); poll(); }
  }
  async function copyOutput() {
    if (!run) return;
    try { await navigator.clipboard.writeText([run.stdout,run.stderr ? 'Errors:\n' + run.stderr : ''].filter(Boolean).join('\n\n')); note = 'Output copied.'; error = ''; }
    catch { error = 'Copy unavailable. Select the output text to copy it.'; }
    render();
  }
  async function applyRoute() {
    if (busy) return;
    const params = new URLSearchParams(location.hash.slice(1));
    if (params.get('view') !== 'scripts') return;
    if (uuid(params.get('run'))) { if (screen !== 'run' || run?.id !== params.get('run')) await openRun(params.get('run')); }
    else if (uuid(params.get('script'))) { if (screen !== 'editor' || draft?.id !== params.get('script')) await openScript(params.get('script')); }
    else if (params.get('new') === '1') { if (screen !== 'editor' || draft?.id) newScript(); }
    else if (params.has('tab')) { screen = 'list'; tab = params.get('tab') === 'history' ? 'history' : 'scripts'; render(); }
  }
  async function openFromFile(fileRoot, path, name) {
    if (!['gh','downloads','outputs'].includes(fileRoot) || typeof path !== 'string' || !/\.ps1$/i.test(path)) return;
    window.NowViews?.setView('scripts');
    if (busy || pendingStart) { error = 'Finish checking the current run request before opening a script.'; render(); return; }
    const version = ++requestVersion; error = ''; note = 'Reading script…'; render();
    try {
      const controller = new AbortController(), timeout = setTimeout(() => controller.abort(),8000);
      let response, text;
      try {
        response = await fetch('/api/v1/files/content?' + new URLSearchParams({root:fileRoot,path}),{cache:'no-store',signal:controller.signal});
        if (!response.ok) throw Error('The script file could not be read.');
        if (Number(response.headers.get('Content-Length')) > 65536) throw Error('The script exceeds the 64 KB limit.');
        // Bound the import while reading, even if the response has no length header.
        const reader = response.body?.getReader();
        if (reader) {
          const chunks = []; let bytes = 0;
          try {
            for (;;) { const chunk = await reader.read(); if (chunk.done) break; bytes += chunk.value.byteLength; if (bytes > 65536) { await reader.cancel(); throw Error('The script exceeds the 64 KB limit.'); } chunks.push(chunk.value); }
            const body = new Uint8Array(bytes); let offset = 0;
            for (const chunk of chunks) { body.set(chunk,offset); offset += chunk.byteLength; }
            const encoding = body[0] === 255 && body[1] === 254 ? 'utf-16le' : body[0] === 254 && body[1] === 255 ? 'utf-16be' : 'utf-8';
            try { text = new TextDecoder(encoding,{fatal:true}).decode(body); }
            catch { throw Error('Save the script as UTF-8 or UTF-16 with a byte-order mark before importing.'); }
            if (new TextEncoder().encode(text).length > 65536) throw Error('The script exceeds the 64 KB limit.');
          }
          finally { reader.releaseLock(); }
        } else { text = await response.text(); if (new TextEncoder().encode(text).length > 65536) throw Error('The script exceeds the 64 KB limit.'); }
      } finally { clearTimeout(timeout); }
      if (version !== requestVersion) return;
      screen = 'editor'; tab = 'scripts'; draft = {...blank(),name:(name || path.split('/').at(-1)).replace(/\.ps1$/i,''),script:text.replace(/^\uFEFF/,''),workingRoot:fileRoot,workingPath:path.includes('/') ? path.slice(0,path.lastIndexOf('/')) : ''};
      original = ''; note = 'Review the imported script, then save or run it.'; error = ''; render(); stampRoute(); resetScroll();
    } catch (failure) { if (version === requestVersion) { note = ''; error = failure.message; render(); } }
  }
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-sc-tab],[data-sc-new],[data-sc-script],[data-sc-run],[data-sc-back],[data-sc-save],[data-sc-start],[data-sc-cancel],[data-sc-refresh],[data-sc-rerun],[data-sc-copy],[data-sc-check],[data-sc-retry]');
    if (!target || !root?.contains(target) || target.disabled) return;
    event.preventDefault();
    if (target.hasAttribute('data-sc-tab')) { if (busy) return; ++requestVersion; tab = target.dataset.scTab; screen = 'list'; error = ''; note = ''; render(); stampRoute(); resetScroll(); poll(); }
    else if (target.hasAttribute('data-sc-new')) newScript();
    else if (target.dataset.scScript) openScript(target.dataset.scScript);
    else if (target.dataset.scRun) openRun(target.dataset.scRun);
    else if (target.hasAttribute('data-sc-back')) { ++requestVersion; tab = screen === 'run' ? 'history' : 'scripts'; screen = 'list'; error = ''; note = ''; render(); stampRoute(); resetScroll(); poll(); }
    else if (target.hasAttribute('data-sc-save')) save();
    else if (target.hasAttribute('data-sc-start')) start();
    else if (target.hasAttribute('data-sc-cancel')) cancel();
    else if (target.hasAttribute('data-sc-refresh')) { lastCatalogAt = 0; error = ''; poll(); }
    else if (target.hasAttribute('data-sc-rerun')) openScript(run.scriptId);
    else if (target.hasAttribute('data-sc-copy')) copyOutput();
    else if (target.hasAttribute('data-sc-check')) checkStart(false);
    else if (target.hasAttribute('data-sc-retry')) checkStart(true);
  });
  document.addEventListener('submit', event => { if (event.target.matches('[data-sc-editor]')) event.preventDefault(); });
  document.addEventListener('keydown', event => {
    const target = event.target.closest('[data-sc-tab]');
    if (!target || !root?.contains(target) || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    const tabs = [...root.querySelectorAll('[data-sc-tab]')], at = tabs.indexOf(target);
    tabs[event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (at + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]?.focus({preventScroll:true});
    event.preventDefault();
  });
  document.addEventListener('input', event => {
    const target = event.target;
    if (!draft || !root?.contains(target) || !target.dataset.scField) return;
    draft[target.dataset.scField] = target.dataset.scField === 'timeoutSeconds' ? Number(target.value) : target.value;
    updateDraftControls();
  });
  document.addEventListener('change', event => {
    if (event.target.dataset.scField === 'workingRoot') { draft.workingRoot = event.target.value; updateDraftControls(); }
  });
  document.addEventListener('visibilitychange', () => { clearTimeout(timer); if (!document.hidden && active) poll(); });
  window.addEventListener('online', () => { if (active) poll(); });
  window.addEventListener('offline', () => { connected = false; updateOnlineControls(); connection(); });
  window.addEventListener('hashchange', () => { if (active) applyRoute(); });
  window.addEventListener('popstate', () => { if (active) applyRoute(); });
  window.NowScripts = {
    connection, openFromFile, refresh:() => { lastCatalogAt = 0; return poll(); },
    setActive:value => {
      active = value; clearTimeout(timer);
      if (active) {
        if (deferredRun) {
          if (deferredRun.origins.includes(location.hash)) { run = deferredRun.value; screen = 'run'; tab = 'history'; stampRoute(); }
          deferredRun = null;
        }
        render(); applyRoute(); poll();
      }
    },
    state:() => ({active,connected,busy,tab,screen,pendingRequestId:pendingStart?.requestId,runId:run?.id})
  };
})();
