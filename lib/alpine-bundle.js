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
            branches: [], branchesLoading: false, branchesLoaded: false,
            // The one ref mutator: every ref switcher (the Files-view picker,
            // repo.js's dropdown on other pages) routes through here so the gh
            // instance and the toast stay in step.
            setRef(ref) {
                if (!ref || ref === this.ref) return
                this.ref = ref
                if (this.gh) this.gh.ref = ref
                const toast = Alpine.store('toast')
                if (toast) toast('git-branch', 'ref: ' + ref, 'alert-info', 2000)
            },
            async ensureBranches() {
                if (this.branchesLoaded || this.branchesLoading || !this.gh) return
                this.branchesLoading = true
                try {
                    // gh.branches() is capped at 100 with no pagination; on repos with
                    // more branches the picker will silently truncate.
                    const list = await this.gh.branches()
                    this.branches = list.map(b => ({ name: b.name, sha: b.commit?.sha }))
                    this.branchesLoaded = true
                } catch (e) {
                    const toast = Alpine.store('toast')
                    if (toast) toast('warning', 'Could not load branches: ' + (e.message || e), 'alert-error', 4000)
                }
                this.branchesLoading = false
            },
            resetBranches() {
                this.branches = []
                this.branchesLoading = false
                this.branchesLoaded = false
            }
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
        // The box they are drawn in, added at the first toast to a page that draws
        // the list nowhere itself. z-[95] is above the swipe deck (70), the FAB
        // drawer (75), menus (80), the peek (85) and the deck's sign tip (90): a
        // toast is the newest thing on screen, and short-lived.
        const BOX = `<div class="toast toast-top toast-end z-[95]" x-data x-show="$store.toasts.length">
  <template x-for="t in $store.toasts" :key="t.id">
  <div class="alert text-base gap-2" :class="t.cls">
    <i class="ph" :class="'ph-' + t.icon"></i>
    <span x-text="t.msg"></span>
    <button x-show="t.action" @click="t.action.run()" class="btn btn-ghost btn-xs gap-1 shrink-0">
      <i class="ph ph-arrow-counter-clockwise"></i><span x-text="t.action?.label"></span></button>
  </div>
  </template>
</div>`
        const toast = (icon, msg, cls = 'alert-info', ms = 3000, action = null) => {
            if (!document.querySelector('[x-show*="$store.toasts"], [x-for*="$store.toasts"]')) document.body.insertAdjacentHTML('beforeend', BOX)
            const id = Date.now() + Math.random()
            toasts.push({ icon, msg, cls, id, action: action && {
                label: action.label,
                run: () => { dropToast(id); action.run() },
            } })
            setTimeout(() => dropToast(id), ms)
        }
        Alpine.store('toast', toast)
        Alpine.magic('toast', () => toast)

        // $attrs — reactive read of the host custom element's attributes,
        // for templates registered via <template x-define="...">. Walks up
        // to the nearest host whose connectedCallback stashed a reactive
        // attrs object; outside such a host, returns {}.
        Alpine.magic('attrs', (el) => {
            let host = el
            while (host && !host._defineAttrs) host = host.parentElement
            return host?._defineAttrs ?? {}
        })

        const ta = (el, fn, readOnly = true) => {
            const t = Object.assign(document.createElement('textarea'), { readOnly })
            t.className = 'absolute w-0 h-0 opacity-0'
            el.appendChild(t)
            fn(t)
        }

        // window.copy is vanilla-bundle.js's, which gh-boot loads first.
        Alpine.magic('clip', (el) => async (text) => {
            const ok = await window.copy.text(text)
            if (ok) toast('clipboard', 'Copied', 'alert-success')
            else toast('warning', 'The browser refused the copy', 'alert-warning')
        })

        // $paste tries the modern clipboard API first — on iOS Safari this
        // shows the system "Paste from X" pill. Falls back to the hidden
        // textarea + paste-event approach when readText is unavailable or
        // permission is denied (older browsers, data: URLs, etc.).
        Alpine.magic('paste', (el) => async (cb) => {
            if (navigator.clipboard?.readText) {
                try {
                    const text = await navigator.clipboard.readText()
                    cb(text)
                    return
                } catch { /* fall through to legacy textarea path */ }
            }
            ta(el, t => {
                t.addEventListener('paste', () => setTimeout(() => cb(t.value), 0))
                t.addEventListener('focusout', () => t.remove(), { once: true })
                t.focus()
            }, false)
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

    // class="scroll-strip"  marks a row of tabs or chips that scrolls sideways.
    // Each end with more past it fades out, and the open tab is kept in view
    // with PEEK of the next one showing: when it changes, and when the row or
    // what it holds changes width, unless the reader has scrolled it away. The
    // row alone is scrolled. A class, so a shared class string can carry it.
    const scrollStrip = (() => {
        const L = '[mask-image:linear-gradient(to_right,transparent,black_1.5rem)]',
            R = '[mask-image:linear-gradient(to_left,transparent,black_1.5rem)]',
            LR = '[mask-image:linear-gradient(to_right,transparent,black_1.5rem,black_calc(100%-1.5rem),transparent)]'
        const PEEK = 36, OPEN = '[role=tab][aria-selected=true],[role=radio][aria-checked=true],[aria-current=page]'
        const seen = new WeakSet()
        const fade = (el) => {
            const far = el.scrollWidth - el.clientWidth
            const left = far > 1 && el.scrollLeft > 1, right = far > 1 && el.scrollLeft < far - 1
            el.classList.toggle(L, left && !right)
            el.classList.toggle(R, right && !left)
            el.classList.toggle(LR, left && right)
        }
        const watch = (el) => {
            if (seen.has(el)) return
            seen.add(el)
            el.addEventListener('scroll', () => fade(el), { passive: true })
            if (!window.ResizeObserver || !window.requestAnimationFrame) return
            // The reader's own scroll, by the input that makes it: a row that
            // changes width can move its scrollLeft with no reader at all.
            let moved = false, was = null, due = 0
            for (const type of ['wheel', 'touchmove', 'keydown']) el.addEventListener(type, () => { moved = true }, { passive: true })
            el.addEventListener('pointerdown', (e) => { if (e.target === el) moved = true }, { passive: true })
            const settle = () => {
                due = 0
                if (!el.clientWidth) return
                const tab = el.querySelector(OPEN)
                if (tab !== was) moved = false
                if (tab && !moved) {
                    const t = tab.getBoundingClientRect(), r = el.getBoundingClientRect()
                    const left = t.left - r.left - PEEK, right = t.right - r.right + PEEK
                    if (t.width) {
                        if (left < 0) el.scrollLeft += left
                        else if (right > 0) el.scrollLeft += Math.min(left, right)
                        was = tab
                    }
                }
                fade(el)
            }
            const soon = () => { due ||= requestAnimationFrame(settle) }
            const sizes = new ResizeObserver(soon)
            const inside = () => { for (const c of [el, ...el.children, ...el.querySelectorAll('[role=tablist],[role=radiogroup]')]) sizes.observe(c) }
            new MutationObserver((ms) => { if (ms.some(m => m.type === 'childList')) inside(); soon() })
                .observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'aria-checked', 'aria-current'] })
            inside()
        }
        return { fade, watch }
    })()
    window.ScrollStrip = scrollStrip

    // Small Alpine directives. Five tiers: class shortcuts (x-lines,
    // x-btn, x-toolbar), reactive renderers (x-save-indicator, x-metric),
    // behavior wrappers (x-action), address binding (x-blob), and registration
    // (x-define — custom element from a <template>). The class-shortcut tier mirrors the
    // html.* presets in vanilla-bundle.js; the others are new. Modifier convention for
    // decorating directives: known variant tokens get the directive-name
    // prefix (e.g. 'primary' → 'btn-primary'); unknown tokens pass through
    // as raw classes so callers can sprinkle in Tailwind utilities
    // (x-btn.xs.shadow-md).
    const registerDirectives = () => {

        const BTN_VARIANTS = new Set([
            'xs','sm','md','lg','xl',
            'primary','secondary','accent','info','success','warning','error',
            'ghost','outline','soft','wide','block','circle','square'
        ])

        Alpine.interceptInit?.(el => el.classList?.contains('scroll-strip') && scrollStrip.watch(el))

        // x-menu[.end|.center|.above|.match]="[control]"  — a drop-down menu,
        // placed at the control that opens it while it shows
        // (kits/panel-tip.js, `hold`). The control is the nearest button
        // before the menu; an expression names another, and an empty one
        // leaves the menu where its classes put it. `.end` and `.center`
        // align the edges, `.above` prefers over, `.match` takes the
        // control's width.
        Alpine.directive('menu', (el, { expression, modifiers }, { evaluateLater, effect, cleanup }) => {
            const before = () => {
                for (let n = el.previousElementSibling; n; n = n.previousElementSibling) {
                    const b = n.matches('button') ? n : n.querySelector('button')
                    if (b) return b
                }
                return null
            }
            const has = (m) => modifiers.includes(m)
            const opts = { align: has('end') ? 'end' : has('center') ? 'center' : 'start', prefer: has('above') ? 'above' : '', match: has('match') }
            let anchor = null, held = null, gone = false
            const place = () => {
                if (gone) return
                if (!held) held = window.PanelTip?.hold?.(el, () => (expression ? anchor : before()), opts)
                else held.place()
            }
            if (expression) {
                const read = evaluateLater(expression)
                effect(() => read(v => { anchor = v; place() }))
            }
            Promise.resolve(window.PanelTip?.hold || !window.gh?.load || window.gh.load('kits/panel-tip.js')).then(place, () => {})
            cleanup(() => { gone = true; held?.detach() })
        })

        // x-lines.<gap-N>  — flex column container; default gap-0.
        Alpine.directive('lines', (el, { modifiers }) => {
            el.classList.add('flex', 'flex-col')
            el.classList.add(modifiers.find(m => /^gap-\d$/.test(m)) || 'gap-0')
        })

        // x-btn.<size|variant|utility>="click expr"  — daisyUI button +
        // optional click handler. Known variant tokens get a 'btn-' prefix;
        // unknown tokens pass through as raw classes.
        Alpine.directive('btn', (el, { expression, modifiers }, { evaluateLater }) => {
            el.classList.add('btn')
            modifiers.forEach(m => el.classList.add(BTN_VARIANTS.has(m) ? `btn-${m}` : m))
            if (expression) {
                const exec = evaluateLater(expression)
                el.addEventListener('click', () => exec())
            }
        })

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

        // x-toolbar  — flex row with default toolbar layout.
        Alpine.directive('toolbar', (el) => {
            el.classList.add('flex', 'gap-2', 'items-center', 'justify-between', 'mb-2')
        })

        // x-save-indicator  — spinner; auto-shows when `saving` is truthy in scope.
        Alpine.directive('save-indicator', (el, _attrs, { effect, evaluateLater }) => {
            el.classList.add('loading', 'loading-spinner', 'loading-xs')
            const read = evaluateLater('saving')
            effect(() => read(v => { el.style.display = v ? '' : 'none' }))
        })

        // x-metric.<currency|percent>.trend[.invert]="{ label, val, prev }"
        // Renders a card with formatted value and optional trend indicator.
        // Re-renders reactively when the expression's deps change.
        Alpine.directive('metric', (el, { expression, modifiers }, { evaluateLater, effect }) => {
            el.classList.add('p-3','border','border-base-300','bg-base-200','flex','flex-col','min-w-[160px]','shadow-sm','rounded')
            const read = evaluateLater(expression)
            const fmtCurrency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact' })
            const fmtPercent  = new Intl.NumberFormat('en-US', { style: 'percent' })
            const fmtPct1     = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 })
            effect(() => read(data => {
                const { label, val, prev } = data || {}
                const disp = modifiers.includes('currency') ? fmtCurrency.format(val)
                          : modifiers.includes('percent')  ? fmtPercent.format(val)
                          : val
                let trend = ''
                if (modifiers.includes('trend') && prev !== undefined && prev !== 0) {
                    const diff = val - prev
                    const fav  = modifiers.includes('invert') ? diff <= 0 : diff >= 0
                    const pct  = fmtPct1.format(Math.abs(diff / prev))
                    trend = `<span class="text-xs ml-auto font-bold ${fav ? 'text-success' : 'text-error'}">${diff > 0 ? '▲' : '▼'} ${pct}</span>`
                }
                el.innerHTML = `
                    <div class="text-[10px] font-bold uppercase opacity-50 tracking-wider mb-1">${label ?? ''}</div>
                    <div class="flex items-baseline font-mono text-lg">${disp ?? ''}${trend}</div>`
            }))
        })

        // x-define="kebab-tag"  — on a <template>, registers a custom
        // element whose instances clone the template content and let Alpine
        // initialize them in place. Host attributes flow in reactively via
        // the $attrs magic. Data factories use the standard Alpine path
        // (Alpine.data('name', fn) referenced by x-data inside the template).
        // Warns if nested in an x-data subtree — custom-element registration
        // is global, so scope-implied positioning is misleading.
        //
        // Alpine only walks x-data subtrees, so top-level <template x-define>
        // outside any x-data ancestor never triggers the directive. The
        // post-init sweep below handles those; the directive itself covers
        // templates inserted into an x-data subtree after walk time.
        const defineFromTemplate = (el, expression) => {
            if (el.tagName !== 'TEMPLATE') {
                console.warn(`x-define on <${el.tagName.toLowerCase()}>: expected <template>`)
                return
            }
            const name = String(expression).toLowerCase()
            if (!name.includes('-')) {
                console.warn(`x-define="${name}": tag name needs a hyphen`)
                return
            }
            if (customElements.get(name)) return
            if (el.closest('[x-data]')) {
                console.warn(`x-define="${name}": <template x-define> nested inside x-data; the registration is global, so the apparent scope is misleading. Move to top level.`)
            }
            const html = el.innerHTML

            customElements.define(name, class extends HTMLElement {
                connectedCallback() {
                    if (this._defined) return
                    this._defined = true
                    const attrs = Alpine.reactive({})
                    for (const a of this.attributes) attrs[a.name] = a.value
                    this._defineAttrs = attrs
                    new MutationObserver(() => {
                        for (const a of this.attributes) attrs[a.name] = a.value
                    }).observe(this, { attributes: true })
                    this.innerHTML = html
                    Alpine.initTree(this)
                }
            })
        }

        Alpine.directive('define', (el, { expression }) => defineFromTemplate(el, expression))

        // Sweep the document for <template x-define> at init time. Alpine's
        // walk skips anything outside an x-data subtree, so without this
        // pass top-level definitions would silently no-op. The customElements
        // guard above makes overlap with the directive path harmless.
        document.querySelectorAll('template[x-define]').forEach(el => {
            defineFromTemplate(el, el.getAttribute('x-define'))
        })

        // x-action[.confirm]="expr"  — wired click. With .confirm, first tap
        // arms (red, "Are you sure?") and second tap within 3s executes;
        // otherwise reverts.
        Alpine.directive('action', (el, { expression, modifiers }, { evaluateLater }) => {
            const exec = evaluateLater(expression)
            if (!modifiers.includes('confirm')) {
                el.addEventListener('click', () => exec())
                return
            }
            let armed = false, timer, orig = el.innerHTML
            el.addEventListener('click', () => {
                if (armed) {
                    exec()
                    armed = false
                    el.innerHTML = orig
                    el.classList.remove('btn-error')
                    clearTimeout(timer)
                } else {
                    armed = true
                    el.innerHTML = 'Are you sure?'
                    el.classList.add('btn-error')
                    timer = setTimeout(() => {
                        armed = false
                        el.innerHTML = orig
                        el.classList.remove('btn-error')
                    }, 3000)
                }
            })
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
    // And the panel-tip kit, which places every drop-down menu at its control.
    if (!window.PanelTip && window.gh?.load) window.gh.load('kits/panel-tip.js')

    // Pinned, so each address is one cacheable answer rather than a redirect
    // to revalidate, and inserted together with async off, so both download at
    // once and still run in order: collapse registers its alpine:init listener
    // before Alpine starts. app/index.html preloads the same two addresses, asked
    // for the same way (node/test/alpine-load.test.mjs holds them equal).
    const ALPINE = [
        'https://unpkg.com/@alpinejs/collapse@3.17.6/dist/cdn.min.js',
        'https://unpkg.com/alpinejs@3.17.6/dist/cdn.min.js',
    ]

    if (!window.Alpine) {
        for (const src of ALPINE) {
            const s = document.createElement('script')
            s.src = src
            s.async = false
            // Without it the browser gives an error thrown in another site's script
            // to nobody ('Script error.'), and every fault in an expression or a tap
            // handler is thrown there. gh-boot.js keeps what it is given.
            s.crossOrigin = 'anonymous'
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
