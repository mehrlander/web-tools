#!/usr/bin/env python3
"""The account outpost: what the claude.ai account's skills are, against what
they should be.

WHAT THIS IS FOR. The account carries skills to chat, Cowork and cloud
sessions, and nothing in git can write to it: every change is a step in the
claude.ai app. Its uploads were copies of plugin skills on the day they were
uploaded, and nothing told anyone when the plugin moved on. On 2026-10-02 ten of
the twenty-three uploads with a plugin twin differed from it, one retired skill
was still on, and the prose record of the account was wrong twice over.

WHAT IT READS, and none of it costs a fetch.

  observed   ~/.claude/skills/synced/<org>_<user>/, the copy of the account
             Claude Code downloads at session start: manifest.json (name,
             source, updatedAt) and each skill's folder
  twins      the portable plugin's own skills, the folders beside hooks/
  declared   docs/account-skills.csv in web-tools, read from the marketplace
             checkout every session already has, or from this checkout

docs/outposts.md is the pattern this instance follows; docs/account-skills.csv
says what each declared row means.

WHEN IT READS. Claude Code fills the synced folder while the session-start
hooks run, not before them. In a fresh container its sync first writes an
interim manifest.json whose "skills" list is empty and whose "pendingClaims"
list names each skill it is about to download; the complete manifest replaces
it once the downloads land. A check that read the interim one reported every
declared skill missing, and one that ran before any manifest existed said
nothing. Measured on 2026-10-05: in the twelve sessions that started on this
check, none produced a correct reading at startup (four false alarms, eight
silences), and every correct one came on resume. So --hook waits, up to --wait
seconds, for a manifest with no claims left, and says the account was still
downloading rather than give a count it could not have. "pendingClaims" is
Claude Code's internal field, not a documented one; if it disappears the wait
ends at once and the check behaves as it did before.

    account-skills.py             one row per account skill, with its state
    account-skills.py --hook      the SessionStart line: silent unless
                                  something needs attention
    account-skills.py --write P   write the observation CSV to P
    account-skills.py --zip DIR   an upload-ready zip of the plugin's copy, for
                                  each upload that differs from it and each
                                  declared skill not yet uploaded
    account-skills.py --wait S    how long to wait for the sync to finish
                                  (default 15 with --hook, otherwise 0)

The comparison is folder-wide (every file's bytes, by relative path), and it
says "differs", never "older" or "newer": which copy is ahead is a claim about
dates, and a sandbox clone's history is too shallow to make it.

Never fails into a session: --hook exits 0 on every path.
"""
import argparse
import csv
import glob
import hashlib
import json
import os
import sys
import time
import zipfile
from datetime import datetime, timezone

import strings_file

HERE = os.path.dirname(os.path.abspath(__file__))
PLUGIN_ROOT = os.path.dirname(HERE)
MARKETPLACE = os.path.expanduser("~/.claude/plugins/marketplaces/web-tools")
SOURCES = {"anthropic": "anthropic", "anthropic-example": "anthropic-example", "plugin": "upload"}
HOOK_WAIT = 15      # seconds: a 43-skill account took 6.4 on 2026-10-05
APPEAR_WAIT = 5     # seconds: no manifest by then reads as no sync at all
wording = strings_file.read("hook-strings.csv")
PARSE_WAIT = 2      # seconds: one still unreadable by then is broken, not half written
POLL = 0.25

# One label per state, and the wording is the contract: what was compared and
# what it found, never a bare "synced". `drift` marks the states the hook
# reports; the rest are the declared shape of the account.
STATES = {
    "matches":         ("matches the plugin's copy", False),
    "upload-differs":  ("upload differs from the plugin's copy", True),
    "anthropic-same":  ("plugin's copy matches Anthropic's", False),
    "vendored-differs": ("plugin's copy differs from Anthropic's", True),
    "on":              ("on, no plugin copy", False),
    "off-but-on":      ("declared off, still on", True),
    "undeclared":      ("on the account, not declared", True),
    "missing":         ("declared on, not on the account", True),
    "off":             ("off, as declared", False),
    "twin-missing":    ("declared twin not in the plugin", True),
}
# The hook's phrasing of each drift state, singular and plural, in the order
# it reports them: what needs a step in the app first, repo-side fixes last.
HOOK = [
    ("off-but-on",       "skill declared off is still on", "skills declared off are still on"),
    ("undeclared",       "skill on the account is not declared", "skills on the account are not declared"),
    ("missing",          "declared skill is not on the account", "declared skills are not on the account"),
    ("upload-differs",   "upload differs from the plugin", "uploads differ from the plugin"),
    ("vendored-differs", "plugin copy differs from Anthropic's", "plugin copies differ from Anthropic's"),
    ("twin-missing",     "declared twin is not in the plugin", "declared twins are not in the plugin"),
]
# The observation carries each state's label and whether it needs attention,
# so a reader of the file (the Map view's Outposts tab) keeps no second copy
# of the wording above.
OBS_COLS = ["name", "source", "updated", "files", "digest", "twin", "state", "label", "attention", "detail", "observed"]


