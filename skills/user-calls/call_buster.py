#!/usr/bin/env python3
"""call_buster.py: sweep the open user calls and open errands for items that
only appear to wait on the owner, because evidence on record already settles
them or shrinks the owner's part.

    call_buster.py [--store D] [--json] [--only ID[,ID]] [--calls-only | --errands-only]

The patterns and their order come from web-tools-private
inquiries/call-buster-zy5egy.md. Each check returns findings; an item
gets the first finding with the strongest verdict, and every other finding is
printed under it. A verdict is one of:

    dissolvable   the evidence answers the item; closing it needs no owner input
    reducible     the owner keeps a part, but less of it (a default, a merge, a fold)
    owner's       no pattern matched; the item stays as filed
    not checked   a read the check needs failed; the item stays as filed

A finding marked `read` rests on a heuristic: a reader confirms it before it
is proposed. A finding without it rests on a mechanical comparison. The sweep
closes nothing.

Calls come from the store user-call.py finds (the .web-tools.json "user-calls"
folder), on origin/main. Errands are requests on the store repo's `background`
branch, errands/requests/<id>.json, with no errands/results/<id>.json. Remote
reads (pull requests, branches, files at a ref) go through `gh api`.
"""
import datetime
import importlib.util
import json
import os
import posixpath
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ORDER = {"dissolvable": 0, "reducible": 1, "not checked": 2, "owner's": 3}
STALE_DAYS = 14
CALL_ID = re.compile(r"^[0-9a-f]{8}-[a-z0-9-]+$")
PR_REF = re.compile(r"^([^/\s]+)/([^#\s]+)#(\d+)$")
FILE_REF = re.compile(r"^([^/\s]+)/([^@:\s]+)(?:@([^:\s]+))?:([^#\s]+)")
RESOURCE = re.compile(r"\b(token|secret|credential|api key|ssh key|new machine|service account)s?\b", re.I)
MOOT = re.compile(r"^(withdrawn|superseded|replaced|declined?|drop(ped)?|reject(ed)?|no)\b", re.I)
NEWS_ENTRY = re.compile(r"^- \*\*.*\*\* \(`([^`]*)`\)\s*$")
NEWS_REASON = re.compile(r"^\s+- Reason: (.+?)\s*$")
NEWS_URL = re.compile(r"^\s+- URL: (\S+)")

# What happens if the owner never answers, per pattern.
SILENCE = {
    "done, not recorded": "Nothing changes in the work; the item stays in the queue and is counted as waiting.",
    "overtaken": "Nothing is lost; the item asks about work that later work replaced.",
    "consequence of another call": "The item waits on its parent; answering the parent settles it.",
    "document follows code": "The document keeps stating something the code does not do.",
    "shipped without the answer": "What shipped stays; the default is to keep it.",
    "recurring duplicate": "Each repeat waits separately for one answer that covers all of them.",
    "partly answered by later work": "The done items stay listed as open, beside the ones that still need an answer.",
    "an existing resource already serves": "The work goes on with the resource already in use.",
    "blocker cleared": "The item can be answered now; nothing it waited on is still open.",
}


class ReadFailed(Exception):
    pass


def finding(verdict, pattern, says, evidence=(), read=False):
    return {"verdict": verdict, "pattern": pattern, "says": says,
            "evidence": list(evidence), "read": read, "if_silent": SILENCE.get(pattern, "")}


def age_days(stamp, now):
    try:
        t = datetime.datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
    except ValueError:
        return None
    return (now - t).days


def norm_url(u):
    return re.sub(r"[?#].*$", "", u.strip()).rstrip("/").lower()


