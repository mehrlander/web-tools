#!/bin/bash
# PostToolUse hook on Edit|Write: when the edited file is watched by a program
# (.web-tools.json "programs"[].watches, where an entry ending in / covers
# everything under it and `owner/repo:path` names a path in another
# repository), exit 2 so the line on stderr reaches Claude: the file's program,
# its charter, and the skill that reviews a change against them. Declarations
# are read from the edited file's checkout and the checkouts beside it
# (skills/programs/watches.py), so a program declared in one repository can
# watch a file in another. Once per program per session, so a run of edits to
# one standard hears it once. A watched file may also be documentation, in
# which case warn-governing-docs.sh speaks for the wording.
HOOK_PAYLOAD="$(cat)" HOOK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)" python3 <<'PY'
import json, os, subprocess, sys, tempfile

data = json.loads(os.environ.get("HOOK_PAYLOAD") or "{}")
path = (data.get("tool_input") or {}).get("file_path") or ""
if not path:
    sys.exit(0)
try:
    root = subprocess.run(["git", "-C", os.path.dirname(path) or ".", "rev-parse",
                           "--show-toplevel"], capture_output=True, text=True).stdout.strip()
except OSError:
    sys.exit(0)
ap, aroot = os.path.abspath(path), os.path.abspath(root) if root else ""
if not aroot or not os.path.normcase(ap).startswith(os.path.normcase(aroot + os.sep)):
    sys.exit(0)
rel = os.path.relpath(ap, aroot).replace(os.sep, "/")
hooks = os.environ.get("HOOK_DIR") or "."
sys.path[:0] = [os.path.join(hooks, "..", "programs"), hooks]
try:
    import watches
except ImportError:
    sys.exit(0)
hit = watches.watcher(aroot, watches.slug(aroot), rel)
if not hit:
    sys.exit(0)
repo, _, prog = hit
session = str(data.get("session_id") or "nosession").replace(os.sep, "_")
mark = os.path.join(tempfile.gettempdir(), "program-files", f"{session}-{prog['name']}")
if os.path.exists(mark):
    sys.exit(0)
os.makedirs(os.path.dirname(mark), exist_ok=True)
open(mark, "w").close()
label = prog.get("label") or prog["name"]
try:
    import strings_file
    wording = strings_file.read("hook-strings.csv")
    said = wording("program_files").format(
        file=rel, label=label, charter=f"{repo}:{prog.get('path', '')}/README.md", name=prog["name"])
except Exception:
    sys.exit(0)
print(said, file=sys.stderr)
sys.exit(2)
PY
