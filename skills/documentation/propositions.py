"""propositions.py: the proposition store, one `proposition/1` file per
proposed documentation change in web-tools-private's propositions/ folder on
main. doc-hold.py loads it; kits/propositions.js reads the same files.

A proposition is one numbered record in place of two: a matter (matters.py),
which gave the reason, and the doc holds, which gave the wording. The files:

    propositions/<n>.json             the record
    propositions/<n>.decisions.jsonl  one line per decision on it
    propositions/ids.json             {old hold or matter id: n, or [n, ...]
                                      where a hold was split}, and the
                                      <session>-<slug> of each draft held since
    propositions/grants/<id>.json     the owner's grants

A record:

    schema    "proposition/1"
    n         its number, never reused and unchanged by a redraft
    title, why, created, updated, sessions, drafted, condition, spot,
              placements, links, note: as in `matter/1` (matters.py)
    animal    one animal emoji, its mark in a reply and in the app, given when
              it is filed and no other open proposition's. It keeps it once it
              is closed, when another may take it. Absent where every animal
              was taken, and on one closed before animals were given
    role      the standing role it belongs to, the `name` of an entry of
              `standing` or `programs` in web-tools-private's .web-tools.json
              (optional): the role the filing session held, which a baton pass
              leaves as it is where a session id would go stale
    pairs     what it does, the main one first: prescriptive or descriptive,
              a hyphen, then new, correct or clarify
    status    open | released | dropped
    documents one entry per document it changes, in an order that never
              changes, so entry 2 of proposition 41 is always `41-2`. An entry
              is a doc hold's fields (doc-release/1) without its id, schema
              and matters, with `draft`, which counts from 1 and goes up each
              time the entry's wording is replaced, and `was`, the earlier
              drafts' <session>-<slug> ids. Empty until wording is held
    needs     what must land first (optional): {proposition: n} or
              {pull: "owner/repo#n"}
    closed    {at, decision, note}, once no document is held
    was       {matters: [id], holds: [id]}, the records it was converted from

A decision line names its `document` and `draft`, and so does each verdict in
its `decisions`. A line on an earlier draft decides nothing: lines() leaves it
out, and a line naming neither.

awaited() gives the documents that wait on the owner, by the rule the Props
view lists a document by. holds() and matter() give a proposition in the shapes doc-hold.py and the
views were written for. tags() and caption() give its mention in a reply,
which python/cite.py prints; neither is stored.
"""
import difflib
import json
import re

