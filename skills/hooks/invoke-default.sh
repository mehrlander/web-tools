#!/bin/bash
# SessionStart hook: when the conventions did NOT arrive on their own,
# tell the session to invoke the skill that fetches them.
#
# THE QUESTION IS "DID IT ARRIVE", NOT "DOES THE REPO INTEND IT". That
# distinction is the whole reason this is a hook rather than a skill
# description, and it is also why this does not reuse
# lib/kits/portable-align.js's conventionsWired(). That function is a text
# heuristic on a repo's CLAUDE.md, reporting intent for the app's adoption
# column; a repo can name /web-tools in prose, as home does, and still start a
# session with none of the conventions in context. This asks the narrower
# question a session can actually answer: is there a resolved `@`-import of the
# conversation rules among the checkouts the harness read.
#
# WHY A DIRECTIVE RATHER THAN A DESCRIPTION. A skill enters context two ways:
# the user types /name, or the model reads its description and elects to. There
# is no frontmatter field that loads one at session start (checked against the
# skills reference 2026-09-10: disable-model-invocation and user-invocable
# govern WHO may invoke, never whether it fires unprompted). So the reliable
# form is an instruction delivered into context at the moment it applies, which
# is what this prints.
#
# WHY ITS OWN HOOK ENTRY rather than a line inside session-dispatch.sh. The
# harness output cap applies PER HOOK ENTRY, not across the SessionStart event:
# measured 2026-08-30, the dispatcher's 28,670-character payload was cut while a
# separate 298-character SessionStart hook in the same session arrived whole
# (see session-dispatch.sh's OUTPUT_BUDGET note). A directive folded into the
# dispatcher would be the first thing truncated on a heavy session, which is the
# failure that retired the injection channel. Standing alone, it cannot be.
#
# AFTER A COMPACTION IT PRINTS THE TEXT ITSELF, with `--part N`. Measured
# 2026-12-03 over 123 compactions in the standing sessions' archives: the
# directive arrived after every one, and the session invoked the skill before
# its first reply after 61, and after 9 of the 35 since 2026-12-02. The harness
# re-attaches only the files a session read most recently, so a session that
# skips the skill can run on the summary's paraphrase. The hooks reference
# (2026-12-03) caps each hook command's stdout at 10,000 characters and replaces
# a longer one with a file path and a 2,000-character preview, so the four
# files (about 23,300 characters) are cut at section boundaries into parts under
# PART_BUDGET, and hooks.json registers one `compact` entry per part. When the
# text needs more parts than are registered, or a file is missing, part 1
# prints the directive instead and the other parts print nothing.
#
# Never fails into the session: every path exits 0 and prints nothing it is not
# sure of. Cost is a handful of small file reads, no network, no tree walk.
set -uo pipefail

# Drain stdin unconditionally: SessionStart delivers a JSON payload, and leaving
# it unread risks EPIPE upstream on the runs where we print nothing.
cat >/dev/null 2>&1

PART=""
if [ "${1:-}" = "--part" ]; then PART="${2:-}"; fi
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd) || HERE=""

ROOT="${CLAUDE_PROJECT_DIR:-$PWD}" PART="$PART" HERE="$HERE" python3 <<'PY' 2>/dev/null || exit 0
import json, os, re, sys

root = os.environ.get("ROOT") or "."
if not os.path.isdir(root):
    sys.exit(0)

# The project root, its children, and its siblings: the three shapes a
# multi-repo session takes (root above the checkouts, root IS the checkout, root
# beside its siblings). Deliberately the same bounded search session-dispatch.sh
# and session-record.sh already use, so the three agree about what a checkout is.
cands, seen = [], set()
def add(p):
    try:
        rp = os.path.realpath(p)
    except OSError:
        return
    if os.path.isdir(rp) and rp not in seen:
        seen.add(rp)
        cands.append(rp)

add(root)
for base in (root, os.path.dirname(root)):
    if not base or base in ("/", ".") or not os.path.isdir(base):
        continue
    try:
        for name in sorted(os.listdir(base)):
            add(os.path.join(base, name))
    except OSError:
        pass

# Resolved `@`-imports whose targets carry the contract. The markers are
# headings rather than filenames, so renaming a document does not silently turn
# delivery off; each is its document's title.
#
# BOTH ARE REQUIRED, since 2026-09-12. The contract is two documents and this
# tested one of them, so a repo importing the conversation half alone read as fully
# delivered and never received the instruction for the prose half. Half a contract silently
# counted as all of it is the same shape as the injection channel delivering 5%
# and reporting nothing, one document down instead of one channel down.
#
# It also means this no longer special-cases the hub. web-tools dropped both
# imports on 2026-09-12 and takes delivery through the plugin like every
# consumer, so the hook adds its instruction there on the same rule as anywhere else rather than
# by an exception written into the detector.
MARKERS = {"conversation": re.compile(r"^# Conversation$", re.M),
           "writing": re.compile(r"^# Qualified writing", re.M)}