def folder(path):
    """relative path -> sha256 of the bytes, for every file under path."""
    out = {}
    for root, _, names in os.walk(path):
        for n in names:
            p = os.path.join(root, n)
            with open(p, "rb") as fh:
                out[os.path.relpath(p, path).replace(os.sep, "/")] = hashlib.sha256(fh.read()).hexdigest()
    return out


def digest(files):
    h = hashlib.sha256()
    for rel in sorted(files):
        h.update(f"{rel}\0{files[rel]}\n".encode())
    return h.hexdigest()[:12]


def find_synced(explicit):
    if explicit:
        return explicit if os.path.isfile(os.path.join(explicit, "manifest.json")) else None
    hits = sorted(glob.glob(os.path.expanduser("~/.claude/skills/synced/*/manifest.json")))
    return os.path.dirname(hits[0]) if hits else None


def pending(synced):
    """How many downloads the sync has claimed and not finished, per its
    manifest, or None where it does not parse."""
    try:
        with open(os.path.join(synced, "manifest.json"), encoding="utf-8") as fh:
            return len(json.load(fh).get("pendingClaims") or [])
    except (OSError, ValueError):
        return None
    except (AttributeError, TypeError):
        return 0


def settle(explicit, wait):
    """The synced folder once the sync has finished, waiting up to `wait`
    seconds for it: (folder or None, claims still open when the wait ended)."""
    start = time.monotonic()
    while True:
        synced = find_synced(explicit)
        left = pending(synced) if synced else 0
        waited = time.monotonic() - start
        if synced and (left == 0 or left is None and waited >= min(wait, PARSE_WAIT)):
            return synced, 0
        if waited >= wait or (not synced and waited >= min(wait, APPEAR_WAIT)):
            return synced, left or 0
        time.sleep(POLL)


def find_declared(explicit):
    if explicit:
        return explicit
    for base in (MARKETPLACE, os.path.dirname(PLUGIN_ROOT)):
        p = os.path.join(base, "docs", "account-skills.csv")
        if os.path.isfile(p):
            return p
    return None


def read_declared(path):
    if not path:
        return None
    with open(path, newline="", encoding="utf-8") as fh:
        return {r["name"]: r for r in csv.DictReader(fh)}


def observe(synced):
    with open(os.path.join(synced, "manifest.json"), encoding="utf-8") as fh:
        manifest = json.load(fh)
    seen = {}
    for s in manifest.get("skills", []):
        name = s.get("name", "")
        path = os.path.join(synced, name)
        files = folder(path) if os.path.isdir(path) else {}
        seen[name] = {"name": name, "source": SOURCES.get(s.get("source", ""), s.get("source", "")),
                      "updated": (s.get("updatedAt") or "")[:10], "files": files}
    return seen


def assess(seen, declared, plugin_root):
    """One row per skill on the account or in the declaration."""
    rows = []
    for name in sorted(set(seen) | set(declared or {})):
        obs, dec = seen.get(name), (declared or {}).get(name)
        want = (dec or {}).get("want", "")
        twin = (dec or {}).get("twin", "") if dec else (name if os.path.isdir(os.path.join(plugin_root, name)) else "")
        twin_path = os.path.join(plugin_root, twin) if twin else ""
        row = {"name": name, "source": obs["source"] if obs else (dec or {}).get("source", ""),
               "updated": obs["updated"] if obs else "", "files": len(obs["files"]) if obs else "",
               "digest": digest(obs["files"]) if obs else "", "twin": twin, "detail": ""}
        if obs is None:
            row["state"] = "off" if want == "off" else "missing"
        elif want == "off":
            row["state"] = "off-but-on"
        elif declared is not None and dec is None:
            row["state"] = "undeclared"
        elif not twin:
            row["state"] = "on"
        elif not os.path.isdir(twin_path):
            row["state"] = "twin-missing"
        else:
            mine = folder(twin_path)
            same = mine == obs["files"]
            anthropic = row["source"].startswith("anthropic")
            row["state"] = ("anthropic-same" if same else "vendored-differs") if anthropic \
                else ("matches" if same else "upload-differs")
            if not same:
                only_acct = sorted(set(obs["files"]) - set(mine))
                only_plug = sorted(set(mine) - set(obs["files"]))
                changed = [k for k in set(mine) & set(obs["files"]) if mine[k] != obs["files"][k]]
                bits = [f"{len(changed)} changed"] if changed else []
                if only_acct: bits.append(f"{len(only_acct)} only on the account")
                if only_plug: bits.append(f"{len(only_plug)} only in the plugin")
                row["detail"] = ", ".join(bits)
        rows.append(row)
    return rows