SCHEMA = "proposition/1"
STATUSES = ("open", "released", "dropped")
DOC_STATUSES = ("held", "released", "closed")
PAIRS = tuple(f"{a}-{b}" for a in ("prescriptive", "descriptive") for b in ("new", "correct", "clarify"))
IDS = "ids.json"
# The animals a proposition is given, in the order they are given, neighbours
# unlike each other. Each is told from the rest at the size of a line of text,
# so of two that look alike, as 🐳 and 🐋 do, one is here. Left
# out: 🐸, which is Bashō's. No cast member,
# standing session, program, agent or reply convention may use one of these;
# node/test/proposition-caption.test.mjs checks that.
ANIMAL_LIST = (
    ("🦉", "owl"), ("🐢", "turtle"), ("🦊", "fox"), ("🐙", "octopus"), ("🦋", "butterfly"),
    ("🐘", "elephant"), ("🦜", "parrot"), ("🐝", "bee"), ("🐼", "panda"), ("🦀", "crab"),
    ("🦒", "giraffe"), ("🐍", "snake"), ("🐧", "penguin"), ("🐌", "snail"), ("🦁", "lion"),
    ("🐳", "whale"), ("🦩", "flamingo"), ("🐞", "ladybug"), ("🐨", "koala"), ("🦕", "sauropod"),
    ("🦆", "duck"), ("🦓", "zebra"), ("🐡", "pufferfish"), ("🐮", "cow"), ("🦎", "lizard"),
    ("🐵", "monkey"), ("🦚", "peacock"), ("🐜", "ant"), ("🐷", "pig"), ("🐬", "dolphin"),
    ("🦥", "sloth"), ("🐤", "chick"), ("🐊", "crocodile"), ("🐰", "rabbit"), ("🦑", "squid"),
    ("🐪", "dromedary"), ("🦢", "swan"), ("🐛", "caterpillar"), ("🐯", "tiger"), ("🦔", "hedgehog"),
    ("🦈", "shark"), ("🐴", "horse"), ("🦃", "turkey"), ("🦏", "rhino"), ("🐠", "fish"),
    ("🐻", "bear"), ("🦅", "eagle"), ("🦂", "scorpion"), ("🦘", "kangaroo"), ("🐶", "dog"),
    ("🐲", "dragon"), ("🦭", "seal"), ("🐔", "chicken"), ("🦛", "hippo"), ("🦐", "shrimp"),
    ("🐱", "cat"), ("🦤", "dodo"), ("🪲", "beetle"), ("🦌", "deer"), ("🦄", "unicorn"),
    ("🦇", "bat"), ("🦖", "trex"), ("🐹", "hamster"), ("🐆", "leopard"), ("🐦", "bird"),
    ("🦙", "llama"), ("🐗", "boar"), ("🦨", "skunk"), ("🐑", "sheep"), ("🦝", "raccoon"),
    ("🦍", "gorilla"), ("🦦", "otter"), ("🐀", "rat"), ("🦬", "bison"),
    ("🐫", "camel"), ("🐏", "ram"), ("🐐", "goat"), ("🐂", "ox"), ("🐃", "buffalo"),
    ("🐎", "stallion"), ("🐓", "rooster"), ("🐥", "duckling"), ("🐣", "hatchling"), ("🐁", "mouse"),
    ("🐿", "chipmunk"), ("🐺", "wolf"), ("🐩", "poodle"), ("🐒", "chimp"), ("🦧", "orangutan"),
    ("🦡", "badger"), ("🦫", "beaver"), ("🦣", "mammoth"), ("🦞", "lobster"), ("🦪", "oyster"),
    ("🦗", "cricket"), ("🦟", "mosquito"), ("🪱", "worm"), ("🪰", "fly"), ("🪳", "roach"),
    ("🪼", "jellyfish"), ("🪿", "goose"), ("🪸", "coral"), ("🫎", "moose"), ("🫏", "donkey"),
    ("🐚", "shell"), ("🐇", "hare"), ("🐟", "minnow"), ("🐕", "hound"), ("🐈", "tabby"),
)
ANIMALS = tuple(a for a, _ in ANIMAL_LIST)
ANIMAL_NAMES = dict(ANIMAL_LIST)
# What an `animal` may be: one emoji from Unicode's animals. Wider than ANIMALS,
# so an animal taken off that list leaves its proposition valid.
ANIMAL = re.compile("[\U0001F400-\U0001F43C\U0001F43F\U0001F980-\U0001F9AD\U0001FAB0-\U0001FAB3\U0001FAB8\U0001FABC\U0001FABF\U0001FACE\U0001FACF]")
ANIMAL_NAME = re.compile(r"[a-z][a-z0-9 -]{0,30}")
# The net words, over a proposition's documents, from which it is a cut (tool)
# and is tagged `bulk`. Not yet confirmed by the owner (2026-12-24).
CUT_WORDS = 20
BULK_WORDS = 250
# The words added and removed up to which it is a tweak, and the share of the
# added words under which removed ones leave it mostly added text.
SMALL_WORDS = 100
MOSTLY_ADDED = 0.15
ROLE = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
# The verdicts that settle an edit, as kits/doc-releases.js's DECIDED has them.
DECIDED = ("confirmed", "discarded", "amended")
NOT_DOC = ("schema", "id", "matters", "proposition")
MATTER_KEYS = ("title", "summary", "why", "status", "created", "updated", "sessions", "drafted", "links", "condition", "spot",
               "placements", "note", "pairs")


