#!/usr/bin/env python3
"""Count the documentation changes held for the owner's approval, day by day.

A documentation change waits in web-tools-private's `propositions/` store, one
entry per document. This writes, for the end of each day (UTC), how many
entries were held, their median age, and how many were older than seven days:
the file the Program view's Measures tab draws.

    python3 python/held-wording.py [--store <web-tools-private checkout>]
        [--out state/held-wording.json] [--now 2026-12-27T00:00:00Z]

An entry is held from its `created` until its `closed.at`. Both dates stay in
the records, so every run recounts every day and no earlier output is read.
`doc-holds/`, the store before 2026-12-24, keeps the entries closed by then.
The checkout is read as it stands; bring it to `main` first. Without --out the
JSON goes to standard output.
"""
import argparse
import json
import statistics
import sys
from datetime import datetime, time, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from web_tools_workspace_paths import sibling_checkout  # noqa: E402

OLD = 7


def when(text):
    at = datetime.fromisoformat(text.replace("Z", "+00:00"))
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def spans(store):
    """(held from, held until or None) for each held change on record."""
    entries = []
    for f in sorted((store / "propositions").glob("[0-9]*.json")):
        entries += [(f, d) for d in json.loads(f.read_text(encoding="utf-8")).get("documents") or []]
    for f in sorted((store / "doc-holds").glob("*.json")):
        entries.append((f, json.loads(f.read_text(encoding="utf-8"))))
    out = []
    for f, d in entries:
        until = (d.get("closed") or {}).get("at")
        if not until and d["status"] != "held":
            raise SystemExit(f"{f}: a change is {d['status']!r} with no closed.at, so its wait cannot be counted")
        out.append((when(d["created"]), when(until) if until else None))
    return out


def count(held, at):
    """The figures at one moment."""
    ages = [(at - a).total_seconds() / 86400 for a, b in held if a <= at and (b is None or b > at)]
    return {"held": len(ages),
            "median_age": round(statistics.median(ages), 1) if ages else None,
            "older": sum(x > OLD for x in ages)}


def measure(held, now):
    days, day = [], min((a for a, _ in held), default=now).date()
    while day <= now.date():
        end = datetime.combine(day + timedelta(days=1), time(), timezone.utc)
        days.append({"day": day.isoformat(), "values": count(held, min(end, now))})
        day += timedelta(days=1)
    return {
        "generated": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "question": "How much wording waits on the owner, and for how long?",
        "daily_label": "At the end of each day",
        "values": {"held": "Held changes", "median_age": "Median age in days",
                   "older": f"Older than {OLD} days"},
        "days": days,
        "caveats": [
            "A held change is one document's entry in a proposition; it can hold several edits.",
            "Before 2026-12-24 a hold that replaced another started its age again, so ages up to then are low.",
            "Days end at midnight UTC. The last day is counted at the time the file was written.",
        ],
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--store", type=Path, help="a web-tools-private checkout (default: the one beside this repository)")
    ap.add_argument("--out", type=Path)
    ap.add_argument("--now", type=when, default=datetime.now(timezone.utc))
    a = ap.parse_args()
    store = a.store or sibling_checkout(__file__, "web-tools-private")
    if not (store / "propositions").is_dir():
        raise SystemExit("no propositions/ folder found; name a web-tools-private checkout with --store")
    text = json.dumps(measure(spans(store), a.now), indent=1, ensure_ascii=False) + "\n"
    if a.out:
        a.out.parent.mkdir(parents=True, exist_ok=True)
        a.out.write_text(text, encoding="utf-8")
    else:
        sys.stdout.write(text)


if __name__ == "__main__":
    main()
