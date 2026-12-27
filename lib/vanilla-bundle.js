// Idempotency guard: vanilla-bundle is now auto-loaded on every page
// and also injected into frames, so only install if not already present.
if (!window.__vanilla_bundle_loaded) {
  window.__vanilla_bundle_loaded = true

// ── select + read ──
window.ea = (sel, cb = el => el) =>
  [...document.querySelectorAll(sel)].map(cb)

window.el = new Proxy({}, { get: (_, k) => node => node[k] })

// ── id / data-ui lookup ──
const dash  = s => s.replace(/[A-Z]/g, c => '-' + c.toLowerCase())
const camel = s => s.replace(/-+(.)/g, (_, c) => c.toUpperCase())

// ids.fooBar → getElementById('foo-bar'). Keyed, so `const { a, b } = ids` is
// order-independent. The then/symbol guard keeps the proxy await-safe.
window.ids = new Proxy({}, {
  get: (_, k) => typeof k === 'string' && k !== 'then'
    ? document.getElementById(dash(k))
    : undefined
})

// ui(root).fooBar → root.querySelector('[data-ui="foo-bar"]'). Scoped and not
// id-unique, so the same name can repeat across component instances.
window.ui = (root = document) => new Proxy({}, {
  get: (_, k) => typeof k === 'string' && k !== 'then'
    ? root.querySelector(`[data-ui="${CSS.escape(dash(k))}"]`)
    : undefined
})

// grab(root) → eager { fooBar: el } snapshot of every [id] under root.
window.grab = (root = document) => Object.fromEntries(
  [...root.querySelectorAll('[id]')].map(el => [camel(el.id), el]))

// ── esc: text on its way into markup ──
// The other half of the branded-HTML decision below. html(markup) says "this is
// markup, place it as nodes"; esc(text) says "this is text, make it inert as
// markup". Between them, every string concatenated into innerHTML has been
// through one or the other, which is what lets tpl's interpolations stay raw.
//
// ESCAPE ONLY, and all five characters, so one helper is safe in a text node
// and inside a quoted attribute alike. Escaping the quotes costs nothing in
// text (&quot; renders as ") and it retires the judgment each call site was
// otherwise making about which context its string lands in. Five local copies
// of this function were each making that judgment separately, to three
// different answers (tracker: consolidate-escape-helpers-gxverk).
//
// It does NOT decode entities first, though the rule it replaces prescribed
// exactly that. Whether a source's "&amp;" is an encoded ampersand or five
// literal characters cannot be read off the string, so a helper that decodes
// every data-derived value corrupts the second case silently. Decoding is a
// property of the SOURCE: it belongs once, at the ingestion boundary where the
// provider's behaviour is known, and it is recorded there. No source ingested
// here needs it today.
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
window.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESCAPES[c])

// ── plural: a count and its noun ──
//   plural(1, 'file')                1 file
//   plural(1200, 'file')             1,200 files
//   plural(3, 'branch', 'branches')  3 branches
window.plural = (n, one, many = one + 's') => (n ?? 0).toLocaleString() + ' ' + (n === 1 ? one : many)

// ── hasWords: whether a row holds every word of what was typed ──
//   const hit = hasWords(q)
//   rows.filter((r) => hit(r.title, r.path))
// In any order, in any of the texts, and in either case. No word typed is held
// by every row.
window.hasWords = (query) => {
  const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  return (...texts) => {
    if (!words.length) return true
    const text = texts.flat().join('\n').toLowerCase()
    return words.every((w) => text.includes(w))
  }
}

// ── h: one element, its attributes and its children ──
//   h('button', { class: 'btn', onClick: go }, h('i', { class: 'ph ph-x' }), 'Close')
// `text` and `html` fill it, `on…` with a function listens, and any other name
// is an attribute, left out where the value is null or false. Children may be
// nested lists; null and false are left out, so `cond && h(…)` reads as it looks.
window.h = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue
    if (k === 'text') n.textContent = v
    else if (k === 'html') n.innerHTML = v
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v)
    else n.setAttribute(k, v)
  }
  n.append(...kids.flat(Infinity).filter(x => x != null && x !== false))
  return n
}

