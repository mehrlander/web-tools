// alpineComponents/app-switch.js: the app's mark at the left of its header,
// and the switcher it opens between the owner's apps.
//
// The apps are rows of docs/apps.csv (app, name, mark, address), read from
// raw.githubusercontent at the ref this library runs at, so a branch that adds
// a row previews it. Each app that hosts this component passes its own key, and
// the switcher checks that row; a tap on another row leaves for that row's
// address, its home. A third app is one more row in the CSV and one x-data in
// that app's header.
//
// Usage (a component of the hub's library, so another repo's page loads it
// with gh.load('alpineComponents/app-switch.js') before alpine-bundle.js):
//   <div x-data="appSwitch({ self: 'web-tools' })"></div>
//   <div x-data="appSwitch({ self: 'budget-drs', mark: '<data: URI>' })"></div>
//
//   self  the host app's key in docs/apps.csv
//   mark  the host's own mark, drawn before the registry arrives and kept if
//         it never does. Defaults to the row's mark once read.
//   name  the host's name, for the one row shown before the registry arrives.
//   home  what a tap on the host's own row does: a route to its home inside
//         the app (the Web Tools app passes its dashboard). Without it the
//         row only closes the menu.
//
// A mark is read as text from this repository at the same ref as the list,
// and drawn as a data: URI. An <img> pointed at the deployed site would show
// main's files only, so a mark added on a branch drew as a broken image in a
// branch preview (2026-12-12); a private repository serves no Pages at all,
// so a mark the switcher draws is a file in this repository.
//
// LEAVING A FRAME. Budget DRS runs inside the Web Tools app (?app=budget-drs)
// as a sandboxed toss subject, and that sandbox refuses a write to
// window.top.location. A function defined in an unsandboxed window may still
// navigate that window, which is how the app's own _leaveFrame leaves a toss
// (app/index.html). So leave() finds the outermost window this one can reach
// and hands the address to the first handle it offers: toss-render's
// __tossLeave, then the app shell's _go, then a plain write.