def animal_name_of(emoji):
    return ANIMAL_NAMES.get(emoji or "", "")


def copy(x):
    return json.loads(json.dumps(x))


def dump(x):
    return json.dumps(x, indent=2, ensure_ascii=False) + "\n"


def number(v):
    return isinstance(v, int) and not isinstance(v, bool) and v >= 1


def pairs_of(text):
    """Pair keys from a list or a `;` or `,` list; `correction` reads as
    `correct`. Raises ValueError on a word that is not one of the six."""
    raw = text if isinstance(text, list) else re.split(r"[;,]", str(text or ""))
    out = []
    for x in raw:
        k = re.sub(r"correction$", "correct", str(x).strip().lower())
        if not k:
            continue
        if k not in PAIRS:
            raise ValueError(f"{x!r} is not a pair; the six are {', '.join(PAIRS)}")
        if k not in out:
            out.append(k)
    return out


def draft_id(doc):
    return f"{doc.get('session')}-{doc.get('slug')}"


def holds(p):
    """The proposition's documents as doc-release/1 records, one per entry,
    with the id `<n>-<entry>`; `proposition` names where each came from."""
    out = []
    for i, d in enumerate(p.get("documents") or [], 1):
        r = {"schema": "doc-release/1", "id": f"{p['n']}-{i}", **{k: copy(v) for k, v in d.items() if k not in NOT_DOC}}
        if d.get("edits") and not d.get("new"):
            r["matters"] = [{"id": str(p["n"]), "title": p.get("title"),
                             "covers": [{"edit": k} for k in range(1, len(d["edits"]) + 1)]}]
        r["proposition"] = {"n": p["n"], "title": p.get("title"), "document": i, "draft": d.get("draft", 1),
                            **({"animal_name": p["animal_name"]} if p.get("animal_name") else {}),
                            **({"role": p["role"]} if p.get("role") else {})}
        out.append(r)
    return out


def matter(p):
    """The proposition as a matter/1 record, its id the number as text."""
    m = {"schema": "matter/1", "id": str(p["n"]), **{k: copy(p[k]) for k in MATTER_KEYS if k in p}}
    m["releases"] = [{"id": r["id"], **({"edits": list(range(1, len(r["edits"]) + 1))} if r.get("matters") else {})}
                     for r in holds(p)]
    needs = [str(x["proposition"]) for x in p.get("needs") or [] if "proposition" in x]
    if needs:
        m["needs"] = needs
    m["proposition"] = {"n": p["n"], **({"animal": p["animal"]} if p.get("animal") else {}),
                        **({"animal_name": p["animal_name"]} if p.get("animal_name") else {})}
    return m


def lines(rows, document, draft):
    """The decision lines on one draft of one document. A line that does not
    name both is left out, so an approval reaches only the wording it was
    given on."""
    return [x for x in rows if isinstance(x, dict) and x.get("document") == document and x.get("draft") == draft]


def awaited(p, rows):
    """The numbers of the documents that wait on the owner's decision: held,
    and with an edit no line on the draft has settled. `rows` is the
    proposition's decision lines. The Props view lists a document by the same
    rule (kits/doc-releases.js `open` and `undecided`), so one the owner has
    decided and no session has landed yet is in neither."""
    out = []
    for i, d in enumerate(p.get("documents") or [], 1):
        if d.get("status") != "held":
            continue
        said = lines(rows, i, d.get("draft"))
        by = {x.get("edit"): x.get("decision") for x in (said[-1].get("decisions") or [] if said else []) if isinstance(x, dict)}
        edits = 0 if d.get("new") and "edits" not in d else len(d.get("edits") or [])
        if not said or any(by.get(k) not in DECIDED for k in range(1, edits + 1)):
            out.append(i)
    return out


