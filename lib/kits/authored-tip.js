// kits/authored-tip.js — the tip on an AUTHORED LABEL: what kind of thing the
// label names, and who wrote it, from where, when.
//
// A session title, a topic name or a turn headline on screen is somebody's
// writing, often a model's, and reads like a fact unless the view says so.
// The owner settled the rule on 2026-12-13 (web-tools-private
// inquiries/authored-categories-om9y7j.json, the call
// 071df7ff-authored-categories-plan): a title-tip on each authored label,
// its lead the kind and its text the author, the source and the time. Where
// the record does not settle the author, the tip says "author not recorded"
// rather than guessing.
//
// The kinds are docs/subjects.csv's rows (the Object types registry). KIND
// below carries its label and icon columns into a kit that mounts on any page
// and cannot fetch the registry each time; routes-manifest.test.mjs holds it
// to the CSV verbatim, the way it holds kits/fab-drawer.js's SUBJECT_ICON.
//
// The tip rides on kits/title-tip.js's attributes: `data-title-tip-lead` for
// the kind, `data-title-tip-lead-icon` for its glyph, `data-title-tip` for the
// rest. In an Alpine template:
//
//   <a x-text="s.title" :data-title-tip="s.tip.text"
//      :data-title-tip-lead="s.tip.lead" :data-title-tip-lead-icon="s.tip.icon">
//
// Pure: no fetch, no DOM, no Alpine. Attaches to window.AuthoredTip.
(() => {
  const KIND = {
    estate: ['Estate', 'ph-toolbox'], repo: ['Repo', 'ph-git-fork'], project: ['Project', 'ph-folder-notch'],
    branch: ['Branch', 'ph-git-branch'], session: ['Session', 'ph-chats'], page: ['Page', 'ph-file-html'],
    file: ['File', 'ph-file'], data: ['Data', 'ph-table'], fileset: ['Fileset', 'ph-files'],
    topic: ['Topic', 'ph-hash'], 'topic-area': ['Topic area', 'ph-squares-four'], turn: ['Turn', 'ph-chat-text'],
    inquiry: ['Inquiry', 'ph-seal-question'], 'user-call': ['User call', 'ph-scales'],
    proposition: ['Proposition', 'ph-target'], matter: ['Matter', 'ph-stack'], probe: ['Probe', 'ph-flask'],
    program: ['Program', 'ph-compass'], 'program-area': ['Program area', 'ph-grid-four'],
    list: ['List', 'ph-list-bullets'], 'pin-group': ['Pin group', 'ph-push-pin'],
    jot: ['Jot', 'ph-note-pencil'], 'repo-group': ['Repo group', 'ph-stack'],
  };

  // An ISO time as the tip shows it: day and minute, UTC, no seconds. A time
  // with no offset is taken as UTC; a bare day is shown as it is.
  const when = (iso) => {
    const s = String(iso || '');
    if (!/T\d/.test(s)) return s;
    const t = new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(s) ? s : s + 'Z');
    return Number.isNaN(t.getTime()) ? s : t.toISOString().slice(0, 16).replace('T', ' ') + 'Z';
  };

  // The tip for one label. `kind` is a subjects.csv key; `author` says who
  // wrote the label ("the Gemini daemon"), and empty means the record does
  // not settle it; `what` names the label ("title", "name", "headline");
  // `source` is the file or field it was read from; `at` is the time it was
  // written and `verb` what happened then ("summarized", "written").
  // Returns { lead, icon, text } for the three title-tip attributes.
  function tip(kind, { author = '', what = 'label', source = '', at = '', verb = 'written' } = {}) {
    const [label, icon] = KIND[kind] || [kind ? String(kind) : 'Label', ''];
    const parts = [author ? what.charAt(0).toUpperCase() + what.slice(1) + ' written by ' + author : 'Author not recorded'];
    if (source) parts.push('from ' + source);
    if (at) parts.push(verb + ' ' + when(at));
    return { lead: label, icon: icon ? 'ph ' + icon : '', text: parts.join(' · ') };
  }

  window.AuthoredTip = { KIND, tip, when };
})();