document.addEventListener('alpine:init', function () {
  const SITE = 'https://mehrlander.github.io/web-tools/';
  const REPO = 'mehrlander/web-tools';
  const PATH = 'docs/apps.csv';
  const reads = new Map();

  // The ref this library runs at: a branch preview's, else main.
  const libRef = () => {
    try { return (window.GH?.refFor?.(REPO, PATH)) || window.__wtLib || 'main'; } catch (e) { return 'main'; }
  };
  // One file of this repository as text: raw.githubusercontent first, which
  // spends no API quota, then the loader's own contents read, which follows
  // the page's selection too.
  const readText = async (path) => {
    const res = await fetch('https://raw.githubusercontent.com/' + REPO + '/' + libRef() + '/' + path).catch(() => null);
    if (res?.ok) return res.text();
    if (window.gh?.repo === REPO && window.gh.rawText) return window.gh.rawText(path);
    throw new Error(path + ': HTTP ' + (res?.status || 'unreachable'));
  };

  // One read per document, shared by every switcher on it; one that fails is
  // made again the next time a menu opens. Each row's mark is read beside it
  // and kept as `src`; a mark that cannot be read falls back to the deployed
  // site's copy.
  const load = async () => {
    if (!window.Csv) await window.gh.load('kits/csv.js');
    const rows = window.Csv.rows(await readText(PATH)).filter(r => r.app && r.address);
    await Promise.all(rows.map(async r => {
      if (!r.mark || /^(https?:|data:)/.test(r.mark)) { r.src = r.mark; return; }
      try { r.src = 'data:image/svg+xml,' + encodeURIComponent(await readText(r.mark)); }
      catch (e) { r.src = SITE + r.mark; }
    }));
    return rows;
  };
  const readApps = () => window.GH.once(reads, PATH, () => window.__job ? window.__job('The app switcher\'s list', load) : load());

  // The outermost window this document can reach. A cross-origin ancestor
  // throws on the read, and the walk stops below it.
  const outermost = () => {
    let w = window;
    try { while (w.parent && w.parent !== w) { void w.parent.location.href; w = w.parent; } } catch (e) {}
    return w;
  };

  Alpine.data('appSwitch', function (opts) {
    const cfg = opts || {};
    return {
      description: "The app's mark at the left of its header, opening a switcher between the owner's apps (docs/apps.csv)",

      // The trigger is the bare mark at the rows' size, with no tile, so the
      // mark in the bar and the marks in the menu read as one thing (the
      // owner, 2026-12-12, on a phone); a 44px height keeps the tap target.
      template: `
        <div class="relative shrink-0" @click.outside="open = false" @keydown.escape.window="open = false">
          <button type="button" @click="toggle()" @pointerenter="read()" data-app-switch
                  class="flex h-11 items-center rounded transition-opacity hover:opacity-80 active:opacity-60"
                  :aria-expanded="open ? 'true' : 'false'" aria-haspopup="menu"
                  :aria-label="(selfRow.name || 'This app') + ': switch app'" data-title-tip="Switch app">
            <img :src="selfMark" alt="" width="24" height="24" class="size-6 shrink-0">
          </button>
          <div x-show="open" x-cloak x-transition.opacity.duration.120ms role="menu" aria-label="Apps" data-app-switch-menu
               class="absolute left-0 top-full z-50 mt-1 w-60 max-w-[calc(100vw-2rem)] rounded-box border border-base-300 bg-base-100 p-1 shadow-xl">
            <template x-for="a in apps" :key="a.app">
              <button type="button" role="menuitem" @click="go(a)" :data-app="a.app"
                      class="flex w-full min-h-11 items-center gap-2.5 rounded-lg px-3 text-left text-base transition-colors hover:bg-base-200 active:bg-base-300"
                      :class="a.app === self ? 'font-semibold text-primary' : 'text-base-content/80'"
                      :aria-current="a.app === self ? 'true' : 'false'">
                <img :src="markSrc(a)" alt="" width="24" height="24" class="size-6 shrink-0">
                <span class="min-w-0 flex-1 truncate" x-text="a.name"></span>
                <i x-show="a.app === self" class="ph ph-check shrink-0 text-lg"></i>
              </button>
            </template>
            <div :class="error ? '' : 'hidden'" class="px-3 py-2 text-sm text-base-content/60" x-text="error"></div>
          </div>
        </div>`,

      self: cfg.self || '',
      open: false,
      rows: [],
      error: '',

      get selfRow() { return this.rows.find(r => r.app === this.self) || {}; },
      get selfMark() { return cfg.mark || (this.selfRow.mark ? this.markSrc(this.selfRow) : ''); },
      // Until the registry arrives the menu holds the host alone, so a tap
      // made in that moment opens something true rather than an empty box.
      get apps() {
        return this.rows.length ? this.rows
          : [{ app: this.self, name: cfg.name || 'This app', mark: '', address: '' }];
      },
      markSrc(a) {
        // The host's own row draws the mark it passed in, which is already on
        // screen before the list arrives.
        if (a.app === this.self && cfg.mark) return cfg.mark;
        return a.src || '';
      },

      toggle() { this.open = !this.open; if (this.open) this.read(); },
      // The list is read when a reader reaches for the menu, since most visits
      // open none; a host that passes no mark of its own needs it at once.
      async read() {
        if (this.rows.length) return;
        try { this.rows = await readApps(); this.error = ''; }
        catch (e) { this.error = 'The app list did not load: ' + window.GH.why(e); }
      },
      go(a) {
        this.open = false;
        if (a.app === this.self) { if (typeof cfg.home === 'function') cfg.home(); return; }
        if (!a.address) return;
        this.leave(a.address);
      },
      leave(url) {
        const w = outermost();
        if (w !== window) {
          try { if (typeof w.__tossLeave === 'function') { w.__tossLeave(url); return; } } catch (e) {}
          try { if (typeof w.__app?._go === 'function') { w.__app._go(url); return; } } catch (e) {}
          try { w.location.href = url; return; } catch (e) {}
        }
        location.href = url;
      },

      init() {
        this.$root.__appSwitch = this;
        this.$el.innerHTML = this.template;
        this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });
        if (!cfg.mark) this.read();
      },
    };
  });
});
