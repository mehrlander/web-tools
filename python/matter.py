#!/usr/bin/env python3
"""Curatorial matters (matter/2): thin cross-surface review bundles stored in
web-tools-private/matters/<id>.json.

A curatorial matter groups heterogeneous review items (propositions, user calls,
inquiries, and pull requests) under one title and rationale for a single sitting.
Legacy matter/1 records in matters/ remain readable by skills/documentation/matters.py.

Usage:
    python3 python/matter.py new --title "..." --why "..." --curator "..." --item proposition:90 [--item ...] [--item-note proposition:90="..."] [--id slug-abc123] [--store DIR]
    python3 python/matter.py add <id> --item <kind>:<ref> [--note "..."] [--store DIR]
    python3 python/matter.py remove <id> --item <kind>:<ref> [--store DIR]
    python3 python/matter.py list [--status open|closed|all] [--json] [--store DIR]
    python3 python/matter.py show <id> [--json] [--store DIR]
    python3 python/matter.py close <id> [--note "..."] [--store DIR]
    python3 python/matter.py check <path> [--json]
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import random
import re
import string
import sys

SCHEMA = "matter/2"
STATUSES = ("open", "closed")
KINDS = ("proposition", "user-call", "inquiry", "pr")
ROOT_KEYS = {"schema", "id", "title", "why", "status", "created", "updated", "curator", "items", "note"}
ITEM_KEYS = {"kind", "ref", "note"}

ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]*-[a-z0-9]{6}$")
PROP_REF_RE = re.compile(r"^[1-9]\d*$")
CALL_REF_RE = re.compile(r"^(?:user-calls/)?[A-Za-z0-9._/-]+$")
INQUIRY_REF_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{6}$")
PR_REF_RE = re.compile(r"^[\w.-]+/[\w.-]+#[1-9]\d*$")


def one_line(v, limit: int) -> bool:
    return isinstance(v, str) and 0 < len(v.strip()) <= limit and "\n" not in v and "\r" not in v


def valid_ref(kind: str, ref) -> tuple[bool, str]:
    if not isinstance(ref, str) or not ref:
        return False, "ref is required"
    if kind == "proposition":
        return bool(PROP_REF_RE.fullmatch(ref)), "a proposition number"
    if kind == "user-call":
        return bool(CALL_REF_RE.fullmatch(ref)) and ".." not in ref, "a user-call id or path"
    if kind == "inquiry":
        return bool(INQUIRY_REF_RE.fullmatch(ref)), "an inquiry id"
    if kind == "pr":
        return bool(PR_REF_RE.fullmatch(ref)), "owner/repo#number"
    return False, "a valid ref"


def errors(m) -> list[str]:
    """Validate a matter/2 record. Error wording mirrors lib/kits/curatorial-matters.js."""
    if not isinstance(m, dict):
        return ["a matter is an object"]
    errs: list[str] = []
    if m.get("schema") != SCHEMA:
        errs.append(f"schema must be {SCHEMA}")
    if not isinstance(m.get("id"), str) or not ID_RE.fullmatch(m["id"]):
        errs.append("id is a lowercase slug ending with a six-character suffix")
    if not one_line(m.get("title"), 80):
        errs.append("title is one line of 80 characters at most")
    if not one_line(m.get("why"), 300):
        errs.append("why is one sentence of 300 characters at most")
    if m.get("status") not in STATUSES:
        errs.append("status is open or closed")
    for k in ("created", "updated"):
        if not isinstance(m.get(k), str) or not m[k]:
            errs.append(f"{k} is an ISO stamp")
    if not one_line(m.get("curator"), 80):
        errs.append("curator is one line of 80 characters at most")
    items = m.get("items")
    if not isinstance(items, list) or not items:
        errs.append("items names at least one entry")
    else:
        seen = set()
        for i, item in enumerate(items):
            if not isinstance(item, dict) or not {"kind", "ref"}.issubset(item.keys()) or not set(item.keys()).issubset(ITEM_KEYS):
                errs.append(f"items[{i}] holds kind, ref and optional note")
                continue
            kind = item.get("kind")
            ref = item.get("ref")
            if kind not in KINDS:
                errs.append(f"items[{i}].kind is proposition, user-call, inquiry or pr")
                continue
            ok, desc = valid_ref(kind, ref)
            if not ok:
                errs.append(f"items[{i}].ref is {desc}")
            key = f"{kind}:{ref}"
            if key in seen:
                errs.append(f"items[{i}] {key} is listed twice")
            seen.add(key)
            if "note" in item and not one_line(item["note"], 200):
                errs.append(f"items[{i}].note is one line of 200 characters at most")
    if "note" in m and not one_line(m["note"], 300):
        errs.append("note is one line of 300 characters at most")
    for k in sorted(m.keys()):
        if k not in ROOT_KEYS:
            errs.append(f"unknown field {k}")
    return errs


def now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()


def slugify(title: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    s = s[:40].strip("-") or "matter"
    suffix = "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(6))
    return f"{s}-{suffix}"


def default_store() -> str:
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    parent = os.path.dirname(here)
    for cand in (
        os.path.join(os.path.dirname(parent), "web-tools-private", "main"),
        os.path.join(parent, "web-tools-private", "main"),
        os.path.join(parent, "web-tools-private"),
    ):
        if os.path.isdir(os.path.join(cand, "matters")):
            return cand
    return os.path.join(os.path.dirname(parent), "web-tools-private", "main")


def matters_dir(store: str | None) -> str:
    root = store or default_store()
    if os.path.basename(root.rstrip(os.sep)) == "matters":
        return root
    return os.path.join(root, "matters")


def parse_item_spec(spec: str) -> dict:
    if ":" not in spec:
        raise ValueError(f"item '{spec}' must be <kind>:<ref>")
    kind, ref = spec.split(":", 1)
    kind = kind.strip()
    ref = ref.strip()
    if kind not in KINDS:
        raise ValueError(f"unknown item kind '{kind}' (expected {', '.join(KINDS)})")
    ok, desc = valid_ref(kind, ref)
    if not ok:
        raise ValueError(f"item ref '{ref}' must be {desc}")
    return {"kind": kind, "ref": ref}


def parse_item_note(spec: str) -> tuple[str, str]:
    if "=" not in spec:
        raise ValueError(f"item-note '{spec}' must be <kind>:<ref>=<note>")
    key, note = spec.split("=", 1)
    return key.strip(), note.strip()


def load_matter(path: str) -> dict:
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def save_matter(path: str, m: dict) -> None:
    errs = errors(m)
    if errs:
        raise ValueError("; ".join(errs))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(m, fh, indent=2, ensure_ascii=False)
        fh.write("\n")


def cmd_new(args) -> int:
    notes = {}
    for raw in args.item_note or []:
        k, v = parse_item_note(raw)
        notes[k] = v
    items = []
    for raw in args.item:
        item = parse_item_spec(raw)
        key = f"{item['kind']}:{item['ref']}"
        if key in notes:
            item["note"] = notes[key]
        items.append(item)
    ts = now_iso()
    mid = args.id or slugify(args.title)
    m = {
        "schema": SCHEMA,
        "id": mid,
        "title": args.title.strip(),
        "why": args.why.strip(),
        "status": "open",
        "created": ts,
        "updated": ts,
        "curator": args.curator.strip(),
        "items": items,
    }
    if args.note:
        m["note"] = args.note.strip()
    target = os.path.join(matters_dir(args.store), f"{mid}.json")
    if os.path.exists(target):
        print(f"error: {target} already exists", file=sys.stderr)
        return 1
    save_matter(target, m)
    print(f"Matter: {mid} (open, {len(items)} item(s))")
    print(target)
    return 0


def cmd_add(args) -> int:
    target = os.path.join(matters_dir(args.store), f"{args.id}.json")
    if not os.path.exists(target):
        print(f"error: no matter {args.id} at {target}", file=sys.stderr)
        return 1
    m = load_matter(target)
    if m.get("schema") != SCHEMA:
        print(f"error: {args.id} is {m.get('schema')}, not {SCHEMA}", file=sys.stderr)
        return 1
    item = parse_item_spec(args.item)
    if args.note:
        item["note"] = args.note.strip()
    key = f"{item['kind']}:{item['ref']}"
    if any(f"{x['kind']}:{x['ref']}" == key for x in m.get("items", [])):
        print(f"error: {key} is already in {args.id}", file=sys.stderr)
        return 1
    m["items"].append(item)
    m["updated"] = now_iso()
    save_matter(target, m)
    print(f"Added {key} to {args.id} ({len(m['items'])} item(s))")
    return 0


def cmd_remove(args) -> int:
    target = os.path.join(matters_dir(args.store), f"{args.id}.json")
    if not os.path.exists(target):
        print(f"error: no matter {args.id} at {target}", file=sys.stderr)
        return 1
    m = load_matter(target)
    if m.get("schema") != SCHEMA:
        print(f"error: {args.id} is {m.get('schema')}, not {SCHEMA}", file=sys.stderr)
        return 1
    want = parse_item_spec(args.item)
    key = f"{want['kind']}:{want['ref']}"
    kept = [x for x in m.get("items", []) if f"{x['kind']}:{x['ref']}" != key]
    if len(kept) == len(m.get("items", [])):
        print(f"error: {key} is not in {args.id}", file=sys.stderr)
        return 1
    if not kept:
        print(f"error: cannot remove the last item from {args.id}", file=sys.stderr)
        return 1
    m["items"] = kept
    m["updated"] = now_iso()
    save_matter(target, m)
    print(f"Removed {key} from {args.id} ({len(kept)} item(s))")
    return 0


def cmd_list(args) -> int:
    mdir = matters_dir(args.store)
    rows = []
    if os.path.isdir(mdir):
        for name in sorted(os.listdir(mdir)):
            if not name.endswith(".json"):
                continue
            try:
                m = load_matter(os.path.join(mdir, name))
            except (OSError, ValueError):
                continue
            if m.get("schema") != SCHEMA:
                continue
            if args.status != "all" and m.get("status") != args.status:
                continue
            rows.append(m)
    rows.sort(key=lambda x: str(x.get("updated", "")), reverse=True)
    if args.json:
        print(json.dumps(rows, indent=2, ensure_ascii=False))
        return 0
    if not rows:
        print("no curatorial matters")
        return 0
    for m in rows:
        print(f"{m['id']} [{m['status']}, {len(m['items'])} item(s)] {m['title']}")
        print(f"    {m['why']}")
    return 0


def cmd_show(args) -> int:
    target = os.path.join(matters_dir(args.store), f"{args.id}.json")
    if not os.path.exists(target):
        print(f"error: no matter {args.id} at {target}", file=sys.stderr)
        return 1
    m = load_matter(target)
    if args.json:
        print(json.dumps(m, indent=2, ensure_ascii=False))
        return 0
    print(f"{m['id']} [{m.get('status')}] {m.get('title')}")
    print(f"Why: {m.get('why')}")
    print(f"Curator: {m.get('curator')} | Updated: {m.get('updated')}")
    if m.get("note"):
        print(f"Note: {m['note']}")
    for item in m.get("items", []):
        note = f" -- {item['note']}" if item.get("note") else ""
        print(f"  - {item['kind']}:{item['ref']}{note}")
    return 0


def cmd_close(args) -> int:
    target = os.path.join(matters_dir(args.store), f"{args.id}.json")
    if not os.path.exists(target):
        print(f"error: no matter {args.id} at {target}", file=sys.stderr)
        return 1
    m = load_matter(target)
    if m.get("schema") != SCHEMA:
        print(f"error: {args.id} is {m.get('schema')}, not {SCHEMA}", file=sys.stderr)
        return 1
    m["status"] = "closed"
    m["updated"] = now_iso()
    if args.note:
        m["note"] = args.note.strip()
    save_matter(target, m)
    print(f"Matter: {args.id} is now closed")
    return 0


def cmd_check(args) -> int:
    try:
        m = load_matter(args.path)
    except (OSError, ValueError) as exc:
        errs = [str(exc)]
    else:
        errs = errors(m)
    if args.json:
        print(json.dumps({"ok": not errs, "errors": errs}, indent=2))
    elif errs:
        for e in errs:
            print(f"error: {e}", file=sys.stderr)
    else:
        print(f"ok: {args.path}")
    return 0 if not errs else 1


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Create and manage curatorial matters (matter/2).")
    sub = p.add_subparsers(dest="cmd", required=True)

    p_new = sub.add_parser("new", help="Create a new curatorial matter")
    p_new.add_argument("--title", required=True)
    p_new.add_argument("--why", required=True)
    p_new.add_argument("--curator", required=True)
    p_new.add_argument("--item", action="append", required=True, help="<kind>:<ref>")
    p_new.add_argument("--item-note", action="append", help="<kind>:<ref>=<note>")
    p_new.add_argument("--id")
    p_new.add_argument("--note")
    p_new.add_argument("--store")
    p_new.set_defaults(fn=cmd_new)

    p_add = sub.add_parser("add", help="Add an item to a curatorial matter")
    p_add.add_argument("id")
    p_add.add_argument("--item", required=True, help="<kind>:<ref>")
    p_add.add_argument("--note")
    p_add.add_argument("--store")
    p_add.set_defaults(fn=cmd_add)

    p_rm = sub.add_parser("remove", help="Remove an item from a curatorial matter")
    p_rm.add_argument("id")
    p_rm.add_argument("--item", required=True, help="<kind>:<ref>")
    p_rm.add_argument("--store")
    p_rm.set_defaults(fn=cmd_remove)

    p_ls = sub.add_parser("list", help="List curatorial matters")
    p_ls.add_argument("--status", choices=("open", "closed", "all"), default="open")
    p_ls.add_argument("--json", action="store_true")
    p_ls.add_argument("--store")
    p_ls.set_defaults(fn=cmd_list)

    p_show = sub.add_parser("show", help="Show one curatorial matter")
    p_show.add_argument("id")
    p_show.add_argument("--json", action="store_true")
    p_show.add_argument("--store")
    p_show.set_defaults(fn=cmd_show)

    p_close = sub.add_parser("close", help="Close a curatorial matter")
    p_close.add_argument("id")
    p_close.add_argument("--note")
    p_close.add_argument("--store")
    p_close.set_defaults(fn=cmd_close)

    p_check = sub.add_parser("check", help="Validate a matter/2 JSON file")
    p_check.add_argument("path")
    p_check.add_argument("--json", action="store_true")
    p_check.set_defaults(fn=cmd_check)

    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return args.fn(args)
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