// ── mountTemplate: a component's markup, placed and started ──
//   init() { mountTemplate(this) }                    this.template, as it is now
//   init() { mountTemplate(this, html, () => …) }     `then` runs on the drawn page
// Alpine starts the markup on the next tick, once init() has returned. An
// element gone by then is left alone: its scope is popped, and every expression
// in the markup would throw. Until it starts the markup is out of sight, since it holds
// every state of the view at once.
window.mountTemplate = (view, html = view.template, then) => {
  const el = view.$el
  el.innerHTML = html
  el.style.visibility = 'hidden'
  view.$nextTick(() => { el.style.visibility = ''; if (el.isConnected) { window.Alpine.initTree(el); then?.() } })
}

// ── viewParts: a component's parts in files of their own ──
//   const own = { …the component… }
//   return viewParts(own, 'alpineComponents/stage.js', {
//     reader: { path: 'kits/stage-reader.js', ns: 'StageReader', what: 'The reader', doors: ['readerAt'] } })
// A part's file sets window[ns] to { members(shared), seats(shared) }. openPart(key) runs
// the file the first time it is asked and lays the members on the component, so `this` is
// the component in every file. It answers whether the part is open, once its markup is
// drawn. partIn[key] says so too. seats() is that markup by name, and the component's
// template has the places:
//   ${partSeat(table, 'reader', 'reader', 'readerAt(0)')}
// which also says there why a part did not load, with a button that makes that
// call again. Without a part's key and its call, a place says nothing.
// The component's own markup has an x-ref too: one asked for its $refs before it has
// any is given none from then on, and a part's come with the part.
// In the table:
//   needs  the parts whose members this one uses, opened with it; two may need each other
//   doors  its methods another file calls first: the call opens the part, then runs
//   taps   doors a pointer opens: an event is handed on with the element it was heard on,
//          which it forgets before the part is open, and the last tap alone runs
//   rests  its methods with nothing to do until then, but to drop a tap that waits
//   ahead  library files it will ask for itself, started beside its own
// A part that did not load is said in a toast, partErr[key] keeps why, and the next
// ask tries again. A member another file sets, or reads before the part is open,
// stays on the component.
// joinPart(key) opens a part at once if its files have run, and says whether it is open.
// The launcher (alpineComponents/fab.js) also gives its own way to read a file, what to say
// of one that did not come (`failed`, whose answer partErr keeps), and what follows a part's
// joining.
window.viewParts = (own, where, table, shared, { load, failed, joined } = {}) => {
  const files = new Map(), asks = new Map(), live = () => window.Alpine.reactive(own)
  const file = async (path) => window.gh?.load?.(path, { retry: true })
  const here = (key) => !!window[table[key].ns]?.members
  // A part and each it needs, each once.
  const reach = (key, out = []) => {
    if (!out.includes(key)) { out.push(key); for (const k of table[key].needs || []) reach(k, out) }
    return out
  }
  load ??= file
  failed ??= (key, e) => {
    const why = window.GH.why(e), what = table[key].what
    window.__note?.(e, { where, why: what + ' did not load' })
    window.Alpine.store('toast')?.('warning', what + ' did not load: ' + why, 'alert-error', 5000)
    return why
  }
  // One try at a time, and another after a failure.
  const once = (tries, key, make) => {
    if (tries.has(key)) return tries.get(key)
    live().partErr[key] = ''
    tries.set(key, make(key).catch((e) => {
      tries.delete(key)
      live().partErr[key] = failed(key, e)
      return false
    }))
    return tries.get(key)
  }
  const bring = async (key) => {
    const { path, ns, ahead = [] } = table[key]
    for (const p of ahead) file(p).catch(() => {})   // the part says it, when it asks
    await load(path, () => here(key))
    if (!here(key)) throw new Error(path + ' set no window.' + ns)
    return true
  }
  const open = async (key) => {
    const [mine, ...up] = await Promise.all(reach(key).map(k => once(files, k, bring)))
    if (mine && up.includes(false)) throw new Error('a part it needs did not load')
    if (!mine || !own.joinPart(key)) { asks.delete(key); return false }
    return true   // drawn before a caller hears it: joining queued Alpine's drawing first
  }
  own.partIn = {}
  own.partSeats = {}
  own.partErr = {}
  // The markup follows its place, once: the effect that asks runs again when a name
  // the markup read as it started changes.
  own.drawPart = (el, html) => {
    if (!html || el._partDrawn) return
    el._partDrawn = true
    const box = document.createElement('template')
    box.innerHTML = html
    const nodes = [...box.content.childNodes]
    window.Alpine.mutateDom(() => {
      el.after(...nodes)
      for (const n of nodes) if (n.nodeType === 1) window.Alpine.initTree(n)
    })
  }
  own.joinPart = (key) => {
    const fresh = reach(key).filter(k => !own.partIn[k]), view = live(), part = (k) => window[table[k].ns]
    if (!fresh.every(here)) return false
    for (const k of fresh) for (const [name, d] of Object.entries(Object.getOwnPropertyDescriptors(part(k).members(shared)))) {
      view[name] = d.value   // through the reactive view, so what has read the name draws again
      if (d.get) Object.defineProperty(own, name, d)
    }
    for (const k of fresh) { Object.assign(view.partSeats, part(k).seats?.(shared)); view.partIn[k] = true }
    if (joined) fresh.forEach(joined)
    return true
  }
  own.openPart = (key) => once(asks, key, open)
  for (const [key, { doors = [], taps = [], rests = [] }] of Object.entries(table)) {
    let last = null
    for (const name of doors) own[name] = async function (...args) { if (await own.openPart(key)) return this[name](...args) }
    for (const name of taps) own[name] = async function (...args) {
      const mine = last = {}, given = args.map(a => a?.currentTarget ? { currentTarget: a.currentTarget, target: a.target, type: a.type } : a)
      if (await own.openPart(key) && last === mine) return this[name](...given)
    }
    for (const name of rests) own[name] = () => { last = null }
  }
  return own
}

