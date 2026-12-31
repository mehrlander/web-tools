"""matters.py: the `matter/1` record, which doc-hold.py loads.

The store of them, matters/ in web-tools-private, closed on 2026-12-24, when
each became a numbered proposition (propositions.py). In use here still are the
checks and the matching of edits, which a proposition borrows with the fields
it takes over, and the ids the old records are read by.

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
              whole release (a new document or a list release). Empty only
              for a filed matter (`doc-hold.py matter file`), one holding
              condition, spot and placements before any wording is held
    sessions  the short ids of the sessions that added edits
    drafted   true while the matter was drafted by a session and not yet
              reviewed by the owner; absent once reviewed
    needs     other matters' ids this one cannot land without (optional)
    links     {inquiry, workthread, user_call, note, annotation} (optional),
              each an id; `note` and `annotation` name the note (notes
              store) or annotate/1 note a filed matter came from
    condition one line, 400 characters at most (optional): what was done
              or seen that the documents no longer match
    spot      the passages that no longer match (optional): a list of
              lines, 300 characters at most each, such as
              "docs/loader.md: The load mechanism (L301-305)"
    placements the places considered for the wording (optional): a list of
              {place, taken, why}, `place` a document or passage (200
              characters at most), `taken` true or false, `why` one line
              (300 characters at most) on why it was taken or not
    note      one line, 300 characters at most (optional): why a session
              set the status by hand (`doc-hold.py matter close`)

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
LINK_KEYS = ("inquiry", "workthread", "user_call", "note", "annotation")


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
    if not isinstance(rels, list) or (not rels and not filed(m)):
        errs.append("releases names at least one release, unless the matter is filed with condition, spot and placements")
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
            errs.append("links holds inquiry, workthread, user_call, note or annotation, each an id")
    if "condition" in m and not one_line(m["condition"], 400):
        errs.append("condition is one line of 400 characters at most")
    if "spot" in m and (not isinstance(m["spot"], list) or not m["spot"]
                        or any(not one_line(x, 300) for x in m["spot"])):
        errs.append("spot is a list of passages, each one line of 300 characters at most")
    if "placements" in m:
        pl = m["placements"]
        if (not isinstance(pl, list) or not pl
                or any(not isinstance(x, dict) or set(x) != {"place", "taken", "why"} or not one_line(x["place"], 200)
                       or not isinstance(x["taken"], bool) or not one_line(x["why"], 300) for x in pl)):
            errs.append("placements is a list of {place, taken, why}: place one line of 200 characters at most, "
                        "taken true or false, why one line of 300 characters at most")
    if "note" in m and not one_line(m["note"], 300):
        errs.append("note is one line of 300 characters at most")
    return errs


def filed(m):
    """Whether a matter carries its framing (condition, spot and placements),
    the fields that let it stand before any wording is held."""
    return all(m.get(k) for k in ("condition", "spot", "placements"))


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


def _norm(t):
    return " ".join(str(t or "").split())


def overlaps(a, b):
    """Whether two edits' `from` texts touch the same passage: one holds the
    other, or they share a line of 20 characters or more."""
    a, b = str(a or ""), str(b or "")
    na, nb = _norm(a), _norm(b)
    if not na or not nb:
        return False
    if na in nb or nb in na:
        return True
    la = {_norm(x) for x in a.splitlines() if len(_norm(x)) >= 20}
    return any(_norm(x) in la for x in b.splitlines() if len(_norm(x)) >= 20)


def inherit(r, old, store):
    """The matter coverage a hold takes over from the holds it replaces.
    `old` maps each replaced id to its record; `store` maps id to matter.
    Returns (own entries for r's `matters`, ids of every inherited matter).
    An edit of r falls under an inherited matter when its `from` overlaps
    an old edit that matter covered; edits matching none are left for the
    caller, which puts them under every inherited matter."""
    cover = {}  # matter id -> list of old `from` texts it covered, None for a whole release
    for oid, o in old.items():
        oe = o.get("edits") or []
        whole = bool(o.get("new")) or not oe
        for mid, m in store.items():
            for x in m.get("releases") or []:
                if x.get("id") == oid:
                    ks = x.get("edits")
                    cover.setdefault(mid, []).extend(
                        [None] if whole or ks is None else [oe[k - 1].get("from") for k in ks if 0 < k <= len(oe)])
        for k, ids in covered(o).items():
            for mid in ids:
                if mid:
                    cover.setdefault(mid, []).append(oe[k - 1].get("from") if 0 < k <= len(oe) else None)
    ids = [mid for mid in sorted(cover) if (store.get(mid) or {}).get("status", "open") == "open"]
    if r.get("new"):
        return [], ids
    own = []
    for mid in ids:
        froms = cover[mid]
        ks = [k for k, e in enumerate(r.get("edits") or [], 1)
              if any(f is not None and overlaps(f, e.get("from")) for f in froms)]
        if ks:
            own.append({"id": mid, "title": store[mid]["title"], "covers": [{"edit": k} for k in ks]})
    return own, ids


def counts(m, status_of):
    """A matter's live and closed coverage: ({docs, edits} under held
    releases, {docs, edits} under any other), a whole release counting as
    one edit. `status_of(rid)` gives a release's status."""
    live, gone = {"docs": 0, "edits": 0}, {"docs": 0, "edits": 0}
    for x in m.get("releases") or []:
        n = len(x["edits"]) if "edits" in x else 1
        side = live if status_of(x["id"]) == "held" else gone
        side["docs"] += 1
        side["edits"] += n
    return live, gone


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
                raise ValueError(f"proposition {mid} is {m.get('status')}; name an open proposition or start a new one")
        elif why:
            if not re.fullmatch(ID, mid):
                raise ValueError(f"proposition id {mid!r} is not a lowercase slug")
            m = {"schema": SCHEMA, "id": mid, "title": (title or mid).strip()[:80], "why": why.strip(),
                 "status": "open", "created": now, "updated": now, "releases": [], "sessions": []}
        else:
            raise ValueError(f"no proposition {mid} in the store; run `doc-hold.py propositions` to list open ones, "
                             "or start one with --new-proposition TITLE --proposition-why WHY")
        touched[mid] = m
        return m

    for e in own:
        m = take(str(e.get("id") or ""), e.get("title"), e.pop("why", None))
        e["title"] = e.get("title") or m["title"]
    flags = [take(x) for x in picked]
    if new_title or new_why:
        if not (new_title and new_why):
            raise ValueError("--new-proposition TITLE needs --proposition-why WHY, one sentence on why the edits were made")
        flags.append(take(mint(new_title), new_title, new_why))
    if not own and not flags:
        raise ValueError("every held edit belongs to a proposition: pass --proposition ID (`doc-hold.py propositions` lists "
                         "the open ones) or --new-proposition TITLE --proposition-why WHY")
    if n:
        have = covered({"matters": own})
        loose = [k for k in range(1, n + 1) if k not in have]
        if loose and not flags:
            raise ValueError(f"edit(s) {', '.join(map(str, loose))} name no proposition; pass --proposition or --new-proposition")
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
