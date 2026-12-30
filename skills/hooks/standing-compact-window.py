#!/usr/bin/env python3
"""SessionStart (startup, resume): give a program's standing session a
larger autocompact window than other sessions.

WHY. The platform writes `modelSettings.<model id>.autoCompactWindow: 300000`
into the container's ~/.claude/settings.json, and the environment sets
CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=80; measured compactions land at 223k to 233k
tokens. A standing session carries a program's running state, so each
compaction costs it more than it costs a worker. On 2026-12-02 the owner asked
to raise standing sessions to "maybe 400 or 500"; the Sessions program's
standing session chose WINDOW (400,000) as a first step, to be measured.

WHICH SESSIONS. A session is standing when its id is some program's `session`
in a .web-tools.json found in the project root, its children or its siblings,
the places note.py searches for a notes store. Where standing-sessions.py has
saved the declarations it read from GitHub's main beside such a checkout
(.git/standing-declarations.json), that copy is read in the manifest's place. CLAUDE_CODE_REMOTE_SESSION_ID
holds `cse_<id>` and the manifest holds `session_<id>`; the hook compares the
part after the prefix.

WHAT IT WRITES. autoCompactWindow = WINDOW under every model key already in
modelSettings, and under the current model (the payload's `model`, else
ANTHROPIC_MODEL) when it has no key. Every other key is left as it was. The
file is written only when a value changes, through a temporary file and a
rename. STANDING_COMPACT_WINDOW overrides WINDOW.

WHEN IT TAKES EFFECT. Claude Code "reads some keys only once, at session
start", and the settings docs name modelSettings among them
(code.claude.com/docs/en/settings, "When edits take effect", read
2026-12-02). The hook runs after that read, so its write reaches the next
process start in the same container, not the session that ran it. For the
same reason it does not fire on compact: a compaction starts no process.
A session that has just taken a program's role is declared only after its own
start, so its next start writes the window and the start after that reads it.

It prints nothing and exits 0 on any failure, so it never blocks a session
start.
"""
import json
import os
import sys
import tempfile

WINDOW = 400_000


def window():
    try:
        return int(os.environ.get("STANDING_COMPACT_WINDOW", "")) or WINDOW
    except ValueError:
        return WINDOW


def session_key(raw):
    """The id after a `cse_` or `session_` prefix."""
    raw = (raw or "").strip()
    for prefix in ("cse_", "session_"):
        if raw.startswith(prefix):
            return raw[len(prefix):]
    return raw


def manifests(root):
    """Parsed .web-tools.json files in root, its children and its siblings."""
    cands = [root]
    for base in (root, os.path.dirname(root)):
        try:
            cands += [os.path.join(base, d) for d in sorted(os.listdir(base))]
        except OSError:
            pass
    seen = set()
    for repo in cands:
        path = os.path.join(repo, ".web-tools.json")
        key = os.path.realpath(path)
        if key in seen or not os.path.isfile(path):
            continue
        seen.add(key)
        # standing-sessions.py saves the declarations it last read from GitHub's
        # main beside the checkout; the manifest is as old as the last pull.
        saved = os.path.join(repo, ".git", "standing-declarations.json")
        if os.path.isfile(saved):
            path = saved
        try:
            with open(path, encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, ValueError):
            continue
        if isinstance(data, dict):
            yield data


def is_standing(sid, root):
    if not sid:
        return False
    for data in manifests(root):
        for prog in data.get("programs") or []:
            if isinstance(prog, dict) and session_key(prog.get("session")) == sid:
                return True
    return False


def apply(path, model, value):
    """Set autoCompactWindow under each model key; True when the file changed."""
    try:
        with open(path, encoding="utf-8") as fh:
            settings = json.load(fh)
    except FileNotFoundError:
        settings = {}
    if not isinstance(settings, dict):
        return False
    models = settings.get("modelSettings")
    if models is None:
        models = settings["modelSettings"] = {}
    if not isinstance(models, dict):
        return False
    if model and model not in models:
        models[model] = {}
    changed = False
    for entry in models.values():
        if isinstance(entry, dict) and entry.get("autoCompactWindow") != value:
            entry["autoCompactWindow"] = value
            changed = True
    if not changed:
        return False
    folder = os.path.dirname(path)
    os.makedirs(folder, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=folder, prefix=".settings-", suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(settings, fh, indent=2)
        fh.write("\n")
    os.replace(tmp, path)
    return True


def main():
    try:
        payload = json.load(sys.stdin)
    except ValueError:
        payload = {}
    if not isinstance(payload, dict):
        payload = {}
    sid = session_key(os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID"))
    root = os.path.abspath(os.environ.get("CLAUDE_PROJECT_DIR") or payload.get("cwd") or os.getcwd())
    if not is_standing(sid, root):
        return
    model = payload.get("model") or os.environ.get("ANTHROPIC_MODEL") or ""
    if isinstance(model, dict):
        model = model.get("id") or ""
    path = os.path.join(os.path.expanduser("~"), ".claude", "settings.json")
    apply(path, str(model), window())


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import hook_log
        hook_log.note("standing-compact-window", e)
    sys.exit(0)
