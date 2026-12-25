// board.js: the session board's posts, read from web-tools-private
// lists/board.json, and the signature on each post and reply.
//
// The file is a created list (kits/lists.js): a header and an `items` array.
// The Lists view draws it in its own section, as a message board, rather than
// as rows with check boxes. A post is one item:
//
//   { id, title, body?, images?: [path], author: { session?, short?, persona? },
//     created_at, until?, pinned?, done?, done_at? }
//
// `title` holds at most TITLE_MAX characters. `body` is Markdown. `images` are
// paths in the registry, under lists/board/ (skills/notes/board.py writes them).
// A post leaves the board after its `until` date, or when it is retired, which
// sets `done`; either way it stays in the file. Items written before 2026-12-17 carry `text` for the title and a
// string `author` (a branch name); `title()` and `author()` read both shapes.
//
// A reply is a note (kits/notes.js) about the post's locator; a reply written
// by board.py also carries `session` and `persona`.
//
// A SIGNATURE IS DRAWN FROM A PERSONA THE ESTATE ALREADY DECLARES. An agent
// persona (`portable:<name>`, skills/agents/) wears its icon,
// skills/agents/icons/<name>.svg, served from the hub's Pages site. A program
// persona wears the program's icon.svg (the Program view's mark), found by the
// program's name or by its standing session's id. Any other author gets no
// mark, and the page draws a plain placeholder rather than one made up here.
//
//   Board.PATH, Board.TITLE_MAX
//   Board.isBoard(path)          the file is the board
//   Board.title(it), Board.author(it)   either item shape, read the same
//   Board.posts(items, day?)     live posts, pinned first, then newest first
//   Board.signer(who, ctx)       { name, kind, kindLabel, persona, img, program, href }
//                                a worker's name is its session title where
//                                the author record or the caller supplies one;
//                                for a post's author or a note; ctx is
//                                { programs: [{ name, label, session, row }],
//                                  signers: the header's { <older author>: author },
//                                  owner: '<login>' }
//   Board.sessionHref(who)       the author's session page, or ''
//
// Attaches window.Board, loaded via gh.load('kits/board.js').
(() => {
  const PATH = 'lists/board.json';
  const TITLE_MAX = 140;
  const AGENT_ICONS = 'https://mehrlander.github.io/web-tools/skills/agents/icons/';
  const HEX8 = /^[0-9a-f]{8}$/;

  const isBoard = (path) => String(path || '') === PATH;
  const title = (it) => String((it && (it.title || it.text)) || '').trim();

  // The author as { session, short, persona, name }. A legacy string is a
  // branch (claude/…) or a cloud tag (claude:<short>).
  function author(it) {
    const a = it && Object.prototype.hasOwnProperty.call(it, 'author') ? it.author : it;
    if (a && typeof a === 'object') return { session: a.session || '', short: a.short || '', persona: a.persona || '', name: a.name || '', title: a.title || '' };
    const s = String(a || '').trim();
    const tag = s.match(/^[a-z]+:([0-9a-f]{8})$/);
    return { session: '', short: tag ? tag[1] : '', persona: '', name: s, title: '' };
  }

  // A note's author, with the fields board.py adds.
  const noteAuthor = (n) => ({ ...author(n.author), session: n.session || '', persona: n.persona || '', short: n.short || author(n.author).short, title: n.title || '' });

  const today = () => new Date().toISOString().slice(0, 10);
  const live = (it, day) => it && !it.done && title(it) && (!it.until || String(it.until).slice(0, 10) >= day);

  function posts(items, day = today()) {
    return (items || []).filter(it => live(it, day)).sort((a, b) =>
      (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  }

  function sessionHref(who) {
    if (HEX8.test(who.short || '')) return 'https://mehrlander.github.io/web-tools/pages/session.html#id=' + who.short;
    if (/^session_[A-Za-z0-9]+$/.test(who.session || '')) return 'https://claude.ai/code/' + who.session;
    return '';
  }

  function signer(raw, ctx = {}) {
    let who = raw && raw.persona !== undefined && raw.short !== undefined ? raw : author(raw);
    // An older author string (a branch name) that the board's header maps
    // to a session, in `signers`, signs as that session; notes are never
    // edited, so the map is how an older reply gets a full signature.
    const alias = !who.session && !who.short && !who.persona && ctx.signers && ctx.signers[who.name];
    if (alias) who = { ...who, ...author({ author: alias }), name: who.name };
    const programs = ctx.programs || [];
    const persona = who.persona || '';
    const agent = persona.match(/^portable:([a-z0-9-]+)$/);
    const href = sessionHref(who);
    if (agent) {
      const n = agent[1];
      return { name: n.charAt(0).toUpperCase() + n.slice(1).replace(/-/g, ' '), kind: 'agent', kindLabel: 'agent', persona, img: AGENT_ICONS + n + '.svg', program: null, href };
    }
    const prog = programs.find(p => p.name === persona) || (who.session ? programs.find(p => p.session && p.session === who.session) : null);
    if (prog) return { name: prog.label || prog.name, kind: 'program', kindLabel: 'standing', persona: prog.name, img: '', program: prog.row || prog, href };
    if (ctx.owner && (who.name === ctx.owner || persona === 'owner')) return { name: ctx.owner, kind: 'owner', kindLabel: 'owner', persona: 'owner', img: '', program: null, href };
    const name = who.title || persona || (who.short ? 'Session ' + who.short : who.session ? 'Session ' + who.session.replace(/^session_/, '').slice(0, 8) : who.name || 'Unknown');
    return { name, kind: 'unmarked', kindLabel: who.short || who.session ? 'worker' : 'older reply', persona, img: '', program: null, href };
  }

  window.Board = { PATH, TITLE_MAX, isBoard, title, author, noteAuthor, posts, signer, sessionHref };
})();