# ---------------------------------------------------------------------------
# Checks on user calls, cheapest first. Each takes (call, world, now) and
# returns a list of findings. `world` is the reader below or a test fake.
# ---------------------------------------------------------------------------
def check_depends_on(c, world, now):
    out = []
    for ref in c.get("depends_on") or []:
        if CALL_ID.match(ref):
            parent = world.call(ref)
            if parent is None:
                out.append(finding("not checked", "consequence of another call", f"parent call {ref} is not in the store"))
            elif parent.get("status") == "open":
                out.append(finding("reducible", "consequence of another call",
                                   f"waits on open call {ref}; fold it into that call's answer",
                                   [world.call_link(ref)]))
            else:
                answer = str((parent.get("closed") or {}).get("answer") or "closed")
                if MOOT.search(answer):
                    out.append(finding("dissolvable", "consequence of another call",
                                       f"parent call {ref} closed as {answer}; this call's premise went with it",
                                       [world.call_link(ref)], read=True))
                else:
                    out.append(finding("reducible", "blocker cleared",
                                       f"parent call {ref} answered {answer}; this call can be answered now",
                                       [world.call_link(ref)]))
            continue
        m = PR_REF.match(ref)
        if not m:
            continue
        pr = world.pr(*m.groups())
        if pr is None:
            out.append(finding("not checked", "blocker cleared", f"could not read {ref}"))
        elif pr["state"] == "closed" and not pr["merged"]:
            out.append(finding("reducible", "overtaken", f"depends on {ref}, closed without merging",
                               [pr["url"]], read=True))
        elif pr["merged"]:
            out.append(finding("reducible", "blocker cleared", f"depends on {ref}, merged {pr['merged_at'][:10]}",
                               [pr["url"]]))
    return out


def check_file_ref(c, world, now):
    """A documentation call's edits against its branch and against main."""
    if c.get("kind") != "documentation" or not c.get("file"):
        return []
    m = FILE_REF.match(c["file"])
    if not m:
        return []
    owner, repo, branch, path = m.groups()
    if "/lists/" in "/" + path or path.startswith("lists/"):
        return []   # list calls edit entries; their text check is user-call.py's
    try:
        main = world.file(owner, repo, "main", path)
        gone = branch and not world.branch_exists(owner, repo, branch)
    except ReadFailed as e:
        return [finding("not checked", "done, not recorded", str(e))]
    edits = [e for e in c.get("edits") or [] if isinstance(e, dict)
             and isinstance(e.get("from"), str) and isinstance(e.get("to"), str)]
    link = world.blob_link(owner, repo, "main", path)
    if main is not None and edits:
        landed = [e for e in edits if e["to"].strip() and e["to"].strip() in main
                  and not (e["from"].strip() and e["from"].strip() not in e["to"] and e["from"].strip() in main)]
        if len(landed) == len(edits):
            return [finding("dissolvable", "done, not recorded",
                            f"all {len(edits)} edit(s) already read on main in {path}", [link])]
        if landed:
            return [finding("reducible", "done, not recorded",
                            f"{len(landed)} of {len(edits)} edit(s) already read on main", [link])]
        stale = [e for e in edits if e["from"].strip() and e["from"].strip() not in main]
        if stale and len(stale) == len(edits) and not c.get("new"):
            return [finding("reducible", "overtaken",
                            f"none of the {len(edits)} edit(s)' old text is on main any more; main moved under the call",
                            [link], read=True)]
    if main is None and not c.get("new") and not gone:
        return [finding("reducible", "overtaken", f"{path} is not on main and the call is not marked new",
                        [world.tree_link(owner, repo, "main")], read=True)]
    if gone:
        return [finding("reducible", "overtaken", f"branch {branch} no longer exists; the edits cannot be applied as filed",
                        [world.tree_link(owner, repo, "main")], read=True)]
    return []


ANCHOR = re.compile(r"\]\(([^)#\s]*)#([a-z0-9-]+)\)")
HEADING = re.compile(r"^#{1,6}\s+(.+?)\s*$", re.M)


def slug(heading):
    return re.sub(r"[^a-z0-9 -]", "", heading.lower()).strip().replace(" ", "-")


