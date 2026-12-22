#!/bin/bash
# PostToolUse hook on Edit|Write. A list (lists/*.json) whose header says
# "critic": true is one sessions write into, and the peeves critic reviews what
# they write. After an edit that adds or changes entries there (against the file
# at HEAD), exit 2 so the reminder on stderr reaches Claude: run the critic on
# those entries, and hold the edit in doc-releases/ with doc-release.py instead
# of committing when an existing entry changed or the list says "edit": "propose".
# Once per session for the same entries. The guidance for a documentation edit itself comes before the
# edit, from doc-route.py beside this file (PreToolUse), so this hook says
# nothing about it.
HOOK_PAYLOAD="$(cat)" python3 <<'PY'
import hashlib, json, os, subprocess, sys, tempfile

data = json.loads(os.environ.get("HOOK_PAYLOAD") or "{}")
path = (data.get("tool_input") or {}).get("file_path") or ""
if not path.endswith(".json"):
    sys.exit(0)
try:
    root = subprocess.run(["git", "-C", os.path.dirname(path) or ".", "rev-parse",
                           "--show-toplevel"], capture_output=True, text=True).stdout.strip()
except OSError:
    root = ""
rel = os.path.relpath(path, root) if root and path.startswith(root) else path

said = False


def entries(text):
    try:
        doc = json.loads(text or "null")
    except ValueError:
        return None, {}
    items = doc.get("items") if isinstance(doc, dict) else None
    return doc, {x["id"]: x for x in items or [] if isinstance(x, dict) and isinstance(x.get("id"), str)}


if root and rel.endswith(".json") and ("/" + rel).rsplit("/", 1)[0].endswith("/lists"):
    try:
        with open(path, encoding="utf-8") as fh:
            doc, now = entries(fh.read())
    except OSError:
        doc, now = None, {}
    if isinstance(doc, dict) and doc.get("critic") is True:
        head = subprocess.run(["git", "-C", root, "show", f"HEAD:{rel}"], capture_output=True, text=True)
        was = entries(head.stdout)[1] if head.returncode == 0 else {}
        changed = [k for k in now if k in was and now[k] != was[k]]
        ids = [k for k in now if k not in was] + changed
        propose = doc.get("edit") == "propose"
        session = str(data.get("session_id") or "nosession").replace(os.sep, "_")
        key = hashlib.sha1(json.dumps([rel, sorted(ids), propose]).encode()).hexdigest()[:16]
        mark = os.path.join(tempfile.gettempdir(), "list-critic", f"{session}-{key}")
        if ids and not os.path.exists(mark):
            os.makedirs(os.path.dirname(mark), exist_ok=True)
            open(mark, "w").close()
            shown = ", ".join(ids[:6]) + (f" and {len(ids) - 6} more" if len(ids) > 6 else "")
            print(f"Run the portable:peeves-critic agent on the entries this edit added or changed in {rel} "
                  f"({shown}), and fix what it finds before committing.", file=sys.stderr)
            if changed or propose:
                why = "changes an existing entry" if changed else 'is to a list that says "edit": "propose"'
                print(f"This edit {why}, so hold it in doc-releases/ with doc-release.py instead of committing it directly.", file=sys.stderr)
            said = True
sys.exit(2 if said else 0)
PY