def settle(p, now, note=""):
    """Sets the status its documents give it: open while one is held, then
    released when any was, else dropped. One with no document stays as it is."""
    sts = [d.get("status") for d in p.get("documents") or []]
    if not sts:
        return p
    st = "open" if "held" in sts else "released" if "released" in sts else "dropped"
    if st != p.get("status"):
        p["status"] = st
        if st == "open":
            p.pop("closed", None)
        else:
            p["closed"] = {"at": now, "decision": st, "note": note}
    return p


def next_number(props, ids):
    used = [0, *props]
    for v in ids.values():
        used += v if isinstance(v, list) else [v]
    return max(used) + 1


def free_animal(props):
    """The animal the next proposition gets: the first of ANIMALS none of
    `props` has had, else the one whose proposition closed longest ago; None
    when every animal is an open one's. A record is still filed then, and
    `doc-hold.py matter animals` gives it one once some have closed."""
    last = {}
    for p in props:
        if p.get("animal"):
            until = "~" if p.get("status") == "open" else str((p.get("closed") or {}).get("at") or "")
            last[p["animal"]] = max(last.get(p["animal"], ""), until)
    free = [a for a in ANIMALS if last.get(a) != "~"]
    return min(free, key=lambda a: last.get(a, "")) if free else None


def start(n, props, now, title, why, **more):
    """A new open proposition numbered `n`, with an animal none of the open
    ones among `props` has."""
    animal = free_animal(props)
    aname = ANIMAL_NAMES.get(animal, "") if animal else ""
    summary = str(more.pop("summary", "") or "").strip()
    return {"schema": SCHEMA, "n": n, **({"animal": animal} if animal else {}),
            **({"animal_name": aname} if aname else {}), "title": title.strip(),
            **({"summary": summary} if summary else {}), "why": why.strip(),
            "pairs": [], "status": "open", "created": now, "updated": now, "sessions": [], "documents": [], **more}


def shared_animals(props):
    """The animals more than one open proposition has, as error strings."""
    by = {}
    for p in props:
        if p.get("status") == "open" and p.get("animal"):
            by.setdefault(p["animal"], []).append(p["n"])
    return [f"{a} is the animal of open propositions {', '.join(map(str, sorted(ns)))}" for a, ns in by.items() if len(ns) > 1]


# ── Its mention in a reply ───────────────────────────────────────────────

def side_text(v):
    """One side of an edit as text: an edit to a list entry holds
    {text, note} where a document's edit holds a string."""
    if isinstance(v, dict):
        return "\n".join(str(v[k]) for k in ("text", "note") if v.get(k))
    return str(v or "")


def standing_documents(p):
    """The documents that count toward a mention: those held or released; on
    a proposition with neither, those it proposed when it was dropped. An
    entry replaced by or moved to another is never one."""
    docs = p.get("documents") or []
    return [d for d in docs if d.get("status") != "closed"] or [
        d for d in docs if (d.get("closed") or {}).get("decision") not in ("Replaced", "Moved")]


def net_words(p):
    """The words its documents add less the words they remove."""
    n = 0
    for d in standing_documents(p):
        for e in [{"to": d.get("content")}] if d.get("new") else d.get("edits") or []:
            n += len(side_text(e.get("to")).split()) - len(side_text(e.get("from")).split())
    return n


def tool(p):
    """The kind of work its edits to existing text are, by their size: 🪓 a cut,
    🪛 a tweak, ⚒️ a rebuild; "" for a new document or mostly added text. As
    lib/kits/word-counts.js tool() reads it."""
    removed = added = 0
    docs = standing_documents(p)
    for d in docs:
        for e in [{"to": d.get("content")}] if d.get("new") else d.get("edits") or []:
            a, b = side_text(e.get("from")).split(), side_text(e.get("to")).split()
            for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
                if op != "equal":
                    removed += i2 - i1
                    added += j2 - j1
    if not removed + added:
        return ""
    if removed - added >= CUT_WORDS:
        return "🪓"
    if any(d.get("new") for d in docs) or (added > SMALL_WORDS and removed < added * MOSTLY_ADDED):
        return ""
    return "🪛" if removed + added <= SMALL_WORDS else "⚒️"


