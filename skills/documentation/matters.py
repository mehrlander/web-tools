"""matters.py: the matter store, one `matter/1` file per matter in
web-tools-private's matters/ folder on main. doc-release.py loads it.

A matter is why a set of held documentation edits was made. It covers edits
in one or more held releases (doc-holds/<id>.json, or doc-releases/ until the move), and one release can
hold edits under several matters. Every held edit belongs to at least one
matter (owner, 2026-12-15, inquiry matters-gz4meg question 1).

A matter file:

    schema    "matter/1"
    id        <slug>-<6 random [a-z0-9]>, minted as inquiry ids are
    title     one line, 80 characters at most: the matter's name
    why       one sentence, 300 characters at most: why the edits were made
    status    open | released | dropped
    created, updated   ISO stamps
    releases  [{id, edits?}]: each release it covers, `edits` the edit
              numbers it covers there (counting from 1), absent for the
              whole release (a new document or a list release)
    sessions  the short ids of the sessions that added edits
    drafted   true while the matter was drafted by a session and not yet
              reviewed by the owner; absent once reviewed
    needs     other matters' ids this one cannot land without (optional)
    links     {inquiry, workthread, user_call} (optional), each an id

`settle` gives a matter's status from its releases' statuses: open while any
covered release is held, else released when any was released, else dropped.
"""
import json
import re
import secrets
import string

SCHEMA = "matter/1"
STATUSES = ("open", "released", "dropped")
ID = r"[a-z0-9]+(?:-[a-z0-9]+)*"
RELEASE_ID = r"[0-9a-f]{8}-[a-z0-9]+(?:-[a-z0-9]+)*"
LINK_KEYS = ("inquiry", "workthread", "user_call")


def one_line(v, n):
    return isinstance(v, str) and 0 < len(v.strip()) <= n and "\n" not in v


def errors(m):
    """Validate a `matter/1` file; return a list of error strings."""
    if not isinstance(m, dict):
        return ["a matter is an object"]
    errs = []
    if m.get("schema") != SCHEMA:
        errs.append(f"schema must be {SCHEMA}")
    if not re.fullmatch(ID, str(m.get("id") or "")):
        errs.append("id is a lowercase slug")
    if not one_line(m.get("title"), 80):
        errs.append("title is one line of 80 characters at most")
    if not one_line(m.get("why"), 300):
        errs.append("why is one sentence of 300 characters at most")
    if m.get("status") not in STATUSES:
        errs.append("status is open, released or dropped")
    for k in ("created", "updated"):
        if not isinstance(m.get(k), str) or not m[k]:
            errs.append(f"{k} is an ISO stamp")
    rels = m.get("releases")
    if not isinstance(rels, list) or not rels:
        errs.append("releases names at least one release")
    else:
        seen = set()
        for i, x in enumerate(rels):
            at = f"releases[{i}]"
            if not isinstance(x, dict) or not re.fullmatch(RELEASE_ID, str(x.get("id") or "")):
                errs.append(f"{at}.id is a release id, <session>-<slug>")
                continue
            if x["id"] in seen:
                errs.append(f"{at}.id {x['id']} is listed twice")
            seen.add(x["id"])
            if "edits" in x:
                e = x["edits"]
                if (not isinstance(e, list) or not e
                        or any(not isinstance(k, int) or isinstance(k, bool) or k < 1 for k in e)
                        or e != sorted(set(e))):
                    errs.append(f"{at}.edits is a sorted list of edit numbers, counting from 1")
    ses = m.get("sessions")
    if not isinstance(ses, list) or any(not re.fullmatch(r"[0-9a-f]{8}", str(s)) for s in ses):
        errs.append("sessions is a list of eight-hex short session ids")
    if "drafted" in m and m["drafted"] is not True:
        errs.append("drafted is true or absent")
    if "needs" in m:
        n = m["needs"]
        if not isinstance(n, list) or any(not re.fullmatch(ID, str(x)) for x in n) or m.get("id") in n:
            errs.append("needs is a list of other matters' ids")
    if "links" in m:
        ln = m["links"]
        if not isinstance(ln, dict) or any(k not in LINK_KEYS or not one_line(v, 120) for k, v in ln.items()):
            errs.append("links holds inquiry, workthread or user_call, each an id")
    return errs


