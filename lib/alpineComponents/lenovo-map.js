// lenovo-map.js: the Map's Lenovo tab, under Harness. The owner's Lenovo laptop
// runs the estate's unattended work, which the Background program in
// web-tools-private owns (programs/background/README.md). The tab draws the
// `gemini` diagram, the jobs the Lenovo daemon starts, with diagramMap
// (alpineComponents/diagram-map.js), and lists where the app and the estate
// keep the rest of the Lenovo's material.
document.addEventListener('alpine:init', () => {
  const registry = () => window.__app?.REGISTRY_REPO || 'mehrlander/web-tools-private';
  // An app address, kept on the page the app is open in (so a ?use= preview stays one).
  const app = (q) => { const u = new URL(location.href), keep = u.searchParams.get('use'); return u.pathname + '?' + (keep ? 'use=' + encodeURIComponent(keep) + '&' : '') + q; };
  const blob = (repo, path) => window.RepoAddress?.github.blob(repo, 'main', path) || '';
  // Where the rest of the Lenovo's material is kept. A map key opens that Map
  // tab; `view` opens another app view; `repo`+`path` opens the file.
  const PLACES = [
    { i: 'ph-git-branch', n: 'Checkouts', map: 'checkouts', gloss: 'The repository checkouts on the Lenovo, by repository.' },
    { i: 'ph-clock-clockwise', n: 'Scheduled', map: 'scheduled', gloss: 'The scheduled tasks, the daemon rows among them, with their last runs.' },
    { i: 'ph-flag-pennant', n: 'Outposts', map: 'outposts', gloss: 'Places outside git that hold estate material, and their upkeep.' },
    { i: 'ph-chats', n: 'Local sessions', view: 'view=sessions&tab=local', gloss: 'The Codex and Gemini conversations the Lenovo companion captured.' },
    { i: 'ph-laptop', n: 'Background program', program: 'background', gloss: 'The program that owns the Lenovo\'s unattended work: its plots, processes and measure.' },
    { i: 'ph-stethoscope', n: 'Daemon check', repo: 'private', path: 'programs/background/daemon_check.py', gloss: 'Whether the poller and the scheduler are running, from what the daemon writes to the background branch.' },
    { i: 'ph-paper-plane-tilt', n: 'Errands', repo: 'private', path: 'errands/README.md', gloss: 'Requests a cloud session files for the Lenovo (Gemini and Codex), and the results it returns.' },
    { i: 'ph-desktop-tower', n: 'Machines', repo: 'mehrlander/web-tools', path: 'docs/machines.md', gloss: 'Where work can run, the Lenovo among the machines.' },
  ];

  Alpine.data('lenovoMap', () => ({
    init() {
      this.$el.innerHTML = `
        <section class="min-w-0 py-1 flex flex-col gap-6" data-lenovo-map data-at="lenovo">
          <div data-at="lenovo-figure" x-data="diagramMap('gemini', { heading: true })"></div>

          <div class="flex flex-col gap-2 min-w-0" data-part="places" data-at="lenovo-places">
            <h3 class="font-semibold text-base flex items-center gap-1.5"><i class="ph ph-laptop text-lg text-primary" aria-hidden="true"></i><span>Elsewhere</span></h3>
            <ul class="grid grid-cols-1 @2xl:grid-cols-2 gap-x-6 gap-y-1 min-w-0">
              <template x-for="p in places" :key="p.n">
                <li class="min-w-0">
                  <a :href="placeHref(p)" @click="goPlace($event, p)" :target="p.path ? '_blank' : null" :rel="p.path ? 'noopener' : null" :data-lenovo-place="p.n"
                     class="flex items-start gap-2.5 rounded-box px-2 py-1.5 hover:bg-base-200 min-w-0">
                    <i class="ph text-lg text-base-content/60 shrink-0 mt-0.5" :class="p.i" aria-hidden="true"></i>
                    <span class="min-w-0">
                      <span class="block font-medium" x-text="p.n"></span>
                      <span class="block text-sm text-base-content/60" x-text="p.gloss"></span>
                    </span>
                  </a>
                </li>
              </template>
            </ul>
          </div>
        </section>`;
      this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
    },
    get places() { return PLACES; },
    placeHref(p) {
      if (p.map) return app('view=map&tab=' + p.map);
      if (p.program) return app('view=program&program=' + p.program);
      if (p.view) return app(p.view);
      return blob(p.repo === 'private' ? registry() : p.repo, p.path);
    },
    goPlace(e, p) {
      const a = window.__app;
      if (p.map && a?.goMap) { e.preventDefault(); a.goMap(p.map); }
      else if (p.program && a?.goProgram) { e.preventDefault(); a.goProgram(p.program); }
    },
  }));
});
