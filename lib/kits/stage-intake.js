// kits/stage-intake.js: what an arriving thing becomes on the Stage, with no view
// attached (window.StageIntake): a drop, a paste, a dictation or a link's text,
// named by what it holds and put in the store's one array.
//
// ── INTAKE: what an arriving thing becomes, with no view attached ─────────
// The bench mounts on your first visit to the Stage, so intake cannot live
// inside it: anything staged before that visit would have nothing to land in,
// which is why a drop anywhere else in a host app has to reach this module.
//
// This is the intake with the view taken out. It owns the DECISIONS (is this
// text, what is it called, is that line an address rather than prose) and the
// one store array they land in. A host owns the gesture and what to do after:
// The app takes a drop on any view, stages it here, and routes to
// the Stage. Splitting it that way is what lets an app-wide drop work with the
// bench still unmounted, and keeps one answer to "what is a dropped file".
window.StageIntake = (() => {
  // One id source for every local item, since `local:<id>` is the key the stage
  // dedupes and reads by.
  let seq = 0;

  // A name for pasted text, sniffed from its first characters. Everything
  // downstream keys on the extension (the viewer's mode, the destination
  // path, the eventual blob's rendering), so 'pasted.txt' for an HTML
  // document was a small lie that cost a rename on every deposit.
  //
  // THE LIE IN THE OTHER DIRECTION IS WORSE, and it is why json is parsed here
  // rather than sniffed. `/^[{[]/` was also true of a PowerShell script opening
  // `[CmdletBinding()]`, or of a bare script block, and the .json name then sent
  // the paste to the tree view, which has nothing to show for text that is not
  // JSON. Naming a thing wrongly costs a rename; naming it wrongly in a way that
  // routes it to a view it cannot fill costs the reader the content.
  // GIT CHANGE HANDOFF ENVELOPE: an unauthenticated change package carrying
  // metadata and a thin Git bundle. Recognized by schema git-change/1 and bundle payload.
  const isGitChange = (text) => {
    if (typeof text !== 'string') return false;
    // The cheap test first: a large JSON file is not parsed to learn it is no package.
    const s = text.trim();
    if (!s.startsWith('{') || !s.endsWith('}') || !s.includes('git-change/1')) return false;
    try {
      const o = JSON.parse(s);
      return Boolean(o && (o.schema === 'git-change/1' || o.$schema === 'git-change/1') &&
        ((o.payload && o.payload.data) || o.bundle_base64));
    } catch {
      return false;
    }
  };

  const nameForText = (text) => {
    if (isGitChange(text)) {
      try {
        const o = JSON.parse(text);
        return window.StageLink.changeSlug(o.proposed_branch || o.branch) + '.git-change.json';
      } catch {}
    }
    return new Date().toISOString().slice(0, 10) + '-paste.' + extForText(text);
  };

  // THE SNIFF ITSELF, split from the name so a base64 decode can ask what its
  // bytes turned out to be without minting a name it does not want.
  const extForText = (text) => {
    const full = String(text || '');
    const s = full.trimStart().slice(0, 400);
    const delim = delimiterOf(text);
    return /^(<!doctype html|<html)/i.test(s) ? 'html'
      : /^<\?xml|^<[a-z][\w:-]*[\s>]/i.test(s) ? 'xml'
      : isGitChange(full) ? 'git-change.json'
      : isJson(full) ? 'json'
      // Ahead of the grid test, because a multi-line function body can carry a
      // comma per line and would otherwise be renamed into a table.
      : isRowsFn(s) ? 'js'
      // Ahead of the markdown test, because a script's opening `# comment` line
      // is indistinguishable from an H1 to a pattern, and a whole PowerShell
      // file was being renamed .md on the strength of one.
      : isPowerShell(full) ? 'ps1'
      : delim === '\t' ? 'tsv'
      : delim === ',' ? 'csv'
      : /^#{1,6}\s|^---\s*$/m.test(s) ? 'md'
      : 'txt';
  };

  // JSON IS THE ONE FLAVOR HERE THAT CAN BE CHECKED RATHER THAN GUESSED, so it
  // is checked. The first-character guard stays in front of the parse and does
  // two jobs: it keeps a megabyte of prose from being handed to JSON.parse to
  // learn what its first character already said, and it is the definition, since
  // `42` and `"a"` parse perfectly and are not what anyone means by pasting
  // JSON. A parse that fails costs nothing worth measuring, because the parser
  // stops at the first token that disagrees rather than reading to the end.
  const isJson = (text) => {
    const s = String(text || '').trim();
    if (!/^[{[]/.test(s)) return false;
    try { JSON.parse(s); return true; } catch { return false; }
  };

  // POWERSHELL, which is what that json misfire was carrying. It earns a sniff
  // of its own rather than a fall through to .txt: `.ps1` is what the file would
  // be called on disk, it is what the code view highlights from, and it is the
  // only thing that keeps a commented script out of the markdown test.
  //
  // TWO DISTINCT SIGNALS, NOT ONE, and that is the whole guard against a
  // markdown DOCUMENT about PowerShell: prose that names `Get-ChildItem` once
  // trips a single signal, while a real script trips several. Each entry counts
  // once however often it matches, so a page listing ten cmdlets is still one
  // signal. A fenced block settles the question outright in markdown's favour,
  // since ``` is exact markdown and is not PowerShell at all.
  const PS_SIGNALS = [
    /^[ \t]*\[CmdletBinding\s*\(/im,
    /^[ \t]*\[Parameter\s*\(/im,
    /^[ \t]*param\s*\(/im,
    /^[ \t]*(?:function|filter)\s+[A-Za-z]+-[A-Za-z]/im,
    // The automatic variables. `$_` alone is worth a signal; a bare `$name` is
    // not, since shell and PHP write that too.
    /\$(?:_|PSItem|PSScriptRoot|PSCommandPath|PSVersionTable|ErrorActionPreference|args|true|false|null)\b/i,
    // The word operators, which only read as operators after a variable.
    /\$\w+\s+-(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|is|isnot)\b/i,
    // A cmdlet in call position: an approved verb, a hyphen, a capitalised noun.
    /(?:^|[\s|(={])(?:Get|Set|New|Remove|Add|Write|Read|Import|Export|Select|Where|ForEach|Out|Start|Stop|Test|Invoke|Join|Split|Convert|ConvertTo|ConvertFrom|Copy|Move|Rename|Format|Measure|Sort|Group|Clear|Update|Install|Register|Send|Resolve|Restore|Save|Show|Wait|Find|Enter|Exit|Push|Pop)-[A-Z][A-Za-z]+\b/m,
  ];
  const isPowerShell = (text) => {
    const s = String(text || '');
    if (/^```/m.test(s)) return false;
    let n = 0;
    for (const re of PS_SIGNALS) if (re.test(s) && ++n > 1) return true;
    return false;
  };

  // THE DELIMITER A TEXT GRID IS BUILT FROM, or '' when it is not one. Tab is
  // what a spreadsheet range puts on the clipboard as text/plain; comma is what
  // the same data is when it arrives as a file's contents. Both are read: a tab
  // and its equivalent CSV must not open as a table and a wall of text.
  //
  // The test stays as strict as the tab-only one was, since a stray delimiter in
  // prose must not rename the file into a grid: at least two lines, every
  // non-empty line carrying the delimiter, and every one carrying the SAME
  // count. Tab is tried first because a TSV row containing prose commas is
  // common and the reverse is not.
  const DELIMS = ['\t', ','];
  const delimiterOf = (text) => {
    const lines = String(text || '').split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2 || lines.length > 5000) return '';
    for (const d of DELIMS) {
      const n = countOutsideQuotes(lines[0], d);
      if (n > 0 && lines.every(l => countOutsideQuotes(l, d) === n)) return d;
    }
    return '';
  };

  // Delimiters OUTSIDE double quotes, which is the whole reason this is not a
  // regex: `"Social Security, OASI",9448` carries two commas and one field
  // separator, and counting both would make every real CSV with a quoted comma
  // fail the consistency test and fall back to .txt. A doubled "" inside a
  // quoted field is an escaped quote, not a close.
  const countOutsideQuotes = (line, d) => {
    let n = 0, quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (quoted && line[i + 1] === '"') { i++; continue; }
        quoted = !quoted;
      } else if (c === d && !quoted) n++;
    }
    return n;
  };

  // Kept as the boolean it always was, since it is exported and reads better at
  // a call site that only asks whether the thing is a grid.
  const isDelimited = (text) => delimiterOf(text) !== '';

  // A `rows => rows` TRANSFORM, which is the transform workbench's own contract:
  // the parameter is literally named `rows`, so this is specific rather than a
  // general "looks like JavaScript" guess. Worth its own extension because
  // pasting a function is how you RESUME work in that tool rather than start it,
  // and .txt loses that: a named .js opens highlighted and can be recognized as
  // transform-shaped downstream.
  const isRowsFn = (s) =>
    /^(?:\(\s*rows\s*(?:,[^)]*)?\)|rows)\s*=>/.test(s) ||
    /^(?:async\s+)?function\s*[\w$]*\s*\(\s*rows\b/.test(s);

  // Extensions for the clipboard's own MIME types, so a flavor is named for
  // what it is rather than for what the first reader assumed.
  const EXT_FOR_MIME = {
    'text/html': 'html', 'text/plain': 'txt', 'text/rtf': 'rtf',
    'text/csv': 'csv', 'text/uri-list': 'txt', 'application/json': 'json',
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif',
    'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf',
  };

  // EVERY FLAVOR A PASTE CARRIED, not the first one a reader recognized.
  // One copy out of a spreadsheet puts three things on the clipboard at once
  // (the cells as tab-separated text, the same cells as an HTML table, and a
  // picture of the range), and the platform hands all three to the paste
  // event. Several files are several files: only a text flavor is left out for
  // a file of its own type.
  //
  // Only `text/*` and `application/json` can be read as strings; everything
  // else arrives through `files`.
  const flavorsOf = (cd) => {
    if (!cd) return [];
    const out = [], seen = new Set();
    for (const f of (cd.files || [])) {
      const type = f.type || 'application/octet-stream';
      seen.add(type);
      out.push({ kind: 'file', type, file: f, size: f.size });
    }
    for (const t of Array.from(cd.types || [])) {
      if (t === 'Files' || seen.has(t)) continue;
      if (!/^text\//.test(t) && t !== 'application/json') continue;
      let text = '';
      try { text = cd.getData(t) || ''; } catch { continue; }
      if (!text) continue;
      seen.add(t);
      out.push({ kind: 'text', type: t, text, size: text.length });
    }
    return out;
  };

  // WHAT A DROP OR A PASTE CARRIES, taken out of its event at once: the browser
  // empties a DataTransfer when the handler first waits for anything, so a
  // handler that has to wait captures first and hands this on in its place.
  const capture = (dt) => {
    if (!dt || dt.flavors) return dt;
    let text = '';
    try { text = dt.getData?.('text') || ''; } catch { /* a drag carrying no text flavor */ }
    return { files: Array.from(dt.files || []), text, flavors: flavorsOf(dt) };
  };

  // What a flavor should be called once staged. A file keeps its own name
  // when it has a usable extension, since a real dropped file is named by
  // the person who saved it; a clipboard image arrives as a generic
  // "image.png" the platform invented, which is no better than a stamp.
  const nameForFlavor = (fl) => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (fl.kind === 'file') {
      const nm = String(fl.file?.name || '');
      if (nm && /\.[a-z0-9]{1,8}$/i.test(nm) && !/^image\.\w+$/i.test(nm)) return nm;
      return stamp + '-paste.' + (EXT_FOR_MIME[fl.type] || 'bin');
    }
    if (fl.type === 'text/plain') return nameForText(fl.text);
    return stamp + '-paste.' + (EXT_FOR_MIME[fl.type] || 'txt');
  };

  // A DROPPED FILE IS NOT A BINARY JUST BECAUSE IT ARRIVED AS BYTES. Every
  // file intake (drag, browse, paste, share) reaches the stage as an
  // ArrayBuffer, so stamping `isText: false` on that basis alone holds a
  // dropped .md as opaque bytes: nothing to read but a "Not text" note, no
  // diff, no bundle block, and no link to carry it, while pasting the same
  // characters stages them as text.
  //
  // Decided by CAPABILITY, in two questions. A type the viewer renders from
  // its own bytes (image, PDF, workbook) stays bytes, since that path is
  // what makes it open at all. Everything else is offered to a strict UTF-8
  // decode: a decode that throws, or that yields a NUL, is what "binary"
  // means here, which is the same sniff file-review.js applies to a fetched
  // blob. Returns the text, or null for "hold the bytes".
  const textFromBytes = (name, bytes) => {
    if (!bytes || !bytes.length) return bytes ? '' : null;
    if (window.ViewRegistry?.mimeFor?.(extOf(name))) return null;
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return text.includes('\u0000') ? null : text;
    } catch { return null; }
  };

  // An item's key: what dedupe, the reader walk, and `focus` below all
  // address it by. A local item has no repo address, so it answers by id.
  const keyOf = (it) => it.local ? 'local:' + it.id : window.StageLink.fmtItem(it);
  const staged = () => Alpine.store('browser').stage || [];
  // EVERY INTAKE APPENDS, and where an item lands is irrelevant: the reader
  // picks its other side by NAME (compareWith) rather than by position. An
  // intake that took a position instead would be fusing a paste with a
  // selection, which is the one thing an intake must not decide.
  //
  // Two local files never share a name, since the name is where each lands: a
  // taken one is numbered, and the same text under the same name is the file
  // already staged.
  const nameOf = (it) => it.path || it.name;
  const freeName = (name, taken) => {
    if (!taken.has(name)) return name;
    const [, stem, ext] = /^(.*?)((?:\.git-change|\.note)?\.[^./]+)?$/s.exec(name);
    let n = 2;
    while (taken.has(stem + '-' + n + (ext || ''))) n++;
    return stem + '-' + n + (ext || '');
  };
  const localNames = () => new Set(staged().filter(it => it.local).map(nameOf));
  const put = (fresh) => {
    const taken = localNames(), added = [], out = [];
    for (const it of fresh) {
      const twin = it.local && it.isText && [...staged(), ...added].find(x => x.local && x.text === it.text && nameOf(x) === nameOf(it));
      if (twin) { out.push(twin); continue; }
      if (it.local) { it.name = it.path = freeName(nameOf(it), taken); taken.add(it.name); }
      added.push(it); out.push(it);
    }
    if (added.length) Alpine.store('browser').stage = [...staged(), ...added];
    return out;
  };

  // A local TEXT item, built but not staged: the shape a link-carried paste
  // and a decoded bundle both need without the fold.
  const textItem = (name, text) => {
    const isGc = isGitChange(text) || String(name || '').endsWith('.git-change.json');
    return {
      local: true, id: ++seq, name, path: name,
      size: (text || '').length, type: isGc ? 'application/json' : 'text/plain',
      isText: true, text,
      isGitChange: isGc,
    };
  };

  // ── STANDOFF NOTES ────────────────────────────────────────────────────────
  //
  // A comment about a staged file is a FILE, and that is the whole design. It
  // lands in the destination beside its subject, named for it, carrying a
  // pointer back to it, and from there it is content: readable, greppable,
  // promotable, and drained by whatever drains the folder.
  //
  // STANDOFF RATHER THAN INLINE, because inline is not one mechanism. Markdown
  // takes front matter, a CSV takes a leading `#`, and JSON takes no comment at
  // all, which is the case that asked for this. The other inline shape, wrapping
  // the content in an outer object with a slot for the comment, answers only the
  // JSON case and changes what the file IS: a CSV inside it is a quoted string
  // with escaped newlines, an image has to be base64'd, and anything downstream
  // expecting the original gets the wrapper instead.
  //
  // AND NOT THE COMMIT MESSAGE, which was the cheap answer and the wrong one: a
  // commit message is a fact git records ABOUT a write, so the comment would
  // exist everywhere except in the tree the reader is looking at.
  //
  // The name keeps the subject's own deposit-relative path, so the pair lands
  // adjacent whatever the destination layout does with folders, and stripping
  // the suffix is all the pairing a reader or a drain ever needs.
  const NOTE_SUFFIX = '.note.md';
  const subjectPath = (it) => String((it && (it.path || it.name)) || '');
  const noteNameFor = (it) => subjectPath(it) + NOTE_SUFFIX;
  const isNote = (it) => !!(it && it.noteFor);

  // `about:` names the subject by BASENAME, because that is where the note sits
  // once deposited: a note for `lib/gh-api.js` lands at
  // `lib/gh-api.js.note.md`, in the same folder, so a pointer carrying the full
  // path would not resolve from where the note actually is. Standoff annotation
  // resolves relative to itself.
  //
  // `source:` appears only on a note about a ref, and carries the one fact the
  // deposit otherwise destroys: a copied file lands under its own name with no
  // record of the repo and ref it came from.
  const noteDoc = (it, body, today) => {
    const lines = ['---',
                   'about: ' + subjectPath(it).split('/').pop(),
                   'added: ' + (today || new Date().toISOString().slice(0, 10))];
    if (it && !it.local) lines.push('source: ' + keyOf(it));
    lines.push('---', '', String(body || '').trim(), '');
    return lines.join('\n');
  };

  // The body back out of a note, so re-opening the editor shows what was
  // written rather than the front matter wrapped around it. Tolerant of a note
  // that arrived some other way (a `#gz=` link, a hand edit): no front matter
  // means the whole file is the body.
  const noteBody = (text) => {
    const s = String(text || '');
    const m = /^---\n[\s\S]*?\n---\n?/.exec(s);
    return (m ? s.slice(m[0].length) : s).trim();
  };

  // THE ONE FOLD. Every intake ends here: a drop on the bench, a paste
  // flavor, a host's app-wide drop. Returns the items it added, so a caller
  // can open the reader on a single arrival and stay quiet about a batch.
  const take = (d) => {
    if (!d) return [];
    // Dispatch on BYTES, not on a name: a text flavor has a name of its own too
    // (text/html arrives as .html rather than sniffed).
    if (d.file || d.bytes || d.buf) {
      const bytes = d.bytes || (d.buf ? new Uint8Array(d.buf) : null);
      const text = textFromBytes(d.name, bytes);
      // The bytes ride along on a text item too: nothing downstream reads them
      // once `isText` is true, and keeping them means a rename into a
      // renderable extension is still answerable from the original file.
      return put([text === null
        ? { local: true, id: ++seq, name: d.name, path: d.name,
            size: d.size, type: d.type, isText: false, bytes, buf: d.buf }
        : { ...textItem(d.name, text), type: d.type || 'text/plain', size: d.size, bytes, buf: d.buf }]);
    }
    if (d.text != null) {
      // A SIGNED ERRAND RESULT names its errand, so it is staged as that
      // errand's file and the errand panel is told, wherever it was pasted.
      const env = window.Errands?.envelope(d.text);
      if (env) {
        const f = window.Errands.envelopeFile(env);
        // On the store, as `focus` below is: the Stage may not be mounted yet.
        Alpine.store('browser').stageErrand = env.errand;
        return put([{ ...textItem(f.name, f.text), errand: env.errand }]);
      }
      // Text that reads entirely as stage refs, one per line, stages those
      // refs; anything else is prose and becomes a local text item.
      const lines = String(d.text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const refs = lines.map(l => window.StageLink.parseItem(l)).filter(Boolean);
      if (lines.length && refs.length === lines.length) {
        const seen = new Set(staged().map(keyOf)), key = window.StageLink.fmtItem;
        return put(refs.filter(r => !seen.has(key(r)) && seen.add(key(r))));
      }
      // A NAME NOBODY SUPPLIED IS A GUESS, and the row draws it as one. Every
      // other intake carries a name from somewhere real: a dropped file's own,
      // a clipboard flavor's declared MIME type, a `#gz=` payload's. This
      // branch is the only place the extension is the sniff's opinion, and
      // until the row said so a guessed `.json` read exactly like a stated one,
      // so nobody had reason to reach for the rename that would fix it.
      return put([{ ...textItem(d.name || nameForText(d.text), String(d.text)),
                    sniffed: d.sniffed ?? !d.name }]);
    }
    return [];
  };

  // A File, read to bytes and folded in. `as` overrides the File's own name,
  // which a clipboard image needs: the platform invents "image.png" for it,
  // carrying no more meaning than a stamp and colliding with the next one.
  const takeFile = async (file, as) => {
    try {
      const buf = await file.arrayBuffer();
      return take({ file, name: as || file.name, size: file.size, type: file.type,
                    bytes: new Uint8Array(buf), buf });
    } catch {
      Alpine.store('toast')?.('warning', 'Could not read ' + (as || file.name), 'alert-error', 4000);
      return [];
    }
  };

  // Everything a drop carried: its files, else its text. One await, so the
  // caller learns what landed and can act on it.
  const takeDrop = async (dt) => {
    const { files = [], text = '' } = capture(dt) || {};
    const out = [];
    for (const f of files) out.push(...await takeFile(f));
    return files.length || !text ? out : take({ text, size: text.length });
  };

  // One flavor staged, under the name its pill has. A file goes through takeFile
  // so its bytes are read; a text flavor goes through take, which stages ref
  // lines as refs. Plain text has only a sniffed name, unless this module made it.
  const takeFlavor = async (fl) => {
    if (!fl) return [];
    const name = fl.name || nameForFlavor(fl);
    if (fl.kind === 'file') return takeFile(fl.file, name);
    return take({ text: fl.text, size: fl.size, name, sniffed: fl.type === 'text/plain' && !fl.label });
  };

  // EVERY FLAVOR A PASTE CARRIED, named, THE TAKEN ONE INCLUDED. Dropping it
  // would make the bar an ADD list, and choosing between two readings of one
  // copy is the commoner want. The bench derives each chip's state from the
  // stage itself, by the name, so no two share one, and one an earlier file
  // holds is given only to that file pasted again.
  const offerable = (flavors) => {
    const taken = localNames(), here = staged().filter(it => it.local);
    return (flavors || []).map(fl => {
      const own = nameForFlavor(fl);
      const again = fl.text != null && here.some(it => it.text === fl.text && nameOf(it) === own);
      const name = again ? own : freeName(own, taken);
      taken.add(name);
      return { ...fl, name };
    });
  };

  // THE PASTE FOLD, out of the component for the reason the drop's fold left
  // it: the bench mounts on the first visit to the Stage, so a paste on any
  // other view has nothing to land in while the fold lives inside it.
  //
  // Returns what landed and what the paste ALSO carried, and writes the second
  // half to the store, since the offer bar is drawn by a bench that may not
  // exist yet. `editable` is the caller's reading of its own event target: a
  // form field keeps its native paste, and the flavors it cannot hold are
  // offered rather than lost, which is why this still reads the clipboard on
  // the way past.
  const takePaste = async (cd, opts = {}) => {
    const { flavors = [] } = capture(cd) || {};
    if (!opts.editable || !flavors.length) return takeFlavors(flavors, opts);
    // The field keeps text/plain natively, so nothing here is staged and every
    // flavor shows unticked. Listing the one the field took is not a lie: it
    // says what the copy held, which is the bar's other job.
    const offers = offerable(flavors);
    if (opts.offer !== false) Alpine.store('browser').stageOffers = offers;
    return { added: [], offers, native: true };
  };

  // THE BUTTON'S PASTE, for every place no paste EVENT will ever fire. iOS
  // Safari raises one only when an editable is focused, so on a phone the
  // window listener the shell installs has no intake at all and a tap is the
  // whole story; kits/io.js owns the read and its textarea fallback.
  //
  // Same fold as takePaste, different source: that one is handed a
  // clipboardData by the platform, this one goes and asks. Reading the
  // clipboard needs the tap's OWN user activation, so a caller must not await
  // anything before this: io.js is preloaded at boot for exactly that reason,
  // and this throws rather than lazily fetching it, since a lazy fetch here
  // spends the gesture and the failure looks like a clipboard problem.
  const takeClipboard = async (opts = {}) => {
    if (!window.io?.pasteItems) throw new Error('the clipboard kit is not loaded yet');
    return takeFlavors(await window.io.pasteItems(), opts);
  };

  // THE SAME FOLD, HANDED THE FLAVORS RATHER THAN GOING FOR THEM. Split out of
  // takeClipboard for the handoff (kits/stage-handoff.js): a
  // paste taken on a page that is not the app arrives here after a navigation,
  // as flavors parked in storage, with no clipboard left to read and no
  // gesture to ride. Whatever decides what a pasted thing becomes has to be
  // one thing for both routes, so the deciding half is this function and the
  // reading half is the two lines above it.
  //
  // Blob flavors are lifted to File flavors first, since takeFile is what
  // reads bytes and a File is what it takes; io.js hands over a Blob because
  // that is what the clipboard gives it, and the name it lacks is supplied
  // here by nameForFlavor.
  const takeFlavors = async (list, opts = {}) => {
    const flavors = (list || []).map(fl =>
      fl.kind === 'blob'
        ? { kind: 'file', type: fl.type, size: fl.size,
            file: new File([fl.blob], 'clipboard', { type: fl.type }) }
        : fl);
    if (!flavors.length) return { added: [], offers: [] };
    // Taken: the files if there are any, as a drop's are, else the plain text.
    // The rest is a choice on the bar.
    const offers = offerable(flavors), files = offers.filter(f => f.kind === 'file');
    const taken = files.length ? files : [offers.find(f => f.type === 'text/plain') || offers[0]];
    const added = [];
    for (const fl of taken) added.push(...await takeFlavor(fl));
    if (opts.offer !== false) Alpine.store('browser').stageOffers = offers;
    return { added, offers };
  };

  // ── WHAT THE TRANSFORM WORKBENCH COULD DO WITH A STAGED ITEM ──────────────
  //
  // Returns 'bundle', 'rows', 'fn', 'workbook', or '' for nothing. The recognition rides
  // the NAME the intake already chose, because that name is the intake's whole
  // judgment about what arrived and a second, disagreeing sniff here would be a
  // way for the two to drift. So the naming fix above is what makes this
  // trustworthy: before it, a pasted CSV was called .txt and nothing here could
  // have told it from prose.
  //
  // The three kinds are the three ways the workbench can be entered, and they
  // are not equally certain. A BUNDLE is the tool's own output format and
  // nothing else produces it, so recognizing one is exact. ROWS is the data it
  // eats. An FN is a transform to run over rows you do not have yet, which is
  // the loosest of the three and the most interesting, since pasting a function
  // is how work resumes rather than starts.
  //
  // A WORKBOOK is the fourth, and the only one held as bytes. It opens in the
  // reader as the Sheet view, which shows the workbook as Excel draws it; the
  // workbench is the other half, where its sheets become rows to profile,
  // pivot and transform. Each sheet arrives as its own batch (openTransform).
  //
  // Kept by item, since the rows ask at every draw and the answer can take a
  // parse; a rename or new text asks again.
  const kinds = new WeakMap();
  const transformKindOf = (it) => {
    if (!it || !it.local) return '';
    const key = Alpine.raw?.(it) || it, had = kinds.get(key);
    if (had && had.name === it.name && had.text === it.text) return had.kind;
    const kind = kindOf(it);
    kinds.set(key, { name: it.name, text: it.text, kind });
    return kind;
  };
  const KIND_WORDS = { bundle: 'a saved bundle', rows: 'rows', fn: 'a transform', workbook: 'a workbook' };
  const kindOf = (it) => {
    const ext = extOf(it.name);
    if (!it.isText && it.bytes && window.ViewRegistry?.isWorkbook?.(ext)) return 'workbook';
    if (!it.isText || typeof it.text !== 'string') return '';
    if (ext === 'js') return isRowsFn(it.text.trimStart().slice(0, 400)) ? 'fn' : '';
    if (ext === 'csv' || ext === 'tsv') return 'rows';
    if (ext !== 'json') return '';
    const s = it.text.trimStart();
    if (s[0] === '[') return window.ViewRegistry?.isRowArray?.(s) ? 'rows' : '';
    if (s[0] !== '{') return '';
    try {
      const o = JSON.parse(s);
      // The workbench's own test on itself (processText): a `fn` or `fn_<name>`
      // key holding a gzipped source string is what makes an object a bundle.
      return Object.keys(o).some(k => (k === 'fn' || k.startsWith('fn_')) && typeof o[k] === 'string')
        ? 'bundle' : '';
    } catch { return ''; }
  };

  // ── WHAT CAN BE READ OUT OF MARKUP ────────────────────────────────────────
  //
  // A copy off a web page splits across two clipboard flavors and the split is
  // unhelpful in both directions: `text/plain` carries every link's label and
  // not one of its addresses, and `text/html` carries the addresses inside
  // markup nobody wants to read. Both were stageable and neither answered "just
  // give me the links", which is a common thing to want and took several steps
  // to get.
  //
  // THAT ASK IS ANSWERED BY THE GENERAL CASE, not by a tool of its own:
  // converting the markup to markdown carries every link as `[text](url)`
  // already, in its own context, and one derivation that generalizes beats two
  // where the second is a reduction of the first. What that costs is the
  // reduction itself, a bare list with the prose stripped out, and nothing
  // wants it often enough to earn a second pill and a second reader of html.
  const extOf = (name) => String(name || '').split('.').pop().toLowerCase();
  const MARKUP_EXT = new Set(['html', 'xml']);
  const isMarkup = (name) => MARKUP_EXT.has(extOf(name));

  // What a derivation is called: the source's own name with its extension
  // swapped for `-<tag>.md`, so the pair reads as a pair in the staged list.
  // The tag is never dropped, even where `-markdown.md` looks redundant: a
  // plain-text paste opening with a heading is already named `.md` by
  // nameForText, and two different items under one name is worse than a long
  // one.
  const derivedName = (name, tag, ext) => {
    const s = String(name || 'paste');
    const dot = s.lastIndexOf('.');
    return (dot > 0 ? s.slice(0, dot) : s) + '-' + tag + '.' + (ext || 'md');
  };

  // A MARKDOWN FILE THIS STAGE MADE OPENS RAW, where every other `.md` in the
  // app renders. READ_MODE's rule is right for a document, whose question is
  // what it SAYS; a conversion is a payload, and its question is what it IS,
  // since the reason to make one is to copy the text somewhere else. Rendering
  // it puts a mode switch between the reader and the thing they asked for.
  // Keyed on the name derivedName minted, which is a closed loop: this module
  // is the only producer of that suffix and the stage's own reader is the only
  // consumer.
  const RAW_TAG = '-markdown.md';
  const opensRaw = (name) => String(name || '').endsWith(RAW_TAG);

  // ── BASE64, BOTH WAYS ─────────────────────────────────────────────────────
  //
  // `btoa` is a BYTE encoder, not a text one: it throws on any code point above
  // 255, so `btoa` of a pasted document fails on the first smart quote.
  // GH.toBase64 encodes text as UTF-8 and takes bytes as they are, chunked
  // because a megabyte spread into fromCharCode is past the argument-count
  // limit; the pair here names it once for the pills. Bytes are for a pasted
  // screenshot, which is the case base64 exists for.
  const b64OfText = (text) => window.GH.toBase64(String(text || ''));
  const b64OfBytes = (bytes) => window.GH.toBase64(bytes);

  // WHAT A BASE64 TEXT DECODES TO, or null when it is not base64 at all. One
  // function rather than a test and a converter, so the two cannot disagree
  // about what valid means: an item the menu offers has already been decoded.
  //
  // Three gates, and a false positive is the cost each one is paying down. The
  // ALPHABET (url-safe accepted, since that is what half the world emits) and a
  // LENGTH that is a multiple of four, which is what the padding is for and what
  // rules out most prose; a floor of 16 characters, below which a word like
  // `deadbeef` qualifies on arithmetic alone; and a decode that lands on
  // something NAMEABLE, meaning text, or bytes whose first four say what file
  // they are. Unknown binary is refused rather than staged as `.bin`, since
  // "here are some bytes" is not an answer anybody asked the menu for.
  //
  // A `data:<mime>;base64,` URI is read too, and its mime is better than any
  // sniff: it is what the encoder said the bytes were. That is the whole reason
  // the prefix is worth recognizing rather than the arithmetic, which the
  // payload would pass on its own.
  const B64_CHARS = /^[A-Za-z0-9+/\-_]+={0,2}$/;
  const DATA_URI = /^data:([^;,]*)(;[^,]*)?;base64,/i;

  // First bytes -> extension. Short on purpose: these are the things somebody
  // actually base64s, and a longer table would be guessing at the tail.
  const MAGIC = [
    [[0x89, 0x50, 0x4e, 0x47], 'png', 'image/png'],
    [[0xff, 0xd8, 0xff], 'jpg', 'image/jpeg'],
    [[0x47, 0x49, 0x46, 0x38], 'gif', 'image/gif'],
    [[0x25, 0x50, 0x44, 0x46], 'pdf', 'application/pdf'],
    [[0x50, 0x4b, 0x03, 0x04], 'zip', 'application/zip'],
  ];
  const sniffBytes = (bytes) => {
    for (const [sig, ext, mime] of MAGIC) {
      if (sig.every((b, i) => bytes[i] === b)) return { ext, mime };
    }
    // RIFF....WEBP: the tell is at offset 8, past a length nothing else reads.
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) {
      return { ext: 'webp', mime: 'image/webp' };
    }
    return null;
  };

  const base64Info = (input) => {
    let s = String(input || '').trim();
    let mime = '';
    const uri = s.match(DATA_URI);
    if (uri) { mime = (uri[1] || '').toLowerCase(); s = s.slice(uri[0].length); }
    s = s.replace(/\s+/g, '');
    if (s.length < 16 || s.length % 4 !== 0 || !B64_CHARS.test(s)) return null;
    let bytes;
    try { bytes = window.GH.decodeBytes(s); } catch { return null; }
    // Text first, since a decode that reads as a document is the common case and
    // the one the sniff table says nothing about.
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (!/\u0000/.test(text)) return { bytes, text, mime: mime || 'text/plain', ext: extForText(text) };
    } catch { /* not text: fall through to the bytes */ }
    const hit = sniffBytes(bytes);
    const ext = mime ? (EXT_FOR_MIME[mime] || (hit && hit.ext)) : (hit && hit.ext);
    return ext ? { bytes, text: null, mime: mime || (hit && hit.mime) || '', ext } : null;
  };
  const looksBase64 = (text) => base64Info(text) !== null;

  // ── MARKDOWN, WHICH IS WHAT A DERIVATION SHOULD BE ───────────────────────
  //
  // Copying out is the whole errand, so a derivation has to be a thing you can
  // paste. Markdown renders a converted page as a tappable list (READ_MODE
  // sends `.md` to preview), its raw mode is `- [text](url)` lines that paste
  // anywhere, and it generalizes past links, because markdown is what ANY html
  // is worth converting into. A `.csv` of `text,url` is the anti-pattern here,
  // reasoned from the machinery rather than the reader: it opens as a
  // filterable table and `transformKindOf` calls it rows, and none of that is
  // something you can copy out and use.
  //
  // THE HOST BRINGS THE LIBRARY, the same contract the transform workbench
  // states: this owns the decisions (which options, which plugins) and throws
  // rather than fetching, because a lazy fetch inside a tap spends the gesture
  // and then reports the loss as something else. Turndown rather than a
  // hand-rolled walk, since nested lists, code blocks, emphasis and the
  // difference between a `<br>` and a paragraph are a tarpit a 27 KB library is
  // already out of; the GFM plugin is what turns a pasted web-page TABLE into a
  // table rather than a run of cells, which is the case text/plain loses worst.
  const mdOf = (html) => {
    if (!window.TurndownService) throw new Error('the markdown converter is not loaded yet');
    const td = new window.TurndownService({
      headingStyle: 'atx', hr: '---', bulletListMarker: '-',
      codeBlockStyle: 'fenced', linkStyle: 'inlined',
    });
    if (window.turndownPluginGfm) td.use(window.turndownPluginGfm.gfm);
    return td.turndown(String(html || '')).trim() + '\n';
  };

  // ASK THE STAGE TO OPEN ON AN ITEM, through the store rather than by a call.
  // The bench mounts lazily, so a host routing to the Stage from elsewhere has
  // nothing to call yet: it names the item here, and the stager reads the key
  // when it mounts, or on the spot when it is already up, and clears it.
  const focus = (it) => { Alpine.store('browser').stageFocus = it ? keyOf(it) : ''; };
  // AND TO AIM IT, by the same route: the bench takes the destination when it
  // mounts, or on the spot.
  const aim = (spec) => { Alpine.store('browser').stageAim = spec; };

  return { take, takeFile, takeDrop, takePaste, takeClipboard, takeFlavors, takeFlavor, offerable, focus, aim,
           keyOf, textItem, noteNameFor, noteDoc, noteBody, isNote,
           capture, put, flavorsOf, nameForFlavor, nameForText, isDelimited,
           delimiterOf, isRowsFn, isJson, isPowerShell, isGitChange, transformKindOf, KIND_WORDS, textFromBytes, extOf,
           derivedName, opensRaw, mdOf, isMarkup, extForText,
           b64OfText, b64OfBytes, looksBase64, base64Info, sniffBytes };
})();