def hook_line(rows, declared_found):
    groups = {}
    for r in rows:
        if STATES[r["state"]][1]:
            groups.setdefault(r["state"], []).append(r["name"])
    if not groups:
        return ""
    parts = []
    for st, one, many in HOOK:
        names = groups.get(st)
        if not names:
            continue
        named = f" ({', '.join(names)})" if len(names) <= 3 else ""
        parts.append(f"{len(names)} {one if len(names) == 1 else many}{named}")
    tail = "" if declared_found else " No declaration was found, so each skill was compared with its plugin namesake."
    return ("Outpost check, claude.ai account skills: " + "; ".join(parts) + "." + tail +
            f" Details: python3 {os.path.join(HERE, 'account-skills.py')}")


def write_obs(rows, path, observed):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=OBS_COLS, lineterminator="\n", extrasaction="ignore")
        w.writeheader()
        for r in rows:
            label, attention = STATES[r["state"]]
            w.writerow({**r, "label": label, "attention": "yes" if attention else "", "observed": observed})


def write_zips(rows, plugin_root, out):
    os.makedirs(out, exist_ok=True)
    made = []
    for r in rows:
        # A declared skill not yet on the account needs its first upload, and
        # its twin is the only copy to build one from.
        first = r["state"] == "missing" and r["twin"] and os.path.isdir(os.path.join(plugin_root, r["twin"]))
        if r["state"] != "upload-differs" and not first:
            continue
        src = os.path.join(plugin_root, r["twin"])
        dest = os.path.join(out, f"{r['name']}.zip")
        # The skill folder itself at the archive root: claude.ai looks for
        # <skill-name>/SKILL.md and ignores a bare SKILL.md (claude.com
        # docs/skills/how-to, "Package your skill").
        with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
            for rel in sorted(folder(src)):
                z.write(os.path.join(src, rel), f"{r['name']}/{rel}")
        made.append(dest)
    return made


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--hook", action="store_true")
    ap.add_argument("--write")
    ap.add_argument("--zip")
    ap.add_argument("--synced")
    ap.add_argument("--plugin", default=PLUGIN_ROOT)
    ap.add_argument("--declared")
    ap.add_argument("--wait", type=float)
    a = ap.parse_args(argv)
    # Drain the hook payload, which this check does not need, so the harness
    # never meets a closed pipe.
    if a.hook and not sys.stdin.isatty():
        sys.stdin.read()

    wait = a.wait if a.wait is not None else (HOOK_WAIT if a.hook else 0)
    synced, left = settle(a.synced, wait)
    if not synced:
        if not a.hook:
            print("No synced account skills here: this session is not signed in to a claude.ai account with sync.")
        return 0
    if left:
        note = (f"the account was still downloading after {wait:g}s ({left} "
                f"skill{'' if left == 1 else 's'} pending), so nothing was compared")
        if a.hook:
            print(f"Outpost check, claude.ai account skills: {note}. "
                  f"Details: python3 {os.path.join(HERE, 'account-skills.py')}")
            return 0
        if a.write or a.zip:
            print(wording("account_skills_again").format(note=note))
            return 1
    declared_path = find_declared(a.declared)
    declared = read_declared(declared_path)
    rows = assess(observe(synced), declared, a.plugin)

    if a.hook:
        line = hook_line(rows, declared is not None)
        if line:
            print(line)
        return 0
    if a.write:
        write_obs(rows, a.write, datetime.now(timezone.utc).strftime("%Y-%m-%d"))
        print(f"wrote {len(rows)} rows to {a.write}")
    if a.zip:
        for p in write_zips(rows, a.plugin, a.zip):
            print(p)
    if not a.write and not a.zip:
        print(f"declared: {declared_path or 'none found'}\nobserved: {synced}")
        if left:
            print(f"pending:  {left} downloads not finished, so skills may read as missing")
        print()
        if not rows:
            print("no skills on the account")
        w = max((len(r["name"]) for r in rows), default=0)
        for r in rows:
            extra = f"  [{r['detail']}]" if r["detail"] else ""
            print(f"{r['name']:<{w}}  {r['source']:<17} {STATES[r['state']][0]}{extra}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except Exception as e:
        if "--hook" in sys.argv:
            print(f"Outpost check, claude.ai account skills: could not run ({type(e).__name__}: {e}). "
                  f"Details: python3 {os.path.join(HERE, 'account-skills.py')}")
            sys.exit(0)
        raise