def check_anchor_parent(c, world, now):
    """An edit that points a link at an anchor only another open call's edit creates."""
    if c.get("kind") != "documentation":
        return []
    own = posixpath.basename((FILE_REF.match(c.get("file") or "") or [None] * 5)[4] or "")
    wanted = set()   # (file name the link points into, anchor)
    for e in c.get("edits") or []:
        if isinstance(e, dict) and isinstance(e.get("to"), str) and isinstance(e.get("from"), str):
            for target, anchor in set(ANCHOR.findall(e["to"])) - set(ANCHOR.findall(e["from"])):
                wanted.add((posixpath.basename(target) or own, anchor))
    if not wanted:
        return []
    out = []
    for other in world.calls().values():
        if other.get("id") == c["id"] or other.get("status") != "open" or other.get("kind") != "documentation":
            continue
        for e in other.get("edits") or []:
            if not (isinstance(e, dict) and isinstance(e.get("to"), str) and isinstance(e.get("from"), str)):
                continue
            m = FILE_REF.match(other.get("file") or "")
            name = posixpath.basename(m.group(4)) if m else ""
            made = {slug(h) for h in HEADING.findall(e["to"])} - {slug(h) for h in HEADING.findall(e["from"])}
            hit = sorted(a for f, a in wanted if f == name and a in made)
            if hit:
                out.append(finding("reducible", "consequence of another call",
                                   f"links to #{hit[0]}, a heading that open call {other['id']} creates; "
                                   "take this call if that one is taken, drop it if that one is declined",
                                   [world.call_link(other["id"])]))
                break
    return out[:1]


def check_pr(c, world, now):
    ref = c.get("pr")
    m = PR_REF.match(ref or "")
    if not m or c.get("kind") == "documentation":
        return []   # a documentation call waits on its own branch, not its PR
    pr = world.pr(*m.groups())
    if pr is None:
        return [finding("not checked", "shipped without the answer", f"could not read {ref}")]
    old = age_days(c.get("created"), now)
    if pr["merged"] and old is not None and old >= STALE_DAYS:
        if c.get("kind") == "pick":
            return [finding("reducible", "shipped without the answer",
                            f"{ref} merged {pr['merged_at'][:10]} with the session's choice; the call is {old} days old. "
                            "Default: keep what shipped", [pr["url"]])]
        return [finding("reducible", "shipped without the answer",
                        f"{ref} merged {pr['merged_at'][:10]}; the call is {old} days old", [pr["url"]], read=True)]
    if pr["state"] == "closed" and not pr["merged"]:
        return [finding("reducible", "overtaken", f"{ref} closed without merging", [pr["url"]], read=True)]
    return []


LINK = re.compile(r"\]\(([^)#\s:]+)(?:#[^)]*)?\)")


def dropped_paths(c):
    """Repo paths an edit's old text links to and its new text does not, resolved
    against the document's folder."""
    m = FILE_REF.match(c.get("file") or "")
    if not m:
        return None, []
    owner, repo, _, path = m.groups()
    folder = posixpath.dirname(path)
    out = []
    for e in c.get("edits") or []:
        if isinstance(e, dict) and isinstance(e.get("from"), str) and isinstance(e.get("to"), str):
            for rel in sorted(set(LINK.findall(e["from"])) - set(LINK.findall(e["to"]))):
                if "\u2026" in rel or "<" in rel or rel.startswith("/"):
                    continue   # a placeholder such as …/pages/x.html, not a path in the repo
                out.append(posixpath.normpath(posixpath.join(folder, rel)))
    return (owner, repo), [p for p in dict.fromkeys(out) if not p.startswith("..")]


