// kits/fab-crash.js: the report on a tap whose opening never finished (window.FabCrash).
// fab.js leaves a trail while the sidebar opens; a trail still there at the next
// load is filed from here.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.

window.FabCrash = {
  members() {
    return {
      // CRASH BREADCRUMB. A web-process crash is not a JS exception: no handler
      // runs, nothing on the page can report it, and the tab is replaced by
      // Safari's "A problem repeatedly occurred". The only channel that outlives
      // the process is storage, so each stage of a tap writes its name before it
      // runs and the whole trail is dropped when the tap completes. A key left
      // behind names the stage that did not return, and the page reads it on the
      // NEXT load (pages/audit-render.html, paintFaults). Every call is wrapped:
      // an instrument that can throw is a second defect (snag
      // diagnostic-took-the-page-down), and a browser refusing storage (private
      // mode, quota) must cost nothing.
      //
      // A TRAIL, NOT A MARK. One overwritten key names the last stage entered
      // and nothing else, and the reported failure is a freeze of a couple of
      // seconds before the process dies: what that shape needs is where the
      // time went and where the memory went, which only a sequence shows. Each
      // stage records its own elapsed reading and the JS heap where the browser
      // offers one (Safari does not, so the field is often null and the timings
      // carry the diagnosis alone).
      // THE TRAIL FILES ITSELF, FROM ANY PAGE. The crash report lived in
      // pages/audit-render.html, which meant every test had to be run on that
      // one page: the moment a control needed a different page or a different
      // delivery, the answer came back as a sentence in chat instead of a file.
      // The trail belongs to the fab, so the reporting does too. A tap that
      // never finished is found on the next load here, filed with whatever the
      // address says the case is, and cleared.
      //
      // It files ONLY when there is an unfinished tap to report, which is rare
      // and always interesting, so an ordinary reader of an ordinary page
      // writes nothing. kits/page-report carries the rest of the gates.
      async _reportUnfinished() {
        let raw = null;
        try { raw = localStorage.getItem('fab:step'); } catch { }
        if (!raw) return;
        try { localStorage.removeItem('fab:step'); } catch { }
        let trail = null;
        try { trail = JSON.parse(raw); } catch { }
        window.__fabCrumb = trail || raw;
        try {
          if (!window.PageReport) await this._selfLoad('kits/page-report.js', () => !!window.PageReport);
          if (!window.PageReport) return;
          window.PageReport.watch();
          const q = new URLSearchParams(location.search);
          await window.PageReport.send({
            // The case tag is the whole point of the matrix: a link carries
            // ?case=<name> and the filed report says which cell it came from,
            // so several tests can be run in any order without anyone having
            // to remember or relay which was which.
            // From the trail, not from this page: see the stamp in _crumb.
            case: trail?.where?.case || null,
            where: trail?.where || null,
            filedOn: q.get('case') || null,
            reason: 'fab tap never finished',
            crumb: trail ? { stage: trail.steps?.at(-1)?.stage, steps: trail.steps, at: trail.at } : { raw },
            // The two delivery variables that decide what the fab is even
            // running: which lib ref, and whether the page came through a toss.
            use: trail?.where?.use || null,
            viaToss: !!window.__tossSubject || !!window.__tossFrame || !!window.__fabHosted,
            hosted: !!window.__fabHosted,
            subject: (() => { try { return window.__tossSubject || null; } catch { return null; } })(),
            fabRef: this.ref || null,
            offRef: !!this.offRef,
            width: (() => { try { return { w: innerWidth, h: innerHeight, dpr: devicePixelRatio }; } catch { return null; } })(),
          });
        } catch (e) { }
      },
    };
  },
};