IMPORT = re.compile(r"^@(\S+)", re.M)

def reads(path, cap=200_000):
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            return fh.read(cap)
    except OSError:
        return ""

delivered, needing = None, []
for repo in cands:
    claude_md = os.path.join(repo, "CLAUDE.md")
    if os.path.isfile(claude_md):
        # The union across every import, not one file: the two halves may arrive
        # from two documents, and a repo is delivered only when both are in it.
        seen = set()
        for target in IMPORT.findall(reads(claude_md)):
            resolved = os.path.join(repo, target) if not os.path.isabs(target) else target
            if not os.path.isfile(resolved):
                continue
            text = reads(resolved)
            seen.update(half for half, mark in MARKERS.items() if mark.search(text))
        if seen.issuperset(MARKERS):
            delivered = os.path.basename(repo)
    if delivered:
        break
    # Opting out is per repo and deliberate; the field is declared in
    # docs/manifest-fields.csv and has been in the schema since PR #222.
    cfg = os.path.join(repo, ".web-tools.json")
    optout = False
    if os.path.isfile(cfg):
        try:
            optout = (json.loads(reads(cfg)) or {}).get("conventions") == "optout"
        except (ValueError, AttributeError):
            optout = False
    # Every repo counts, with or without a CLAUDE.md: a folder with a .git, a
    # CLAUDE.md or a manifest. Until 2026-09-29 a repo without a CLAUDE.md was
    # skipped, which silenced the prompt in sessions whose only checkouts had
    # none, such as one holding just web-tools-private.
    is_repo = any(os.path.exists(os.path.join(repo, n)) for n in (".git", "CLAUDE.md", ".web-tools.json"))
    if is_repo and not optout:
        needing.append(os.path.basename(repo))

if delivered or not needing:
    sys.exit(0)

# One sentence: the instruction, and what invoking it gets. It deliberately does
# NOT say the conventions failed to arrive, though that is the condition it fires
# on. Naming what is missing is no use to the reader who is missing it: a session
# told it "did not get the conventions" has been handed a term it
# cannot resolve, which is the whole reason this hook fired. A purpose clause
# resolves on its own.
#
# Two other things were here until 2026-09-10 and went for the same reason, that
# they addressed somebody else. The opt-out sentence is aimed at a person
# deciding, and that person is reading docs/manifest-fields.csv or
# environment/extending.md, not a session's startup output. The list of checked
# repos was showing the work; its one use is catching a false positive, and the
# skill already covers that, since its first instruction is to stop if the
# checkout is present.
DIRECTIVE = "Invoke /portable:default now for plugin context intended for all sessions."

part = os.environ.get("PART") or ""
if not part:
    print(DIRECTIVE)
    sys.exit(0)

# The parts. Registered entries and this count must agree; the test holds them
# together. 9,000 leaves a margin under the 10,000-character cap for the header.
PARTS, PART_BUDGET = 3, 9000
here = os.environ.get("HERE") or ""
FILES = [("CONVERSATION.md", "default/CONVERSATION.md"),
         ("QUALIFIED-WRITING.md", "default/QUALIFIED-WRITING.md"),
         ("documentation/SKILL.md", "documentation/SKILL.md"),
         ("WORKING-MANDATE.md", "default/WORKING-MANDATE.md")]

def chunks():
    # Sections, each a file's `## ` heading and its body, packed greedily into
    # parts. A part opens with a line naming the file it continues.
    out, cur = [], ""
    for name, rel in FILES:
        text = reads(os.path.join(here, "..", rel))
        if not text.strip():
            return None
        # Split before each `## ` heading outside a code fence.
        pieces, fence = [""], False
        for line in text.splitlines(keepends=True):
            if line.lstrip().startswith("```"):
                fence = not fence
            if not fence and line.startswith("## ") and pieces[-1]:
                pieces.append("")
            pieces[-1] += line
        for i, piece in enumerate(pieces):
            label = f"===== {name}" + (" (continued)" if i else "") + " =====\n"
            if len(piece) + len(label) > PART_BUDGET:
                return None
            if cur and len(cur) + len(label) + len(piece) > PART_BUDGET:
                out.append(cur)
                cur = ""
            if not cur or i == 0:
                cur += ("\n" if cur else "") + label
            cur += piece
    if cur:
        out.append(cur)
    return out

try:
    n = int(part)
except ValueError:
    sys.exit(0)
parts = chunks()
if not parts or len(parts) > PARTS:
    if n == 1:
        print(DIRECTIVE)
    sys.exit(0)
if n > len(parts):
    sys.exit(0)
print(f"The plugin's conventions, part {n} of {len(parts)}, reprinted after compaction: "
      "follow this text where the summary paraphrases it.\n")
print(parts[n - 1])
PY
exit 0