def check_follows_code(c, world, now):
    edits = [e for e in c.get("edits") or [] if isinstance(e, dict)]
    if c.get("kind") != "documentation" or not edits:
        return []
    where, dropped = dropped_paths(c)
    if dropped:
        try:
            gone = [p for p in dropped if not world.path_exists(*where, "main", p)]
        except ReadFailed as x:
            return [finding("not checked", "document follows code", str(x))]
        if gone:
            return [finding("reducible", "document follows code",
                            f"the edits drop links to {', '.join(gone)}, which main no longer has. Default: take the edits",
                            [world.tree_link(*where, "main")])]
    kinds = [{n.get("kind") for n in e.get("notes") or [] if isinstance(n, dict)} | ({e["note"]} if e.get("note") else set())
             for e in edits]
    if all("correct" in k for k in kinds):
        return [finding("reducible", "document follows code",
                        "every edit is noted as a correction; if the new text matches the code, take the edits",
                        [world.call_link(c["id"])], read=True)]
    return []


def check_list_call(c, world, now):
    mats = c.get("materials")
    old = age_days(c.get("created"), now)
    if c.get("kind") != "decision" or not isinstance(mats, list) or len(mats) < 3 or old is None or old < STALE_DAYS:
        return []
    return [finding("reducible", "partly answered by later work",
                    f"{len(mats)} items, {old} days old; check each against main",
                    [world.call_link(c["id"])], read=True)]


def check_resource(text, link):
    if RESOURCE.search(text or ""):
        return [finding("reducible", "an existing resource already serves",
                        "asks for a credential or resource; search sibling code for one already in use",
                        [link], read=True)]
    return []


CALL_CHECKS = [check_depends_on, check_pr, check_file_ref, check_anchor_parent, check_follows_code, check_list_call,
               lambda c, w, n: check_resource(" ".join(str(c.get(k, "")) for k in ("question", "brief")), w.call_link(c["id"]))]


# ---------------------------------------------------------------------------
# Checks on errands
# ---------------------------------------------------------------------------
def news_entries(req):
    """[(source, reason, url)] from a news-capture errand's prompt."""
    prompt = ((req.get("run") or {}).get("args") or {}).get("prompt") or ""
    out, source, url = [], None, None
    for line in prompt.splitlines():
        m = NEWS_ENTRY.match(line)
        if m:
            source, url = m.group(1), None
            continue
        m = NEWS_URL.match(line)
        if m:
            url = m.group(1)
            continue
        m = NEWS_REASON.match(line)
        if m and source is not None:
            out.append((source, m.group(1), url))
            source = None
    return out


def errand_group_key(req):
    entries = news_entries(req)
    if entries:
        return ("news",) + tuple(sorted({(s, r) for s, r, _ in entries}))
    return ("title", req.get("for"), req.get("title") or req.get("note"))


def check_errand_duplicates(errands, world):
    """{id: [finding]} for open errands that share a cause with an older open one."""
    groups = {}
    for e in sorted(errands, key=lambda e: e.get("createdAt", "")):
        groups.setdefault(errand_group_key(e), []).append(e)
    out = {}
    for key, members in groups.items():
        if len(members) < 2:
            continue
        keep = members[0]["id"]
        cause = "; ".join(f"{s}: {r}" for s, r in key[1:]) if key[0] == "news" else f"title {key[2]!r}"
        for e in members[1:]:
            out.setdefault(e["id"], []).append(finding(
                "reducible", "recurring duplicate",
                f"one of {len(members)} open errands with the same cause ({cause}); fold into {keep}",
                [world.errand_link(keep)]))
    return out


def check_errand_captured(e, world):
    urls = [u for _, _, u in news_entries(e) if u]
    if not urls:
        return []
    try:
        have = world.captured_urls()
    except ReadFailed as x:
        return [finding("not checked", "done, not recorded", str(x))]
    done = [u for u in urls if norm_url(u) in have]
    if done and len(done) == len(urls):
        return [finding("dissolvable", "done, not recorded",
                        f"all {len(urls)} URL(s) already captured on main", [have[norm_url(u)] for u in done])]
    if done:
        return [finding("reducible", "done, not recorded", f"{len(done)} of {len(urls)} URL(s) already captured on main",
                        [have[norm_url(u)] for u in done])]
    return []


