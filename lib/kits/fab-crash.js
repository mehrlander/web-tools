// kits/fab-crash.js: the report on a tap whose opening never finished (window.FabCrash).
// fab.js leaves a trail while the sidebar opens; a trail still there at the next
// load is filed from here.
//
// A part of the launcher (alpineComponents/fab.js, FAB_KITS, which says when it
// loads): these members become the launcher's own, so `this` is the launcher.

window.FabCrash = {
  members() {
    return {
      // A TAP THAT DID NOT FINISH, told on the next page. A tab that dies takes its
      // memory with it, so each stage of a tap on the launcher is written to
      // localStorage before it runs (alpineComponents/fab.js, _crumb), and the
      // trail is dropped once the tap has settled or the reader leaves the page.
      // One left behind is filed here, with where the tap was made, through
      // kits/page-report.js and its gates: a page reports only what went wrong,
      // the same thing once, and nothing at all where reports are switched off.
      async _reportUnfinished(raw) {
        if (!raw) return;
        let trail = null;
        try { trail = JSON.parse(raw); } catch { }
        try {
          const P = await this._need('kits/page-report.js', 'PageReport');
          P.watch();
          const q = new URLSearchParams(location.search);
          const filed = await P.auto({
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
          if (!filed.ok) throw new Error(filed.why);
        } catch (e) { window.__note?.(e, { where: 'kits/fab-crash.js', why: 'An unfinished tap was found and not reported' }); }
      },
    };
  },
};
