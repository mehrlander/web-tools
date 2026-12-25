#!/usr/bin/env python3
"""convert-propositions.py: turn the open matters and held doc holds of a
web-tools-private checkout into numbered propositions (propositions.py).

    convert-propositions.py CHECKOUT [--pairs CSV] [--shared FILE] [--write]

Without --write it prints what it would write and changes nothing. It never
commits: run it with --write in a fresh checkout of main, commit and push, and
where the push is rejected, reset to the new main and run it again.

One open matter becomes one proposition, numbered in the order the matters
were opened, with one entry for each held hold it has edits in. A hold whose
edits belong to several matters is split, its critic runs kept whole on each
part. An edit under several matters goes to the one SHARED names, and one
SHARED does not name stops the run. `--shared` reads that table from a JSON
file instead: {"<hold> <edit>": ["<matter>", "<reason>"]}, edit 0 for a whole
document. Categories come from the matter's own `pairs`, else from the CSV.

Released, dropped and closed records stay where they are, unnumbered: a link
to one still opens its own file, and a proposition's `was` lists the closed
holds of its matter. The converted records' files are removed, and
propositions/ids.json maps each of their ids to its number.

Run again, it converts only what has appeared since, which is how a hold
written by a session with an older doc-hold.py is taken in.

Delete this script, and what reads the old open records, after the conversion.
"""
import csv
import importlib.util
import json
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAIRS_CSV = "inquiries/materials/matters-gz4meg/matter-pairs-2026-12-23.csv"
RETIRED, BUILD = "retire-documentation-calls-tzgv1y", "sessions-build-cheap-reversible-2ehjkv"
# Each edit that stood under two matters on 2026-12-24, and the one it goes to.
SHARED = {
    "28cc5a0f-tend-environment-registries 3": [
        RETIRED, "It replaces filing a task with opening an inquiry, as the edits beside it that remove the trackers do."],
    "28cc5a0f-tend-environment-registries 7": [
        BUILD, "Its new rule is to take a cheap, reversible step before asking the owner; the moved links are incidental."],
    "ecce06f0-wt-inquiries-act-or-ask 1": [
        RETIRED, "It was first held for that matter alone, and most of it replaces documentation user calls with doc holds."],
    "fdfa6bcb-drs-freeze-readme-topic 0": [
        "freeze-data-readme-after-today-jbr6ci", "The matter is about this document and has no other held wording."],
    "fdfa6bcb-drs-jlec-readme-topic 0": [
        "jlec-data-readme-after-today-vvg7bl", "The matter is about this document and has no other held wording."],
}