def check_errand_cited(e, world):
    try:
        hits = world.cited_on_main(e["id"])
    except ReadFailed as x:
        return [finding("not checked", "done, not recorded", str(x))]
    if hits:
        return [finding("dissolvable", "done, not recorded",
                        f"cited on main in {len(hits)} file(s) outside errands/, session logs and derived indexes", hits[:4], read=True)]
    return []


STOP = {"about", "after", "their", "there", "these", "which", "would", "should", "could", "where", "while",
        "result", "results", "errand", "errands", "script", "tests"}


def errand_stem(eid):
    return re.sub(r"-?\d{4}-\d{2}-\d{2}.*$", "", eid)


def title_words(text):
    return {w for w in re.findall(r"[a-z][a-z.]{4,}", (text or "").lower()) if w not in STOP}


def check_errand_sibling_declined(e, world):
    """A declined errand of the same family whose reason names this errand's subject.

    Family is the id with its date and suffix cut (test-2026-09-24-x -> test),
    which is broad, so the declining message must also name a word of this
    errand's title that the declined errand's own title lacks."""
    stem = errand_stem(e["id"])
    words = title_words(e.get("title") or e.get("note"))
    if not stem or not words:
        return []
    out = []
    for r in world.closed_errands():
        msg = str(r.get("message", ""))
        if r["id"] != e["id"] and errand_stem(r["id"]) == stem and r.get("purpose") == e.get("purpose") \
                and r.get("answered") is False and msg.lower().startswith("declined") \
                and (words - title_words(world.request_title(r["id"]))) & title_words(msg):
            out.append(finding("dissolvable", "overtaken",
                               f"sibling {r['id']} was declined {str(r.get('closedAt', ''))[:10]}: {r['message'][:140]}",
                               [world.errand_link(r["id"], result=True)], read=True))
    return out[:1]


ERRAND_CHECKS = [check_errand_captured, check_errand_sibling_declined, check_errand_cited,
                 lambda e, w: check_resource(" ".join(str(e.get(k, "")) for k in ("title", "note")), w.errand_link(e["id"]))]


def verdict_of(findings):
    if not findings:
        return "owner's", None
    best = min(findings, key=lambda f: (ORDER[f["verdict"]], f["read"]))
    return best["verdict"], best


def sweep(calls, errands, world, now=None, calls_only=False, errands_only=False):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    rows = []
    if not errands_only:
        for c in calls:
            fs = []
            for chk in CALL_CHECKS:
                try:
                    fs += chk(c, world, now)
                except ReadFailed as x:
                    fs.append(finding("not checked", "", str(x)))
            v, best = verdict_of(fs)
            rows.append({"item": c["id"], "type": "call", "kind": c.get("kind"), "question": c.get("question"),
                         "link": world.call_link(c["id"]), "verdict": v, "best": best, "findings": fs})
    if not calls_only:
        dups = check_errand_duplicates(errands, world)
        for e in errands:
            fs = []
            for chk in ERRAND_CHECKS:
                try:
                    fs += chk(e, world)
                except ReadFailed as x:
                    fs.append(finding("not checked", "", str(x)))
            fs += dups.get(e["id"], [])
            v, best = verdict_of(fs)
            rows.append({"item": e["id"], "type": "errand", "kind": e.get("purpose"),
                         "question": e.get("title") or e.get("note"), "link": world.errand_link(e["id"]),
                         "verdict": v, "best": best, "findings": fs})
    rows.sort(key=lambda r: (ORDER[r["verdict"]], bool(r["best"] and r["best"]["read"]), r["item"]))
    return rows


