#!/usr/bin/env python3
"""The standoff annotation, and the delivery payload that carries it to a page.

Two commands, because they make two different things and only one of them is
the artifact:

  standoff   doc.md + units.jsonl + labels.tsv -> standoff.json
             The annotation itself. It does NOT contain the document. It names
             its target and carries a sha256 of the bytes it was made against,
             so "does this annotation still describe that file" is a question
             with an answer rather than an assumption. This is the durable
             thing; a run directory keeps it beside the two inputs that made it
             so the pass can be re-run rather than only its result surviving.

  payload    doc.md + standoff.json -> audit/1, optionally --inject into a page
             Delivery only. It joins the standoff to a copy of the source so a
             page can render offline, inside a toss, with no fetch. The standoff
             rides VERBATIM under its own key: what the page shows in its
             Standoff view is the committed file, not a re-derivation of it.

    python3 python/annotate/audit-payload.py standoff <doc.md> <run-dir> \
        [--addr owner/repo@ref:path] [--self owner/repo] [--question <text>] [--vocab <labels.tsv>] [--reset]
    python3 python/annotate/audit-payload.py payload <doc.md> <run-dir> \
        [--inject <page.html>]
"""
import sys, json, csv, re, hashlib, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import repo_address  # noqa: E402  python/repo_address.py, the shared grammar

# THE LABELS ARE DATA. A vocabulary is a TSV of label / side / gloss, with an
# optional color column (an "r,g,b" string the page paints with). The default
# is documentation's binding question; --vocab names any other, and --question says
# what that vocabulary asks. check.py never reads the label column, so nothing
# downstream branches on which vocabulary a run used.
#
# A LABEL AND A REMOVE MARKER, BOTH DECLARED. `vocabulary` says what a unit
# IS; `verdicts` is KEEP or DROP, whether it stays. labels.tsv seeds both and
# owns neither: the pass writes it, the builder copies it in, and from then on
# the standoff is the live one, because an edit in the page lands there.
BINDING = pathlib.Path(__file__).resolve().parents[2] / "skills/documentation/binding/vocab.tsv"

def load_vocab(path):
    rows = csv.DictReader(open(path, encoding="utf-8"), delimiter="\t")
    return [{k: v for k, v in (("label", r["label"]), ("side", r.get("side") or ""),
                                ("gloss", r.get("gloss") or ""), ("color", r.get("color")))
             if v is not None and (k != "color" or v)} for r in rows]

# Whether a unit stays: the one edit the tools carry out. Anything else, a
# rewording asked for or a destination named, goes in the unit's note, which
# materialize.py reports as the brief for the rewrite.
VERDICTS = [
    ("KEEP", "stays; a note on it asks for any rewording"),
    ("DROP", "removed from the document"),
]

def parse_addr(spec):
    """owner/repo[@ref]:path, or a bare path in this repo. A missing ref
    reads main, as this payload always has."""
    if not spec:
        return {}
    a = repo_address.parse(spec)
    if not a:
        return {"path": spec}
    ref = a["ref"] or "main"
    return {"path": a["path"], "repo": a["repo"], "ref": ref,
            "url": repo_address.github_blob(a["repo"], ref, a["path"])}

def build_standoff(doc, run, addr, self_repo, question, vocab):
    raw = pathlib.Path(doc).read_bytes()
    ann = {r["uid"]: r for r in csv.DictReader(open(f"{run}/labels.tsv"), delimiter="\t")}
    vocabulary = load_vocab(vocab)
    known = {v["label"] for v in vocabulary}
    units = []
    for line in open(f"{run}/units.jsonl"):
        u = json.loads(line)
        a = ann.get(u["uid"])
        if a is None or a.get("label") not in known:
            sys.exit(f"{run}/labels.tsv: {u['uid']} has " +
                     ("no row" if a is None else f"the label {a.get('label')!r}, which {vocab} does not declare"))
        units.append({"uid": u["uid"], "start": u["start"], "end": u["end"],
                      "kind": u["kind"], "words": u["words"],
                      "label": a.get("label", ""),
                      "verdict": a.get("verdict") or "KEEP"})
    # `self` is the annotation's own address, which `target` cannot supply: the
    # target is the DOCUMENT. Without it a page that edits the annotation has
    # nowhere to put the result and has to be told the run directory out of
    # band. No ref: the ref is whatever the reader is looking at, and a stored
    # one would name the branch the run was made on forever.
    me = {"path": f"{run}/standoff.json"}
    if self_repo or addr.get("repo"):
        me["repo"] = self_repo or addr["repo"]
    return {"kind": "standoff/1",
            "question": question,
            "self": me,
            "target": addr | {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()},
            "vocabulary": vocabulary,
            "verdicts": [{"verdict": v, "gloss": g} for v, g in VERDICTS],
            "units": units}

