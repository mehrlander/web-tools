(() => {
  if (!window.GH) {
    throw new Error('gh-fetch.js requires window.GH (load gh-api.js first)');
  }

  const proto = window.GH.prototype;

  // The Claude Code session that authored a commit or PR, from the
  // `Claude-Session:` trailer the harness writes. That trailer is the only
  // session identity git carries: commits are SSH-signed, but the key is
  // Anthropic's and constant (measured across 41 distinct sessions in one repo,
  // one signing key), so the signature identifies the author, not the session.
  // Author and committer are a fixed `Claude <noreply@anthropic.com>`.
  const SESSION_RE = /https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]+/;
  const sessionIn = text => (String(text || '').match(SESSION_RE) || [''])[0];
  window.GH.sessionIn = sessionIn;

  // The session a branch's own commits name, from the last few commits a walk
  // below fetched. A quarter of branch tips are merges GitHub wrote, which carry
  // no trailer, so the tip alone is not enough. `history` lists every ancestor
  // across both parents of a merge, main's own sessions among them, so the walk
  // follows first parents and never enters a merged side. Good enough to link an
  // icon: it cannot see where the branch left main, so where the branch's own
  // commits name none it can still reach a squash merge on main.
  // skills/in-flight/in-flight.py is the exact one.
  const lineSession = target => {
    const nodes = (target && target.history && target.history.nodes) || [];
    const byOid = new Map(nodes.filter(c => c && c.oid).map(c => [c.oid, c]));
    const firstParent = c => {
      const p = c.parents && c.parents.nodes && c.parents.nodes[0];
      return p && p.oid ? byOid.get(p.oid) : undefined;
    };
    for (let c = nodes[0]; c; c = firstParent(c)) {
      const s = sessionIn(c.messageBody);
      if (s) return s;
    }
    return '';
  };

  // The GraphQL query documents, named and lifted out of the methods that send
  // them. The sandbox cannot POST GraphQL (its proxy serves a pinned set of
  // operations), so these ship unverified against live data and each degrades
  // rather than throws. But the question they raise first is a typecheck, not a
  // data question, and a typecheck needs no network: GitHub publishes its schema
  // as a static document, so `npm test` validates every document below against a
  // pruned copy of it (node/test/graphql-schema.test.mjs). Naming them here is
  // what lets a checker read them without executing a request. Live behavior
  // stays the live-confirm task's business.
  const SLOTS = Array.from({ length: 20 }, (_, i) => i);
  // The texts of up to TEXTS files of one repository, each an object of its own,
  // `by` its blob sha or an expression, 'ref:path'.
  const TEXTS = 50;
  const textsQuery = (name, by, type) => (n) => {
    const at = Array.from({ length: n }, (_, i) => i);
    return `query ${name}($owner:String!, $name:String!, ${at.map(i => `$t${i}:${type}!`).join(', ')}) {
      repository(owner:$owner, name:$name) {
        ${at.map(i => `t${i}: object(${by}:$t${i}) { ... on Blob { text byteSize } }`).join('\n        ')}
      }
    }`;
  };
  const BLOB_TEXTS = textsQuery('BlobTexts', 'oid', 'GitObjectID'), FILE_TEXTS = textsQuery('FileTexts', 'expression', 'String');
  const QUERIES = {
    // Every walk of branches is newest first, so a cap cuts the oldest. GitHub's
    // own order is by name, and 500 of home's 644 branches by name left out 23 of
    // the 98 active in two weeks (2026-09-09). TAG_COMMIT_DATE orders any ref by
    // its commit's date, despite its name.
    branchesDated: `query BranchesDated($owner:String!, $name:String!, $per:Int!, $cursor:String) {
          repository(owner:$owner, name:$name) {
            refs(refPrefix:"refs/heads/", first:$per, after:$cursor, orderBy:{field:TAG_COMMIT_DATE, direction:DESC}) {
              pageInfo { hasNextPage endCursor }
              nodes { name target { ... on Commit { oid committedDate messageHeadline } } }
            }
          }
        }`,
    branchesForPath: `query BranchesForPath($owner:String!, $name:String!, $path:String!, $per:Int!, $cursor:String) {
          repository(owner:$owner, name:$name) {
            defaultBranchRef { name target { ... on Commit { file(path:$path) { oid } } } }
            refs(refPrefix:"refs/heads/", first:$per, after:$cursor, orderBy:{field:TAG_COMMIT_DATE, direction:DESC}) {
              pageInfo { hasNextPage endCursor }
              nodes { name target { ... on Commit {
                oid committedDate messageHeadline file(path:$path) { oid } } } }
            }
          }
        }`,
    // 1,700 nodes a page of 100, well inside GitHub's limit. The parent is what
    // lineSession walks.
    branchesDatedSessions: `query BranchesDatedSessions($owner:String!, $name:String!, $per:Int!, $depth:Int!, $cursor:String) {
          repository(owner:$owner, name:$name) {
            refs(refPrefix:"refs/heads/", first:$per, after:$cursor, orderBy:{field:TAG_COMMIT_DATE, direction:DESC}) {
              pageInfo { hasNextPage endCursor }
              nodes { name target { ... on Commit {
                oid committedDate messageHeadline
                history(first:$depth) { nodes { oid messageBody parents(first:1) { nodes { oid } } } } } } }
            }
          }
        }`,
    mergedFiles: `query MergedFiles($ids:[ID!]!) {
      nodes(ids:$ids) { ... on PullRequest {
        number repository { nameWithOwner }
        files(first:100) { totalCount pageInfo { hasNextPage } nodes { path changeType } }
      } }
    }`,
    folderTexts: `query FolderTexts($owner:String!, $name:String!, $at:String!) {
      repository(owner:$owner, name:$name) { object(expression:$at) { ... on Tree {
        entries { name oid object { ... on Blob { text isTruncated } } }
      } } }
    }`,
    blobTexts: BLOB_TEXTS(TEXTS),
    fileTexts: FILE_TEXTS(TEXTS),
    // The last commit to each of up to 20 files. A slot no path fills asks for
    // the branch's own last commit, which the method leaves out.
    lastCommits: `query LastCommits($owner:String!, $name:String!, $at:String!, ${SLOTS.map(i => `$p${i}:String`).join(', ')}) {
      repository(owner:$owner, name:$name) { object(expression:$at) { ... on Commit {
        ${SLOTS.map(i => `f${i}: history(first:1, path:$p${i}) { nodes { oid committedDate messageHeadline url author { name user { login } } } }`).join('\n        ')}
      } } }
    }`,
  };
  window.GH.queries = QUERIES;

  // The last commit to touch each of up to 20 paths as of `ref`, as a Map from
  // path to { oid, committedDate, messageHeadline, url, author }. A path with no
  // commits is left out.
  proto.lastCommits = async function(paths, ref) {
    const [owner, name] = this.repo.split('/');
    const data = await this.graphql(QUERIES.lastCommits, { owner, name, at: ref, ...Object.fromEntries(paths.slice(0, SLOTS.length).map((p, i) => ['p' + i, p])) });
    const at = data?.repository?.object;
    if (!at) throw new Error('No commit at ' + ref);
    return new Map(paths.map((p, i) => [p, at['f' + i]?.nodes?.[0]]).filter(([, c]) => c));
  };

  // Match by repository and number, never by array position. GitHub can
  // return partial data. Leave incomplete lists to the existing REST read.
  proto.mergedFiles = async function(ids) {
    const data = await this.graphql(QUERIES.mergedFiles, { ids });
    const paths = new Map();
    for (const pr of data?.nodes || []) {
      const files = pr?.files;
      if (!pr?.repository?.nameWithOwner || !pr.number || files?.pageInfo?.hasNextPage !== false ||
          !Array.isArray(files.nodes) || files.nodes.length !== files.totalCount ||
          files.nodes.some(f => !f?.path || !f.changeType)) continue;
      paths.set(pr.repository.nameWithOwner + '#' + pr.number,
        files.nodes.filter(f => f.changeType !== 'DELETED').map(f => f.path));
    }
    return paths;
  };

  // Every whole text file directly in one folder, as [{ name, text }], in one
  // call where REST takes a call per file. A folder that is not there, or a
  // refused read, throws.
  proto.folderFiles = async function(path) {
    const [owner, name] = this.repo.split('/');
    const data = await this.graphql(QUERIES.folderTexts, { owner, name, at: this.readRef(path + '/') + ':' + path });
    const entries = data?.repository?.object?.entries;
    if (!entries) throw new Error('Folder not found: ' + path);
    return entries.filter(e => typeof e.object?.text === 'string' && !e.object.isTruncated)
      .map(e => ({ name: e.name, text: e.object.text }));
  };

  // ── Many files in one request ─────────────────────────────────────────────
  // The files asked for in one turn of the page go out together, TEXTS to a
  // request, where REST takes a request a file.
  //
  //   await gh.joinedText(at)   one file's whole text, `at` its blob sha or
  //                             'ref:path'; null where GitHub says there is no
  //                             such file; undefined where the caller is to read
  //                             it alone, which says nothing of the file: fewer
  //                             than FEW were asked for, GraphQL refused or has
  //                             no token, or it gave no whole text. Never throws
  //   await gh.textAt(path, o)  a file's text that way, read alone (get, with
  //                             `o`) where it has to be. Null where there is none
  //
  // A refusal is remembered for the token: a cloud session's proxy refuses
  // every query. Two who ask for one file share its request.
  //
  // THE COST. GitHub counts GraphQL apart from REST, 5,000 points an hour, and a
  // query of these takes one, having no lists in it (docs.github.com, "Rate
  // limits and query limits for the GraphQL API").
  const FEW = 8;
  const joining = new Map();   // a token and a repository -> the turn being gathered
  const out = new Map();       // those and a file -> its turn, until that is read
  let refused = '';
  proto.joinedText = async function(at) {
    const token = this.headers.Authorization, here = token + ' ' + this.repo + ' ';
    if (!token || token === refused) return undefined;
    let turn = out.get(here + at) || joining.get(here);
    const first = !turn;
    if (first) {
      turn = { ask: new Set() };
      turn.texts = new Promise((r) => { turn.done = r; });
      joining.set(here, turn);
    }
    turn.ask.add(at);
    out.set(here + at, turn);
    // The first to ask sends for all, inside its own await, so that the
    // requests belong to its job (gh-boot.js, the job ledger).
    if (first) {
      await null;
      joining.delete(here);
      const texts = await joined(this, [...turn.ask]);
      for (const x of turn.ask) out.delete(here + x);
      turn.done(texts);
    }
    return (await turn.texts).get(at);
  };
  proto.textAt = async function(path, opts) {
    const text = await this.joinedText(this.readRef(path) + ':' + path);
    return text !== undefined ? text : (await window.GH.found(this.get(path, opts)))?.text ?? null;
  };
  async function joined(gh, ask) {
    const [owner, name] = gh.repo.split('/'), isSha = (x) => /^[0-9a-f]{40}$/.test(x), texts = new Map(), asks = [];
    for (const [list, query] of [[ask.filter(isSha), BLOB_TEXTS], [ask.filter((x) => !isSha(x)), FILE_TEXTS]])
      for (let i = 0; list.length >= FEW && i < list.length; i += TEXTS) asks.push([list.slice(i, i + TEXTS), query]);
    await Promise.all(asks.map(async ([list, query]) => {
      try {
        const errors = [], { repository } = await gh.graphql(query(list.length), { owner, name, ...Object.fromEntries(list.map((x, i) => ['t' + i, x])) }, { errors });
        list.forEach((x, i) => {
          const b = repository?.['t' + i];
          // Nothing for a file is GitHub saying there is none, unless it says of any that it failed.
          if (b === null && !errors.length) return texts.set(x, null);
          const bytes = typeof b?.text === 'string' && new TextEncoder().encode(b.text);
          // Only the file byte for byte, so not one cut short, decoded as a read alone decodes it.
          if (bytes && bytes.length === b.byteSize) texts.set(x, new TextDecoder().decode(bytes));
        });
      } catch (e) {
        // A dropped connection, or a fault of GitHub's, says nothing about the next request.
        if (e?.status >= 400 && e.status < 500) refused = gh.headers.Authorization;
        window.__note?.(e, { where: 'gh-fetch.js', why: list.length + ' files of ' + gh.repo + ' are read one at a time' });
      }
    }));
    return texts;
  }

  proto.repos = async function(user = 'anthropics', opts = {}) {
    const endpoint = this.headers.Authorization ? '/user/repos' : `/users/${user}/repos`, out = [];
    for (let page = 1; ; page++) {
      const rows = await this.req(`${endpoint}?sort=updated&per_page=100${page > 1 ? '&page=' + page : ''}`, opts) || [];
      out.push(...rows);
      if (rows.length < 100) return out;
    }
  };

  // `opts` rides through to fetch for the same reason get()'s does: a listing
  // read to recover a blob sha must not be answered from the browser's cache.
  proto.ls = async function(path = '', opts = {}) {
    const { ref: at, ...rest } = opts;
    const data = await this.req(`contents/${window.GH.path(path)}?ref=${encodeURIComponent(at || this.readRef(path ? path.replace(/\/?$/, '/') : ''))}`, rest);
    if (!Array.isArray(data)) throw new Error('Path is not a directory');
    return data.sort((a, b) => {
      if (a.type === b.type) return a.name.localeCompare(b.name);
      return a.type === 'dir' ? -1 : 1;
    });
  };

  proto.branches = async function(per = 100, page = 1) {
    return this.req(`branches?per_page=${per}` + (page > 1 ? '&page=' + page : ''));
  };

  // GraphQL primitive: POST to the v4 endpoint reusing the REST token in
  // `this.headers`. The first GraphQL path in the codebase; REST `req()` can't
  // reach it (different host + verb), so this stands alongside rather than under it.
  const opOf = q => (String(q).match(/query\s+(\w+)/) || [])[1] || 'unnamed query';

  // Field errors a caller has declared normal for its query, so graphql() can
  // tell "this is how the API answers" from "something went wrong."
  //
  // missingFile is the one that matters. Commit.file(path:) reports a field
  // error for every branch where the path does not resolve, and the answer is
  // correct: the data tree's null says the same thing, which is precisely what
  // branchesForPath asked. Measured against mehrlander/home on 2026-08-06: 472
  // branches, the file on 38 of them, so one page of the scan produced 91 to 94
  // of these and five pages produced 434. Logging that is not a warning about
  // anything; it is a per-branch count printed as if it were a fault, and it
  // buries the rejections the log exists to surface.
  //
  // Matched two ways because GraphQL only SHOULD carry `path` on a field error:
  // the structural test when it is there, the message when it is not.
  const EXPECTED = {
    missingFile: e =>
      (Array.isArray(e && e.path) && e.path[e.path.length - 1] === 'file') ||
      /could not resolve file for path/i.test((e && e.message) || ''),
  };
  window.GH.expectedErrors = EXPECTED;

  // opts.expected is a predicate over one GraphQL error. Errors it accepts are
  // dropped from the console note; anything left is still reported. Omit it and
  // every field error is unexpected, which is the right default for a query
  // whose normal answer carries none. An array in opts.errors is given them all.
  proto.graphql = async function(query, variables = {}, opts = {}) {
    try {
      // One retry on a DROPPED CONNECTION, the same allowance GH.req makes for
      // a REST read and for the same reason: on a phone a dropped request is
      // weather, and this POST is a read whatever the verb says, so repeating it
      // cannot write anything twice. An HTTP error is not retried here: that is
      // GitHub answering, and the answer will not change in 600ms.
      let res;
      for (let attempt = 1; ; attempt++) {
        try {
          const fn = typeof window !== 'undefined' && window.fetch ? window.fetch : fetch;
          res = await fn('https://api.github.com/graphql', {
            method: 'POST',
            headers: { ...this.headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ query, variables })
          });
          break;
        } catch (e) {
          if (attempt === 1) { await new Promise(r => setTimeout(r, 600)); continue; }
          const err = new Error(`Network error on ${opOf(query)}: ${e?.message || e}`);
          err.status = 0;
          err.cause = e;
          throw err;
        }
      }
      if (!res.ok) throw await window.GH.failure(res, 'https://api.github.com/graphql', 'GitHub GraphQL Error');
      const json = await res.json();
      // GraphQL's partial-response model: errors ride BESIDE data, and for
      // Commit.file(path:) they routinely do. Measured live 2026-08-02 (the
      // first FAB capture): BranchesForPath came back with one "Could not
      // resolve file for path" error PER BRANCH lacking the file, alongside
      // a data tree whose nulls said the same thing, and treating any errors
      // as fatal threw the whole answer away. Data present means the query
      // ran and the nulls already carry the misses, so hand it back.
      //
      // Only the errors the caller did NOT expect are worth a line. A console
      // that warns about normal behaviour trains its reader to skip it, and
      // the rejections below are the thing this log exists to make visible.
      opts.errors?.push(...(json.errors || []));
      if (json.errors && json.data != null) {
        const unexpected = opts.expected ? json.errors.filter(e => !opts.expected(e)) : json.errors;
        if (unexpected.length) {
          try { console.warn(`gh-fetch: GraphQL ${opOf(query)} returned partial data (${unexpected.length} unexpected field error(s); first: ${unexpected[0]?.message})`); } catch {}
        }
        return json.data;
      }
      if (json.errors) throw new Error(json.errors.map(e => e.message).join('; '));
      return json.data;
    } catch (e) {
      // Every caller degrades on purpose (a rejected query costs a feature,
      // not a page), which had a side effect: the rejection vanished, and
      // whether these queries work against the real API stayed unknowable
      // from the outside. Named here once, so the console buffer, and with
      // it a FAB capture, records every rejection with the operation name
      // and the message GitHub sent. The rethrow keeps the degrade paths
      // exactly as they were.
      try { console.warn(`gh-fetch: GraphQL ${opOf(query)} rejected: ${e?.message || e}`); } catch {}
      throw e;
    }
  };

  // ── Branches ──────────────────────────────────────────────────────────────
  //
  // One walk of a repository's branches, newest first, in pages of `per` up to
  // `max`. Gives { nodes, repo, errors, capped }: `repo` the last page's
  // repository, `errors` what GraphQL sent beside the data, and `capped` whether
  // there are more branches than `max`.
  const walkRefs = async (gh, query, vars, { per, max, expected }) => {
    const [owner, name] = (gh.repo || '').split('/');
    const nodes = [], errors = [];
    let repo, cursor = null, more = true;
    while (more && nodes.length < max) {
      const data = await gh.graphql(query, { owner, name, ...vars, per: Math.min(per, max - nodes.length), cursor }, { expected, errors });
      repo = data?.repository;
      if (!repo) throw Object.assign(new Error(errors[0]?.message || 'GitHub sent no repository ' + gh.repo), { status: 404 });
      nodes.push(...(repo.refs?.nodes || []));
      more = !!repo.refs?.pageInfo?.hasNextPage;
      cursor = repo.refs?.pageInfo?.endCursor;
    }
    return { nodes, repo, errors, capped: more };
  };
  // A branch as every list has it: its last commit's date, age, sha and subject.
  const branchRow = ({ name, target }) => ({ name, date: target?.committedDate || '', ago: window.GH.ago(target?.committedDate),
    sha: target?.oid || '', subject: target?.messageHeadline || '' });
  // The dates are ISO 8601, so their text sorts by time.
  const newestFirst = (rows) => rows.sort((a, b) => b.date.localeCompare(a.date));

  // REST's branch list carries no date, so this one needs a token.
  proto.branchesDated = async function(per = 100, max = 500) {
    return newestFirst((await walkRefs(this, QUERIES.branchesDated, {}, { per, max })).nodes.map(branchRow));
  };

  // The dated list, and the session each branch's own commits name, by branch.
  // `capped` says whether `max` cut it. The State view shows the last answer for
  // each repository, from window.__graphQLByRepo.
  proto.branchesDatedSessions = async function(per = 100, max = 500, depth = 8) {
    const query = QUERIES.branchesDatedSessions, t0 = Date.now();
    const { nodes, repo, errors, capped } = await walkRefs(this, query, { depth }, { per, max });
    const branches = newestFirst(nodes.map(branchRow));
    const sessions = Object.fromEntries(nodes.map(n => [n.name, lineSession(n.target)]).filter(([, s]) => s));
    const [owner, name] = this.repo.split('/');
    (window.__graphQLByRepo ||= {})[this.repo] = {
      repo: this.repo, at: new Date().toISOString(), duration: Date.now() - t0, query, variables: { owner, name, per: Math.min(per, max), depth },
      raw: { repository: repo, ...(errors.length && { _errors: errors }) }, branches, sessions, capped,
    };
    // `errors` only where GitHub sent some beside the data: the list is then partial.
    return { branches, sessions, capped, ...(errors.length && { errors }) };
  };

  // The dated list with the blob id of one path at each branch (null where the
  // branch has no such file), and the default branch's own to compare with, so a
  // caller can mark where a file differs without a compare per branch.
  proto.branchesForPath = async function(path, per = 100, max = 500) {
    const { nodes, repo } = await walkRefs(this, QUERIES.branchesForPath, { path }, { per, max, expected: EXPECTED.missingFile });
    return { defaultBranch: repo.defaultBranchRef?.name || '', defaultOid: repo.defaultBranchRef?.target?.file?.oid || null,
      branches: newestFirst(nodes.map(n => ({ ...branchRow(n), fileOid: n.target?.file?.oid || null }))) };
  };

  // For pages kept outside this repository: nothing here calls either.
  proto.tags = async function(per = 100) { return this.req(`tags?per_page=${per}`); };
  proto.commit = async function(sha) { return this.req(`commits/${sha}`); };

  proto.compare = async function(base, head) {
    return this.req(`compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`);
  };

  // Recent commits on a ref (the repo's default branch when `sha` is omitted),
  // normalized to the shape the activity cache stores. history() is the
  // path-scoped sibling; this is the whole-branch stream the activity crawl and
  // the cross-repo recent strip read.
  proto.commits = async function(limit = 20, sha) {
    const q = sha
      ? `commits?sha=${encodeURIComponent(sha)}&per_page=${limit}`
      : `commits?per_page=${limit}`;
    const data = await this.req(q);
    return (data || []).map(c => ({
      sha: c.sha,
      msg: (c.commit?.message || '').split('\n')[0].slice(0, 100),
      date: c.commit?.committer?.date || c.commit?.author?.date || '',
      author: c.commit?.author?.name || c.author?.login || '',
    }));
  };

  // Open (or other-state) pull requests, trimmed to what the activity cache and
  // the cross-repo view render. A repo with PRs disabled 404s at the caller.
  proto.pulls = async function(state = 'open', per = 30) {
    const data = await this.req(`pulls?state=${state}&per_page=${per}`);
    return (data || []).map(p => ({
      number: p.number,
      title: p.title || '',
      head: p.head?.ref || '',
      // The head commit and GitHub's own id, which kits/pulls.js reads files by.
      headSha: p.head?.sha || '',
      nodeId: p.node_id || '',
      draft: !!p.draft,
      updatedAt: p.updated_at || '',
      // The Claude Code session that authored the branch, lifted from the guide
      // PR body's session-link footer (the list endpoint already carries body,
      // so this costs no extra call). Empty for a PR opened by hand or without
      // the footer. Powers the Open view's per-branch session link.
      session: sessionIn(p.body),
      // The body itself, for the same reason and at the same price: the list
      // endpoint already returned it. The fab's render tab shows the guide PR
      // body as the branch's story, so it needs the markdown, not just the one
      // footer line lifted out of it above.
      body: p.body || '',
    }));
  };

  // The PR each branch LAST had, in any state, as a lean row per head.
  //
  // Why this exists beside pulls('open'): a branch's PR merges and closes, and
  // the branch stays. Reading open PRs alone therefore answers "does this
  // branch have an open PR", which is not the question a branch list asks, and
  // every merged branch came back "no PR" (measured 2026-08-15 across the
  // Activity view's Recent scope, where nearly every row was a merged branch
  // whose PR the open read could not see).
  //
  // One call, not one per branch: `state=all` sorted by recent activity, capped
  // and deduped here to the newest PR per head. A branch can have several PRs
  // over its life (a merge ends a PR, not the branch), so the highest number
  // wins and `count` says how many were in reach.
  //
  // The title rides, the body does not. The open read carries bodies because
  // the guide pane renders one; carrying them for a hundred closed PRs would
  // multiply the activity cache by the size of its own history for a field
  // nothing reads. A title is a line, it costs a fraction of one body, and
  // without it a merged PR is a bare number: the finder cannot label its row
  // and the branch pill has nothing to say on hover.
  //
  // `reach` is the honesty half of the answer: the oldest updated_at the page
  // reached, and '' when the list was not capped, meaning every PR the repo has
  // is in `rows`. Without it, "no PR" past the cap is a guess wearing a fact's
  // clothes.
  proto.branchPulls = async function(per = 100) {
    const data = await this.req(`pulls?state=all&sort=updated&direction=desc&per_page=${per}`);
    const list = data || [];
    const byHead = new Map();
    for (const p of list) {
      const head = p.head?.ref || '';
      if (!head) continue;
      const prev = byHead.get(head);
      const row = {
        head,
        number: p.number,
        title: p.title || '',
        // 'open' | 'merged' | 'closed'. GitHub reports a merged PR as closed
        // with a merged_at, and the difference is the whole point here: a
        // merged branch is finished work, a closed one is abandoned.
        state: p.merged_at ? 'merged' : (p.state === 'open' ? 'open' : 'closed'),
        draft: !!p.draft,
        updatedAt: p.updated_at || '',
        count: (prev?.count || 0) + 1,
      };
      // Newest by number wins the display fields; the count keeps every PR the
      // head has had, whichever order they arrived in.
      byHead.set(head, (prev && prev.number > row.number) ? { ...prev, count: row.count } : row);
    }
    const reach = list.length >= per ? (list[list.length - 1]?.updated_at || '') : '';
    return { rows: [...byHead.values()], reach };
  };

  // The repo's PR WATERMARK: when its most recently touched pull request was
  // last touched, in any state, and nothing else. One row of the same list
  // branchPulls reads a hundred of. Reading the same endpoint with the same
  // sort is what makes this a probe rather than a second source: a watermark
  // cannot disagree with the index it gates, because it IS the index's first
  // row.
  //
  // It exists because the activity cache stores PR state (openPRs, branchPRs,
  // prReach) and a pull request opening, merging or closing moves NO push
  // timestamp. The estate-wide pushed_at listing therefore cannot see any of
  // it, so a crawl gated on pushes alone would freeze every branch row's PR
  // verdict until something happened to push.
  //
  // It OVER-reports and never under-reports, which is the only direction a gate
  // may err: updated_at moves on a comment or a review too, so a quiet thread
  // can trigger a crawl that then finds nothing material and skips its commit.
  // That costs calls. Under-reporting would cost correctness, silently.
  //
  // A repo with no pull requests at all reads as '' rather than as an error,
  // and '' compares equal to itself on the next pass, so an empty repo is quiet
  // rather than permanently unreadable.
  proto.prWatermark = async function(){
    const data = await this.req('pulls?state=all&sort=updated&direction=desc&per_page=1');
    const p = (data || [])[0];
    return { updatedAt: p?.updated_at || '', number: p?.number || 0 };
  };

  proto.history = async function(path, limit = 20) {
    const data = await this.req(`commits?path=${encodeURIComponent(path)}&sha=${encodeURIComponent(this.readRef(path))}&per_page=${limit}`);
    return data.map(c => ({
      sha: c.sha,
      msg: c.commit.message.split('\n')[0].slice(0, 80),
      date: c.commit.committer.date,
      ago: this.ago(c.commit.committer.date),
      author: c.commit.author.name
    }));
  };

  // How long ago a date was, in its largest whole unit: "3d ago", "2h ago";
  // "just now" under a minute and for a date in the future; '' for no date or
  // one that does not parse. A static, so a view formats an age without
  // building a client to do it. One rule for every view: until 2026-10-20
  // seven copies disagreed, and a 40-hour-old commit read "1d ago", "40h ago"
  // or "2d ago" depending on which view showed it. A view with a clock of its
  // own passes its `now`, so the age is drawn again when that moves.
  window.GH.ago = function(date, now = Date.now()) {
    const t = date instanceof Date ? date.getTime() : typeof date === 'number' ? date : Date.parse(date);
    if (date == null || date === '' || !Number.isFinite(t)) return '';
    const s = (now - t) / 1000;
    for (const [unit, v] of [['y', 31536000], ['mo', 2592000], ['d', 86400], ['h', 3600], ['m', 60]]) {
      if (s >= v) return `${Math.floor(s / v)}${unit} ago`;
    }
    return 'just now';
  };
  proto.ago = function(date) { return window.GH.ago(date); };
  // The same age where a row has no room for the words: "3d", "2h", "now".
  window.GH.agoShort = (date, now) => window.GH.ago(date, now).replace(' ago', '').replace('just now', 'now');

  proto.parseUrl = function(url) {
    const m = url.match(/github\.com\/([^\/]+)\/([^\/]+)(?:\/(?:tree|blob)\/([^\/]+))?(?:\/(.+))?/);
    if (!m) return null;
    return {
      repo: `${m[1]}/${m[2]}`,
      // '' when the URL names no ref, so the caller picks: repo.js falls back
      // to the repo's default branch, a reader to the selection.
      ref: m[3] || '',
      path: (m[4] || '').replace(/\/$/, '')
    };
  };
})();
