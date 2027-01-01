// curatorial-matter.js: cross-surface curatorial review bundle view
// (Alpine.data 'curatorialMatter'), mounted by pages/matter.html when the
// requested id is a matter/2 record.
//
// Displays the sitting's title, rationale, curator, status, kind counts, and
// live cross-proposition file overlaps. Renders an ordered item list beside a
// detail pane that mounts the existing propositionBrief component for
// proposition items (full diff + Approve control) and live summary cards with
// direct form-page links for inquiries, user calls, and pull requests.
//
// Options:
//   id      the curatorial matter's id (required)
//   onMeta  (matter) called once the matter is read, for the host's title
//   onClose () optional close callback returning to the parent view
(() => {
  const STORE = 'mehrlander/web-tools-private';
  const WHERE = 'alpineComponents/curatorial-matter.js';
  const token = () => window.GH?.token?.() || window.TOKEN || '';
  const esc = (s) => (window.esc ? window.esc(String(s ?? '')) : String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  const need = async () => {
    if (window.__depsReady) await window.__depsReady;
    const loads = [
      ['CuratorialMatters', 'kits/curatorial-matters.js'],
      ['Matters', 'kits/matters.js'],
      ['DocReleases', 'kits/doc-releases.js'],
      ['WordCounts', 'kits/word-counts.js'],
      ['RepoAddress', 'kits/repo-address.js'],
    ];
    for (const [name, path] of loads) {
      if (!window[name] && window.gh?.load) await window.gh.load(path);
    }
  };

  const STATUS_BADGE = {
    open: 'badge-info badge-soft text-base-content',
    closed: 'badge-ghost',
    released: 'badge-success badge-soft text-base-content',
    dropped: 'badge-ghost',
    merged: 'badge-secondary badge-soft text-base-content',
    draft: 'badge-ghost',
    answered: 'badge-success badge-soft text-base-content',
  };

  const itemKey = (item) => `${item.kind}:${item.ref}`;

  const register = () => Alpine.data('curatorialMatter', (opts = {}) => ({
    description: 'Curatorial matter view: a matter/2 bundle of propositions, user calls, inquiries, and pull requests in one review sitting with live cross-proposition file-overlap detection.',
    opts,
    id: String(opts.id || '').replace(/\.json$/, ''),
    loading: false,
    err: '',
    m: null,
    rows: [],
    overlaps: [],
    selKey: '',
    _mountedKey: '',

    get active() {
      return this.rows.find((r) => r.key === this.selKey) || this.rows[0] || null;
    },
    get kindCounts() {
      const counts = new Map();
      for (const r of this.rows) counts.set(r.kind, (counts.get(r.kind) || 0) + 1);
      const K = window.CuratorialMatters?.KINDS || {};
      return [...counts.entries()].map(([kind, n]) => ({
        kind,
        n,
        icon: K[kind]?.icon || 'ph-file',
        label: n === 1 ? (K[kind]?.label || kind) : (K[kind]?.plural || kind),
      }));
    },
    get fileHref() {
      return window.RepoAddress?.github?.blob?.(STORE, 'main', `matters/${this.id}.json`) || '';
    },
    shortDate(s) {
      return String(s || '').slice(0, 10);
    },
    statusClass(st) {
      return STATUS_BADGE[String(st || '').toLowerCase()] || 'badge-ghost';
    },
    overlapFor(ref) {
      return this.overlaps.filter((o) => o.propositions.includes(String(ref)));
    },
    select(key) {
      if (this.selKey === key) return;
      this.selKey = key;
      this.$nextTick(() => this.mountDetail());
    },

    template: `
<div class="flex h-full min-h-0 grow flex-col bg-base-100 text-base-content" data-part="curatorial-matter-view">
  <div x-show="!!opts.onClose &amp;&amp; !m" class="flex justify-end px-4 pt-3 text-base-content/60">
    <button type="button" @click="opts.onClose()"
            class="relative cursor-pointer hover:text-primary before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
            aria-label="Close curatorial matter" data-title-tip="Close curatorial matter" data-part="close">
      <i class="ph ph-x text-lg" aria-hidden="true"></i>
    </button>
  </div>
  <div x-show="err" role="alert" data-shown="failed" class="m-4 alert alert-warning" x-text="err"></div>
  <div x-show="loading &amp;&amp; !m" role="status" aria-live="polite" class="m-4 text-base-content/60">Reading curatorial matter…</div>

  <template x-if="m">
    <div class="flex min-h-0 grow flex-col" data-part="curatorial-matter-page">
      <header class="shrink-0 border-b border-base-300 px-4 py-2.5 lg:px-6" data-part="curatorial-header">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-base-content/60">
          <i class="ph ph-stack text-base text-base-content/70" aria-hidden="true"></i>
          <span class="font-semibold text-base-content/80">Matter</span>
          <span class="badge badge-sm border shrink-0" :class="statusClass(m.status)" x-text="m.status" data-part="status"></span>
          <template x-for="kc in kindCounts" :key="kc.kind">
            <span class="inline-flex items-center gap-1 rounded-field border border-base-300 bg-base-200/60 px-2 py-0.5 text-xs tabular-nums text-base-content/80"
                  :data-title-tip="kc.n + ' ' + kc.label">
              <i class="ph text-sm" :class="kc.icon" aria-hidden="true"></i><span x-text="kc.n"></span>
            </span>
          </template>
          <span x-show="overlaps.length" class="badge badge-sm badge-warning gap-1 shrink-0" data-part="overlap-badge"
                :data-title-tip="overlaps.length + ' shared file(s) across bundled propositions'">
            <i class="ph ph-warning text-sm" aria-hidden="true"></i>
            <span class="tabular-nums" x-text="overlaps.length + ' overlap' + (overlaps.length === 1 ? '' : 's')"></span>
          </span>
          <span class="grow"></span>
          <span class="shrink-0 text-xs" x-text="m.curator" data-part="curator"></span>
          <span class="shrink-0 text-xs tabular-nums" :data-title-tip="'Updated ' + shortDate(m.updated)" x-text="shortDate(m.updated)"></span>
          <a x-show="fileHref" :href="fileHref" target="_blank" rel="noopener" class="cursor-pointer hover:text-primary"
             aria-label="Open matter JSON on GitHub" data-title-tip="Open matter JSON on GitHub">
            <i class="ph ph-github-logo text-lg" aria-hidden="true"></i>
          </a>
          <button x-show="!!opts.onClose" type="button" @click="opts.onClose()"
                  class="relative cursor-pointer hover:text-primary before:absolute before:left-1/2 before:top-1/2 before:size-11 before:-translate-x-1/2 before:-translate-y-1/2 before:content-['']"
                  aria-label="Close curatorial matter" data-title-tip="Close, return to Propositions" data-part="close">
            <i class="ph ph-x text-lg" aria-hidden="true"></i>
          </button>
        </div>
        <h1 class="mt-1 text-xl font-semibold leading-tight lg:text-2xl" x-text="m.title"></h1>
        <p class="mt-0.5 text-base leading-6 text-base-content/75" x-text="m.why" data-part="why"></p>
        <p x-show="m.note" class="mt-1 text-sm text-base-content/60" x-text="m.note" data-part="note"></p>
        <template x-if="overlaps.length">
          <div class="mt-2 flex flex-wrap items-center gap-2 rounded-field border border-warning/40 bg-warning/10 px-3 py-1.5 text-xs" data-part="overlap-bar">
            <span class="font-semibold text-warning-content">Shared files:</span>
            <template x-for="o in overlaps" :key="o.file">
              <span class="inline-flex items-center gap-1 rounded bg-base-100 px-2 py-0.5 font-mono text-base-content/80 border border-warning/30">
                <span x-text="o.file"></span>
                <span class="text-warning-content font-semibold" x-text="'(' + o.propositions.map((p) => 'P' + p).join(', ') + ')'"></span>
              </span>
            </template>
          </div>
        </template>
      </header>

      <div class="flex min-h-0 grow flex-col lg:flex-row">
        <nav aria-label="Curatorial sitting items"
             class="shrink-0 max-h-[34vh] overflow-y-auto border-b border-base-300 lg:w-80 lg:max-h-none lg:border-b-0 lg:border-r">
          <ul class="divide-y divide-base-200" data-part="curatorial-items">
            <template x-for="r in rows" :key="r.key">
              <li>
                <button type="button" @click="select(r.key)"
                        :aria-current="active?.key === r.key ? 'true' : null"
                        :data-curatorial-item="r.key"
                        class="flex w-full min-w-0 cursor-pointer items-start gap-2.5 px-4 py-2.5 text-left transition-colors hover:bg-base-200/60"
                        :class="active?.key === r.key ? 'bg-primary/10 hover:bg-primary/10' : ''">
                  <i class="ph mt-0.5 shrink-0 text-lg text-base-content/60" :class="r.icon" aria-hidden="true"></i>
                  <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span class="flex items-baseline gap-1.5 min-w-0">
                      <span class="min-w-0 flex-1 truncate text-sm font-medium text-base-content" x-text="r.title"></span>
                      <span x-show="r.status" class="badge badge-xs border shrink-0" :class="statusClass(r.status)" x-text="r.status"></span>
                    </span>
                    <span class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-base-content/60">
                      <span class="font-mono" x-text="r.refLabel"></span>
                      <span x-show="r.deltaText" class="font-mono tabular-nums" :class="r.deltaTone" x-text="r.deltaText"></span>
                      <span x-show="r.kind === 'proposition' &amp;&amp; overlapFor(r.ref).length" class="text-warning-content font-medium">overlap</span>
                    </span>
                    <span x-show="r.note" class="text-xs leading-snug text-base-content/70" x-text="r.note"></span>
                  </span>
                </button>
              </li>
            </template>
          </ul>
        </nav>

        <section class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto" aria-label="Selected item detail" data-part="curatorial-detail">
          <div x-show="active?.kind === 'proposition'" data-part="proposition-slot" class="flex min-h-0 grow flex-col"></div>

          <template x-if="active &amp;&amp; active.kind !== 'proposition'">
            <div class="p-4 lg:p-6" data-part="item-summary">
              <div class="flex flex-wrap items-center gap-2 text-sm text-base-content/60">
                <i class="ph text-lg" :class="active.icon" aria-hidden="true"></i>
                <span class="font-medium text-base-content/80" x-text="active.kindLabel"></span>
                <span class="font-mono text-xs" x-text="active.refLabel"></span>
                <span x-show="active.status" class="badge badge-sm border" :class="statusClass(active.status)" x-text="active.status"></span>
              </div>
              <h2 class="mt-2 text-xl font-semibold text-base-content" x-text="active.title"></h2>
              <p x-show="active.summary" class="mt-2 text-base leading-6 text-base-content/80" x-text="active.summary"></p>
              <p x-show="active.note" class="mt-2 text-sm text-base-content/65" x-text="active.note"></p>
              <p x-show="active.meta" class="mt-2 font-mono text-xs text-base-content/60" x-text="active.meta"></p>
              <p x-show="active.error" class="mt-2 text-sm text-error" x-text="active.error"></p>
              <div class="mt-4 flex flex-wrap gap-2">
                <a x-show="active.href" :href="active.href" class="btn btn-primary btn-sm gap-1.5" data-part="item-open-link">
                  <i class="ph ph-arrow-square-out text-base" aria-hidden="true"></i>
                  <span x-text="'Open ' + active.kindLabel.toLowerCase()"></span>
                </a>
                <a x-show="active.altHref" :href="active.altHref" target="_blank" rel="noopener" class="btn btn-ghost btn-sm border border-base-300 gap-1.5">
                  <i class="ph ph-github-logo text-base" aria-hidden="true"></i>
                  <span>GitHub</span>
                </a>
              </div>
            </div>
          </template>
        </section>
      </div>
    </div>
  </template>
</div>`,

    async init() {
      window.mountTemplate(this);
      this.loading = true;
      try {
        await need();
      } catch (e) {
        this.err = 'Could not load the curatorial matter view: ' + (e?.message || e);
        this.loading = false;
        return;
      }
      if (this.id) await this.open();
    },

    async open() {
      this.err = '';
      this.loading = true;
      try {
        const m = await window.CuratorialMatters.one(this.id, { token: token() });
        if (!m) throw new Error('No curatorial matter ' + this.id + ' in ' + STORE + '.');
        this.m = m;
        opts.onMeta?.(m);
        this.rows = m.items.map((item) => this.baseRow(item));
        this.selKey = this.rows[0]?.key || '';
        this.loading = false;
        this.$nextTick(() => this.mountDetail());
        await this.hydrateItems(m.items);
      } catch (e) {
        window.__note?.(e, { where: WHERE, why: 'Curatorial matter could not be read' });
        this.err = (e?.message || String(e)) + (token() ? '' : ' Save a GitHub token: curatorial matters are in a private repository.');
        this.loading = false;
      }
    },

    baseRow(item) {
      const K = window.CuratorialMatters.KINDS;
      const meta = K[item.kind] || { label: item.kind, icon: 'ph-file' };
      return {
        key: itemKey(item),
        kind: item.kind,
        kindLabel: meta.label,
        icon: meta.icon,
        ref: item.ref,
        refLabel: item.kind === 'proposition' ? `P${item.ref}` : item.ref,
        note: item.note || '',
        title: item.kind === 'proposition' ? `Proposition ${item.ref}` : item.ref,
        status: '',
        summary: '',
        meta: '',
        deltaText: '',
        deltaTone: '',
        error: '',
        href: window.CuratorialMatters.itemHref(item),
        altHref: item.kind === 'pr' ? this.prGithubHref(item.ref) : '',
      };
    },

    prGithubHref(ref) {
      const m = String(ref || '').match(/^([\w.-]+\/[\w.-]+)#(\d+)$/);
      return m ? window.RepoAddress?.github?.pull?.(m[1], m[2]) || '' : '';
    },

    async hydrateItems(items) {
      const propRecords = [];
      const next = [...this.rows];
      const setRow = (key, patch) => {
        const idx = next.findIndex((r) => r.key === key);
        if (idx >= 0) next[idx] = { ...next[idx], ...patch };
      };
      await Promise.all(items.map(async (item) => {
        const key = itemKey(item);
        try {
          if (item.kind === 'proposition') {
            const p = await window.Matters.one(item.ref, { token: token() });
            if (!p) { setRow(key, { error: 'Proposition not found' }); return; }
            const rIds = (p.releases || []).map((x) => x.id);
            const rels = window.DocReleases?.some ? await window.DocReleases.some(rIds, { token: token() }) : [];
            const files = rels.map((r) => String(r.file || '')).filter(Boolean);
            propRecords.push({ ref: item.ref, files });
            let rem = 0, add = 0;
            for (const r of rels) {
              if (r.status !== 'held') continue;
              for (const e of window.WordCounts?.edits?.(r) || []) { rem += e.removed; add += e.added; }
            }
            const net = add - rem;
            const deltaText = rels.length ? (net > 0 ? `+${net}` : net < 0 ? `−${-net}` : '±0') + 'w' : '';
            const deltaTone = net > 0 ? 'text-success' : net < 0 ? 'text-error' : 'text-base-content/60';
            setRow(key, { title: p.title || `Proposition ${item.ref}`, status: p.status || '', summary: p.summary || p.why || '', deltaText, deltaTone });
          } else if (item.kind === 'inquiry') {
            const g = new window.GH({ token: token(), repo: STORE, ref: 'main' });
            const raw = (await window.GH.found(g.get(`inquiries/${item.ref}.json`)))?.text;
            if (!raw) { setRow(key, { error: 'Inquiry not found' }); return; }
            const rec = JSON.parse(raw);
            setRow(key, { title: rec.title || item.ref, status: rec.status || '', summary: rec.goal || '', meta: rec.questions?.length ? `${rec.questions.length} question(s)` : '' });
          } else if (item.kind === 'user-call') {
            const path = window.CuratorialMatters.callPath(item.ref);
            const g = new window.GH({ token: token(), repo: STORE, ref: 'main' });
            const raw = (await window.GH.found(g.get(path)))?.text;
            if (!raw) { setRow(key, { error: 'User call not found' }); return; }
            const rec = JSON.parse(raw);
            const status = rec.status || (rec.open === false ? 'answered' : 'open');
            setRow(key, { title: rec.name || rec.question || item.ref, status, summary: rec.question || '', meta: path });
          } else if (item.kind === 'pr') {
            const m = String(item.ref).match(/^([\w.-]+\/[\w.-]+)#(\d+)$/);
            if (!m) return;
            const g = new window.GH({ token: token(), repo: m[1], ref: 'main' });
            const pr = await g.req(`pulls/${m[2]}`);
            const status = pr.merged_at ? 'merged' : pr.state === 'closed' ? 'closed' : pr.draft ? 'draft' : 'open';
            setRow(key, { title: pr.title || item.ref, status, summary: pr.head?.ref ? `Branch: ${pr.head.ref}` : '', meta: `${m[1]}#${m[2]}` });
          }
        } catch (e) {
          setRow(key, { error: window.GH?.why ? window.GH.why(e) : String(e?.message || e) });
        }
      }));
      this.rows = next;
      this.overlaps = window.CuratorialMatters.overlaps(propRecords);
    },

    mountDetail() {
      const slot = this.$root?.querySelector?.('[data-part="proposition-slot"]');
      if (!slot) return;
      const cur = this.active;
      if (!cur || cur.kind !== 'proposition') {
        slot.replaceChildren();
        this._mountedKey = '';
        return;
      }
      if (this._mountedKey === cur.key && slot.firstElementChild) return;
      this._mountedKey = cur.key;
      const el = document.createElement('div');
      el.className = 'flex min-h-0 grow flex-col';
      window.__curatorialPropTarget = { id: cur.ref, appLink: false };
      el.setAttribute('x-data', 'propositionBrief(window.__curatorialPropTarget)');
      slot.replaceChildren(el);
      if (window.Alpine?.initTree) window.Alpine.initTree(el);
    },
  }));

  if (window.Alpine?.data) register();
  else document.addEventListener('alpine:init', register);
  window.__curatorialMatterRegistered = true;
})();