def build_payload(doc, run):
    # The hash is of the bytes, as the standoff's is; the text has its line
    # endings translated, as segment.py read it to measure the spans.
    raw = pathlib.Path(doc).read_bytes()
    text = pathlib.Path(doc).read_text(encoding="utf-8")
    standoff = json.loads(pathlib.Path(f"{run}/standoff.json").read_text())
    digest = hashlib.sha256(raw).hexdigest()
    if digest != standoff["target"]["sha256"]:
        sys.exit(f"the document has changed since the annotation was made:\n"
                 f"  annotated {standoff['target']['sha256'][:12]}\n"
                 f"  on disk   {digest[:12]}\n"
                 f"Re-segment and re-label, or the spans no longer mean anything.")
    return {"schema": "audit/1", "title": pathlib.Path(doc).name,
            "standoff": standoff, "text": text}

if __name__ == "__main__":
    reset = "--reset" in sys.argv
    a = [x for x in sys.argv[1:] if x != "--reset"]
    def opt(flag, default=None):
        if flag in a:
            i = a.index(flag); v = a[i + 1]; del a[i:i + 2]; return v
        return default
    addr, question, inject = opt("--addr"), opt("--question", "is this unit binding?"), opt("--inject")
    vocab = opt("--vocab", BINDING)
    self_repo = opt("--self")
    if len(a) < 3 or a[0] not in ("standoff", "payload"):
        sys.exit("usage: audit-payload.py standoff|payload <doc.md> <run-dir> [options]; nothing written")
    cmd, doc, run = a[0], a[1], a[2].rstrip("/")

    if cmd == "standoff":
        out = pathlib.Path(f"{run}/standoff.json")
        # A REBUILD IS A RESET, NOT A REFRESH. units.jsonl and labels.tsv record
        # steps 1 and 2; once a patch has moved the grain (python/annotate/
        # ops.py), the standoff carries units those inputs never held, and `from`
        # is the tell. Rebuilding would silently undo that work, so it refuses.
        #
        # INSERTIONS ARE THE SECOND TELL, and reading only the first was a hole:
        # an insertion is anchored to a boundary rather than carried on a unit,
        # so a standoff holding nothing but insertions has no `from` anywhere and
        # rebuilt clean, losing every one of them without asking. What the guard
        # is really for is work the two inputs cannot reconstruct, and that is
        # both kinds.
        #
        # A NOTE, A RELABEL AND A REMOVAL LEAVE NEITHER MARK, so each unit is
        # held against the one this build makes. A label edited in labels.tsv
        # since the last build differs too, and cannot be told from one edited
        # in the page, so it asks as well.
        s = build_standoff(doc, run, parse_addr(addr), self_repo, question, vocab)
        if out.exists():
            prior = json.loads(out.read_text())
            moved = [u["uid"] for u in prior["units"] if "from" in u]
            added = prior.get("insertions", [])
            built = {u["uid"]: u for u in s["units"]}
            marked = [u["uid"] for u in prior["units"] if "from" not in u and (u.get("note") or any(
                      u.get(k) != built.get(u["uid"], u).get(k) for k in ("label", "verdict")))]
            lost = ([f"{len(marked)} unit(s) with a note, label or verdict of their own ({', '.join(marked[:4])}"
                     f"{'…' if len(marked) > 4 else ''})"] if marked else []) + \
                   ([f"{len(moved)} patched unit(s) ({', '.join(moved[:4])}"
                     f"{'…' if len(moved) > 4 else ''})"] if moved else []) + \
                   ([f"{len(added)} insertion(s)"] if added else [])
            if lost and not reset:
                sys.exit(f"{out} carries {' and '.join(lost)} that units.jsonl and labels.tsv "
                         f"do not hold.\nRebuilding loses that. Pass --reset to mean it, as when the edit "
                         f"was made in labels.tsv.")
        out.write_text(json.dumps(s, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"wrote {out}: {len(s['units'])} units over {s['target']['bytes']} bytes "
              f"(sha256 {s['target']['sha256'][:12]})")
    elif cmd == "payload":
        p = build_payload(doc, run)
        blob = json.dumps(p, ensure_ascii=False, indent=1)
        if inject:
            f = pathlib.Path(inject)
            # "</script>" in the document would end the element that holds it,
            # and "<!--" can keep the element from ending; JSON reads both back.
            safe = blob.replace("</", "<\\/").replace("<!--", "<\\u0021--")
            page, marks = re.subn(r"(?s)(/\* AUDIT:BEGIN \*/).*?(/\* AUDIT:END \*/)",
                                lambda m: m.group(1) + "\nwindow.__audit = " + safe + ";\n" + m.group(2),
                                f.read_text(encoding="utf-8"))
            if marks != 1:
                sys.exit(f"{inject} holds {marks} AUDIT:BEGIN to AUDIT:END pairs, not one; nothing written")
            f.write_text(page, encoding="utf-8")
            print(f"injected {len(p['standoff']['units'])} units, {len(blob)} chars into {inject}")
        else:
            print(blob)