def mint(title):
    """A new matter id: the title's first words as a slug, then six random
    characters."""
    words = re.sub(r"[^a-z0-9]+", " ", re.sub(r"['\u2019]s?\b", "", title.lower())).split()
    while len(words) > 1 and words[0] in ("the", "a", "an"):
        words = words[1:]
    slug, out = "", []
    for w in words:
        if len("-".join(out + [w])) > 32:
            break
        out.append(w)
    slug = "-".join(out) or "matter"
    return slug + "-" + "".join(secrets.choice(string.ascii_lowercase + string.digits) for _ in range(6))


def settle(m, status_of):
    """The status a matter's releases give it; `status_of(rid)` returns a
    release's status, or None when the release is unknown."""
    sts = [status_of(x["id"]) for x in m.get("releases") or []]
    if any(s == "held" for s in sts) or not any(sts):
        return "open"
    return "released" if any(s == "released" for s in sts) else "dropped"


def covered(r):
    """The edits (numbers from 1) a release record's own `matters` cover,
    each to the set of matter ids covering it."""
    out = {}
    for m in r.get("matters") or []:
        for x in m.get("covers") or []:
            if "call" not in x and isinstance(x.get("edit"), int):
                out.setdefault(x["edit"], set()).add(m.get("id"))
    return out


def assign(r, store, picked, new_title, new_why, now):
    """Name the matters a held release's edits belong to. `store` maps id to
    matter; `picked` is the --matter ids; new_title and new_why mint a new
    matter. The record's own `matters` entries name store matters or, with
    a `why`, new ones. Every edit must end under a matter. Returns (record,
    {id: matter to write}); raises ValueError with the reason."""
    edits = r.get("edits") or []
    n = 0 if r.get("new") else len(edits)
    own = [dict(m) for m in r.get("matters") or []]
    touched = {}

    def take(mid, title=None, why=None):
        if mid in touched:
            return touched[mid]
        if mid in store:
            m = json.loads(json.dumps(store[mid]))
            if m.get("status") != "open":
                raise ValueError(f"matter {mid} is {m.get('status')}; name an open matter or start a new one")
        elif why:
            if not re.fullmatch(ID, mid):
                raise ValueError(f"matter id {mid!r} is not a lowercase slug")
            m = {"schema": SCHEMA, "id": mid, "title": (title or mid).strip()[:80], "why": why.strip(),
                 "status": "open", "created": now, "updated": now, "releases": [], "sessions": []}
        else:
            raise ValueError(f"no matter {mid} in the store; run `doc-release.py matters` to list open ones, "
                             "or start one with --new-matter TITLE --matter-why WHY")
        touched[mid] = m
        return m

    for e in own:
        m = take(str(e.get("id") or ""), e.get("title"), e.pop("why", None))
        e["title"] = e.get("title") or m["title"]
    flags = [take(x) for x in picked]
    if new_title or new_why:
        if not (new_title and new_why):
            raise ValueError("--new-matter TITLE needs --matter-why WHY, one sentence on why the edits were made")
        flags.append(take(mint(new_title), new_title, new_why))
    if not own and not flags:
        raise ValueError("every held edit belongs to a matter: pass --matter ID (`doc-release.py matters` lists "
                         "the open ones) or --new-matter TITLE --matter-why WHY")
    if n:
        have = covered({"matters": own})
        loose = [k for k in range(1, n + 1) if k not in have]
        if loose and not flags:
            raise ValueError(f"edit(s) {', '.join(map(str, loose))} name no matter; pass --matter or --new-matter")
        for m in flags:
            if loose:
                own.append({"id": m["id"], "title": m["title"], "covers": [{"edit": k} for k in loose]})
        merged = {}
        for e in own:
            if e["id"] in merged:
                merged[e["id"]]["covers"] += [c for c in e["covers"] if c not in merged[e["id"]]["covers"]]
            else:
                merged[e["id"]] = e
        r = {**r, "matters": list(merged.values())}
        per = {}
        for k, ids in covered(r).items():
            for mid in ids:
                per.setdefault(mid, set()).add(k)
    else:
        # A new document or a list release has no numbered edits: its
        # matters cover the whole release and live in the store alone.
        r = {k: v for k, v in r.items() if k != "matters"}
        per = {mid: None for mid in touched}
    rid = f"{r['session']}-{r['slug']}"
    for mid, m in touched.items():
        if mid not in per:
            continue
        entry = {"id": rid} if per[mid] is None else {"id": rid, "edits": sorted(per[mid])}
        m["releases"] = [x for x in m["releases"] if x.get("id") != rid] + [entry]
        if r["session"] not in m["sessions"]:
            m["sessions"].append(r["session"])
        m["updated"] = now
    return r, {mid: m for mid, m in touched.items() if mid in per}