def tags(p):
    """The words that say what kind of change it is, in order: `rule` where
    a category is prescriptive, `new` and `fix` for the actions new and
    correct, then `bulk` by its net words. `new` already says that
    words are added, so a proposition tagged `new` is not tagged `bulk`."""
    axes = {k.split("-")[0] for k in p.get("pairs") or []}
    acts = {k.split("-")[1] for k in p.get("pairs") or []}
    net = net_words(p)
    return [t for t, on in (("rule", "prescriptive" in axes), ("new", "new" in acts), ("fix", "correct" in acts),
                            ("bulk", net >= BULK_WORDS and "new" not in acts)) if on]


def plain(name):
    """A record's name with the characters Markdown reads escaped, outside a
    code span."""
    return "".join(x if x.startswith("`") else re.sub(r"([\\*_\[\]<])", r"\\\1", x) for x in re.split(r"(`[^`]*`)", name))


def caption(p, url, documents_url, mark):
    """The one Markdown caption for a proposition: its animal (`mark` where it
    has none) and its title in italics as the link to it, its document count as
    a link, its tool and its tags."""
    count = len({d.get("file") for d in standing_documents(p)})
    return " ".join([f"[{p.get('animal') or mark} *{plain(p['title'])}*]({url})", f"[📄{count}]({documents_url})", *filter(None, [tool(p)]), *(f"`{t}`" for t in tags(p))])


def point(ids, old, ns):
    """`ids` with `old` naming the propositions `ns`."""
    ns = sorted(set(ns))
    ids[old] = ns[0] if len(ns) == 1 else ns
    return ids


def resolve(ref, props, ids):
    """What `ref` names, as [(n, entry)], entry None for the proposition
    itself: a number, `<n>-<entry>`, or an old hold or matter id. [] when it
    names none."""
    ref = str(ref or "")
    m = re.fullmatch(r"([1-9]\d*)(?:-([1-9]\d*))?", ref)
    if m:
        n, i = int(m.group(1)), int(m.group(2)) if m.group(2) else None
        if n in props and (i is None or i <= len(props[n].get("documents") or [])):
            return [(n, i)]
        return []
    v = ids.get(ref)
    out = []
    for n in v if isinstance(v, list) else [v] if v else []:
        if n not in props:
            continue
        docs = props[n].get("documents") or []
        hit = [i for i, d in enumerate(docs, 1) if draft_id(d) == ref or ref in (d.get("was") or [])]
        out += [(n, i) for i in hit] or [(n, None)]
    return out


def part(r, ks):
    """The hold record `r` with only its edits `ks` (numbers from 1; None for
    a whole document), numbered afresh. A critic run keeps its report, and a
    span on an edit left out keeps its lines and loses its edit number.
    Returns (record, the left-out edits its kept edits need)."""
    out = {k: copy(v) for k, v in r.items() if k not in NOT_DOC}
    if ks is None:
        return out, []
    at = {k: j for j, k in enumerate(ks, 1)}
    outside = []
    out["edits"] = [copy(r["edits"][k - 1]) for k in ks]
    for e in out["edits"]:
        kept = []
        for n in e.get("needs") or []:
            if "edit" in n and "call" not in n:
                if n["edit"] not in at:
                    outside.append(n["edit"])
                    continue
                n["edit"] = at[n["edit"]]
            kept.append(n)
        if kept:
            e["needs"] = kept
        else:
            e.pop("needs", None)
    for run in (out.get("review") or {}).get("runs") or []:
        for s in run.get("edits") or []:
            if isinstance(s, dict) and s.get("edit") is not None:
                if s["edit"] in at:
                    s["edit"] = at[s["edit"]]
                else:
                    del s["edit"]
    return out, sorted(set(outside))