def render(rows):
    out, counts = [], {}
    for r in rows:
        counts[r["verdict"]] = counts.get(r["verdict"], 0) + 1
    out.append("call-buster: " + ", ".join(f"{counts.get(k, 0)} {k}" for k in ORDER) + f" of {len(rows)} open item(s)")
    for r in rows:
        if r["verdict"] == "owner's" and not r["findings"]:
            continue
        b = r["best"] or {}
        tag = " [read]" if b.get("read") else ""
        out.append(f"\n{r['verdict'].upper()}{tag}  {r['item']} ({r['type']}, {r['kind']})")
        out.append(f"  {r['question']}")
        out.append(f"  {r['link']}")
        for f in r["findings"]:
            mark = "*" if f is b else "-"
            out.append(f"  {mark} {f['verdict']} | {f['pattern']}{' [read]' if f['read'] else ''}: {f['says']}")
            for ev in f["evidence"]:
                out.append(f"      {ev}")
        if b.get("if_silent"):
            out.append(f"  if never answered: {b['if_silent']}")
    quiet = [r["item"] for r in rows if r["verdict"] == "owner's" and not r["findings"]]
    if quiet:
        out.append(f"\nowner's, no pattern matched ({len(quiet)}): " + ", ".join(quiet))
    return "\n".join(out)


