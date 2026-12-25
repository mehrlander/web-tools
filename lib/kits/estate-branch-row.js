// kits/estate-branch-row.js: one branch as a row (window.EstateBranchRow), with its GitHub
// menu, and the panel that shows the same row from a session's one-line branch.
//
// A part of the estate (alpineComponents/estate.js, ESTATE_PARTS, which says when it
// opens): its members become the estate's own, so `this` is the estate.
window.EstateBranchRow = {
  members({ panelTip }) {
    // The one-line branch the branch panel-tip is anchored to. A DOM element, so
    // it stays out of Alpine's reactive state, which would wrap it in a proxy.
    let branchTipEl = null;
    // Which repo the routes belong to: the app's own, and the app lives
    // here. Only branchRoutes reads it now, to refuse the question for any
    // other repo's branch rather than guess at it. The manifest and vocabulary
    // paths went with the pane; the shell holds them beside the join.
    const ROUTES_REPO = 'mehrlander/web-tools';
    return {
      // ── Routes, as far as a BRANCH row needs them ────────────────────────
      // The census of the app's own destinations moved to the Map view's Views
      // tab on 2026-09-08; what stays here is the reciprocal, the chip on a
      // branch row saying which destination that branch is working on.
      //
      // The join itself is the shell's (see loadRouteJoin there), because two
      // components read it and one read serves both. These proxy it rather than
      // hold it, so a Views tab already open has warmed the chips here and the
      // reverse, and neither pane fetches a manifest the other has.
      get routeManifest(){ return window.__app?.routeManifest || null; },
      get routeBranchFiles(){ return window.__app?.routeBranchFiles || []; },
      branchRoutes(row){
        const m = this.routeManifest, known = this.routeBranchFiles;
        if (!window.routeActivity || !m || !row) return null;
        if (row.repo !== ROUTES_REPO) return null;
        const entry = known.find(b => b.repo === row.repo && b.name === row.name);
        if (!entry) return null;
        const r = window.routeActivity.routesTouched(m, entry.files);
        if (!r.on.length && !r.near.length) return null;
        // The REF, carried onto the chip. Without it a chip said "this branch is
        // working on Stage" and then walked the page you are already on to
        // Stage, which is main: the branch dropped at the one moment it was the
        // point. A toss of the app at a commit runs the branch's own bundle,
        // so the chip now opens the view on the branch's code.
        //
        // A SHA and not the branch name, for the reason branch-brief's tipRef
        // gives: the toss hands the ref to the app as `use=`, which is
        // interpolated straight into a raw.githubusercontent path, and every
        // branch here has a slash in its name. Where the crawl
        // has no tip, `url` stays empty and the chip opens `main`, the view on
        // the default branch, rather than an address that may not resolve.
        const ref = row.sha || '';
        const aim = (rt) => ({ ...rt, url: ref ? window.routeActivity.viewUrl(rt, ref) : '',
                               main: ref ? '' : window.routeActivity.viewUrl(rt, '') });
        return { on: r.on.map(aim), near: r.near.map(aim) };
      },
      // What the row's `+N shared` chip says on hover, folded in the kit so this
      // pane and branch-brief's Look row cannot word the same fact differently.
      nearRoutesNote(row){
        return window.routeActivity?.nearNote?.(this.branchRoutes(row)?.near) || '';
      },
      branchAssistantMark(row){
        const a = this.branchAssistant(row);
        return window.assistantMark?.svg?.(a, { cls: 'w-4 h-4 shrink-0' }) || '';
      },
      // The single mark's tooltip; past one session the menu's own count
      // tooltip (kits/session-marks.js) speaks instead.
      branchAssistantTitle(row){
        const a = this.branchAssistant(row);
        const label = window.assistantMark?.label?.(a) || window.assistantMark?.LABEL?.[a] || a;
        if (this.branchSessionUrl(row)) return 'Open the ' + label + ' session that authored this branch'
          + (row?.sessionsExact ? '' : ' (approximate: read from the branch tip)');
        return label + ' branch';
      },
      // A Claude row's sessions as kits/session-marks.js draws them, the same
      // rendering the branch takeover uses: the plain mark for one session, and
      // past one the mark with its count, opening a menu of every session.
      branchSessionMarks(row){
        const urls = row?.sessions?.length ? row.sessions : [this.branchSessionUrl(row)];
        return window.sessionMarks?.html?.(urls, {
          rows: this.sessionRows_, title: this.branchAssistantTitle(row), start: true,
          btn: 'flex items-center gap-0.5 hover:opacity-75 transition-opacity cursor-pointer',
          note: row?.sessionsExact ? '' : '(approximate: read from the branch tip)' }) || '';
      },
      branchSessionUrl(row){
        const a = this.branchAssistant(row);
        // Only Claude currently has public web session URLs; ignore any ancestor session URLs on other assistants
        return a === 'claude' ? (row?.session || '') : '';
      },
      // What the state means in words, for the pill's tooltip and for anything
      // that needs to name it without re-deriving it.
      BRANCH_STATE_NOTE: {
        ready: 'Open pull request, ready for review',
        draft: 'Open pull request, still a draft',
        merged: 'Its pull request merged: the work shipped and the branch stayed',
        closed: 'Its pull request was closed without merging',
        nopr: 'No pull request has ever been opened for this branch',
        unknown: 'Older than the PR index reaches, so whether it had one is not known here',
      },
      // The tooltip, as a METHOD rather than an inline expression. It carries
      // an apostrophe and a blank line, and an x-bind is a JS expression inside
      // an HTML attribute inside a template literal: three quoting layers, and
      // the first version of this parsed as none of them. Alpine reported it,
      // the console-error gate in the suite caught the report, and the lesson
      // is the cheap one: prose belongs in a function.
      branchLineTitle(row){
        const l = this.branchLine(row);
        if (!l) return '';
        return l.pr
          ? l.text + '\n\nThe title of this branch\'s pull request.'
          : l.text + '\n\nThe subject of the branch\'s newest commit. No pull request is '
            + 'known for it, so this is the closest thing to a description the crawl holds.';
      },
      // The mark beside the #-number, or null for a ready open PR, which needs
      // none: the number IS the open PR, and the row's green rail says the
      // rest. GitHub's own vocabulary for the glyphs, so the marks read
      // without a legend.
      BRANCH_STATE_MARK: {
        merged: { icon: 'ph-git-merge', cls: 'text-secondary/70' },
        closed: { icon: 'ph-x-circle', cls: 'text-error/70' },
        draft: { icon: 'ph-git-pull-request', cls: 'text-amber-500' },   // see BRANCH_LINE_MARK
      },
      branchStateMark(row){ return this.BRANCH_STATE_MARK[this.branchState(row)] || null; },
      treeUrl(repo, name){ return window.RepoAddress.github.tree(repo, name); },
      compareUrl(repo, def, name){ return window.RepoAddress.github.compare(repo, def, name); },
      menuBranch: null,          // the row the open menu speaks for
      BRANCH_MENU_W: 224,        // wider than the repo menu: labels carry a #number
      openBranchMenu(row, ev){
        // Two panels serve this view (this one, and the shell's for the repo
        // chip beside it), so opening either puts the other away rather than
        // leaving a hover to strand one on screen.
        window.__app?.closeRepoMenu?.();
        this.closeRowCard();       // three panels now, and one at a time
        this.menuBranch = row;
        // Left-aligned: this trigger leads its row's action line, so a
        // right-aligned panel would open away from the button. anchorMenu takes
        // the element as readily as the event, which is what the hover path
        // hands it (a spent event has no currentTarget left to read).
        this.branchMenuAt = window.__app?.anchorMenu?.(
          ev, this.branchMenuItems.length, { width: this.BRANCH_MENU_W, align: 'left' }) || null;
      },
      hoverBranchMenu(row, ev){
        const shell = window.__app;
        if (!shell?.finePointer) return;
        const el = ev?.currentTarget;
        this.cancelBranchClose();
        if (this.branchMenuAt && this.menuBranch === row) return;
        // The delay applies to a swap too, so a pointer travelling to the open
        // panel does not re-aim it at every trigger it passes on the way.
        this._brOpenT = setTimeout(() => this.openBranchMenu(row, el), shell.HOVER_OPEN_MS);
      },
      hoverLeaveBranchMenu(){
        const shell = window.__app;
        if (!shell?.finePointer) return;
        this.cancelBranchClose();
        this._brCloseT = setTimeout(() => { this.branchMenuAt = null; }, shell.HOVER_CLOSE_MS);
      },
      // ── The row's repo chip ──────────────────────────────────────────────
      // The whole repo in one grouped list, filling the shell's one anchored
      // panel (the sidebar's), not a third one of this view's own: same
      // geometry, same hover, so the reader learns the control once. The
      // 'repo' kind rather than 'github' because this is the only route to the
      // repo from here. The sidebar can split the same material across two
      // buttons, since its rows open repos and its list shows the siblings; a
      // row about a BRANCH, in a view with no sidebar on screen, has neither.
      // Left-aligned, since the chip leads its row.
      repoChipMenu(repo, ev){
        window.__app?.toggleRepoMenu?.(repo, ev, 'repo', this.chipOpts(repo));
      },
      repoChipHover(repo, ev){
        this.cancelBranchClose();
        window.__app?.hoverRepoMenu?.(repo, ev, 'repo', this.chipOpts(repo));
      },
      // The one row only this view can offer: narrow the list to this repo, or
      // widen it again. It is the repo chips' action reached from the row you
      // are already reading, which is where the question is asked ("just this
      // one") and one scroll away from where the chips are.
      //
      // It names the repo AND what is being narrowed, since the menu is read
      // after the pointer has left the row it belongs to and sits above a list
      // of rows that all name repos: "Only web-tools" left it to the reader to
      // work out only-what.
      chipOpts(repo){
        const on = this.activeRepoFilter === repo;
        return { align: 'left', extra: [{
          key: 'only',
          label: on ? 'Show all repos' : 'Show ' + this.repoShort(repo) + ' branches only',
          icon: on ? 'ph-list-bullets' : 'ph-funnel',
          run: () => { this.openRepoFilter = on ? '' : repo; },
        }] };
      },
      repoChipLeave(){ window.__app?.hoverLeaveMenu?.(); },
      get branchMenuStyle(){
        return window.__app?.menuStyle?.(this.branchMenuAt) || 'left:-9999px;top:-9999px';
      },
      get branchMenuItems(){
        const r = this.menuBranch;
        if (!r) return [];
        // Whichever PR the row is about, not only an open one: a merged PR's
        // files and checks are exactly what a reader wants after asking what
        // became of a branch, and the row's number now reaches it.
        const pr = this.rowPR(r);
        return [
          { key: 'tree', label: 'Files at branch', icon: 'ph-folder-open', external: true },
          { key: 'compare', label: 'Compare to ' + r.def, icon: 'ph-git-diff', external: true },
          { key: 'commits', label: 'Commits', icon: 'ph-git-commit', external: true },
          { key: 'dropFile', label: 'Drop a file here', icon: 'ph-tray-arrow-down', external: true },
          // With a PR, the two tabs worth a direct route (the PR itself is the
          // row's #-number). Without an OPEN one, the action the row could not
          // reach: a merged branch that kept going wants a new PR as much as a
          // never-proposed one does, so this is gated on r.pr and not on pr.
          pr && { key: 'prFiles', label: 'Files changed (#' + pr.number + ')', icon: 'ph-file-magnifying-glass', external: true },
          pr && { key: 'prChecks', label: 'Checks (#' + pr.number + ')', icon: 'ph-check-circle', external: true },
          !r.pr && { key: 'newPr', label: 'New pull request', icon: 'ph-git-pull-request', external: true },
          // The one row here that does not open github.com, and the one that
          // earns the exception: a branch name is long, hyphenated, and typed
          // into git commands and #gh= addresses, with no address bar to lift
          // it from, so it is the ADDRESS of everything the other rows open.
          // Staging left this menu on 2026-08-18 because it is not that: it
          // acts on this app's own Stage. A compare link had a row too and did
          // not earn it, since Compare opens the page the URL names and the
          // browser copies it from there.
          { key: 'copyName', label: 'Copy branch name', icon: 'ph-copy' },
        ].filter(Boolean);
      },
      runBranchMenu(key){
        const r = this.menuBranch;
        this.branchMenuAt = null;
        if (!r) return;
        const cmp = this.compareUrl(r.repo, r.def, r.name);
        const go = u => window.open(u, '_blank', 'noopener');
        if (key === 'tree') return go(this.treeUrl(r.repo, r.name));
        if (key === 'compare') return go(cmp);
        if (key === 'commits') return go(this.commitsUrl(r.repo, r.name));
        if (key === 'dropFile') return go(this.dropFileUrl(r));
        if (key === 'prFiles') return go(this.prUrl(r.repo, this.rowPR(r).number) + '/files');
        if (key === 'prChecks') return go(this.prUrl(r.repo, this.rowPR(r).number) + '/checks');
        if (key === 'newPr') return go(cmp + '?expand=1');
        if (key === 'copyName') return this.copyText(r.name, 'Branch name copied');
      },
      // The two numbers the ROW shows, which are not the same as the two the
      // hover shows. `lead` rides the files glyph and `added` rides a second
      // one; removals, renames and line totals stay in the hover, since the
      // row's budget is two numbers and those are the two a reader scans for.
      // A cache that knows only a total puts it on the lead rather than
      // splitting a number it does not have: one honest number beats two where
      // one of them is a guess.
      fileParts(row){
        const f = this.fileStats(row);
        if (!f) return null;
        return f.split === false ? { lead: f.n, added: 0 }
                                 : { lead: f.changed, added: f.added };
      },
      // What the chip says on hover: the whole partition in a sentence, and
      // what a tap will do. It no longer pastes paths, because the paths are
      // now a surface rather than a tooltip, and a tooltip that lists twelve of
      // them under a clause about the OTHER class is how this got confusing.
      verdictTitle(row, part){
        const v = this.verdictOf(row);
        if (!v) return '';
        const def = row.def || 'the default branch';
        const parts = [v.nLanded + ' landed on ' + def, v.nDiffers + ' differ', v.nMissing + ' missing'];
        return 'Of ' + window.plural(v.nUnique, 'path') + ' this branch touched: '
             + parts.join(', ') + '.'
             + (v.noBase ? ' No shared ancestor, so this spans more than the branch.' : '')
             + (part === 'missing'
                 ? ' Open the ' + v.nMissing + ' files that are on neither this path nor these bytes.'
                 : '');
      },
      // ── The branch panel-tip ───────────────────────────────────────────────
      // The house panel-tip contract on a session row's one-line branch: hover
      // opens it where the pointer is fine, a click or tap pins it, and
      // PanelTip.wire closes it on Escape and a press outside. NEAR is
      // what opens from inside it (the row card, the two menus) and the lines
      // themselves, which own their toggle: none of these counts as outside.
      BRANCH_TIP_NEAR: '[data-branch-tip], [data-branch-line], [x-ref="rowCardBox"], '
                     + '[data-branch-menu], [data-at-open="repo-menu-open"]',
      async wireBranchTip(){
        const P = await panelTip();
        if (!P || !this.$refs.branchTip || this._branchTipWired) return P;
        this._branchTipWired = true;
        // Opening the branch deck from inside the panel leaves the panel behind.
        this.$watch('detail', (v) => { if (v) this.closeBranchTip(); });
        // A scroll or a resize slides the line out from under a fixed panel.
        // A scroll inside the panel, or inside a card opened from it, is reading.
        // Wired here rather than by PanelTip's guards, whose pointer guard
        // would close a pinned panel the moment the pointer left it.
        document.addEventListener('scroll', (ev) => {
          if (this.branchTip && !ev.target?.closest?.(this.BRANCH_TIP_NEAR)) this.closeBranchTip();
        }, true);
        window.addEventListener('resize', () => { if (this.branchTip) this.closeBranchTip(); });
        P.wire(this.$refs.branchTip, { onClose: () => this.closeBranchTip(),
          except: [this.BRANCH_TIP_NEAR], stale: false, label: 'branch panel' });
        return P;
      },
      // Under its anchor where it fits, else on the roomier side, and capped
      // to that room. Placed by its measured height, as the ask card is, and
      // placed again once a guide lands (fitBranchTip).
      // A TILE is RIGHT-ALIGNED where the pointer can hover: left-aligned, it
      // covered the session's next branch line, and the pointer could not
      // move down to it without leaving through the side. A GUIDE PEEK hangs
      // from its mark, near the line's start, so the pointer drops into it.
      showBranchTip(row, siblings, el, pinned, kind = 'tile'){
        const key = kind + ':' + row.repo + '/' + row.name;
        branchTipEl = el;
        this.branchTip = { key, kind, row, siblings, pinned, ...this._branchTipAt(null, kind),
                           guide: { state: 'loading', html: '' } };
        this.$nextTick(() => this.fitBranchTip());
        if (kind === 'guide') this.loadBranchGuide(key, row);
      },
      // The kit's placement (PanelTip.place), with the alignment above.
      _branchTipAt(t, kind = this.branchTip?.kind || 'tile'){
        const o = { width: this.REPLY_CARD_W, gutter: 8, edge: 10, gap: 4 };
        if (kind === 'guide') o.shift = -12; else if (window.__app?.finePointer) o.align = 'end';
        const p = window.PanelTip.place(branchTipEl, t, o);
        return { w: p.width, x: p.left, y: p.top, mh: p.maxHeight };
      },
      fitBranchTip(){
        if (!this.branchTip || !branchTipEl?.isConnected) return;
        Object.assign(this.branchTip, this._branchTipAt(this.$refs.branchTip || null));
      },
      async toggleBranchTip(row, siblings, el, kind = 'tile'){
        clearTimeout(this._branchTipT);
        if (!await this.wireBranchTip()) return;
        if (this.branchTip?.pinned && branchTipEl === el) return this.closeBranchTip();
        this.showBranchTip(row, siblings, el, true, kind);
      },
      hoverBranchTip(row, siblings, el, kind = 'tile'){
        const shell = window.__app;
        if (!shell?.finePointer || this.branchTip?.pinned) return;   // touch has a tap
        clearTimeout(this._branchTipT);
        if (this.branchTip && branchTipEl === el) return;
        this._branchTipT = setTimeout(async () => {
          const wired = await this.wireBranchTip();
          if (wired && !this.branchTip?.pinned) this.showBranchTip(row, siblings, el, false, kind);
        }, shell.HOVER_OPEN_MS);
      },
      // The pointer arriving on the line's state mark: the line's pending
      // tile waits, and the mark schedules its own guide peek instead.
      holdBranchTip(){ clearTimeout(this._branchTipT); },
      // The mark's tap. A click where the pointer hovers has already peeked,
      // so it goes on to the Guide pane; a tap where nothing hovers is the
      // peek, pinned, with Open guide inside it.
      tapBranchMark(row, siblings, el){
        if (window.__app?.finePointer) return this.openBranchGuide(row, siblings);
        return this.toggleBranchTip(row, siblings, el, 'guide');
      },
      // Off the mark: onto the rest of its line, the line's tile is next;
      // anywhere else, the ordinary leave.
      leaveBranchMark(ev, row, siblings, el){
        const line = el.closest('[data-branch-line]'), to = ev?.relatedTarget;
        if (to && line && line.contains(to) && !el.contains(to)) return this.hoverBranchTip(row, siblings, line);
        this.leaveBranchTip(ev);
      },
      // The guide, read through the branch view's own reader so the Guide
      // pane opened next finds it cached (kits/branch-brief.js, readGuide),
      // and rendered by the branch view's renderer. Only the guide section
      // of the PR body, where it is marked; the whole body where it is not.
      async loadBranchGuide(key, row){
        const set = (g) => {
          if (this.branchTip?.key !== key) return;
          this.branchTip.guide = g;
          this.$nextTick(() => this.fitBranchTip());
        };
        const pr = this.rowPR(row);
        if (!pr) return set({ state: 'none', html: '' });
        try {
          await Promise.all([window.gh?.load?.('kits/branch-brief.js'), window.gh?.load?.('kits/guide-render.js')]);
          await window.GuideRender.needMarked();
          const gh = new window.GH({ token: window.TOKEN, repo: row.repo });
          const { pulls } = await window.BranchBrief.readGuide(gh, { repo: row.repo, branch: row.name });
          const pull = (pulls || []).find(p => p.number === pr.number) || (pulls || [])[0];
          const md = this.guideSection(pull?.body);
          if (!md) return set({ state: 'none', html: '' });
          const out = window.GuideRender.render(md, { knownRefs: [row.name, row.def || 'main', 'main'],
                                                      preferRef: row.name });
          set({ state: 'ready', html: this.linksAway(out.html) });
        } catch (e) { set({ state: 'failed', html: '', err: window.GH.why(e) }); }
      },
      guideSection(body){
        const s = String(body || ''), open = '[//]: # (guide)', shut = '[//]: # (/guide)';
        const a = s.indexOf(open), b = s.indexOf(shut);
        return (a >= 0 && b > a ? s.slice(a + open.length, b) : s).trim();
      },
      // A link in the peek opens in a new tab: the guide re-aims its file
      // links at the app's renderers, and followed in place they would take
      // the reader out of this pane.
      linksAway(html){
        const t = document.createElement('template');
        t.innerHTML = html;
        t.content.querySelectorAll('a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
        return t.innerHTML;
      },
      guidePeekClass(){ return window.GuideRender?.bodyClass?.('drawer') || 'text-sm'; },
      // Leaving the line or the panel. Crossing between the two keeps it open.
      // Leaving into a card or a menu opened from the panel PINS it, so it
      // stays under what came out of it.
      leaveBranchTip(ev){
        clearTimeout(this._branchTipT);
        if (!this.branchTip || this.branchTip.pinned) return;
        const to = ev?.relatedTarget;
        if (to && (to.closest?.('[data-branch-tip]') || branchTipEl?.contains(to))) return;
        if (to?.closest?.(this.BRANCH_TIP_NEAR) && !to.closest('[data-branch-line]')) {
          this.branchTip.pinned = true;
          return;
        }
        this._branchTipT = setTimeout(() => this.closeBranchTip(), window.__app?.HOVER_CLOSE_MS || 220);
      },
      closeBranchTip(){
        clearTimeout(this._branchTipT);
        if (this.branchTip) this.branchTip = null;
        branchTipEl = null;
      },
      // The state mark's tap on a session row's branch line: the branch
      // opened on its Guide pane, the PR's guide. The same seam, and the
      // branch view falls back to Files where the PR has no guide.
      openBranchGuide(row, siblings){
        this._openFiles = { pane: 'guide' };
        this.openBranchDetail(row, siblings);
      },
      // GitHub's new-file form, opened ON this branch with the filename
      // prefilled: the drop-a-file convention. The mint (and the same-repo
      // inbox rule that keeps a cross-repo inbox spec out of the filename)
      // lives in BranchStatus.dropFileUrl, shared with the branch page.
      dropFileUrl(r){
        const cfg = window.__app?.estateConfigs?.[r.repo] || {};
        return window.BranchStatus.dropFileUrl(r.repo, r.name, cfg.inbox);
      },
    };
  },
  // The row's markup, over `row` in scope: a card of the Branches list, or the body of
  // the panel.
  body({ findingLines, lifespan }) {
    const branchLifespan = lifespan('branchStart(row)', 'row.date', 'branchSpanTitle(row)', 'row.date');
    // ── One branch, stated in full ──────────────────────────────────────────
    // The body of a branch row, shared by the two places that draw one: the
    // Branches pane, where it is the list, and the Sessions pane, where it
    // nests under the session that made it. One definition, because a second
    // copy would have drifted the moment either gained a control, and because
    // what a reader wants to know about a branch does not change with where
    // the branch is being read.
    //
    // Everything here reads `row` from the surrounding scope, so a caller
    // supplies its own wrapper and binds `row` however it likes: the Branches
    // pane through its x-for, the Sessions pane through an x-data alias on
    // each nested branch.
    //
    // `panel` is the row inside the branch panel-tip: its subject wraps whole,
    // its dates move to the control line, and the Claude session mark goes,
    // since the panel opens from the session it would name.
    const branchRowBody = (panel = false) => `
                  <div class="flex items-center gap-2 min-w-0" data-part="title">
                    <!-- The repo, as its estate icon plus its short name, and a
                         control rather than a label: it opens the same GitHub
                         menu the sidebar's Repos rows carry, for the repo this
                         branch is in. The icon is the one the repo declares for
                         its estate card, so a row is identifiable by its mark
                         before the name is read, which is the whole point of a
                         repo owning one. Left-aligned panel: this trigger leads
                         its row. -->
                    <button @click.stop="repoChipMenu(row.repo, $event)"
                            @mouseenter="repoChipHover(row.repo, $event)" @mouseleave="repoChipLeave()"
                            :aria-label="'Repo menu: ' + row.repo"
                            class="cursor-pointer flex items-center gap-1.5 shrink-0 font-mono text-base text-base-content/50 hover:text-primary transition-colors">
                      <span class="inline-flex shrink-0" x-html="repoMarkHtml(row.repo)"></span>
                      <!-- The mark alone on a phone: the name beside it is
                           what opens the branch, and needs the width. -->
                      <span class="max-sm:hidden" x-text="repoShort(row.repo)"></span></button>
                    <span class="max-sm:hidden text-base-content/30 shrink-0">/</span>
                    <!-- The branch name opens the branch HERE: the full-viewport
                         detail takeover below, swipeable through this list. -->
                    <!-- The deck swipes through the list this row was opened
                         FROM: the branch list in the Branches pane, and this
                         session's own branches in the Sessions tree, which is
                         what a reader who opened one of them means by "next".
                         The siblings binding exists only in the nested
                         wrapper, so
                         the typeof guard is what keeps one markup body honest
                         in two scopes. -->
                    <!-- On a phone, the SLUG; at sm and up, the whole name.
                         The same call deckChrome makes for the deck header one
                         level up, and for the same reason: every branch here is
                         claude/<slug>, the prefix is seven mono characters that
                         say nothing, and a row at 430px has room for one of the
                         two. Measured after the cluster to the right of this
                         landed: the name was showing four characters of slug,
                         and the prefix is what it was spending the rest on.
                         A hand-named branch has no prefix to drop and shows
                         whole; the full name is in the title either way. -->
                    <button @click="openBranchDetail(row, typeof siblings === 'undefined' ? null : siblings)"
                            class="cursor-pointer font-mono text-base font-semibold truncate hover:text-primary transition-colors text-left min-w-0"
                            :data-title-tip="'Open ' + row.name + ' here; swipe or arrow through the list'">
                      <span class="sm:hidden" x-text="branchShort(row.name)"></span>
                      <span class="hidden sm:inline" x-text="row.name"></span>
                    </button>
                    <!-- PR reference in the GitHub #-number style, plus what
                         became of it. The number alone answered only "is there
                         an open PR", so every merged branch read "no PR" while
                         its work was on main; the word beside it is the state
                         (merged / closed / draft), dropped for a ready open PR
                         since the green rail already says that and the row has
                         better uses for the width. A head with several PRs over
                         its life shows the newest and counts the rest. -->
                    <template x-if="rowPR(row)">
                      <a :href="prUrl(row.repo, rowPR(row).number)" target="_blank"
                         :data-title-tip="(rowPR(row).title || 'Pull request #' + rowPR(row).number)
                                 + ': ' + BRANCH_STATE_NOTE[branchState(row)]
                                 + (rowPR(row).count > 1
                                     ? '\\n' + rowPR(row).count + ' pull requests have been opened for this branch; this is the newest'
                                     : '')"
                         class="flex items-baseline gap-1 shrink-0 font-mono text-base hover:text-primary transition-colors">
                        <span class="font-bold text-base-content/90"
                              x-text="'#' + rowPR(row).number"></span>
                        <span x-show="rowPR(row).count > 1" class="text-xs text-base-content/40"
                              x-text="'+' + (rowPR(row).count - 1)"></span>
                        <!-- The state as a mark, and the word only where there
                             is room for it. The mark is what a phone gets: the
                             row's whole left half is a branch name that already
                             truncates, and spending six characters of it on
                             "merged" costs more than it says once the icon and
                             the tint have said it. Nothing at all for a ready
                             open PR, which is the plain #-number's own meaning
                             and what the green rail carries. -->
                        <template x-if="branchStateMark(row)">
                          <span class="flex items-baseline gap-1" :class="branchStateMark(row).cls">
                            <i class="ph text-sm self-center" :class="branchStateMark(row).icon"></i>
                            <span class="hidden sm:inline text-xs font-medium"
                                  x-text="branchState(row)"></span>
                          </span>
                        </template>
                      </a>
                    </template>
                    <!-- No PR, and the two ways that happens are not the same
                         claim: inside the index's reach it is a fact, past it
                         the index simply cannot see, and saying "no PR" there
                         is how this pane got the merged branches wrong in the
                         first place. -->
                    <span x-show="!rowPR(row) && branchState(row) === 'nopr'"
                          data-title-tip="No pull request has ever been opened for this branch"
                          class="font-mono text-base text-base-content/40 shrink-0">no&nbsp;PR</span>
                    <span x-show="!rowPR(row) && branchState(row) === 'unknown'"
                          :data-title-tip="'The crawl reads the newest pull requests per repo, and this branch is older than that read reaches'
                                  + (row.prReach ? ' (back to ' + row.prReach.slice(0, 10) + ')' : '')
                                  + ', so whether it ever had one is not known here. Open the branch to check.'"
                          class="font-mono text-base text-base-content/20 shrink-0">PR&nbsp;?</span>
                    <div class="grow"></div>
                    <!-- The row's LIFESPAN, not just its last touch: how long
                         ago the branch's first commit landed, then its latest,
                         as "5d → 2h". One element, so the row gains a fact and
                         not a line; the start is dropped when it rounds to the
                         same label as the tip (a same-day branch) or is not
                         knowable (see branchStart). -->
                    ${panel ? '' : branchLifespan}
                  </div>
                  <p x-show="branchLine(row)" data-part="summary"
                     class="${panel ? 'break-words' : 'truncate'} mt-0.5"
                     :class="branchLine(row)?.pr
                               ? 'text-base text-base-content/60'
                               : 'font-mono text-sm text-base-content/60'"
                     :data-title-tip="branchLineTitle(row)"
                     x-text="branchLine(row)?.text"></p>
                  ${findingLines('rowFindings(row)')}
                  <!-- TWO COLUMNS, not one wrapping line, and that is what keeps
                       the arrows out of trouble. They used to be the last item
                       in a wrapping flex with ml-auto, so the moment anything
                       ahead of them overflowed (the route chips, on the one repo
                       that has them) they dropped to a line of their own and
                       sat there right-aligned against nothing. A reader loses a
                       row's shape when its rightmost fact moves.

                       The left box wraps within itself and the right box never
                       shrinks, so the arrows hold the right edge on the first
                       line at every width. The route chips then do what the
                       reader asked for without being told: they stay inline on
                       a desktop, where there is room to spare, and fall to a
                       second line on a phone, where there is not. One rule, two
                       behaviours, no breakpoint. -->
                  <div class="flex items-start gap-x-3 mt-2 text-base" data-part="actions">
                    <div class="min-w-0 flex-1 flex items-center flex-wrap gap-x-3 sm:gap-x-4 gap-y-1.5">
                    <!-- In the panel the lifespan sits on the control line,
                         so the branch name has the first line's width. -->
                    ${panel ? branchLifespan : ''}
                    <!-- One GitHub button instead of the old Tree + Compare
                         pair. Those two were one tap each and this menu is
                         two, which only pays because the menu holds
                         destinations that had no route at all: the PR's files
                         and checks tabs, the branch's commits, and New pull
                         request, the one action a no-PR row could not reach.
                         It also gives the row's action line back the width the
                         pair was spending. Same anchored-panel pattern as the
                         sidebar's repo menu, sharing its geometry
                         (shell.anchorMenu). What stays OUTSIDE it is anything
                         that is not GitHub navigation: the #-number, the Claude
                         session mark and the files route. Every row
                         left inside opens github.com. -->
                    <!-- The mark alone. The word "GitHub" beside a GitHub logo
                         said nothing the logo had not, and it cost about fifty
                         pixels on the row where pixels are scarce. The caret
                         stays, since that is what says "menu" rather than
                         "link", and the title carries the sentence. -->
                    <button @click.stop="openBranchMenu(row, $event)"
                            @mouseenter="hoverBranchMenu(row, $event)" @mouseleave="hoverLeaveBranchMenu()"
                            :aria-label="'GitHub links for ' + row.name"
                            class="cursor-pointer flex items-center gap-0.5 shrink-0 text-base-content/70 hover:text-primary transition-colors">
                      <i class="ph ph-github-logo text-lg"></i><i
                        class="ph ph-caret-down text-xs opacity-50"></i></button>
                    <!-- The row's three local controls, together and to the LEFT
                         of the routes chips. Order is the point: the session
                         mark used to sit AFTER the routes, which are hub-only
                         and variable width, so on the one repo that has them it
                         landed halfway across the row while every other row
                         carried it at the left. A mark a reader scans down a
                         column for cannot move with a neighbour's width. -->
                    <!-- The Claude session that authored the branch: its logomark
                         in brand color, no label. Read from the branch's own
                         Claude-Session commit trailer, so it resolves for a
                         branch with no PR at all (most of this list); the guide
                         PR footer is the fallback. Gating this on row.pr is what
                         used to leave it dark for every PR-less row.
                         No backticks in here: this markup is a JS template
                         literal, and one would end it mid-component. -->
                    <!-- The slot is RESERVED, not collapsed, and that is the
                         point of moving the mark here at all. A row whose
                         branch has no resolvable session (a branch nobody
                         authored from Claude Code) would otherwise pull the
                         files control one glyph left, and a route
                         a reader aims at down a column cannot sit at a
                         different x on every row. One glyph of empty space on
                         the rare row buys a straight column on all of them. -->
${panel ? '' : `
                    <!-- w-4 on the MARK, w-6 on the SLOT, and the two sizes
                         are answering different questions. The slot is the
                         column every row aims a glyph at, so it stays a full
                         icon wide whether or not this row has a session. The
                         mark inside it is sized against what a reader compares
                         it to, the text-lg glyphs along the row, whose drawn
                         extent is 14.75 to 16px; at the kit's default w-6 the
                         mark drew 22.75px and read as sitting above the line.
                         Same correction as the Sessions row's counts line. -->
                    <span class="w-6 shrink-0 flex justify-center">
                    <template x-if="branchSessionUrl(row)">
                      <span class="contents" x-html="branchSessionMarks(row)"></span>
                    </template>
                    <!-- A row with no session to open (another assistant's,
                         or Claude's with none resolved) shows its assistant's
                         mark, unlinked. -->
                    <template x-if="!branchSessionUrl(row) && branchAssistantMark(row)">
                      <span class="flex shrink-0 cursor-default" :data-title-tip="branchAssistantTitle(row)"
                            x-html="branchAssistantMark(row)"></span>
                    </template>
                    </span>
                    `}
                    <!-- FILES: the route the row was missing. The branch name
                         opens the detail too, but on the GUIDE where there is
                         one, so "show me what changed" cost a tap, a read and a
                         second tap. This is that destination on its own glyph,
                         the one the detail's file deck already wears, and it is
                         the same control as the scan's verdict rather than a
                         second files icon beside it: one glyph, saying as much
                         as is known about this branch's files.

                         TWO numbers, and the same two on every row: how many
                         files this branch changed, and how many of them are new.
                         Both are free, since the crawl compares every open PR
                         head against its default for the ahead/behind pair and
                         every file in that response carries a status and a line
                         count. A row with stranded content adds one more thing,
                         the missing count in amber, which opens the pane already
                         filtered to those files.

                         Two is the row's budget, so removals, renames and the
                         line totals live in the hover, which is a small table
                         rather than a sentence. Those are the numbers a reader
                         wants once, not the ones they scan a list for.

                         The landed RATIO used to ride here too, so a scanned
                         row read 28/80 landed 11 missing * while an unscanned
                         row read nothing at all: four mono elements on the busy
                         rows, none on the quiet ones, and no column a reader
                         could scan. The ratio is a verdict and this is a route,
                         so the verdict moved to where there is room to state it
                         whole (the hover, and the Files pane's own strip, which
                         names all three classes). What stays on the row is the
                         count every row can carry and the one flag worth
                         raising unasked.

                         The asterisk is the no-merge-base caveat, and it covers
                         both numbers: there the compare fell back to the
                         branch's recent history, so the counts span more than
                         the branch itself. -->
                    <span class="flex items-center gap-3 font-mono tabular-nums shrink-0">
                      <!-- Two pairs, two TRIGGERS. Each opens a card of its own
                           over its own class, which is what a title attribute
                           could never be: one string, in the browser's type, with
                           no links in it. Hovering opens on a fine pointer and
                           tapping opens everywhere, so the card is the row's
                           destination on a phone too; the branch name still opens
                           the detail, and the card carries a second route to it.

                           New files are GREEN, and green now means exactly this
                           everywhere on the row. It used to tint the whole
                           control when the scan found nothing missing, a signal
                           the absent missing count and the Landed chip were
                           already carrying twice over; spending it here is what
                           lets a file-plus glyph read as a different thing from a
                           files glyph at eighteen pixels. The row's palette is
                           one idea: neutral changed, green added, amber
                           stranded. -->
                      <button @click.stop="openRowCard(row, 'changed', $event)"
                              @mouseenter="hoverRowCard(row, 'changed', $event)"
                              @mouseleave="hoverLeaveRowCard()"
                              :aria-label="'The files this branch changed against ' + row.def"
                              class="cursor-pointer flex items-center gap-1 text-base-content/60 hover:text-primary transition-colors">
                        <i class="ph ph-files text-lg opacity-60"></i>
                        <span x-show="fileParts(row)?.lead" x-text="fileParts(row)?.lead"
                              class="hover:underline underline-offset-2"></span>
                        <!-- Not read is not none: the button still opens the
                             files, read live. -->
                        <span x-show="!fileParts(row)" class="text-base-content/40"
                              data-title-tip="The crawl has not counted these files">?</span>
                      </button>
                      <template x-if="fileParts(row)?.added">
                        <button @click.stop="openRowCard(row, 'added', $event)"
                                @mouseenter="hoverRowCard(row, 'added', $event)"
                                @mouseleave="hoverLeaveRowCard()"
                                :aria-label="'The files this branch adds that ' + row.def + ' does not have'"
                                class="cursor-pointer flex items-center gap-1 -ml-1 text-success hover:text-primary transition-colors">
                          <i class="ph ph-file-plus text-lg opacity-70"></i><span
                            x-text="fileParts(row).added"
                            class="hover:underline underline-offset-2"></span>
                        </button>
                      </template>
                      <button x-show="row.nMissing" @click.stop="openRowCard(row, 'missing', $event)"
                              @mouseenter="hoverRowCard(row, 'missing', $event)"
                              @mouseleave="hoverLeaveRowCard()"
                              :aria-label="verdictTitle(row, 'missing')"
                              class="cursor-pointer text-warning hover:underline underline-offset-2"
                              x-text="row.nMissing + ' missing'"></button>
                      <!-- Words, not an asterisk. It was one amber character
                           whose whole meaning sat in a title, and what it says
                           is that every number beside it measures something
                           WIDER than the branch: the one caveat on this row a
                           reader cannot afford to miss, and the one a phone
                           could never reach. -->
                      <span x-show="row.noBase" class="text-warning"
                            data-title-tip="No shared ancestor with the default branch, so the compare fell back to this branch's recent history and any count here spans more than the branch itself">no merge base</span>
                    </span>
                    <!-- Ahead / behind the default, in COMMITS. A muted ahead of
                         0 flags a branch with nothing to stage (its content
                         already in the default); a dash is unknown (not yet
                         scanned, or the compare failed).
                         Each side is its own trigger now. They carried the word
                         "commits" only in a title attribute, which never appears
                         on a phone, so the pair read as two bare numbers a
                         reader could reasonably take for lines or files. The
                         cards say what they are and list them. -->
                    <!-- The file deck opens from the file card behind the
                         changed and added counts. -->
                    <!-- WHAT THIS BRANCH IS WORKING ON, as routes. The
                         reciprocal of the Map's Views tab, off
                         the same data and the same rule, so the two readings
                         cannot disagree: a hit on a narrow file is ON the
                         route, a hit only on a widely shared file is NEAR it
                         and reads ghosted, and the shell never counts.
                         Absent, not empty, for every repo but the hub: routes
                         are one page in one repo and a row from another has no
                         answer here rather than a null one. A tap opens the
                         route, which is the join made useful rather than
                         merely shown.

                         LAST, and it is the only item on this line that earns
                         its position by WIDTH rather than by what it says.
                         Everything ahead of it is a fixed handful of glyphs;
                         this is a chip per route the branch changes. Behind
                         them the chips wrap under a line whose shape is
                         already settled, and nothing follows to displace. -->
                    <!-- ── THE PAGES, AS SOMETHING TO OPEN ────────────────
                         Ahead of the routes and behind everything fixed. A frisbee
                         button opens an anchored panel card describing each
                         renderable page with direct toss links, keeping the row
                         compact without spreading horizontal chips. -->
                    <template x-if="branchPages(row).length">
                      <button type="button"
                              @click.stop="openRowCard(row, 'renders', $event)"
                              @mouseenter="hoverRowCard(row, 'renders', $event)"
                              @mouseleave="hoverLeaveRowCard()"
                              class="flex items-center gap-1 shrink-0 rounded-full px-1.5 py-0.5 text-sm hover:bg-base-200 transition-colors cursor-pointer"
                              :aria-label="'Renderable pages for ' + row.name">
                        <span class="text-sm select-none leading-none">🥏</span>
                        <span x-show="branchPages(row).length > 1"
                              class="text-xs font-mono text-base-content/60"
                              x-text="branchPages(row).length"></span>
                      </button>
                    </template>
                    <template x-if="branchRoutes(row)">
                      <span class="flex items-center gap-1 flex-wrap min-w-0">
                        <i class="ph ph-signpost text-base text-base-content/40 shrink-0"
                           data-title-tip="Views this branch changes"></i>
                        <!-- A link to the view running this branch's bundle,
                             or, for a row with no crawled tip, to the view on
                             main, which the title says. A route whose address
                             needs a repo or a path has neither, and binding
                             href to null drops the attribute. -->
                        <template x-for="rt in branchRoutes(row).on" :key="rt.key">
                          <a :href="rt.url || rt.main || null" target="_blank" rel="noopener" @click.stop
                             :data-title-tip="rt.label + (rt.url ? ', on this branch: ' : rt.main ? ', on main (no tip crawled): ' : ': ')
                                     + rt.hits.join(', ')"
                             class="shrink-0 cursor-pointer rounded-full px-2 py-0.5 text-sm font-medium
                                    bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                             x-text="rt.label"></a>
                        </template>
                        <!-- The near set as ONE chip, not a link, the same slot
                             branch-brief's Look row gives it and off the same
                             fold (routeActivity.nearNote). It was a ghosted
                             link per route here, which is where most of this
                             line's width went: six of the seven chips on a
                             branch touching estate.js were ghosts, and each one
                             offered to open a view the rule says the branch
                             cannot be claimed to change. -->
                        <!-- A NOTE, not a title with cursor-help. The chip's whole
                             meaning is the sentence behind it, and a title reaches
                             no phone and no screenshot while cursor-help is an
                             affordance only a mouse ever sees. kits/title-tip.js opens
                             it on hover, tap and focus alike (html-style mechanics.md, "Notes and
                             cards"). -->
                        <span x-show="branchRoutes(row).near.length"
                              :data-title-tip="nearRoutesNote(row)"
                              class="shrink-0 rounded-full px-2 py-0.5 text-sm
                                     bg-base-200/70 text-base-content/40"
                              x-text="'+' + branchRoutes(row).near.length + ' shared'"></span>
                      </span>
                    </template>
                    </div>
                    <span x-show="row.ahead !== null || row.behind !== null"
                          class="shrink-0 flex items-center gap-2.5 font-mono font-medium tabular-nums">
                      <button @click.stop="openRowCard(row, 'ahead', $event)"
                              @mouseenter="hoverRowCard(row, 'ahead', $event)"
                              @mouseleave="hoverLeaveRowCard()"
                              :aria-label="'Commits this branch has that ' + row.def + ' does not'"
                              class="cursor-pointer flex items-center gap-0.5 hover:text-primary transition-colors"
                              :class="row.ahead ? 'text-success' : 'text-base-content/70'">
                        <i class="ph ph-arrow-up text-lg"></i><span x-text="row.ahead ?? '–'"></span></button>
                      <button @click.stop="openRowCard(row, 'behind', $event)"
                              @mouseenter="hoverRowCard(row, 'behind', $event)"
                              @mouseleave="hoverLeaveRowCard()"
                              :aria-label="'Commits ' + row.def + ' has that this branch does not'"
                              class="cursor-pointer flex items-center gap-0.5 text-base-content/70 hover:text-primary transition-colors">
                        <i class="ph ph-arrow-down text-lg"></i><span x-text="row.behind ?? '–'"></span></button>
                    </span>
                  </div>`;
    return branchRowBody;
  },
  seats(shared) {
    const branchRowBody = this.body(shared);
    return {
      branchMenu: `
          <!-- ── The branch menu: GitHub destinations for one Open row ──────
               Mounted here at the template root rather than inside the row,
               so the panel is a sibling of the list instead of a child of a
               row that scrolls. Fixed, positioned from the trigger's rect
               (openBranchMenu over the shell's shared anchorMenu), and built
               to the repo menu's row spec: .wt-menu-row, flat, an out-arrow on
               anything that leaves the app. Opens on hover where the pointer
               can hover, like every other anchored menu here; entering the
               panel cancels the countdown leaving the trigger started. ──── -->
          <div x-show="branchMenuAt" x-cloak @click.outside="branchMenuAt = null" data-branch-menu
               @mouseenter="cancelBranchClose()" @mouseleave="hoverLeaveBranchMenu()"
               class="fixed z-[55] w-56 max-h-[60vh] overflow-y-auto rounded-lg border border-base-300 bg-base-100 shadow-lg"
               :style="branchMenuStyle">
            <div class="flex flex-col p-0.5">
              <template x-for="item in branchMenuItems" :key="item.key">
                <button @click="runBranchMenu(item.key)"
                        class="wt-menu-row w-full flex items-center gap-1.5 rounded px-1.5 text-left transition-colors hover:bg-base-200 active:bg-base-300">
                  <i class="ph shrink-0 text-sm text-base-content/50" :class="item.icon"></i>
                  <span class="min-w-0 flex-1 truncate" x-text="item.label"></span>
                  <i x-show="item.external" class="ph ph-arrow-square-out shrink-0 text-xs text-base-content/30"></i>
                </button>
              </template>
            </div>
          </div>`,
      branchTip: `
          <!-- ── The branch panel-tip: a session row's branch, whole ────────
               Opened off the one-line branch under a session (hover where the
               pointer can hover, a click or tap pins it) and drawn by
               branchRowBody, the Branches pane's own body, so nothing here
               is a second definition. kits/panel-tip.js owns the way out.
               One layer under the menus and the row card, because both open
               from controls inside it and must land on top. The x-for over a
               one-item list re-creates the x-data scope when the branch
               changes, since x-data evaluates once. -->
          <div x-ref="branchTip" x-show="branchTip" x-cloak data-branch-tip role="dialog"
               :aria-label="branchTip ? 'Branch ' + branchTip.row.repo + '/' + branchTip.row.name : 'Branch'"
               @mouseenter="clearTimeout(_branchTipT)" @mouseleave="leaveBranchTip($event)"
               class="fixed z-[54] overflow-y-auto rounded-xl border border-base-300 bg-base-100 shadow-lg"
               :style="branchTip ? 'left:' + branchTip.x + 'px;top:' + branchTip.y + 'px;width:' + branchTip.w
                                   + 'px;max-height:' + branchTip.mh + 'px' : 'left:-9999px;top:-9999px'">
            <template x-for="bt in (branchTip?.kind === 'tile' ? [branchTip] : [])" :key="bt.key">
              <div x-data="{ row: bt.row, siblings: bt.siblings }" class="px-3 py-2.5">
                ${branchRowBody(true)}
                <!-- More than one session worked it, and it is nested under
                     only one of them (sessionTree). -->
                <div x-show="(row.sessions || []).length > 1" class="mt-1.5">
                  <span class="font-mono text-sm text-warning" data-part="meta"
                        x-text="row.sessions.length + ' sessions worked this branch; it is listed under one of them'"></span>
                </div>
              </div>
            </template>
            <!-- The GUIDE PEEK, off a line's state mark: the state, the PR,
                 the way through to the Guide pane, then the guide itself,
                 read on demand (loadBranchGuide). -->
            <template x-for="bt in (branchTip?.kind === 'guide' ? [branchTip] : [])" :key="bt.key">
              <div class="flex flex-col" data-guide-peek>
                <div class="flex items-center gap-2 px-3 pt-2.5 pb-2 border-b border-base-200">
                  <i class="ph-bold text-base shrink-0"
                     :class="branchLineMark(bt.row) ? branchLineMark(bt.row).icon + ' ' + branchLineMark(bt.row).cls : ''"></i>
                  <span class="shrink-0 text-sm font-medium" x-text="branchLineMark(bt.row)?.label || ''"></span>
                  <span class="min-w-0 truncate font-mono text-sm text-base-content/50"
                        x-text="repoShort(bt.row.repo) + (rowPR(bt.row) ? '#' + rowPR(bt.row).number : '')"></span>
                  <span class="grow"></span>
                  <button type="button" class="btn btn-ghost btn-sm shrink-0 gap-1 text-base"
                          @click.stop="openBranchGuide(bt.row, bt.siblings)">
                    Open guide <i class="ph ph-arrow-right"></i></button>
                </div>
                <div x-show="bt.guide.state === 'ready'" class="px-3 py-2.5"
                     :class="guidePeekClass()" x-html="bt.guide.html || ''"></div>
                <p x-show="bt.guide.state !== 'ready'" class="px-3 py-2.5 text-sm text-base-content/50"
                   x-text="bt.guide.state === 'failed' ? 'The pull request could not be read: ' + bt.guide.err
                         : bt.guide.state === 'none' ? 'This pull request has no guide.'
                         : 'Reading the pull request…'"></p>
              </div>
            </template>
          </div>`,
    };
  },
};