def load():
    spec = importlib.util.spec_from_file_location("doc_hold", HERE / "doc-hold.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


DH = load()
PR, MT = DH.PR, DH.MT


def read_json(folder):
    return {f.stem: json.loads(f.read_text(encoding="utf-8")) for f in sorted(folder.glob("*.json"))} if folder.is_dir() else {}


def read_lines(f):
    return [json.loads(l) for l in f.read_text(encoding="utf-8").splitlines() if l.strip()] if f.is_file() else []


def numbers(r):
    """A hold's edit numbers; [0] for a whole new document."""
    return [0] if r.get("new") else list(range(1, len(r.get("edits") or []) + 1))


def coverage(r, matters):
    """{edit: open matters covering it}, from the matter files and the hold's
    own `matters` together."""
    out = {k: set() for k in numbers(r)}
    for mid, m in matters.items():
        for x in m.get("releases") or []:
            if x.get("id") == r["id"]:
                for k in x.get("edits") or out:
                    if k in out:
                        out[k].add(mid)
    for k, mids in MT.covered(r).items():
        if k in out:
            out[k] |= {mid for mid in mids if mid in matters}
    return out


def convert(root, shared, pairs_csv):
    """What the conversion writes: {files: {path: text or None}, props, moved,
    notes, problems}. `moved` maps (hold, edit) to (n, entry, edit)."""
    root = Path(root)
    holds, where = {}, {}
    for folder in reversed(DH.FOLDERS):
        for rid, r in read_json(root / folder).items():
            holds[rid], where[rid] = {**r, "id": rid}, folder
    all_matters = read_json(root / "matters")
    store = read_json(root / "propositions")
    ids = store.pop("ids", {})
    props = {int(n): p for n, p in store.items()}
    kinds = {}
    if pairs_csv.is_file():
        with open(pairs_csv, encoding="utf-8", newline="") as fh:
            kinds = {row["id"]: PR.pairs_of(f"{row['primary']};{row['pairs']}") for row in csv.DictReader(fh)}
    now = DH.UC.stamp()
    files, notes, problems, moved, changed = {}, [], [], {}, set()

    # The matters still to convert, and those converted before, which a hold
    # written since may name.
    fresh = sorted((m for m in all_matters.values() if m.get("status") == "open" and m["id"] not in ids),
                   key=lambda m: (m.get("created", ""), m["id"]))
    known = {m["id"]: m for m in fresh}
    known.update({old: {"id": old, "releases": []} for p in props.values() if p["status"] == "open"
                  for old in (p.get("was") or {}).get("matters", [])})
    held = {rid: r for rid, r in holds.items() if r.get("status") == "held" and rid not in ids}

    for m in fresh:
        n = PR.next_number(props, ids)
        pairs = PR.pairs_of(m.get("pairs") or []) or kinds.get(m["id"], [])
        if not pairs:
            notes.append(f"proposition {n} has no category: {m['id']} is not in {pairs_csv.name}")
        props[n] = {"schema": PR.SCHEMA, "n": n, "title": m["title"], "why": m["why"], "pairs": pairs, "status": "open",
                    **{k: m[k] for k in ("created", "updated", "sessions", "drafted", "condition", "spot", "placements",
                                         "links", "note") if k in m},
                    "documents": [], "was": {"matters": [m["id"]], "holds": [x["id"] for x in m.get("releases") or []]}}
        ids[m["id"]] = n
        changed.add(n)
        files[f"matters/{m['id']}.json"] = None
    for m in fresh:
        for need in m.get("needs") or []:
            n, st = ids.get(need), (all_matters.get(need) or {}).get("status")
            if n:
                props[ids[m["id"]]].setdefault("needs", []).append({"proposition": n})
            elif st == "released":
                notes.append(f"proposition {ids[m['id']]} no longer names its need {need}: it was released")
            else:
                problems.append(f"{m['id']} needs {need}, which is {st or 'not in the store'}")

    # Each held edit's one matter, then the entries, in each matter's own order.
    parts = {}
    for rid, r in held.items():
        for k, mids in coverage(r, known).items():
            if len(mids) > 1:
                pick, why = shared.get(f"{rid} {k}", (None, ""))
                if pick not in mids:
                    problems.append(f"{rid} edit {k} is under {', '.join(sorted(mids))}, and the table names none of them")
                    continue
                notes.append(f"{rid} {'document' if k == 0 else f'edit {k}'} goes to proposition {ids[pick]} ({pick}), "
                             f"not {', '.join(sorted(mids - {pick}))}. {why}")
                mids = {pick}
            if not mids:
                problems.append(f"{rid} edit {k} is under no open matter")
                continue
            parts.setdefault(next(iter(mids)), {}).setdefault(rid, []).append(k)
    entries = []
    for mid, by_hold in parts.items():
        p, order = props[ids[mid]], [x["id"] for x in known[mid]["releases"]]
        for rid in sorted(by_hold, key=lambda x: (order.index(x) if x in order else len(order), x)):
            r, ks = held[rid], sorted(by_hold[rid])
            doc, outside = PR.part(r, None if ks == [0] else ks)
            p["documents"].append({**doc, "status": "held", "draft": 1})
            i = len(p["documents"])
            entries.append((rid, p, i, ks, outside))
            for j, k in enumerate(ks, 1):
                moved[(rid, k)] = (p["n"], i, j if k else 0)
            for s in {r["session"]} - set(p["sessions"]):
                p["sessions"].append(s)
            changed.add(p["n"])
            if rid not in p.setdefault("was", {}).setdefault("holds", []):
                p["was"]["holds"].append(rid)
    for rid, r in held.items():
        ns = {moved[(rid, k)][0] for k in numbers(r) if (rid, k) in moved}
        if ns:
            PR.point(ids, rid, ns)
        files[f"{where[rid]}/{rid}.json"] = None

    # What an edit needs, and what was decided on it, by its new numbers.
    logs = {}
    for rid, p, i, ks, outside in entries:
        def need(n):
            if n != p["n"] and {"proposition": n} not in p.setdefault("needs", []):
                p["needs"].append({"proposition": n})
        for k in outside:
            need(moved[(rid, k)][0])
        for e in p["documents"][i - 1].get("edits") or []:
            keep = []
            for x in e.get("needs") or []:
                if "call" in x:
                    to = moved.get((x["call"], x["edit"]))
                    if to is None:
                        problems.append(f"{rid}: an edit needs {x['call']} edit {x['edit']}, which is not held")
                        continue
                    need(to[0])
                    if to[0] != p["n"]:
                        continue
                    x = {**{a: b for a, b in x.items() if a != "call"}, **({"call": f"{to[0]}-{to[1]}"} if to[1] != i else {}), "edit": to[2]}
                keep.append(x)
            if e.get("needs"):
                e["needs"] = keep
                if not keep:
                    del e["needs"]
        whole = ks == numbers(held[rid])
        at = {k: j for j, k in enumerate(ks, 1)}
        for row in read_lines(root / where[rid] / f"{rid}.decisions.jsonl"):
            row = {**row, "document": i, "draft": 1}
            if isinstance(row.get("decisions"), list):
                row["decisions"] = [{**d, "document": i, "edit": at.get(d.get("edit"), d.get("edit"))} for d in row["decisions"]
                                    if whole or d.get("edit") in at]
            files[f"{where[rid]}/{rid}.decisions.jsonl"] = None
            if not whole:
                row.pop("patch", None)
                row.pop("apply", None)
                # A line that left this part's edits open decided the others'.
                if isinstance(row.get("decisions"), list) and all(d.get("decision") == "open" for d in row["decisions"]):
                    continue
            logs.setdefault(p["n"], read_lines(root / "propositions" / f"{p['n']}.decisions.jsonl") if p["n"] not in logs else logs[p["n"]]).append(row)
    for folder in DH.FOLDERS:
        for gid, g in read_json(root / folder / "grants").items():
            to = [f"{n}-{i}" for h in g.get("holds") or [] for n, i in sorted({v[:2] for (r, _), v in moved.items() if r == h})]
            if to:
                files[f"propositions/grants/{gid}.json"] = PR.dump({**g, "holds": to, "drafts": {x: 1 for x in to}})
                files[f"{folder}/grants/{gid}.json"] = None

    for n in sorted(changed):
        p = props[n]
        problems += [f"proposition {n}: {x}" for x in PR.errors(p, MT.errors, DH.check)]
        files[f"propositions/{n}.json"] = PR.dump(p)
    for n, rows in logs.items():
        files[f"propositions/{n}.decisions.jsonl"] = "".join(json.dumps(x, ensure_ascii=False) + "\n" for x in rows)
    if files or not (root / "propositions/ids.json").is_file():
        files["propositions/ids.json"] = PR.dump(ids)

    # The account: every open record has its number, and every edit's text
    # stands once, exactly as it did.
    texts = lambda rs: Counter(json.dumps([r["file"], e.get("item"), e["from"], e["to"]], ensure_ascii=False) if e else
                               json.dumps([r["file"], r["content"]], ensure_ascii=False)
                               for r in rs for e in (r.get("edits") or [] if not r.get("new") else [None]))
    before = texts(held.values())
    after = texts(p["documents"][i - 1] for _, p, i, _, _ in entries)
    if before != after:
        problems.append(f"{sum((before - after).values())} edit(s) lost and {sum((after - before).values())} added")
    problems += [f"{x} has no number" for x in [*known, *held] if x not in ids]
    return {"files": files, "props": {n: props[n] for n in sorted(changed)}, "moved": moved, "notes": notes, "problems": problems,
            "counts": {"matters": len(fresh), "holds": len(held), "edits before": sum(before.values()), "edits after": sum(after.values()),
                       "propositions": len(changed), "documents": len(entries),
                       "without wording": sum(not p["documents"] for p in (props[n] for n in changed)),
                       "holds split": sum(isinstance(ids.get(r), list) for r in held)}}


def main(argv):
    argv, pairs = DH.UC.flag(argv, "--pairs")
    argv, table = DH.UC.flag(argv, "--shared")
    write = "--write" in argv
    argv = [a for a in argv if a != "--write"]
    if len(argv) != 2:
        sys.exit(__doc__)
    root = Path(argv[1])
    if not (root / "matters").is_dir() and not (root / "propositions").is_dir():
        sys.exit(f"convert-propositions: {root} holds no matters/ and no propositions/")
    shared = json.loads(Path(table).read_text(encoding="utf-8")) if table else SHARED
    res = convert(root, shared, Path(pairs) if pairs else root / PAIRS_CSV)
    for n, p in res["props"].items():
        print(f"{n}. {p['title']} [{'; '.join(p['pairs']) or 'no category'}] from {', '.join(p['was']['matters'])}")
        for i, d in enumerate(p["documents"], 1):
            what = "a new document" if d.get("new") else f"{len(d['edits'])} edit(s)"
            print(f"    {n}-{i} {d['file']}: {what}, from {PR.draft_id(d)}")
    for x in res["notes"]:
        print("note: " + x)
    print("; ".join(f"{k} {v}" for k, v in res["counts"].items()))
    gone = [f for f, t in res["files"].items() if t is None]
    print(f"{'writing' if write else 'would write'} {len(res['files']) - len(gone)} file(s) and remove {len(gone)}")
    if res["problems"]:
        sys.exit("convert-propositions: nothing written\n" + "\n".join("  " + x for x in res["problems"]))
    if write:
        for f, text in res["files"].items():
            at = root / f
            if text is None:
                at.unlink()
            else:
                at.parent.mkdir(parents=True, exist_ok=True)
                at.write_text(text, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main(sys.argv)