# ---------------------------------------------------------------------------
# The live reader: git on the store checkout, `gh api` for everything remote.
# ---------------------------------------------------------------------------
def load_user_call():
    spec = importlib.util.spec_from_file_location("user_call", os.path.join(HERE, "user-call.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


class World:
    PAGE = "https://mehrlander.github.io/web-tools/pages/user-call.html#src={repo}:{path}/{id}.json"

    def __init__(self, store, store_repo):
        self.store, self.repo = store, store_repo
        self._calls = None
        self._cache = {}

    # -- plumbing
    def _gh(self, path, raw=False):
        key = (path, raw)
        if key not in self._cache:
            args = ["gh", "api", path] + (["-H", "Accept: application/vnd.github.raw"] if raw else [])
            r = subprocess.run(args, capture_output=True)
            if r.returncode:
                err = r.stderr.decode("utf-8", "replace")
                self._cache[key] = None if ("404" in err or "Not Found" in err) else ReadFailed(f"gh api {path}: {err.strip()[:120]}")
            else:
                self._cache[key] = r.stdout.decode("utf-8", "replace") if raw else json.loads(r.stdout or b"null")
        v = self._cache[key]
        if isinstance(v, ReadFailed):
            raise v
        return v

    def _git(self, *a):
        r = subprocess.run(["git", "-C", self.store.repo, *a], capture_output=True)
        if r.returncode:
            raise ReadFailed(f"git {' '.join(a[:2])}: {r.stderr.decode()[:120]}")
        return r.stdout.decode("utf-8", "replace")

    def sha(self, owner, repo, ref):
        d = self._gh(f"repos/{owner}/{repo}/commits/{ref}")
        return d["sha"] if d else ref

    # -- calls
    def calls(self):
        if self._calls is None:
            self._calls = {k: json.loads(t) for k, t in self.store.calls().items()}
        return self._calls

    def call(self, cid):
        return self.calls().get(cid)

    def call_link(self, cid):
        return self.PAGE.format(repo=self.repo, path=self.store.path, id=cid)

    def pr(self, owner, repo, n):
        d = self._gh(f"repos/{owner}/{repo}/pulls/{n}")
        if d is None:
            return None
        return {"state": d["state"], "merged": bool(d.get("merged_at")), "merged_at": d.get("merged_at") or "",
                "url": d["html_url"]}

    def branch_exists(self, owner, repo, branch):
        return self._gh(f"repos/{owner}/{repo}/branches/{branch}") is not None

    def file(self, owner, repo, ref, path):
        return self._gh(f"repos/{owner}/{repo}/contents/{path}?ref={ref}", raw=True)

    def path_exists(self, owner, repo, ref, path):
        return self._gh(f"repos/{owner}/{repo}/contents/{path}?ref={ref}") is not None

    def blob_link(self, owner, repo, ref, path):
        return f"https://github.com/{owner}/{repo}/blob/{self.sha(owner, repo, ref)}/{path}"

    def tree_link(self, owner, repo, ref):
        return f"https://github.com/{owner}/{repo}/tree/{self.sha(owner, repo, ref)}"

    # -- errands
    def errands(self):
        self._git("fetch", "-q", "origin", "+refs/heads/background:refs/remotes/origin/background")
        names = lambda d: {p.rsplit("/", 1)[-1][:-5] for p in self._git("ls-tree", "--name-only", "origin/background", d).split()
                           if p.endswith(".json")}
        self._results = names("errands/results/")
        out = []
        for eid in sorted(names("errands/requests/") - self._results):
            out.append(json.loads(self._git("show", f"origin/background:errands/requests/{eid}.json")))
        return out

    def closed_errands(self):
        if not hasattr(self, "_closed"):
            self._closed = [json.loads(self._git("show", f"origin/background:errands/results/{i}.json"))
                            for i in sorted(self._results)]
        return self._closed

    def request_title(self, eid):
        try:
            d = json.loads(self._git("show", f"origin/background:errands/requests/{eid}.json"))
        except (ReadFailed, ValueError):
            return ""
        return d.get("title") or d.get("note") or ""

    def errand_link(self, eid, result=False):
        sha = self._git("rev-parse", "origin/background").strip()
        kind = "results" if result else "requests"
        return f"https://github.com/{self.repo}/blob/{sha}/errands/{kind}/{eid}.json"

    def cited_on_main(self, eid):
        r = subprocess.run(["git", "-C", self.store.repo, "grep", "-l", "-F", eid, "origin/main", "--",
                            ":!errands/", ":!sessions/", ":!state/", ":!user-calls/", ":!notes/",
                            ":!inquiries/", ":!tracker/inquiries/"],
                           capture_output=True)
        if r.returncode not in (0, 1):
            raise ReadFailed(f"git grep {eid}: {r.stderr.decode()[:120]}")
        sha = self._git("rev-parse", "origin/main").strip()
        return [f"https://github.com/{self.repo}/blob/{sha}/{l.split(':', 1)[1]}"
                for l in r.stdout.decode().splitlines() if ":" in l]

    def captured_urls(self):
        if not hasattr(self, "_captured"):
            sha = self._git("rev-parse", "origin/main").strip()
            r = subprocess.run(["git", "-C", self.store.repo, "grep", "-h", "-o", "-E",
                                '^  "url": "[^"]+"', "origin/main", "--", "captures/*.json"], capture_output=True)
            if r.returncode not in (0, 1):
                raise ReadFailed("git grep captures: " + r.stderr.decode()[:120])
            files = subprocess.run(["git", "-C", self.store.repo, "grep", "-l", "-E", '^  "url": "', "origin/main", "--",
                                    "captures/*.json"], capture_output=True).stdout.decode().splitlines()
            self._captured = {}
            for f in files:
                path = f.split(":", 1)[1]
                text = self._git("show", f"origin/main:{path}")
                m = re.search(r'^  "url": "([^"]+)"', text, re.M)
                if m:
                    self._captured[norm_url(m.group(1))] = f"https://github.com/{self.repo}/blob/{sha}/{path}"
        return self._captured


def main(argv):
    uc = load_user_call()
    argv, at_store = uc.flag(argv, "--store")
    argv, only = uc.flag(argv, "--only")
    store = uc.Store(at_store)
    url = subprocess.run(["git", "-C", store.repo, "remote", "get-url", "origin"], capture_output=True, text=True).stdout.strip()
    m = re.search(r"github\.com[/:]([^/]+/[^/.]+)", url)
    world = World(store, m.group(1) if m else "mehrlander/web-tools-private")
    calls = [c for c in world.calls().values() if c.get("status") == "open"]
    errands = [] if "--calls-only" in argv else world.errands()
    if only:
        keep = set(only.split(","))
        calls = [c for c in calls if c["id"] in keep]
        errands = [e for e in errands if e["id"] in keep]
    rows = sweep(calls, errands, world, calls_only="--calls-only" in argv, errands_only="--errands-only" in argv)
    print(json.dumps(rows, indent=1) if "--json" in argv else render(rows))


if __name__ == "__main__":
    main(sys.argv)