def errors(p, matter_errors, hold_errors):
    """Validate a `proposition/1` record; return a list of error strings.
    `matter_errors` is matters.errors and `hold_errors` doc-hold.py's check,
    which hold the rules for the fields taken over from those records."""
    if not isinstance(p, dict):
        return ["a proposition is an object"]
    errs = []
    if p.get("schema") != SCHEMA:
        errs.append(f"schema must be {SCHEMA}")
    if not number(p.get("n")):
        return errs + ["n is a whole number from 1"]
    if "animal" in p and not (isinstance(p["animal"], str) and ANIMAL.fullmatch(p["animal"])):
        errs.append("animal is one animal emoji")
    if "animal_name" in p and not (isinstance(p["animal_name"], str) and ANIMAL_NAME.fullmatch(p["animal_name"])):
        errs.append("animal_name is a lowercase plain-English animal name")
    if "summary" in p and not (isinstance(p["summary"], str) and 0 < len(p["summary"].strip()) <= 240 and "\n" not in p["summary"]):
        errs.append("summary is one line of 240 characters at most")
    if "role" in p and not (isinstance(p["role"], str) and ROLE.fullmatch(p["role"])):
        errs.append("role is the name of one standing role")
    pairs = p.get("pairs")
    if not isinstance(pairs, list) or any(x not in PAIRS for x in pairs) or len(set(pairs)) != len(pairs):
        errs.append(f"pairs is a list from {', '.join(PAIRS)}, each once, the main one first")
    docs = p.get("documents")
    if not isinstance(docs, list) or any(not isinstance(d, dict) for d in docs):
        return errs + ["documents is a list of entries, empty until wording is held"]
    # The matter's rules, on a record that names one release whatever the
    # proposition holds: it may have no document yet.
    m = {**matter({**p, "documents": [], "needs": []}), "releases": [{"id": "00000000-any"}]}
    errs += matter_errors(m)
    needs = p.get("needs", [])
    if not isinstance(needs, list) or any(
            not isinstance(x, dict) or len(x) != 1
            or not (number(x.get("proposition")) and x["proposition"] != p["n"]
                    or re.fullmatch(r"[\w.-]+/[\w.-]+#\d+", str(x.get("pull") or ""))) for x in needs):
        errs.append('needs is a list of {proposition: n}, another proposition, or {pull: "owner/repo#n"}')
    was = p.get("was", {})
    if not isinstance(was, dict) or set(was) - {"matters", "holds"} or any(
            not isinstance(v, list) or any(not isinstance(x, str) for x in v) for v in was.values()):
        errs.append("was is {matters: [id], holds: [id]}")
    # An entry whose edits are no list cannot be read as a hold, so it is read without them.
    whole = [d if isinstance(d.get("edits", []), list) else {k: v for k, v in d.items() if k != "edits"} for d in docs]
    for i, (d, r) in enumerate(zip(docs, holds({**p, "documents": whole})), 1):
        at = f"documents[{i}]"
        if whole[i - 1] is not d:
            errs.append(f"{at}.edits is a list of edits")
        if d.get("status") not in DOC_STATUSES:
            errs.append(f"{at}.status is held, released or closed")
        if not number(d.get("draft")):
            errs.append(f"{at}.draft is a whole number from 1")
        if (d.get("status") != "held") != isinstance(d.get("closed"), dict):
            errs.append(f"{at}.closed is there once the document is no longer held")
        if set(d) & set(NOT_DOC):
            errs.append(f"{at} carries no {', '.join(sorted(set(d) & set(NOT_DOC)))}")
        errs += [f"{at}: {x}" for x in hold_errors(r)]
    held = any(d.get("status") == "held" for d in docs)
    if held and p.get("status") != "open" or docs and not held and p.get("status") == "open":
        errs.append("status is open while a document is held, and released or dropped once none is")
    if (p.get("status") != "open") != isinstance(p.get("closed"), dict):
        errs.append("closed is there once the proposition is released or dropped")
    return errs
