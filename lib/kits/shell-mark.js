// kits/shell-mark.js: a promoted page's own mark and title in the browser's tab, a bookmark
// and a home-screen tile (window.ShellMark), while it is the view on screen.
//
// A part of the shell (app/index.html, SHELL_PARTS, which says when it opens): its
// members become the shell's own, so `this` is the shell.
window.ShellMark = {
  members() {
    return {
      // The app view's mark in the tab, a bookmark and a home-screen tile. It is the framed
      // page's own: toss-render resolves the icon, which for a private repository only the
      // token reaches, and announces it (toss-subject-icon).
      // Kept by the app view it belongs to: each apply checks the key it started with, and
      // syncUrl resets the mark on any other view.
      APP_ICON_PX: 180,        // apple-touch-icon's size; a tab renders it far smaller
      _appIconKey: '',         // which app view the mark on screen belongs to
      _baseIcon: '',           // the hex nut, captured before anything replaces it
      _baseTouchIcon: '',      // the raster hex nut an iOS home-screen tile accepts

      // Lazy rather than read at init, but always called before the first
      // replacement, which is what makes it safe: setFavicon REMOVES the link it
      // is replacing, so a capture that ran afterwards would find nothing.
      baseIcon(){
        if (!this._baseIcon) {
          const el = document.querySelector('link[rel~="icon"]');
          this._baseIcon = (el && el.getAttribute('href')) || '';
        }
        return this._baseIcon;
      },

      baseTouchIcon(){
        if (!this._baseTouchIcon) {
          const el = document.querySelector('link[rel~="apple-touch-icon"]');
          this._baseTouchIcon = (el && el.getAttribute('href')) || '';
        }
        return this._baseTouchIcon;
      },

      // Replace rather than append. Two <link rel=icon> elements leave the choice
      // to the browser, which is not a thing to bet a mark on; toss-render's
      // setFavicon settled this the same way.
      setFavicon(href, rel){
        document.querySelectorAll(`link[rel~="${rel}"]`).forEach(el => el.remove());
        if (!href) return;
        const link = document.createElement('link');
        link.rel = rel;
        link.href = href;
        if (rel === 'apple-touch-icon')
          link.setAttribute('sizes', `${this.APP_ICON_PX}x${this.APP_ICON_PX}`);
        document.head.appendChild(link);
      },

      resetAppIcon(){
        if (!this._appIconKey) return;              // nothing of ours is on screen
        this._appIconKey = '';
        this.setFavicon(this.baseIcon(), 'icon');
        this.setFavicon(this.baseTouchIcon(), 'apple-touch-icon');
      },

      // One listener on this window, since toss-render writes to its parent. A cleared mark
      // is a message too: it clears when the frame starts on another page.
      onSubjectMark(){
        const mark = window.__tossSubjectMark || null;
        if (!mark) {
          this._appTitle = '';
          this.resetAppIcon();
          this.stampTitle();
          return;
        }
        if (this.view !== 'app' || !this.appView) return;
        this._appTitle = mark.title || '';
        this.stampTitle();
        if (mark.icon) this.applyAppIcon(this.appView.key, mark.icon);
      },

      // Drawn to a PNG first, since iOS takes no SVG for apple-touch-icon, and on a square.
      // Best effort: a failure leaves the tab as it was.
      async applyAppIcon(key, src){
        this.baseIcon();                            // capture before the first replace
        this.baseTouchIcon();
        const png = await this.iconPng(src);
        // The reader may have moved on while the canvas was decoding.
        if (this.view !== 'app' || !this.appView || this.appView.key !== key) return;
        this._appIconKey = key;
        this.setFavicon(png || src, 'icon');
        if (png) this.setFavicon(png, 'apple-touch-icon');
      },

      iconPng(src){
        return new Promise(resolve => {
          try {
            const img = new window.Image();
            img.onload = () => {
              try {
                const px = this.APP_ICON_PX;
                const c = document.createElement('canvas');
                c.width = c.height = px;
                const ctx = c.getContext('2d');
                // An SVG carrying only a viewBox reports no intrinsic size in some
                // engines; square is the honest fallback.
                const iw = img.naturalWidth || px, ih = img.naturalHeight || px;
                const s = Math.min(px / iw, px / ih);      // letterbox, never stretch
                const w = iw * s, h = ih * s;
                ctx.drawImage(img, (px - w) / 2, (px - h) / 2, w, h);
                resolve(c.toDataURL('image/png'));
              } catch (e) { resolve(null); }
            };
            img.onerror = () => resolve(null);
            img.src = src;
          } catch (e) { resolve(null); }
        });
      },
    };
  },
};
