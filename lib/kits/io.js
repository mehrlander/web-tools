// io.js — user data in and out of the page: file download and the clipboard.
// JSZip loads lazily, only when saveZip is called. Exposes window.io.
//
//   io.save(data, filename, type)         // download a Blob or typed array
//   io.saveJson(data, filename, space)    // download as JSON
//   await io.saveZip([{ path, data }], filename)
//   await io.copy(text)                   // window.copy.text, vanilla-bundle.js
//   await io.paste()                      // clipboard read → string
//   await io.pasteItems()                 // every clipboard flavor → items[]
//
// paste() tries three branches in order. When the page lacks focus it waits for
// the next click on the page and retries. Next is navigator.clipboard in a
// secure context. Last is a hidden textarea with execCommand. It throws 'Paste
// unavailable in this context' when all three fail, as on Firefox desktop,
// where readText is gated and execCommand('paste') is blocked.
// Call paste() directly from the click handler: wrapping it in setTimeout may
// break the user-gesture chain on iOS 16+.
// A newer request replaces an older focus wait: the older paste rejects with
// AbortError. pasteItems shares the wait, including cancellation by a newer
// rich clipboard read.
(() => {
  let jszipMod;

  const loadZip = async () => {
    if (typeof JSZip !== 'undefined') return JSZip;
    jszipMod ??= await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm').then(m => m.default);
    return jszipMod;
  };

  const triggerDownload = (blob, filename) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 150);
  };

  let pendingClick = null;
  const cancelClick = () => {
    const pending = pendingClick;
    if (!pending) return;
    pendingClick = null;
    pending.controller.abort();
    pending.reject(new DOMException('Paste superseded by a newer request', 'AbortError'));
  };

  const afterClick = (run) => new Promise((resolve, reject) => {
    const controller = new AbortController();
    const pending = { controller, resolve, reject };
    pendingClick = pending;
    document.addEventListener('click', () => {
      if (pendingClick !== pending) return;
      pendingClick = null;
      controller.abort();
      // Start the clipboard operation in the click's user activation. Resolve
      // with its promise so a failed paste rejects the waiting caller too.
      try { resolve(run()); } catch (err) { reject(err); }
    }, { once: true, signal: controller.signal });
  });

  // THE TEXTAREA PASTE, and the one rule it has to follow: READ THE VALUE, do
  // not ask execCommand whether it worked. On iOS `execCommand('paste')`
  // returns false and pastes anyway, because the actual read happens behind the
  // edit-menu pill the platform puts up; gating on the return value meant every
  // iOS paste resolved null and surfaced as "Paste unavailable in this
  // context", which is a sentence about the browser rather than about what
  // happened. The recipe is the ios-clipboard skill's, which was measured on a
  // device rather than reasoned about.
  //
  // The attributes each earn their keep: the element must be focusable, so
  // display:none and visibility:hidden are out and offscreen-plus-transparent
  // is in; `inputmode="none"` keeps the soft keyboard down; and it must NOT be
  // readonly, which focuses fine and then pastes empty. The nested timeouts let
  // focus settle and the paste land before the read.
  //
  // Empty resolves as null rather than '', so a caller can tell "nothing came
  // back" from "the clipboard holds an empty string" and fall through honestly.
  const fallbackPaste = () => new Promise((resolve, reject) => {
    const ta = document.createElement('textarea');
    ta.setAttribute('inputmode', 'none');
    ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0;';
    document.body.appendChild(ta);
    ta.focus();
    setTimeout(() => {
      try { document.execCommand('paste'); }
      catch (err) { ta.remove(); reject(err); return; }
      setTimeout(() => {
        const value = ta.value;
        ta.remove();
        resolve(value || null);
      }, 50);
    }, 0);
  });

  const io = {
    save: (data, filename = 'download.bin', type = 'application/octet-stream') => {
      const blob = data instanceof Blob ? data : new Blob([data], { type });
      triggerDownload(blob, filename);
    },

    saveJson: (data, filename = 'data.json', space = 2) => {
      const blob = new Blob([JSON.stringify(data, null, space)], { type: 'application/json' });
      triggerDownload(blob, filename);
    },

    saveZip: async (files, filename = 'archive.zip') => {
      const JSZip = await loadZip();
      const zip = new JSZip();

      for (const { path, data } of files) zip.file(path, data);
      triggerDownload(await zip.generateAsync({ type: 'blob' }), filename);
    },

    copy: (text) => window.copy.text(text),

    paste: async () => {
      cancelClick();
      if (!document.hasFocus()) {
        console.log("%c🖱️ Click the page document to paste...", "color: orange; font-weight: bold;");
        return afterClick(() => io.paste());
      }

      if (navigator.clipboard?.readText && window.isSecureContext) {
        try {
          const text = await navigator.clipboard.readText();
          console.log("%c✅ Pasted via Navigator API", "color: green; font-weight: bold;");
          return text;
        } catch (err) {}
      }

      const text = await fallbackPaste();
      if (text != null) {
        console.log("%c✅ Pasted via Legacy DOM", "color: green; font-weight: bold;");
        return text;
      }

      console.error("❌ Paste failed.");
      throw new Error('Paste unavailable in this context');
    },

    // EVERY FLAVOR ON THE CLIPBOARD, the async sibling of paste(). paste()
    // resolves to a string because readText() does, so a caller reaching for
    // the clipboard through a button could never see that one copy out of a
    // spreadsheet carries the cells, an HTML table, and a picture of the range
    // at once. A paste EVENT has always carried all three; only this path was
    // narrow, which is why a keyboard paste and a button paste behaved
    // differently for the same clipboard.
    //
    // Returns [{ kind: 'text'|'blob', type, text?, blob?, size }]. Falls back
    // to a single text/plain entry wherever read() is unavailable or refused,
    // so a caller never has to ask which path it got.
    pasteItems: async () => {
      cancelClick();
      if (navigator.clipboard?.read && window.isSecureContext) {
        try {
          const items = await navigator.clipboard.read();
          const out = [];
          for (const item of items) {
            for (const type of item.types) {
              try {
                const blob = await item.getType(type);
                if (/^text\//.test(type) || type === 'application/json') {
                  const text = await blob.text();
                  if (text) out.push({ kind: 'text', type, text, size: text.length });
                } else {
                  out.push({ kind: 'blob', type, blob, size: blob.size });
                }
              } catch {}
            }
          }
          if (out.length) return out;
        } catch (err) {}
      }
      const text = await io.paste();
      return text ? [{ kind: 'text', type: 'text/plain', text, size: text.length }] : [];
    }
  };

  window.io = io;
})();
