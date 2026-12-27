(function() {
    const registerMagics = () => {
        Alpine.store('browser', {
            activeFile: null, repo: '', repoObj: null, gh: null, path: '', ref: '', defaultRef: '',
            // Parsed .web-tools.json manifest for the open repo@ref (landing,
            // pins, stage), or null when the repo has none. Set by the
            // app's probe; data only, never executed.
            config: null,
            // Which filename config was loaded from ('.web-tools.json', or
            // null when unconfigured). One name since the 2026-08-15 sunset;
            // it stays a field rather than a boolean because the config
            // editors link the file they read.
            configName: null,
            // The staged fileset: [{ repo, ref, path }], ref '' meaning the
            // source repo's default branch. Cross-repo by design (items keep
            // their origin), so it survives repo switches. Fed by the explorer
            // ("+" on a row), a #stage= link, or a manifest's stage.files;
            // consumed by the stager component (view / send / save / mint).
            stage: [],
            // Where the staged set was loaded from, when it came from a saved
            // surface: { uid, file, manifest, context }, else null. It is what
            // makes a save write BACK to that file rather than mint a
            // near-duplicate beside it. Declared here, not sprung onto the
            // store at first use, because it is the one piece of stage state
            // two components both read: the stager saves through it and the
            // Stage view titles the bench from it. Cleared with the stage.
            stageOrigin: null,
            // A REQUEST, not a selection: the key (see StageIntake.keyOf) of
            // the staged item the Stage should open its preview on, or ''. A
            // host that takes a drop on another view stages the file and names
            // it here, because the bench mounts lazily and there is nothing to
            // call yet; the stager reads the key at mount or on the spot,
            // opens, and clears it.
            stageFocus: '',
            // The same for a pasted errand result: the errand it answers.
            stageErrand: '',
            // WHAT A PASTE ALSO CARRIED, and could not take: the named,
            // deduped flavors the Stage draws as its offer bar. On the store
            // rather than on the bench for the reason above, one step further
            // along: the paste that produces an offer can land on any view, so
            // the flavors have to survive until the bench exists to show them.
            stageOffers: [],
        })
        const toasts = Alpine.reactive([])
        Alpine.store('toasts', toasts)
        // A toast may carry ONE action, { label, run }, rendered as a button
        // beside its text. Added for the Lists view's undo: an edit there now
        // commits on a click elsewhere, so an accidental save needs a way back,
        // and a toast is where a reversal belongs rather than a control living
        // on in the row after the moment has passed. Optional, so every
        // existing three- and four-argument call is untouched.
        //
        // Dismissal is BY ID. It used to splice index 0 on a timer, which is
        // right only while toasts retire in the order they arrived; taking one
        // early, which an action button does, made the next timer remove the
        // wrong one. Nothing depended on the old behaviour: the id was already
        // there as the x-for key.
        const dropToast = (id) => {
            const i = toasts.findIndex(t => t.id === id)
            if (i > -1) toasts.splice(i, 1)
        }
        const toast = (icon, msg, cls = 'alert-info', ms = 3000, action = null) => {
            const id = Date.now() + Math.random()
            toasts.push({ icon, msg, cls, id, action: action && {
                label: action.label,
                run: () => { dropToast(id); action.run() },
            } })
            setTimeout(() => dropToast(id), ms)
        }
        Alpine.store('toast', toast)

        // window.copy is vanilla-bundle.js's, which gh-boot loads first.
        Alpine.magic('clip', (el) => async (text) => {
            const ok = await window.copy.text(text)
            if (ok) toast('clipboard', 'Copied', 'alert-success')
            else toast('warning', 'The browser refused the copy', 'alert-warning')
        })

        // Outside click always closes any open <details class="dropdown">.
        // Inside-click closing is opt-in via `data-auto-close` on the <details>
        // — use it for picker/menu dropdowns; omit it for panel dropdowns that
        // contain inputs or other interactive content (those self-close on action).
        document.addEventListener('click', (e) => {
            document.querySelectorAll('details.dropdown[open]').forEach(d => {
                if (!d.contains(e.target)) { d.open = false; return }
                if (!d.hasAttribute('data-auto-close')) return
                const summary = d.querySelector(':scope > summary')
                if (!summary.contains(e.target)) d.open = false
            })
        })
    }

    const registerDirectives = () => {
        // x-blob="<owner/repo[@ref]:path>"  — an anchor that names an EXACT FILE.
        //
        // ONE ADDRESS, ONE DESTINATION, and that is the reason it exists rather
        // than the saving. The estate spells this mark as four attributes,
        //
        //   :href="hubUrl(p)" :data-peek="peek(p)" target="_blank" rel="noopener"
        //
        // and nothing holds the first two to the same file. A site could open
        // one path and preview another, which is the defect kits/source-peek.js
        // already refused inside the card it opens (its head's own mark is
        // derived from the address it displays, never read off the trigger's
        // href). This carries the same rule out to the trigger: the address is
        // given once, and the href is DERIVED from it by the same builder.
        //
        // NOT the whole anchor. The glyph stays at the call site because it is
        // not invariant: a github mark says "the file on GitHub" and this
        // estate also marks a builder with ph-function, which is a different
        // claim about the same kind of link. A directive that emitted the mark
        // would be deciding what the link MEANS.
        //
        // Reactive, since most of these render inside an x-for whose row can be
        // re-keyed under them. An empty or unparseable address clears both
        // attributes rather than leaving a stale pair, so a row that loses its
        // path stops offering a link instead of offering the previous one.
        Alpine.directive('blob', (el, { expression }, { evaluateLater, effect }) => {
            const read = evaluateLater(expression)
            effect(() => read(addr => {
                const url = window.SourcePeek?.blobUrl?.(window.RepoAddress?.parse(addr))
                if (!url) { el.removeAttribute('href'); el.removeAttribute('data-peek'); return }
                el.setAttribute('href', url)
                el.setAttribute('data-peek', addr)
                el.setAttribute('target', '_blank')
                el.setAttribute('rel', 'noopener')
            }))
        })
    }

    const initBundle = () => {
        try { registerMagics() }
        catch (e) { console.warn('alpine-bundle: registerMagics failed:', e) }
        try { registerDirectives() }
        catch (e) { console.warn('alpine-bundle: registerDirectives failed:', e) }
    }

    // If Alpine already loaded (e.g. another script raced ahead and
    // alpine:init has already fired), register synchronously.
    // Otherwise wait for the event.
    if (window.Alpine?.directive) {
        initBundle()
    } else {
        document.addEventListener('alpine:init', initBundle)
    }

    // The house tooltip rides with every Alpine page, since components write
    // data-title-tip where they once wrote title. Delegated and guarded against
    // a second copy, so a late or duplicate load costs nothing.
    if (!window.TitleTip && window.gh?.load) window.gh.load('kits/title-tip.js')

    // Pinned, so each address is one cacheable answer rather than a redirect
    // to revalidate, and inserted together with async off, so both download at
    // once and still run in order: collapse registers its alpine:init listener
    // before Alpine starts. app/index.html preloads the same two addresses
    // (node/test/alpine-load.test.mjs holds them equal).
    const ALPINE = [
        'https://unpkg.com/@alpinejs/collapse@3.17.6/dist/cdn.min.js',
        'https://unpkg.com/alpinejs@3.17.6/dist/cdn.min.js',
    ]

    if (!window.Alpine) {
        for (const src of ALPINE) {
            const s = document.createElement('script')
            s.src = src
            s.async = false
            s.onerror = () => {
                const e = new Error(src + ' did not load')
                window.__note?.(e, { where: 'alpine-bundle.js', why: src === ALPINE[1] ? 'Nothing on the page works' : 'A section that opens and closes does so at once' })
                // A page drawn by Alpine hides itself until it starts. One that
                // is not has only lost the floor button.
                if (src === ALPINE[1] && document.querySelector('[x-data]')) window.ghAuth?.bootFailed?.(e)
            }
            document.head.appendChild(s)
        }
    }
})()
