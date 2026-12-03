---
id: full-app-address-q2zvuy
title: Give a full app a short Web Tools address that stays in the address bar
status: open
opened: 2026-12-03
lead: session_01Ug8CX8EkCAFrqStmn38YoP
program: content
---
# Give a full app a short Web Tools address that stays in the address bar

Goal: a full app such as the budget-drs app opens at a short app address, `app/?app=<slug>`, with its branch and its own route in that address, and the same address works tapped, dropped, bookmarked and handed over as a render link; or the owner decides to keep today's redirect.

The owner raised it on 2026-12-03 after dragging a toss-render link to the budget-drs app onto the Web Tools app: `?app=budget-drs` works but ends on the long `pages/toss-render.html#gh=…` address.

## Where things stand (2026-12-03, at `main`)

- budget-drs is private, so GitHub Pages cannot serve its pages. [`pages/toss-render.html`](https://github.com/mehrlander/web-tools/blob/main/pages/toss-render.html) fetches a page with the token stored in the reader's browser and renders it; its `#gh=<repo>[@ref]:<path>[?query]` address names the page.
- A `pages` entry flagged `fullApp: true` in a repo's `.web-tools.json` ([`manifest-fields.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/manifest-fields.csv)) marks a page with its own header and navigation. Since [653847825](https://github.com/mehrlander/web-tools/commit/653847825) (2026-11-05), `leaveForFullApp()` in [`app/index.html`](https://github.com/mehrlander/web-tools/blob/main/app/index.html) replaces the app's address with the page's toss-render address wherever the app would frame one, so two shells never stack. [`APP.md`](https://github.com/mehrlander/web-tools/blob/main/docs/APP.md) states it as the boundary: a full app "opens outside Web Tools".
- An app view that is not a full app stays at `?app=<slug>`; `appViewUrl` frames it through toss-render, and the framed page's own query rides in the app address's fragment (`subjectParamsFor`).
- `dropAddress()` treats a dropped `pages/toss-render.html` link as a web-tools page and opens `?app=mehrlander/web-tools:pages/toss-render.html` with the `#gh=` address as the fragment. Read from the code, not reproduced: the app then frames toss-render rendering the full app inside the Web Tools shell, and `isFullApp` never fires because it tests toss-render's path.
- toss-render only calls `replaceState`, so whether a full app's own route changes reach an outer app address is untested.

## Questions

1. **The full app's address.**
   (A) Keep the redirect to the toss-render address.
   (B) Stay at `?app=<slug>` and frame the full app edge to edge, with the Web Tools header and rail hidden.
   (C) As (B), with a thin Web Tools bar kept above the frame.
2. **The full app's own route.** Whether its query (`view=revenue&tab=fund-882`) rides in the app address's fragment, as an app view's does, and how the full app's route changes reach that fragment.
3. **Branch and commit.** How the app address names a branch and a pinned commit, for example `?app=budget-drs@claude/sharp-faraday-vldker@6167b67b`, matching the `#gh=` grammar.
4. **Render links.** Whether [`showing.py`](https://github.com/mehrlander/web-tools/blob/main/python/showing.py) hands over the app address for a page a manifest declares, keeping toss-render links for undeclared pages.
5. **A dropped toss-render link.** Whether `dropAddress()` reads the page a `toss-render.html#gh=` link names and opens it as that page's app address, so the drop lands where `?app=` lands under question 1's answer.

## Prior discussion

- The owner, in the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), 2026-12-03 02:06Z: "I tried dragging a render link like this one: https://mehrlander.github.io/web-tools/pages/toss-render.html#gh=mehrlander/budget-drs@claude/sharp-faraday-vldker@6167b67b:app/view/app.html?view=revenue&tab=fund-882 There are a couple of questions here: could we make this work sensible, and then second, should our render links instead follow a simplified process that doesn't actually have the toss-render.html format? ... Currently I have a shortcut like this: https://mehrlander.github.io/web-tools/app/?app=budget-drs It works but it takes me ultimately to the toss-render address ... I'm wishing it could render directly from the simple one, basically, and not redirect me to the long one, even if it uses the same mechanism behind the scenes (though if we found a way to simplify and align behavior that is also always welcome)."
- The owner, same session, 2026-12-03 02:57Z: "Ok please use your judgment then in terms of the inquiry whether to start a new one or join one."

## Positions

- The lead, the [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), 2026-12-03:
  1. (B). It gives one address for a tap, a drop, a bookmark and a render link, and the stacked-shell problem the redirect solved goes away when the Web Tools chrome is hidden.
  2. The fragment, as for app views. A prototype measures whether the full app's route changes reach it.
  3. `@<ref>` on the slug, read as the `#gh=` grammar reads it.
  4. Yes, once 1 (B) works on main.
  5. Yes, built first: it follows whatever `?app=` does, so it does not wait on question 1.

## Related

- [app-link-drop-jur75f](app-link-drop-jur75f.md): built the link drop; question 5 here extends it to toss-render links.
- [record-addresses-j78nq4](record-addresses-j78nq4.md): the keys inside a view's address; question 2 here adds a full app's own route to them.

## Progress log

- 2026-12-03: Opened by the Content standing session at the owner's direction, with the lead's position. Next: the Content standing session briefs a worker to build question 5 and to prototype 1 (B) with 2 on a branch with a draft pull request; the owner answers question 1.
- 2026-12-03: The Content standing session briefed a [worker](https://claude.ai/code/session_01Ug8CX89rkM6x1vd5u2uUzJ) at 03:01Z: question 5 built to merge quality, and question 1 (B) with question 2 as a draft prototype, each on its own branch. Next: the worker reports both pull requests to the Content standing session; the owner answers question 1.
- 2026-12-03: A worker session built two draft pull requests. [web-tools#1729](https://github.com/mehrlander/web-tools/pull/1729) answers question 5: a dropped render link opens the page its `#gh=` names, by slug when the link names no ref and otherwise as `?app=<repo>[@branch@commit]:<path>`, the page's query in the fragment; a pinned address also keeps its branch through the app route. [web-tools#1731](https://github.com/mehrlander/web-tools/pull/1731) prototypes 1 (B) with 2: a full app stays at `?app=` and frames edge to edge with the header, sidebar and fab hidden. Measured on the way: a framed page's `replaceState` throws on the `blob:` document and toss-render swallows it, so a full app's route changes reach no address today, the redirect address included; the prototype adds a `toss-subject-route` announcement that the app writes into its fragment. `npm test` passes on both branches; the browser checks ran against a public fixture with the full-app flag stubbed, not against budget-drs. Next: the owner answers question 1 and reviews `#1729`; a session with a token checks how budget-drs writes its route.