window.partSeat = (table, seat, key = '', again = '') => `<template data-part-seat="${seat}" x-effect="drawPart($el, partSeats.${seat})"></template>${key && `
                <div x-show="partErr.${key}" x-cloak class="flex flex-wrap items-center gap-2 text-base text-error" data-part-error>
                  <span x-text="partErr.${key} &amp;&amp; '${table[key].what} did not load: ' + partErr.${key}"></span>
                  <button type="button" @click="${again}" class="btn btn-xs">Try again</button></div>`}`

// ── loadAsset: a library's script or stylesheet, by its address ──
// One request however many ask, and another after a failure. It settles once a
// script has run, and rejects with the file's name.
const assets = new Map()
window.loadAsset = (url) => {
  if (!assets.has(url)) assets.set(url, new Promise((done, fail) => {
    const css = url.includes('.css'), el = document.createElement(css ? 'link' : 'script')
    Object.assign(el, css ? { rel: 'stylesheet', href: url } : { src: url })
    el.onload = () => done()
    el.onerror = () => { assets.delete(url); el.remove(); fail(new Error(url.split('/').pop() + ' did not load')) }
    document.head.appendChild(el)
  }))
  return assets.get(url)
}

// ── markdownHtml: Markdown on its way into markup ──
// The one route from Markdown to HTML on a page. marked passes inline HTML
// through, so an <img onerror> or a javascript: link in a repo file, a PR body
// or a pasted note would run on the origin whose localStorage holds the GitHub
// token. The result therefore always goes through DOMPurify. Where marked or
// DOMPurify is missing, what comes back is the text itself, escaped: never raw
// markup. node/test/markdown-sanitize.test.mjs refuses any other marked call
// under lib/, app/ and pages/.
//
//   markdownHtml(src)                    -> blocks
//   markdownHtml(src, { inline: true })  -> a sentence, with no <p> around it
//   markdownHtml.ready()                 -> whether both libraries are loaded
//   await markdownHtml.load()            -> loads them, where they are not
//   markdownHtml.line('**a** `b`')       -> a line's few marks, with neither library
//
// `src` is text, or an array of marked's own tokens. `config` is DOMPurify's. A
// <style> in the text is always dropped: it would style the page around it.
// `marked` and `DOMPurify` are for a caller outside a page. The libraries are
// large and few pages render Markdown, so the caller asks for them.
window.markdownHtml = (src, o = {}) => {
  const marked = o.marked || window.marked, purify = o.DOMPurify || window.DOMPurify
  const tokens = Array.isArray(src)
  if (!marked?.parse || !purify?.sanitize) {
    const text = window.esc(tokens ? src.map(t => t.raw).join('') : src)
    return o.inline ? text : '<pre class="whitespace-pre-wrap">' + text + '</pre>'
  }
  const text = tokens ? '' : String(src ?? '')
  const html = tokens ? marked.parser(src) : o.inline ? marked.parseInline(text) : marked.parse(text)
  return purify.sanitize(html, { ...o.config, FORBID_TAGS: [...(o.config?.FORBID_TAGS || []), 'style'] })
}
window.markdownHtml.ready = () => !!(window.marked?.parse && window.DOMPurify?.sanitize)
window.markdownHtml.load = () => Promise.all([
  window.marked || window.loadAsset('https://cdn.jsdelivr.net/npm/marked@18.4.1/lib/marked.umd.js'),
  window.DOMPurify || window.loadAsset('https://cdn.jsdelivr.net/npm/dompurify@3.5.1/dist/purify.min.js'),
])
// `code`, [label](http…), **bold** and *italic* over escaped text, for a row or a
// tip drawn before the libraries could load. A code span is set aside first, so a
// mark inside one stays as written. `code` and `a` are their classes.
window.markdownHtml.line = (text, { code = 'font-mono text-[0.9em]', a = 'link link-primary' } = {}) => {
  const spans = []
  return window.esc(String(text ?? '')).replace(/`([^`]+)`/g, (_, c) => '\0' + (spans.push(c) - 1) + '\0')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, `<a href="$2" class="${a}" target="_blank" rel="noopener">$1</a>`)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:]|$)/g, '$1<em>$2</em>')
    .replace(/\0(\d+)\0/g, (_, i) => `<code class="${code}">${spans[i]}</code>`)
}

// ── branded HTML: a string value fill places as markup, not text ──
// html(markup) tags a String wrapper with a module-local symbol. It coerces to
// its markup everywhere a string is expected (interpolation, join, innerHTML),
// so producers keep composing by concatenation; fill (below) tests the brand to
// parse and place it as nodes instead of escaping it. Producer and consumer
// share this file, so the brand is a plain local Symbol — no shared global.
const HTML = Symbol('webtools.html')
window.html = markup => {
  const h = new String(markup)
  h[HTML] = true
  return h
}

// ── html presets: daisyUI/Tailwind-configured branded values ──
// The base html() above is style-neutral plumbing; these methods are not — they
// emit daisyUI/Tailwind class strings, so the host page must load that CSS. Each
// hangs off window.html and mints a branded value via html(), so html('<raw>')
// and html.btn(...) yield the same kind of thing. `mods` is an array of short
// tokens (e.g. ['xs','bottom']); recognized tokens map to classes, the rest are
// ignored — pass [] for defaults. For Alpine-flavored decorators that wire
// behavior instead of returning fragments, see x-lines/x-btn/x-toolbar in
// alpine-bundle.js.
const sz  = mods => ['xs', 'sm', 'md', 'lg', 'xl'].find(s => mods.includes(s))
const pos = mods => ['top', 'bottom', 'left', 'right'].find(p => mods.includes(p)) || 'bottom'
const gap = mods => ['gap-0', 'gap-1', 'gap-2', 'gap-3', 'gap-4'].find(g => mods.includes(g)) || 'gap-0'

const txt = mods => [
  sz(mods) && `text-${sz(mods)}`,
  ['left', 'center', 'right'].find(a => mods.includes(a)) && `text-${['left', 'center', 'right'].find(a => mods.includes(a))}`,
  mods.includes('bold')     && 'font-bold',
  mods.includes('semibold') && 'font-semibold',
  mods.includes('italic')   && 'italic',
  mods.includes('mono')     && 'font-mono',
  mods.includes('muted')    && 'opacity-60'
].filter(Boolean).join(' ')

// Single daisyUI button. Markup only — wire behavior separately.
window.html.btn = (mods, label) => {
  const variant = ['primary','secondary','accent','info','success','warning','error',
    'ghost','outline','soft','neutral'].find(v => mods.includes(v))
  const classes = ['btn', sz(mods) && `btn-${sz(mods)}`, variant && `btn-${variant}`]
    .filter(Boolean).join(' ')
  return window.html(`<button class="${classes}">${label}</button>`)
}

// Stacked column of single-line items.
window.html.lines = (mods, arr) => {
  const cls = ['flex flex-col', gap(mods), txt(mods)].filter(Boolean).join(' ')
  return window.html(`<div class="${cls}">${arr.map(s => `<div>${s}</div>`).join('')}</div>`)
}

// Horizontal toolbar wrapper. `mods` reserved for future use.
window.html.toolbar = (mods, ...items) =>
  window.html(`<div class="flex gap-2 items-center justify-between mb-2">${items.join('')}</div>`)

// Full-screen modal. Caller provides the inner box content.
window.html.modal = (inner) => window.html(`
  <dialog class="modal">
    <div class="modal-box w-full max-w-[95%] h-[80vh] p-0 shadow-lg flex flex-col overflow-hidden rounded-lg">
      ${inner}
    </div>
    <form method="dialog" class="modal-backdrop"><button>close</button></form>
  </dialog>`)

// ── structural write ──
// function → run, array → run each on the matched el, branded HTML → parse +
// place as nodes, object → assign, else → text
window.fill = (root, spec) =>
  Object.entries(spec).forEach(([sel, v]) =>
    root.querySelectorAll(sel).forEach(
      typeof v === 'function' ? v
      : Array.isArray(v)      ? el => v.forEach(f => f(el))
      : v?.[HTML]             ? el => el.replaceChildren(node('' + v))
      : typeof v === 'object' ? el => Object.assign(el, v)
      : el => el.textContent = v))

// ── callback helpers: the non-property writes ──
window.attr   = (k, v)  => el => (el.setAttribute(k, v), el)
window.cls    = (k, on) => el => (el.classList.toggle(k, on), el)
window.listen = (ev, f) => el => (el.addEventListener(ev, f), el)
window.data   = obj     => el => (Object.assign(el.dataset, obj), el)

// ── tpl: build rows into markup, then place ──
// Bare tpl`…`(rows)(el) parses the markup and replaceChildren's it — the
// superset placement, preserving context-sensitive nodes (<tr>, <option>) that
// bare innerHTML would drop. .append / .prepend are the other two placements.
// Scope is element containers; for a raw-text target (textarea/style/title) set
// text via fill or .value/.textContent. Interpolations are raw: the caller
// escapes, with esc() above.
const node = h => {
  const t = document.createElement('template')
  t.innerHTML = h
  return t.content
}
const build = (strings, ...fns) => rows =>
  rows.map(row => strings.reduce((s, seg, i) =>
    s + seg + (typeof fns[i] === 'function' ? fns[i](row) : fns[i] ?? ''), '')).join('')

const verb = method => (...a) => rows => el => el[method](node(build(...a)(rows)))
window.tpl = verb('replaceChildren')
window.tpl.append  = verb('append')
window.tpl.prepend = verb('prepend')

// ── events ──
window.on = (root, type, fn) =>
  (root.addEventListener(type, fn), root)

window.route = (root, type, routes) =>
  on(root, type, e => {
    for (const [sel, fn] of Object.entries(routes)) {
      const match = e.target.closest(sel)
      if (match) return fn(e, match)
    }
  })

// ── saveFile: a download ──
// `data` is a Blob, text or bytes. The address outlives the click by a minute,
// since a phone may ask before it reads it.
window.saveFile = (data, name, type = 'application/octet-stream') => {
  const { URL, Blob } = window
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }))
  const a = window.h('a', { href: url, download: name, hidden: '' })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// ── clipboard ──
// The hidden-textarea write, for a context with no clipboard API or one that
// refused it, answering whether the browser reported the copy. The one copy
// of the recipe (node/test/clipboard-one-owner.test.mjs).
const copyLegacy = (text) => {
  const t = document.createElement('textarea')
  t.value = text
  t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;'
  document.body.appendChild(t)
  t.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch (e) {}
  t.remove()
  return ok
}

// copy(value), for the console: writes it, logs it once and gives back the text.
window.copy = (v) => {
  const text = typeof v === 'string' ? v : JSON.stringify(v, null, 2)
  window.copy.text(text)
  console.log(text)
  return text
}
window.copy.legacy = copyLegacy

// copy.text(text) → a promise of whether the text reached the clipboard, for a
// button that says so. Call it straight from the click: Safari counts an await
// before the write against the gesture. A page without focus waits for the next
// click on it, and a newer copy ends that wait with false.
let waiting = null
const write = async (text) => {
  const { clipboard } = window.navigator
  if (clipboard && window.isSecureContext) {
    try { await clipboard.writeText(text); return true } catch (e) { /* refused: the older way */ }
  }
  return copyLegacy(text)
}
window.copy.text = (text) => {
  waiting?.(false)
  waiting = null
  if (document.hasFocus()) return write(text)
  console.log('Click the page to copy')
  return new Promise((done) => {
    const listening = new AbortController()
    waiting = (answer) => { listening.abort(); done(answer) }
    document.addEventListener('click', () => { const answer = waiting; waiting = null; answer(write(text)) },
      { once: true, signal: listening.signal })
  })
}
}
