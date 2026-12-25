// kits/viewer-sheet-draw.js: one worksheet drawn as an HTML table from the workbook's
// own styles (window.ViewerSheetDraw), for the viewer's Sheet mode
// (kits/viewer-sheet.js): fonts, fills, borders, merges, column widths, spilling
// text, PivotTable themes and folding row groups.
//
// A kit of the viewer (alpineComponents/viewer.js, VIEW_KITS, which says when it
// loads and what it joins). kits/xlsx.js lays the sheet out.
window.ViewerSheetDraw = (ViewRegistry) => ({
  // ---- the sheet render ---------------------------------------------------
  //
  // An HTML table, styled from the workbook's own style records. One CSS rule
  // per style INDEX rather than a style attribute per cell: a workbook declares
  // tens to a few hundred formats and uses each on many cells (the OFM DP
  // addendum: 316 formats over 25,000 cells), so the rules are a rounding error
  // and the cells carry a class name.

  // Excel border weights, in the widths a browser can draw. `hair` is thinner
  // than a device pixel and becomes one; everything else maps to its name.
  // The cell padding the sheet stylesheet sets, named because the spill maths
  // has to subtract it and a padding that drifted from this number would put a
  // label three pixels into its neighbour.
  SHEET_PAD_X: 3,

  BORDER_CSS: {
    hair: '1px solid', thin: '1px solid', medium: '2px solid', thick: '3px solid',
    double: '3px double', dotted: '1px dotted', dashed: '1px dashed',
    mediumDashed: '2px dashed', dashDot: '1px dashed', mediumDashDot: '2px dashed',
    dashDotDot: '1px dotted', mediumDashDotDot: '2px dotted', slantDashDot: '2px dashed',
  },

  // A colour only where the workbook wrote one this can vouch for. Anything
  // else is dropped rather than guessed, which keeps a malformed palette from
  // reaching a style attribute.
  safeColor: (c) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? String(c) : null),

  // HOW WIDE A CELL'S TEXT DRAWS, in px, at the sheet's own font stack and
  // the cell's size and weight. A canvas measures it where there is one; a
  // page without (a test's jsdom) gets an estimate of half an em a character,
  // close enough to tell "6-8" from a heading.
  textWidth(text, st) {
    const px = st?.size ? st.size * 4 / 3 : 14.7;
    const font = `${st?.italic ? 'italic ' : ''}${st?.bold ? '700 ' : ''}${px}px Calibri, Aptos, 'Segoe UI', system-ui, sans-serif`;
    if (this._measure === undefined) {
      try { this._measure = document.createElement('canvas').getContext('2d') || null; } catch { this._measure = null; }
    }
    if (this._measure) { this._measure.font = font; return this._measure.measureText(String(text)).width; }
    return String(text).length * px * 0.5;
  },

  // One style record as CSS declarations. Alignment is deliberately absent
  // where the file does not set it: the default depends on the VALUE (numbers
  // right, text left), which is a per-cell fact and rides on a class instead.
  styleCss(st) {
    if (!st) return '';
    const out = [];
    if (st.bold) out.push('font-weight:700');
    if (st.italic) out.push('font-style:italic');
    const line = [st.underline && 'underline', st.strike && 'line-through'].filter(Boolean);
    if (line.length) out.push(`text-decoration:${line.join(' ')}`);
    // Excel sizes in points; a browser at 96dpi draws a point as 4/3 of a pixel.
    if (st.size && st.size !== 11) out.push(`font-size:${(st.size * 4 / 3).toFixed(1)}px`);
    const color = this.safeColor(st.color);
    if (color && color.toLowerCase() !== '#000000') out.push(`color:${color}`);
    const fill = this.safeColor(st.fill);
    // A filled cell hides its gridlines, as in Excel; a drawn border below
    // still wins, since each side's shorthand resets the colour.
    if (fill) out.push(`background:${fill}`, `border-right-color:${fill}`, `border-bottom-color:${fill}`);
    if (st.border) {
      for (const side of ['top', 'right', 'bottom', 'left']) {
        const e = st.border[side];
        if (!e) continue;
        const width = this.BORDER_CSS[e.style] || '1px solid';
        out.push(`border-${side}:${width} ${this.safeColor(e.color) || '#000000'}`);
      }
    }
    if (st.wrap) out.push('white-space:normal');
    if (st.align) {
      const map = { left: 'left', right: 'right', center: 'center', centerContinuous: 'center',
                    justify: 'justify', distributed: 'justify', fill: 'left' };
      if (map[st.align]) out.push(`text-align:${map[st.align]}`);
    }
    if (st.valign) {
      const map = { top: 'top', center: 'middle', bottom: 'bottom', justify: 'top', distributed: 'top' };
      if (map[st.valign]) out.push(`vertical-align:${map[st.valign]}`);
    }
    if (st.indent) out.push(`padding-left:${3 + st.indent * 9}px`);
    return out.join(';');
  },

  // The sheet, as an element the caller places. Column letters across the top
  // and row numbers down the side, both sticky, because without them a reader
  // cannot say where they are and a cite that names a cell has nothing to point
  // at.
  drawSheet(sheet, xl, key, opts) {
    const kit = window.xlsxKit;
    // `reach` is a row an address names. A sheet capped at 2000 rows that is
    // asked for row 3000 must draw far enough to answer rather than report a
    // miss on a row it declined to lay out.
    const layout = kit.sheetLayout(sheet, xl, {
      ...(opts?.reach ? { maxRows: Math.max(2000, opts.reach), maxCells: Math.max(30000, opts.reach * 20) } : {}),
      textWidth: (text, s) => this.textWidth(text, kit.cellStyle(xl, s)),
    });
    const wrap = document.createElement('div');
    if (layout.empty) {
      wrap.className = 'p-4 text-sm text-base-content/50';
      wrap.textContent = `${sheet.name || key} is empty.`;
      return wrap;
    }

    const theme = opts?.theme || this.SHEET_THEMES.blue;

    // Scoped per mount, since a page can hold three viewers and each workbook
    // numbers its styles from zero.
    const uid = 'sh' + Math.random().toString(36).slice(2, 8);
    // ROW GROUPS get Excel's margin: a strip left of the row numbers, one
    // 14px lane per outline level, holding each group's bracket and its +/-
    // box, with the level buttons 1, 2, ... in the corner above it.
    const ol = layout.outline;
    const olW = ol ? 4 + 14 * ol.levels : 0;
    const gutter = 38 + olW;

    // A freeze is honoured only where no merge crosses it. A cell that is both
    // sticky and spans the split lands in two places at once, and a form's
    // title band spanning A:M over a frozen first column is exactly the shape
    // that would.
    const fz = layout.freeze;
    const merges = sheet.merges || [];
    const crosses = (m) => (fz.y && m.r1 <= fz.y && m.r2 > fz.y) || (fz.x && m.c1 < fz.x && m.c2 >= fz.x);
    const freeze = fz && !merges.some(crosses) ? fz : null;

    // Where each frozen column starts, so a sticky cell can be told its left.
    const lefts = [];
    let run = gutter;
    for (const c of layout.cols) { lefts.push(run); run += c.width; }

    const rules = [
      `.${uid}{border-collapse:separate;border-spacing:0;table-layout:fixed;font-size:14.7px;` +
        `font-family:Calibri,Aptos,'Segoe UI',system-ui,sans-serif;background:#fff;color:#000;` +
        `--xl-th-bg:${theme.thBg};--xl-th-text:${theme.thText};--xl-th-border:${theme.thBorder};` +
        `--xl-subtotal-bg:${theme.subtotalBg};--xl-total-border:${theme.totalBorder}}`,
      `.${uid} td{border-right:1px solid #e3e3e3;border-bottom:1px solid #e3e3e3;padding:1px ${this.SHEET_PAD_X}px;` +
        `overflow:hidden;white-space:nowrap;vertical-align:bottom;line-height:1.2;text-align:left;box-sizing:border-box}`,
      `.${uid} td.n{text-align:right}`,
      // A gridline that spilled text crosses, which Excel does not draw.
      `.${uid} td.xg{border-right-color:transparent}`,
      `.${uid} th{background:#f0f0f0;border-right:1px solid #d4d4d4;border-bottom:1px solid #d4d4d4;` +
        `color:#444;font-weight:400;font-size:11px;font-family:'Segoe UI',system-ui,sans-serif;` +
        `text-align:center;position:sticky;box-sizing:border-box}`,
      `.${uid} thead th{top:0;height:20px;border-top:1px solid #d4d4d4;z-index:20}`,
      `.${uid} tbody th{left:0;width:${gutter}px;border-left:1px solid #d4d4d4;z-index:20}`,
      `.${uid} thead th:first-child{left:0;border-left:1px solid #d4d4d4;z-index:30}`,
      `.${uid} tr.xl-ol-hid{display:none}`,
      `.${uid} .xl-rn{display:block;margin-left:${olW}px}`,
      `.${uid} .xl-ol-ln{position:absolute;top:0;bottom:0;width:1px;background:#6b6b6b}`,
      `.${uid} .xl-ol-tk{position:absolute;bottom:2px;width:5px;height:1px;background:#6b6b6b}`,
      `.${uid} .xl-ol-ln.up+.xl-ol-tk{bottom:auto;top:2px}`,
      `.${uid} .xl-ol-btn,.${uid} .xl-ol-lv{position:absolute;display:flex;align-items:center;justify-content:center;` +
        `width:11px;height:11px;border:1px solid #6b6b6b;background:#fff;color:#333;font:10px/1 system-ui,sans-serif;` +
        `cursor:pointer;user-select:none;border-radius:1px;box-sizing:border-box}`,
      `.${uid} .xl-ol-btn{top:50%;margin-top:-6px}`,
      `.${uid} .xl-ol-lv{top:4px;font-size:9px}`,
      `.${uid} .xl-ol-btn:hover,.${uid} .xl-ol-lv:hover{background:#e8f0fe}`,
      `.${uid} td.pvt-hdr{background:var(--xl-th-bg,#c8e1ee)!important;color:var(--xl-th-text,#000000)!important;` +
        `font-weight:600;border-color:var(--xl-th-border,#a8cee0)!important}`,
      `.${uid} td.pvt-hdr a{color:var(--xl-th-text,#000000)!important}`,
      `.${uid} td.tbl-hdr{font-weight:600;border:none;border-bottom:2px solid #000000}`,
      `.${uid} td.tbl-data, .${uid} td.tbl-stripe{border:none}`,
      `.${uid} td.pvt-subtotal{background:var(--xl-subtotal-bg,#daf0fa)!important;font-weight:600}`,
      `.${uid} td.tbl-total{font-weight:700!important;border-top:1px solid #000!important;border-bottom:3px double #000!important}`,
      `.${uid} td.pvt-grandtotal{font-weight:700!important;` +
        `border-top:1px solid var(--xl-total-border,#000)!important;border-bottom:3px double var(--xl-total-border,#000)!important}`,
      `.${uid} .xl-caret{display:inline-block;margin-left:5px;font-size:10px;opacity:.9;vertical-align:baseline}`,
      `.${uid} .xl-toggle{display:inline-flex;align-items:center;justify-content:center;` +
        `width:11px;height:11px;border:1px solid #777;font-size:9px;line-height:1;margin-right:5px;` +
        `background:#fff;color:#333;user-select:none;border-radius:1px;vertical-align:middle}`,
      // An anchored picture is positioned inside its own cell rather than over
      // the table, so it needs no arithmetic about the header or the gutter and
      // it stays put when a row above it is hidden.
      `.${uid} td.img{position:relative;overflow:visible}`,
      `.${uid} td.img img{position:absolute;z-index:1;max-width:none}`,
      `.${uid} td.img .xl-chart-container{position:absolute;z-index:2;box-sizing:border-box;background:#ffffff;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.06)}`,
      `.${uid} td.img .xl-chart{display:block;width:100%;height:100%}`,
      // A picked picture or chart (the press handler in the selection setup)
      // sits over every other drawing but under the sticky gutter at 20.
      `.${uid} td.img>img,.${uid} td.img>.xl-chart-container{cursor:grab}`,
      `.${uid} td.img>[data-picked]{z-index:15;outline:2px solid var(--color-primary,#2563eb);outline-offset:1px}`,
      // WHAT A CELL SAYS ABOUT ITSELF. A `list` validation gets the caret Excel
      // draws on selection; an input message gets a corner wedge. The content
      // is in the cell's tooltip and nothing is written onto the page.
      //
      // THE WEDGE IS DELIBERATELY FAINT. OFM's fee form carries an instruction
      // on almost every input cell, 97 on one sheet, and at a confident blue
      // they stopped being marks on a form and became the form's texture. Faint
      // and small, the pattern they make is the useful part: it says which
      // cells an agency is expected to fill in.
      `.${uid} td.dv{position:relative}`,
      `.${uid} td.dv::after{content:'';position:absolute;right:2px;bottom:3px;` +
        `border:3px solid transparent;border-top-color:#64748b;pointer-events:none}`,
      `.${uid} td.note{position:relative}`,
      `.${uid} td.note::before{content:'';position:absolute;right:0;top:0;` +
        `border:3px solid transparent;border-top-color:#94a3b8;border-right-color:#94a3b8;pointer-events:none}`,
      // A COMMENT WEARS EXCEL'S OWN MARK, the red corner, and is the one of the
      // three that is not an invention: Excel draws exactly this and a reader
      // who knows the file will recognise it. The other two are ours, so they
      // stay faint; this one is allowed to be seen.
      `.${uid} td.cmt::before{border-top-color:#dc2626;border-right-color:#dc2626}`,
      // EXCEL'S COMMENT BOX, drawn by the title-tip kit under this sheet's own look
      // token. Unscoped, deliberately: the kit owns ONE panel, appended to the
      // body and shared by every note on the page, so a rule for it cannot sit
      // inside this table's uid scope. Only notes that asked for the look are
      // reached, since the kit stamps `data-look` per note and clears it again.
      //
      // Square corners, a hairline border and Windows' info-tip yellow. None of
      // it is a style choice: the sheet beside it is a reproduction, and a
      // rounded panel in the page's own theme was the one thing on it that
      // announced it was not Excel. The sheet is drawn light whatever the
      // page's theme is, so the yellow sits on white either way.
      `#wt-title-tip[data-look="excel"]{background:#ffffe1;color:#000;border:1px solid #000;` +
        `border-radius:0;box-shadow:2px 2px 3px rgba(0,0,0,.28);` +
        `font-family:Tahoma,'Segoe UI',system-ui,sans-serif;font-size:12px;line-height:1.35;` +
        `padding:4px 6px;max-width:34ch}`,
      // WHERE A CITE LANDED. Last in the sheet, and it has to be: a cell's own
      // style rule and a conditional format's carry the same specificity, so
      // source order is the only thing that decides, and a mark that loses to
      // the fill it is meant to sit on top of is a mark nobody sees. The tint
      // is an inset shadow rather than a background for the same reason: it
      // composites OVER whatever the cell is filled with, under its text.
      // WHAT IS SELECTED (mountSheetSelect), drawn the way Excel draws it: a
      // tint over the range, a ruled box on the cell tapped first, and the row
      // numbers and column letters it covers lit. Before the landing mark, so
      // a cite that lands inside a selection still reads as the landing.
      // THE FORMULAS TOGGLE (the formula bar's fx button): every cell that
      // computes is tinted, and a typed-in value is left plain, which is the
      // distinction Excel's Go To Special draws. A background IMAGE, so it
      // lays over the cell's own fill without replacing it, and stays clear
      // of the box-shadow the selection uses.
      `[data-show-fx] .${uid} td[data-fx]{background-image:linear-gradient(rgba(37,99,235,.18),rgba(37,99,235,.18))}`,
      `.${uid} td[data-sel]{box-shadow:inset 0 0 0 9999px rgba(16,124,65,.13)}`,
      // WHAT THE SELECTED FORMULA READS (mountSheetSelect's precedents): a
      // blue tint and a dashed rule, Excel's colour for a formula's first
      // reference. An image and an outline, so it lays over both the cell's
      // fill and the selection's shadow.
      `.${uid} td[data-ref]{background-image:linear-gradient(rgba(37,99,235,.14),rgba(37,99,235,.14));` +
        `outline:1px dashed rgba(37,99,235,.85);outline-offset:-2px}`,
      `.${uid} td[data-cur]{outline:2px solid #107c41;outline-offset:-2px;position:relative;z-index:3}`,
      `.${uid} th[data-sel]{background:#d3e9dc;color:#0b5a2f;font-weight:600}`,
      `.${uid} td,.${uid} th{cursor:cell}`,
      `.${uid} td a{color:inherit;text-decoration:underline;cursor:pointer;pointer-events:auto}`,
      `.${uid} td.landed{outline:2px solid #c2410c;outline-offset:-2px;` +
        `box-shadow:inset 0 0 0 9999px rgba(253,224,71,.38);position:relative;z-index:4}`,
    ];
    // One rule per style the sheet actually uses.
    const used = new Set();
    for (const row of layout.rows) for (const c of row.cells) if (c.style != null) used.add(String(c.style));
    for (const s of used) {
      const css = this.styleCss(kit.cellStyle(xl, s));
      if (css) rules.push(`.${uid} td.s${s}{${css}}`);
    }
    // And one per conditional format that actually fired, which is why these
    // are emitted from the cells rather than from the workbook's dxf table: a
    // rule that matched nothing contributes no rule.
    const fired = new Set();
    for (const row of layout.rows) for (const c of row.cells) if (c.cf != null) fired.add(String(c.cf));
    for (const d of fired) {
      // After the style rules, so a conditional format wins on the properties
      // it sets and leaves the rest of the cell's own style standing.
      const css = this.styleCss(kit.dxfStyle(xl, d));
      if (css) rules.push(`.${uid} td.cf${d}{${css}}`);
    }

    const esc = this.esc;
    // Drawings (pictures and charts) keyed by the cell that hosts them, since the
    // row loop below writes one cell at a time and a sheet may carry several.
    const byCell = new Map();
    for (const p of (layout.drawings || [])) {
      const key = `${p.row}:${p.col}`;
      byCell.set(key, [...(byCell.get(key) || []), p]);
    }
    const cols = `<colgroup><col style="width:${gutter}px">` +
      layout.cols.map(c => `<col style="width:${c.width}px">`).join('') + '</colgroup>';
    // The corner's level buttons: 1 folds every group, levels + 1 opens all.
    const lvBtns = ol ? Array.from({ length: ol.levels + 1 }, (_, i) =>
      `<b class="xl-ol-lv" data-ol="lv" data-lv="${i + 1}" style="left:${3 + i * 13}px" data-title-tip="Show outline level ${i + 1}">${i + 1}</b>`).join('') : '';
    // Each row's marks in the strip: a bracket line in its group's lane, a
    // tick where the bracket meets the summary row, and on the summary row
    // the +/- box.
    const lane = (L) => 3 + (L - 1) * 14;
    const olMarks = (r) => {
      if (!ol) return '';
      let h = '';
      ol.groups.forEach((g, i) => {
        if (r >= g.r1 && r <= g.r2) {
          const end = ol.summaryBelow ? r === g.r2 : r === g.r1;
          h += `<i class="xl-ol-ln${end && !ol.summaryBelow ? ' up' : ''}" style="left:${lane(g.level) + 5}px"></i>`;
          if (end) h += `<i class="xl-ol-tk" style="left:${lane(g.level) + 5}px"></i>`;
        }
        if (r === g.summary) {
          h += `<b class="xl-ol-btn" data-ol="${i}" style="left:${lane(g.level)}px" ` +
               `data-title-tip="${g.collapsed ? 'Expand' : 'Collapse'} rows ${g.r1}-${g.r2}">${g.collapsed ? '+' : '−'}</b>`;
        }
      });
      return h;
    };
    const head = `<thead><tr><th>${lvBtns}</th>` +
      layout.cols.map(c => `<th>${kit.colLetter(c.index)}</th>`).join('') + '</tr></thead>';

    // Which cells hold a formula, for the formula bar's toggle that tints
    // them: `formulas` is per sheet row, keyed by column, present only on a
    // computed cell.
    const fxAt = new Map((sheet.rows || []).map(r => [r.row, r.formulas]));
    let top = 20; // the header row the frozen rows stack under
    const body = layout.rows.map(row => {
      const stickyRow = freeze?.y && row.row <= freeze.y;
      const rowTop = stickyRow ? top : null;
      if (stickyRow && !row.hidden) top += row.height;
      // THE GRIDLINES THE ROW'S SPILLED TEXT CROSSES, as columns whose right
      // border is hidden. Measured against the text, not the run the kit
      // allows: a short label with four empty cells beside it crosses one line.
      const crossed = new Set();
      for (const c of row.cells) {
        if (!(c.spillLeft || c.spillRight)) continue;
        const st = kit.cellStyle(xl, c.style);
        const w = (i) => layout.cols[i]?.width || 0;
        const over = Math.max(0, this.textWidth(c.text, st) - Math.max(0, w(c.col) - this.SHEET_PAD_X * 2));
        const half = st?.align === 'center' || st?.align === 'centerContinuous' ? over / 2 : over;
        for (let k = c.col, rem = c.spillRight ? half : 0; rem > 0 && k < c.col + c.spillRight; k++) {
          crossed.add(k); rem -= w(k + 1);
        }
        for (let k = c.col - 1, rem = c.spillLeft ? half : 0; rem > 0 && k >= c.col - c.spillLeft; k--) {
          crossed.add(k); rem -= w(k);
        }
      }
      const cells = row.cells.map(c => {
        const classes = [];
        if (c.numeric) classes.push('n');
        if (crossed.has(c.col)) classes.push('xg');
        if (c.style != null) classes.push('s' + c.style);
        if (c.cf != null) classes.push('cf' + c.cf);
        if (c.tableRole) classes.push(c.tableRole);
        if (c.pvtRole) classes.push(c.pvtRole);
        // A comment outranks a list, which outranks an instruction: one mark
        // per cell, the strongest thing it carries. All three texts still go
        // into the note.
        if (c.note) classes.push(c.note.kind === 'comment' ? 'note cmt'
                                 : c.note.options ? 'dv' : 'note');
        const pics = byCell.get(`${row.row}:${c.col}`);
        if (pics) classes.push('img');
        const stick = [];
        // A SPILLING CELL SITS ONE LAYER UP in a frozen pane. Sticky cells are
        // positioned, so each paints its background in DOM order over the cell
        // before it, and a banner title in A1 of a frozen row was covered by
        // B1's fill a few letters in ("Av"). One up is enough: frozen columns
        // at 1 and 2, frozen rows at 3 and 4, so a body cell scrolling under a
        // frozen row still passes beneath it.
        const spills = c.spillLeft || c.spillRight ? 1 : 0;
        if (stickyRow) stick.push(`position:sticky;top:${rowTop}px;z-index:${3 + spills}`);
        else if (freeze?.x && c.col < freeze.x) stick.push(`position:sticky;left:${lefts[c.col]}px;z-index:${1 + spills}`);
        // A sticky cell needs a background of its own or the rows beneath it
        // show through as it scrolls past.
        if (stick.length && !this.safeColor(kit.cellStyle(xl, c.style)?.fill)) stick.push('background:#fff');
        const span = (c.colSpan > 1 ? ` colspan="${c.colSpan}"` : '') +
                     (c.rowSpan > 1 ? ` rowspan="${c.rowSpan}"` : '');
        // WHAT SOMEBODY WROTE ON THE CELL, in one note: a comment, the form's
        // input message, the choices a list allows. The stored value, where
        // the drawn one is a rounding of it, rode here too until 2026-10-23;
        // it is the formula bar's now (mountSheetSelect), which shows it on
        // selection, where on every rounded number it was a tooltip saying
        // "Stored as" over and over.
        //
        // `data-title-tip`, NOT `title`. These are facts a reader would be worse off
        // missing, and the house style is explicit about where such a fact may
        // live: a title reaches no touch screen, renders outside the page's
        // theme, and cannot be captured in a screenshot, so a fact parked in
        // one is invisible to every review that happens through pixels. This
        // shipped as a title first and that was the defect.
        //
        // THE SHAPE IS EXCEL'S, because Excel already has one: a bold lead line
        // naming what the note is about, then the note. A comment leads with
        // its author, an input message with the field name the form gave it,
        // which is exactly `promptTitle`. Joining them inline ("Fee Code: Enter
        // the four digit code.") was this render inventing a format for
        // something the source document already formats.
        // The colon is the author's, not the lead line's: Excel writes "Name:"
        // over a comment and the bare field name over an input message, so it
        // is added here rather than by the kit, which serves both.
        const author = c.note?.comment?.author || '';
        const lead = c.note?.comment ? (author && author + ':') : (c.note?.title || '');
        const lines = [];
        if (c.note?.comment?.text) lines.push(c.note.comment.text);
        if (c.note) {
          // Where the author took the lead line, the form's own title comes
          // back inline rather than being dropped.
          const instr = c.note.comment
            ? [c.note.title, c.note.prompt].filter(Boolean).join(': ')
            : (c.note.prompt || '');
          if (instr) lines.push(instr);
          if (c.note.options) {
            const shown = c.note.options.slice(0, 40);
            lines.push('One of: ' + shown.join(', ') +
              (c.note.options.length > shown.length ? `, and ${c.note.options.length - shown.length} more` : ''));
          }
        }
        // `data-title-tip-look="excel"` on every cell note, not only the comments:
        // one sheet cannot show two kinds of tooltip, and the reader is inside
        // Excel's document here whichever note they land on.
        const title = (lines.length || lead)
          ? ` data-title-tip-look="excel"` +
            (lead ? ` data-title-tip-lead="${esc(lead)}"` : '') +
            ` data-title-tip="${esc(lines.join('\n\n'))}"` : '';

        // SPILL, drawn rather than restructured. The cell keeps its own column
        // and an inner span reaches past it, so the gridlines underneath and
        // every neighbouring cell survive: a colspan over the empty run would
        // draw the same text and quietly swallow four cells a reader can
        // otherwise still address. `overflow:visible` on the cell is what lets
        // the span out; the span's own width is the run it is allowed. The span
        // takes no pointer events, so a press on the text over a neighbour
        // selects the neighbour, as in Excel; a link inside it still takes one.
        let text = esc(c.text);
        // A LINK IS A LINK. An external one is an anchor that opens in a new
        // tab, on the schemes a document can honestly carry; one into this
        // workbook is handed to the mounted sheet's `locate` by the click
        // handler the sheet module installs on its pane, the road a cite
        // takes. The cell keeps the workbook's own hyperlink styling (blue,
        // underlined, from its cell style) and the anchor inherits it.
        if (c.link) {
          const tip = c.link.tooltip ? ` data-title-tip="${esc(c.link.tooltip)}"` : '';
          const href = /^(https?:|mailto:)/i.test(c.link.href || '') ? c.link.href : null;
          if (href) text = `<a href="${esc(href)}" target="_blank" rel="noopener"${tip}>${text || esc(href)}</a>`;
          // Excel writes the place as `location="Sheet2!A1"`. ExcelJS writes
          // it with a leading `#`, or only as a `#Sheet2!A1` target; all three
          // mean the same place.
          const place = (c.link.location || (/^#./.test(c.link.href || '') ? c.link.href : '')).replace(/^#/, '') || null;
          if (!href && place) text = `<a href="#" data-goto="${esc(place)}"${tip}>${text}</a>`;
        }
        if (c.hasHierarchyToggle) {
          text = `<span class="xl-toggle">−</span>` + text;
        }
        if (c.hasFilter) {
          text = text + `<span class="xl-caret">▾</span>`;
        }
        let cellStyle = stick.join(';');
        const st = kit.cellStyle(xl, c.style);
        const centred = st?.align === 'center' || st?.align === 'centerContinuous';
        if (centred && (c.spillLeft || c.spillRight)) {
          // CENTRED TEXT SPILLS ABOUT ITS OWN CENTRE, and only when it does
          // not fit. The kit's spill counts are what the neighbours ALLOW, not
          // what the text needs, and a run as wide as every empty neighbour
          // with the text centred inside it put a short value over the middle
          // of the blanks: "6-8" or "17-19" in a grid of mostly empty cells
          // landed across a column line, off its own cell. Excel overflows
          // only what is wider than the column, the same distance each way.
          const px = (from, count) => layout.cols.slice(from, from + count)
            .reduce((a, col) => a + col.width, 0);
          const inner = Math.max(0, (layout.cols[c.col]?.width || 0) - this.SHEET_PAD_X * 2);
          const over = Math.max(0, this.textWidth(c.text, st) - inner) / 2;
          const reach = Math.min(over, px(c.col - c.spillLeft, c.spillLeft), px(c.col + 1, c.spillRight));
          if (reach > 0) {
            const ext = Math.ceil(reach);
            cellStyle += (cellStyle ? ';' : '') + 'overflow:visible';
            text = `<span style="display:inline-block;width:${inner + ext * 2}px;` +
                   `margin-left:-${ext}px;margin-right:-${ext}px;overflow:hidden;pointer-events:none">${text}</span>`;
          }
        } else if (c.spillLeft || c.spillRight) {
          const px = (from, count) => layout.cols.slice(from, from + count)
            .reduce((a, col) => a + col.width, 0);
          const own = layout.cols[c.col]?.width || 0;
          const leftPx = px(c.col - c.spillLeft, c.spillLeft);
          // Column widths are border-box and the span sits inside the cell's
          // padding box, so the run has to give the padding back. Without it a
          // right-aligned label ends 3px past its own column and its last
          // letter lands on the input box next door, which is the shape of
          // "Lease Numbe|r" across three rows of the DP addendum.
          const runPx = Math.max(0, leftPx + own + px(c.col + 1, c.spillRight) - this.SHEET_PAD_X * 2);
          cellStyle += (cellStyle ? ';' : '') + 'overflow:visible';
          text = `<span style="display:inline-block;width:${runPx}px;` +
                 `${leftPx ? `margin-left:-${leftPx}px;` : ''}overflow:hidden;pointer-events:none">${text}</span>`;
        }
        const imgs = (pics || []).map(p => {
          if (p.chart) {
            // Without the chart kit the anchor still holds its box and says so.
            const svg = window.xlsxChartKit?.renderSvg?.(p.chart, p.width, p.height) ??
              '<div class="w-full h-full grid place-items-center border border-base-300 bg-base-100 text-xs text-base-content/60">Chart preview unavailable</div>';
            return `<div class="xl-chart-container" style="left:${p.dx}px;top:${p.dy}px;width:${p.width}px;height:${p.height}px">${svg}</div>`;
          }
          return `<img src="${esc(p.src)}" alt="${esc(p.name)}" loading="lazy" ` +
                 `style="left:${p.dx}px;top:${p.dy}px;width:${p.width}px;height:${p.height}px">`;
        }).join('');
        // ITS OWN ADDRESS, which is the whole of what makes a cite land: a
        // reader can be sent to `Sheet!H11` only if H11 is findable in the DOM,
        // and a cell's coordinates exist nowhere in its text.
        const at = ` data-c="${kit.colLetter(c.col)}${row.row}"` + (fxAt.get(row.row)?.[c.col] ? ' data-fx' : '');
        return `<td${span}${at}${classes.length ? ` class="${classes.join(' ')}"` : ''}` +
               `${cellStyle ? ` style="${cellStyle}"` : ''}${title}>${text}${imgs}</td>`;
      }).join('');
      // A frozen row's number sits ABOVE the gutter that scrolls past it. The
      // gutter's cells are sticky at z-index 20, so the 3 this once carried
      // let every later row number slide over the frozen one, and a Ledger
      // scrolled to row 59 showed "59" beside its header row.
      const rowStick = stickyRow ? ` style="position:sticky;top:${rowTop}px;z-index:25"` : '';
      const num = ol ? `<span class="xl-rn">${row.row}</span>${olMarks(row.row)}` : row.row;
      return `<tr style="height:${row.height}px"${row.hidden ? ' class="xl-ol-hid"' : ''}>` +
             `<th${rowStick} data-r="${row.row}">${num}</th>${cells}</tr>`;
    }).join('');

    const width = gutter + layout.cols.reduce((a, c) => a + c.width, 0);
    // An explicit width, because `table-layout:fixed` is IGNORED on a table
    // whose own width is auto: the browser falls back to automatic layout,
    // every <col> is a suggestion, and one long cell takes the whole table.
    // That is the same failure the grid has without a maxWidth, arriving by a
    // different route.
    wrap.innerHTML = `<style>${rules.join('')}</style>` +
      `<table class="${uid}" style="width:${width}px">${cols}${head}<tbody>${body}</tbody></table>` +
      (layout.truncated
        ? `<div class="p-3 text-xs text-base-content/60 border-t border-base-300 bg-base-100">` +
          `Drawn to row ${esc(layout.truncated.fromRow - 1)} of ${esc(layout.truncated.lastRow)}. ` +
          `A sheet this size is faster to read in the Grid, which pages instead of drawing every cell.</div>`
        : '');
    if (ol) this.wireOutline(wrap.querySelector('table'), ol);
    // What was drawn, for the selection to read cells from without a second
    // layout pass.
    wrap.__layout = layout;
    return wrap;
  },

  // FOLDING AND UNFOLDING ROW GROUPS in the drawn table, without a redraw. A
  // row shows unless some collapsed group spans it, so a nested group keeps
  // its own state while its parent opens and closes around it, as in Excel.
  // The presses are stopped at the table, so a +/- or a level button never
  // starts a row selection in the pane's handlers.
  wireOutline(table, ol) {
    if (!table) return;
    const groups = ol.groups.map(g => ({ ...g }));
    const rows = [...table.querySelectorAll('tbody tr')]
      .map(tr => ({ tr, r: Number(tr.firstElementChild?.dataset.r) }))
      .filter(x => groups.some(g => x.r >= g.r1 && x.r <= g.r2));
    const btns = [...table.querySelectorAll('.xl-ol-btn')];
    const apply = () => {
      for (const { tr, r } of rows) {
        tr.classList.toggle('xl-ol-hid', groups.some(g => g.collapsed && r >= g.r1 && r <= g.r2));
      }
      for (const b of btns) {
        const g = groups[Number(b.dataset.ol)];
        b.textContent = g.collapsed ? '+' : '−';
        b.dataset.titleTip = `${g.collapsed ? 'Expand' : 'Collapse'} rows ${g.r1}-${g.r2}`;
      }
    };
    for (const t of ['pointerdown', 'mousedown', 'dblclick']) table.addEventListener(t, (e) => {
      if (e.target instanceof Element && e.target.closest('[data-ol]')) { e.stopPropagation(); e.preventDefault(); }
    });
    table.addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest('[data-ol]') : null;
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.ol === 'lv') {
        const k = Number(b.dataset.lv);
        for (const g of groups) g.collapsed = g.level >= k;
      } else {
        const g = groups[Number(b.dataset.ol)];
        g.collapsed = !g.collapsed;
      }
      apply();
    });
    table.__olReveal = (el) => {
      const r = Number(el.closest('tr')?.firstElementChild?.dataset.r);
      let changed = false;
      for (const g of groups) if (g.collapsed && r >= g.r1 && r <= g.r2) { g.collapsed = false; changed = true; }
      if (changed) apply();
    };
  },
});
