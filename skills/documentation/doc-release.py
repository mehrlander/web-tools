#!/usr/bin/env python3
"""doc-release.py: branch-free document releases on web-tools-private main.
The format is web-tools docs/envelopes/doc-release.md; SKILL.md beside this
script says how to run it.

    doc-release.py draft PATH [--session S] [--slug SLUG] [--summary TEXT] [--why TEXT]
                             [--base REF] [--branch B] [--pr OWNER/REPO#N] [--new] [-o FILE]
    doc-release.py review DRAFT FILE --spans [OUT]
    doc-release.py review DRAFT FILE [REPORT]
    doc-release.py review DRAFT --answers [RUN.]cN T[,T] | --kept [RUN.]N WHY | --note TEXT
    doc-release.py hold [DRAFT] [--replaces ID[,ID]] [--store D]
    doc-release.py list [--repo R] [--path P] [--session S] [--all] [--json] [--store D]
    doc-release.py decisions <id> [--store D]
    doc-release.py apply <id> [--repo-dir DIR] [--matter M] [--all-edits --owner-words TEXT] [--store D]
    doc-release.py close <id> <decision> [note] [--by AGENT] [--store D]
    doc-release.py grant --to AGENT --ids ID[,ID] --words TEXT --said WHERE_WHEN
                         [--allow released,discarded] [--hours N] [--store D]
    doc-release.py grant show <grant-id> [--store D]
    doc-release.py grant revoke <grant-id> --by AGENT [--store D]
    doc-release.py decide <id> released|discarded --grant G --by AGENT [--note TEXT] [--store D]
    doc-release.py closure <id_or_draft> <matter> [--json] [--store D]
    doc-release.py patch <id> [--store D]
"""
import importlib.util
import io
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCHEMA = "doc-release/1"
STATUSES = {"held", "released", "closed"}
RELEASED_DECISIONS = {"released", "applied", "approved"}
ALLOWED_STATUS = {"held"}
APP_DOCS = "https://mehrlander.github.io/web-tools/app/?view=docs&item="
GRANT_SCHEMA = "doc-release-grant/1"
GRANT_DIR = "grants"
GRANT_ACTIONS = {"released", "discarded"}
GRANT_HOURS = 48


def _load_uc():
    spec = importlib.util.spec_from_file_location(
        "user_call", HERE.parent / "user-calls" / "user-call.py"
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


UC = _load_uc()


def git(repo, *args, env=None, check=True, data=None):
    r = subprocess.run(
        ["git", "-c", "gc.auto=0", "-C", str(repo), *args],
        capture_output=True,
        input=data,
        env={**os.environ, **(env or {})},
    )
    if check and r.returncode:
        err = r.stderr.decode("utf-8", "replace").strip()
        sys.exit(f"doc-release: git {' '.join(args[:2])} failed: {err}")
    return r


def target_key(rel):
    """Return (repo, ref, path) from `owner/repo[@ref]:path[#item]`, or None."""
    m = re.fullmatch(r"([\w.-]+/[\w.-]+)(?:@([^:\s]+))?:([^#\s]+)(?:#\S+)?", str(rel.get("file") or ""))
    return (m.group(1), m.group(2) or "", m.group(3)) if m else None


def same_target(rel, releases, rid):
    """Ids of other active (`held`) releases targeting the same `(repo, path)`."""
    t = target_key(rel)
    if not t:
        return []
    want = (t[0], t[2])
    out = []
    for oid, text in sorted(releases.items()):
        try:
            o = json.loads(text)
        except ValueError:
            continue
        ot = target_key(o)
        if (o.get("id") or oid) != rid and o.get("status") == "held" and ot and (ot[0], ot[2]) == want:
            out.append(o.get("id") or oid)
    return out


def repo_info(file_path):
    """Resolve `(repo_root, owner/repo, rel_path)` for a checkout file."""
    p = Path(file_path).resolve()
    probe = p if p.is_dir() else p.parent
    top = git(probe, "rev-parse", "--show-toplevel").stdout.decode().strip()
    url = git(top, "remote", "get-url", "origin", check=False).stdout.decode().strip().replace("\\", "/")
    m = re.search(r"([\w.-]+)/([\w.-]+?)(?:\.git)?/?$", url)
    slug = f"{m.group(1)}/{m.group(2)}" if m else ""
    rel = p.relative_to(Path(top).resolve()).as_posix()
    return top, slug, rel


def resolve_ref(top, ref):
    """Prefer `origin/<ref>` when present so base comparisons reflect main."""
    if "/" not in ref:
        r = git(top, "rev-parse", "-q", "--verify", f"refs/remotes/origin/{ref}^{{commit}}", check=False)
        if r.returncode == 0:
            return f"origin/{ref}"
    return ref


def blob_sha_at(top, ref, rel):
    resolved = resolve_ref(top, ref)
    r = git(top, "rev-parse", "-q", "--verify", f"{resolved}:{rel}", check=False)
    sha = r.stdout.decode().strip()
    return sha if r.returncode == 0 and re.fullmatch(r"[0-9a-f]{40}", sha) else ""


def text_at_base(file_path, ref):
    top, _, rel = repo_info(file_path)
    resolved = resolve_ref(top, ref)
    r = git(top, "show", f"{resolved}:{rel}", check=False)
    if r.returncode == 0:
        return r.stdout.decode("utf-8", "replace"), None
    exists = git(top, "cat-file", "-e", f"{resolved}:{rel}", check=False).returncode == 0
    return None, "unreadable" if exists else "new"


def check(r):
    """Validate a `doc-release/1` record; return a list of error strings."""
    errs = []
    if r.get("schema", SCHEMA) != SCHEMA:
        errs.append(f"schema must be {SCHEMA}")
    if not re.fullmatch(r"[0-9a-f]{8}", str(r.get("session") or "")):
        errs.append("session must be the eight-hex short id")
    if not re.fullmatch(r"[a-z0-9-]+", str(r.get("slug") or "")):
        errs.append("slug must be a lowercase slug")
    f = str(r.get("file") or "")
    listed = UC.is_list(r)
    if not re.fullmatch(r"[^/\s]+/[^@:\s]+(@[^:\s]+)?:\S+", f):
        errs.append("file must read owner/repo[:path] or owner/repo[@ref]:path")
    elif not listed and not re.search(r"\.(md|markdown|csv)$", f.split("#", 1)[0], re.I):
        errs.append("a release edits a markdown or CSV file, or entries of a list (lists/x.json)")
    summary = str(r.get("summary") or r.get("brief") or "").strip()
    if not summary or len(summary) > 200:
        errs.append("summary is required, 200 characters at most")
    why = str(r.get("why") or "").strip()
    if len(why) > 100:
        errs.append("why is 100 characters at most")
    if "base" in r and not re.fullmatch(r"[^\s:@]+", str(r.get("base") or "")):
        errs.append("base is the ref the edits were made against, such as main")
    if r.get("base_blob_sha") is not None and not re.fullmatch(r"[0-9a-f]{40}", str(r["base_blob_sha"])):
        errs.append("base_blob_sha must be a 40-hex git blob SHA")
    if r.get("new") is not None and r.get("new") is not True:
        errs.append("new is true or absent")
    edits = r.get("edits") or []
    if listed:
        errs += UC.entry_errors(r)
        edits = []
    if r.get("new"):
        if edits:
            errs.append("a new document carries no edits: use content instead")
        if not isinstance(r.get("content"), str) or not r["content"].strip():
            errs.append("a new document requires non-empty content")
    elif not listed and not 1 <= len(edits) <= 40:
        errs.append("edits is 1 to 40 entries")
    for i, e in enumerate(edits):
        if not isinstance(e, dict) or not str(e.get("from") or "").strip() or not isinstance(e.get("to"), str):
            errs.append(f"edits[{i}] needs a non-empty from and a to")
        elif e["from"] == e["to"]:
            errs.append(f"edits[{i}] changes nothing")
        elif len(str(e.get("why") or "")) > 100:
            errs.append(f"edits[{i}].why is one clause, 100 characters at most")
        elif bool(str(e.get("background") or "").strip()) != bool(str(e.get("proposal") or "").strip()):
            errs.append(f"edits[{i}] gives a background and a proposal together, or neither")
        elif any(len(str(e.get(k) or "")) > 160 for k in ("background", "proposal")):
            errs.append(f"edits[{i}].background and .proposal are 160 characters at most")
        elif any("](" in str(e.get(k) or "") or "http" in str(e.get(k) or "") for k in ("background", "proposal")):
            errs.append(f"edits[{i}].background and .proposal carry no links")
        else:
            errs += UC.notes(e.get("notes"), f"edits[{i}]")
    n_edits = len(r.get("edits") or [])
    for i, e in enumerate(r.get("edits") or []):
        if isinstance(e, dict) and "needs" in e:
            errs += UC.needs_errors(e["needs"], f"edits[{i}]", i + 1, n_edits)
    if "matters" in r:
        errs += UC.matters_errors(r["matters"], n_edits)
    if "review" in r:
        errs += UC.review_errors(r["review"])
    return errs


class ReleaseStore:
    """The `doc-releases/` folder on `origin/main` in `web-tools-private`."""

    def __init__(self, explicit=None):
        self.repo, self.path = self.find(explicit)
        git(self.repo, "fetch", "-q", "origin", "main")

    @staticmethod
    def find(explicit=None):
        if explicit:
            p = os.path.abspath(explicit)
            probe = p
            while not os.path.isdir(probe):
                probe = os.path.dirname(probe)
            top = git(probe, "rev-parse", "--show-toplevel").stdout.decode().strip()
            rel = Path(p).resolve().relative_to(Path(top).resolve()).as_posix()
            if rel in (".", ""):
                sys.exit(f"doc-release: --store {explicit} is the checkout root; pass its doc-releases folder")
            return top, rel
        root = os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()

        def kids(base):
            try:
                return [os.path.join(base, d) for d in sorted(os.listdir(base))]
            except OSError:
                return []

        cands = [root] + kids(root) + kids(os.path.dirname(root))
        r = git(root, "rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir", check=False)
        dirs = r.stdout.decode().splitlines() if r.returncode == 0 else []
        if len(dirs) == 2 and dirs[0] != dirs[1] and os.path.basename(dirs[1]) == ".git":
            main = os.path.dirname(dirs[1])
            cands += [main] + kids(main) + kids(os.path.dirname(main))
        fallback = None
        for repo in cands:
            res = git(repo, "show", "origin/main:.web-tools.json", check=False)
            try:
                if res.returncode == 0:
                    cfg = json.loads(res.stdout)
                else:
                    with open(os.path.join(repo, ".web-tools.json"), encoding="utf-8") as fh:
                        cfg = json.load(fh)
            except (OSError, ValueError):
                continue
            if not isinstance(cfg, dict):
                continue
            declared = cfg.get("doc-releases")
            if isinstance(declared, str) and declared.strip("/"):
                return repo, declared.strip("/")
            if fallback is None and isinstance(cfg.get("user-calls"), str) and cfg["user-calls"].strip("/"):
                fallback = (repo, "doc-releases")
        if fallback:
            return fallback
        sys.exit('doc-release: no checkout declares a store (.web-tools.json "doc-releases" or "user-calls"); pass --store')

    def read(self, name):
        r = git(self.repo, "show", f"origin/main:{self.path}/{name}", check=False)
        return r.stdout.decode("utf-8") if r.returncode == 0 else None

    def record(self, rid):
        for folder in (UC.INQUIRIES, UC.INQUIRIES_OLD):
            r = git(self.repo, "show", f"origin/main:{folder}/{rid}.md", check=False)
            if r.returncode == 0:
                return r.stdout.decode("utf-8")
        return None

    def release(self, rid):
        text = self.read(f"{rid}.json")
        if text is None:
            sys.exit(f"doc-release: no release {rid} on main")
        return json.loads(text)

    def decisions(self, rid):
        text = self.read(f"{rid}.decisions.jsonl") or ""
        return [json.loads(l) for l in text.splitlines() if l.strip()]

    def notes(self):
        r = git(self.repo, "show", "origin/main:.web-tools.json", check=False)
        try:
            folder = json.loads(r.stdout).get("notes") if r.returncode == 0 else None
        except ValueError:
            folder = None
        folder = folder.strip("/") if isinstance(folder, str) and folder.strip("/") else "notes"
        r = git(self.repo, "show", f"origin/main:{folder}/notes.jsonl", check=False)
        out = []
        for line in (r.stdout.decode("utf-8") if r.returncode == 0 else "").splitlines():
            try:
                out.append(json.loads(line))
            except ValueError:
                pass
        return out

    def releases(self, prefix=""):
        r = git(self.repo, "archive", "--format=tar", "origin/main", f"{self.path}/", check=False)
        if r.returncode:
            return {}
        out = {}
        with tarfile.open(fileobj=io.BytesIO(r.stdout)) as tf:
            for m in tf.getmembers():
                name = m.name[len(self.path) + 1:]
                if m.isfile() and "/" not in name and name.startswith(prefix) and name.endswith(".json"):
                    out[name[:-5]] = tf.extractfile(m).read().decode("utf-8")
        return out

    def write(self, name, text, msg, attempts=5):
        return self.write_many({name: text}, msg, attempts)[0]

    def write_many(self, files, msg, attempts=5):
        paths = [f"{self.path}/{name}" for name in files]
        blobs = [
            git(self.repo, "hash-object", "-w", "--stdin", data=text.encode("utf-8")).stdout.decode().strip()
            for text in files.values()
        ]
        for _ in range(attempts):
            tip = git(self.repo, "rev-parse", "origin/main").stdout.decode().strip()
            with tempfile.TemporaryDirectory() as tmp:
                env = {"GIT_INDEX_FILE": os.path.join(tmp, "index")}
                git(self.repo, "read-tree", tip, env=env)
                for path, blob in zip(paths, blobs):
                    git(self.repo, "update-index", "--add", "--cacheinfo", f"100644,{blob},{path}", env=env)
                tree = git(self.repo, "write-tree", env=env).stdout.decode().strip()
            commit = git(self.repo, "commit-tree", tree, "-p", tip, "-m", msg).stdout.decode().strip()
            if git(self.repo, "push", "-q", "origin", f"{commit}:refs/heads/main", check=False).returncode == 0:
                git(self.repo, "fetch", "-q", "origin", "main", check=False)
                return paths
            time.sleep(1)
            git(self.repo, "fetch", "-q", "origin", "main")
        sys.exit("doc-release: push to main kept losing the race; nothing was written")


def quote_safe(text):
    """Words for a trailer's quotation: one line, no double quotes."""
    return " ".join(str(text or "").replace('"', "'").split())


def grant_problem(g, rid, by, decision, at):
    """Why grant `g` does not cover `by` deciding `decision` on `rid` at `at`,
    or None when it does."""
    if not isinstance(g, dict) or g.get("schema") != GRANT_SCHEMA:
        return "no such grant"
    if rid not in (g.get("releases") or []):
        return f"grant {g.get('id')} does not list {rid}"
    if by != g.get("to"):
        return f"grant {g.get('id')} is to {g.get('to')}, not {by}"
    if decision not in (g.get("allow") or []):
        return f"grant {g.get('id')} allows {', '.join(g.get('allow') or [])}, not {decision}"
    if g.get("revoked"):
        return f"grant {g.get('id')} was revoked"
    if str(at) > str(g.get("expires") or ""):
        return f"grant {g.get('id')} expired at {g.get('expires')}"
    return None


def authorization(store, rid):
    """The decision `apply` acts on: the latest row the owner wrote in the Docs
    view, or the latest row a delegate wrote under a grant that covers it.
    Returns (row, grant_or_None); exits when neither exists."""
    for row in reversed(store.decisions(rid)):
        if not isinstance(row, dict):
            continue
        if row.get("grant"):
            g = json.loads(store.read(f"{GRANT_DIR}/{row['grant']}.json") or "null")
            bad = grant_problem(g, rid, row.get("by"), row.get("decision"), row.get("at"))
            if bad:
                sys.exit(f"doc-release: the latest grant decision on {rid} does not hold: {bad}")
            return row, g
        if not row.get("by") and "decision" not in row and row.get("answer"):
            return row, None
    sys.exit(
        f"doc-release: {rid} has no decision to apply. The owner decides it in the Docs view "
        f"({APP_DOCS}{rid}), or a delegate decides it under a grant (doc-release.py decide). "
        "--all-edits --owner-words TEXT applies every edit on the owner's quoted words."
    )


def spans_in_text(text, needle):
    """Exact substring spans, else whitespace-normalized spans (matching CallAnswer.spans)."""
    if not needle.strip():
        return []
    out = []
    start = text.find(needle)
    while start >= 0:
        out.append((start, start + len(needle)))
        start = text.find(needle, start + 1)
    if out:
        return out
    rx = re.compile(r"\s+".join(re.escape(tok) for tok in needle.strip().split()))
    return [(m.start(), m.end()) for m in rx.finditer(text)]


def apply_edits_to_text(base_text, edits, decisions=None, keep_indices=None):
    """Apply selected `{from, to}` edits onto `base_text`.
    Returns `(new_text, applied_count, skipped_applied_count, error_or_None)`."""
    n = len(edits)
    wanted = set(keep_indices) if keep_indices is not None else set(range(n))
    dec_by_idx = {}
    for d in decisions or []:
        if isinstance(d, dict) and isinstance(d.get("edit"), int):
            dec_by_idx[d["edit"] - 1] = d

    replacements = []
    already_applied = 0
    for i, e in enumerate(edits):
        if i not in wanted:
            continue
        dec = dec_by_idx.get(i, {})
        verdict = dec.get("decision")
        if verdict == "discarded":
            continue
        to_text = dec.get("to") if verdict == "amended" and isinstance(dec.get("to"), str) else e["to"]
        hits = spans_in_text(base_text, e["from"])
        if len(hits) > 1:
            return base_text, 0, already_applied, f"edit {i + 1} matches {len(hits)} places in file"
        if not hits:
            if to_text and spans_in_text(base_text, to_text):
                already_applied += 1
                continue
            return base_text, 0, already_applied, f"edit {i + 1} could not be placed (old text missing)"
        replacements.append((i, hits[0][0], hits[0][1], to_text))

    replacements.sort(key=lambda x: x[1], reverse=True)
    floor = float("inf")
    out = base_text
    applied = 0
    for i, a, b, to_text in replacements:
        if b > floor:
            return base_text, 0, already_applied, f"edit {i + 1} overlaps another selected edit"
        out = out[:a] + to_text + out[b:]
        floor = a
        applied += 1
    return out, applied, already_applied, None


def cmd_draft(argv):
    argv, session = UC.flag(argv, "--session")
    argv, slug = UC.flag(argv, "--slug")
    argv, summary = UC.flag(argv, "--summary")
    argv, why = UC.flag(argv, "--why")
    argv, base = UC.flag(argv, "--base")
    argv, branch = UC.flag(argv, "--branch")
    argv, pr = UC.flag(argv, "--pr")
    argv, out_file = UC.flag(argv, "-o")
    force_new = "--new" in argv
    argv = [a for a in argv if a != "--new"]
    if len(argv) < 3:
        sys.exit("doc-release: draft PATH [--session S] [--slug SLUG] [--summary TEXT] [--base REF] [-o FILE]")
    file_path = Path(argv[2])
    if not file_path.is_file():
        sys.exit(f"doc-release: file not found: {file_path}")
    top, slug_repo, rel = repo_info(file_path)
    if not slug_repo:
        sys.exit(f"doc-release: could not determine owner/repo for {top}")
    base_ref = base or "main"
    session = session or os.environ.get("CLAUDE_CODE_SESSION_ID", "")[:8] or "00000000"
    doc_slug = slug or re.sub(r"[^a-z0-9-]+", "-", file_path.stem.lower()).strip("-") or "doc"
    new_text = file_path.read_text(encoding="utf-8").replace("\r\n", "\n")
    old_text, status = text_at_base(file_path, base_ref)
    is_new = force_new or status == "new"
    if not is_new and old_text is None:
        sys.exit(f"doc-release: could not read {rel} at {base_ref}: {status}")
    fref = f"{slug_repo}@{branch}:{rel}" if branch else f"{slug_repo}:{rel}"
    obj = {
        "schema": SCHEMA,
        "session": session,
        "slug": doc_slug,
        "summary": summary or (f"Add {rel}" if is_new else f"Update {rel}"),
        "file": fref,
        "base": base_ref,
    }
    if why:
        obj["why"] = why
    if pr:
        obj["pr"] = pr
    if is_new:
        obj["new"] = True
        obj["content"] = new_text
    else:
        sha = blob_sha_at(top, base_ref, rel)
        if sha:
            obj["base_blob_sha"] = sha
        try:
            found = UC.list_edits(old_text, new_text) if rel.endswith(".json") else UC.edits(old_text, new_text)
        except ValueError as e:
            sys.exit(f"doc-release: {e}")
        if not found:
            sys.exit(f"doc-release: no change between {rel} and {base_ref}")
        obj["edits"] = found
    text_out = json.dumps(obj, indent=2, ensure_ascii=False) + "\n"
    if out_file:
        Path(out_file).write_text(text_out, encoding="utf-8")
        print(f"wrote {out_file}")
    else:
        sys.stdout.write(text_out)


def cmd_review(argv):
    argv, base_ref = UC.flag(argv, "--base")
    out_path, want_spans = None, "--spans" in argv
    if want_spans:
        k = argv.index("--spans")
        out_path = argv[k + 1] if len(argv) > k + 1 else None
        argv = argv[:k]
    if len(argv) < 4:
        sys.exit("doc-release: review DRAFT FILE --spans [OUT] | FILE [REPORT] | --answers ... | --kept ... | --note ...")
    draft_path = Path(argv[2])
    draft = json.loads(draft_path.read_text(encoding="utf-8")) if draft_path.exists() else {}
    runs = (draft.get("review") or {}).get("runs") or []
    warn = lambda lines: [print("warning: " + x, file=sys.stderr) for x in lines]

    if argv[3] == "--kept":
        if len(argv) < 6 or not argv[5].strip():
            sys.exit("doc-release: --kept takes the trip and why it is kept")
        try:
            UC.keep_trip(draft, argv[4], argv[5].strip())
        except ValueError as e:
            sys.exit(f"doc-release: {e}")
        shown = [(n, r) for n, r in enumerate(runs, 1)]
    elif argv[3] == "--answers":
        if len(argv) < 6:
            sys.exit("doc-release: --answers takes the change and trips")
        try:
            n = UC.answer_change(draft, argv[4], argv[5])
        except ValueError as e:
            sys.exit(f"doc-release: {e}")
        shown = [(n, runs[n - 1])]
    elif argv[3] == "--note":
        if not runs or len(argv) < 5 or not argv[4].strip():
            sys.exit("doc-release: --note takes one line on the latest run")
        runs[-1]["note"] = argv[4].strip()
        shown = [(len(runs), runs[-1])]
    elif UC.is_list(draft) or argv[3].endswith(".json"):
        raw = Path(argv[3]).read_text(encoding="utf-8").replace("\r\n", "\n")
        ref = base_ref or draft.get("base") or "main"
        old, why = text_at_base(argv[3], ref)
        if old is None:
            sys.exit(f"doc-release: could not read {argv[3]} at {ref}: {why}")
        top, _, rel = repo_info(argv[3])
        sha = blob_sha_at(top, ref, rel)
        if sha:
            draft["base_blob_sha"] = sha
        dropped = UC.refresh_entries(draft, UC.list_edits(old, raw))
        warn(f"edit {k} matched no edit now and was dropped" for k in dropped)
        ids = UC.entry_ids(draft)
        text, held = UC.list_reading(raw, ids)
        missing = [k for k, h in enumerate(held, 1) if not h]
        spans = [{"item": i} for i in ids]
        if want_spans:
            if not ids or missing:
                sys.exit("doc-release: draft has missing list entries")
            draft_path.write_text(json.dumps(draft, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            block = UC.list_spans_text(argv[3], ids, text)
            if out_path:
                Path(out_path).write_text(block + "\n", encoding="utf-8")
            else:
                print(block)
            return
        report = Path(argv[4]).read_text(encoding="utf-8") if len(argv) > 4 else sys.stdin.read()
        UC.add_run(draft, text, report, spans=None if missing or not ids else spans)
        runs = draft["review"]["runs"]
        shown = [(n, r) for n, r in enumerate(runs, 1)][-2:]
    else:
        text = Path(argv[3]).read_text(encoding="utf-8").replace("\r\n", "\n")
        ref = base_ref or draft.get("base") or "main"
        top, _, rel = repo_info(argv[3])
        old = None
        if draft.get("new"):
            draft["content"] = text
        else:
            old, why = text_at_base(argv[3], ref)
            if old is None:
                sys.exit(f"doc-release: could not read {argv[3]} at {ref}: {why}")
            sha = blob_sha_at(top, ref, rel)
            if sha:
                draft["base_blob_sha"] = sha
            try:
                dropped = UC.refresh_edits(draft, UC.edits(old, text))
            except ValueError as e:
                sys.exit(f"doc-release: {e}")
            warn(f"edit {k} matched no edit now and was dropped" for k in dropped)
        spans = UC.spans_of(draft, text, old if not draft.get("new") else None)
        missing = [k for k, s in enumerate(spans, 1) if s is None]
        if want_spans:
            if not spans or missing:
                sys.exit("doc-release: draft has unplaced edits")
            draft_path.write_text(json.dumps(draft, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            if not runs:
                warn(UC.wrap_warnings(draft, text, spans))
            block = UC.spans_text(argv[3], spans)
            if out_path:
                Path(out_path).write_text(block + "\n", encoding="utf-8")
            else:
                print(block)
            return
        report = Path(argv[4]).read_text(encoding="utf-8") if len(argv) > 4 else sys.stdin.read()
        if not runs:
            warn(UC.wrap_warnings(draft, text, spans))
        UC.add_run(draft, text, report, spans=None if missing or not spans else spans)
        runs = draft["review"]["runs"]
        warn(UC.tag_warnings(runs[-1], len(runs), text))
        shown = [(n, r) for n, r in enumerate(runs, 1)][-2:]

    draft_path.write_text(json.dumps(draft, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for n, r in shown:
        print("\n".join(UC.run_lines(r, n)))
        nxt = runs[n] if n < len(runs) else None
        if r.get("changes") or r.get("reflow"):
            print("\n".join(UC.change_lines(r, n, nxt)))


def cmd_hold(argv, store_dir):
    argv, replaces = UC.flag(argv, "--replaces")
    replaces = [x.strip() for x in (replaces or "").split(",") if x.strip()]
    if len(argv) > 2:
        r = json.loads(Path(argv[2]).read_text(encoding="utf-8"))
    else:
        r = json.load(sys.stdin)
    if not (r.get("review") or {}).get("runs"):
        sys.exit("doc-release: run peeves-critic and record review DRAFT FILE REPORT before holding")
    unread = UC.unread_edits(r)
    if unread:
        sys.exit(f"doc-release: critic last run did not read edit(s) {', '.join(map(str, unread))}")
    UC.file_edits(r)
    errs = check(r)
    if not errs and UC.is_list(r):
        repo, ref, path, _ = UC.list_target(r)
        items = UC.list_at(repo, r.get("base") or ref or "main", path)
        errs = [items] if isinstance(items, str) else UC.entry_base_errors(r, items)
    if errs:
        sys.exit("doc-release: " + "; ".join(errs))

    rid = f"{r['session']}-{r['slug']}"
    store = ReleaseStore(store_dir)
    if r.get("inquiry_record"):
        m = re.fullmatch(UC.INQUIRY_RECORD, str(r["inquiry_record"]))
        rec = store.record(m.group(1)) if m else None
        rerrs = UC.record_errors(r["inquiry_record"], lambda _: rec)
        if rerrs:
            sys.exit("doc-release: " + "; ".join(rerrs))

    existing = store.releases()
    closing = {}
    for old_id in replaces:
        old_obj = json.loads(existing[old_id]) if old_id in existing else None
        if old_id == rid or not old_obj or old_obj.get("status") != "held":
            sys.exit(f"doc-release: --replaces {old_id}: no held release with that id")
        old_obj.update(status="closed", updated=UC.stamp(),
                       closed={"at": UC.stamp(), "decision": "Replaced", "note": f"replaced by {rid}"})
        closing[f"{old_id}.json"] = json.dumps(old_obj, indent=2, ensure_ascii=False) + "\n"

    held = [i for i in same_target(r, existing, rid) if i not in replaces]
    if held:
        t = target_key(r)
        sys.exit(f"doc-release: {', '.join(held)} already holds {t[0]}:{t[2]}; pass --replaces {','.join(held)}")

    prev = json.loads(store.read(f"{rid}.json") or "{}")
    r = {
        "schema": SCHEMA,
        "id": rid,
        "status": "held",
        "created": prev.get("created") or UC.stamp(),
        "updated": UC.stamp(),
        **{k: v for k, v in r.items() if k not in ("schema", "id", "status", "created", "updated")},
    }
    msg = f"doc release {rid}: " + ("updated" if prev else "held")
    if closing:
        msg += ", replacing " + ", ".join(n[:-5] for n in closing)
    written = store.write_many({f"{rid}.json": json.dumps(r, indent=2, ensure_ascii=False) + "\n", **closing}, msg)[0]
    print(written)
    print(f"Docs view: {APP_DOCS}{rid}")
    t = target_key(r)
    if t and not t[1]:
        print(f"If you are on a feature branch without Doc-branch-approved, revert your working copy now: git checkout -- {t[2]}")


def cmd_list(argv, store_dir):
    argv, repo_f = UC.flag(argv, "--repo")
    argv, path_f = UC.flag(argv, "--path")
    argv, sess_f = UC.flag(argv, "--session")
    show_all = "--all" in argv
    as_json = "--json" in argv
    prefix = f"{sess_f}-" if sess_f else ""
    store = ReleaseStore(store_dir)
    rows = []
    for rid, raw in store.releases(prefix).items():
        try:
            r = json.loads(raw)
        except ValueError:
            continue
        if not show_all and r.get("status") != "held":
            continue
        t = target_key(r)
        if repo_f and (not t or t[0] != repo_f):
            continue
        if path_f and (not t or t[2] != path_f):
            continue
        rows.append(r)
    rows.sort(key=lambda x: x.get("created", ""), reverse=True)
    if as_json:
        print(json.dumps(rows, indent=2, ensure_ascii=False))
        return
    for r in rows:
        print(f"{r.get('id')}: [{r.get('status')}] {r.get('file')} — {r.get('summary') or r.get('brief') or ''}")


def cmd_decisions(argv, store_dir):
    if len(argv) < 3:
        sys.exit("doc-release: decisions ID")
    rid = argv[2]
    store = ReleaseStore(store_dir)
    rows = store.decisions(rid)
    rel = json.loads(store.read(f"{rid}.json") or "null")
    for row in rows:
        print("\n".join(UC.answer_lines(row, rel)))
    if not rows:
        print(f"doc-release: no decisions for {rid}")
    noted = UC.note_lines(store.notes(), rid, store.path)
    if noted:
        print("\n".join(noted))


def cmd_apply(argv, store_dir):
    argv, repo_dir = UC.flag(argv, "--repo-dir")
    argv, matter_id = UC.flag(argv, "--matter")
    argv, owner_words = UC.flag(argv, "--owner-words")
    all_edits = "--all-edits" in argv
    argv = [a for a in argv if a != "--all-edits"]
    if len(argv) < 3:
        sys.exit("doc-release: apply ID [--repo-dir DIR] [--matter M] [--all-edits --owner-words TEXT]")
    if all_edits and not (owner_words or "").strip():
        sys.exit("doc-release: --all-edits needs --owner-words, the owner's words approving every edit")
    rid = argv[2]
    store = ReleaseStore(store_dir)
    r = store.release(rid)
    t = target_key(r)
    if not t:
        sys.exit(f"doc-release: release {rid} has invalid file {r.get('file')!r}")
    decs = None
    if all_edits:
        words = quote_safe(owner_words)
    else:
        row, grant = authorization(store, rid)
        if grant:
            if row.get("decision") != "released":
                sys.exit(f"doc-release: {rid} was {row.get('decision')} under grant {grant['id']}; "
                         f"close it with: doc-release.py close {rid} {row.get('decision')}")
            words = (f"'{quote_safe(grant.get('words'))}' ({quote_safe(grant.get('said'))}); "
                     f"grant {grant['id']}, released by {row.get('by')} {row.get('at')}")
        else:
            decs = row.get("decisions") or []
            words = f"approved in the Docs view {row.get('at')}" + (f": {quote_safe(row['note'])}" if row.get("note") else "")
    trailer = f'Commit trailer: Doc-change-approved: "{words}" -> {t[2]}'
    root = Path(repo_dir or os.getcwd()).resolve()
    dest = root / t[2]
    if r.get("new"):
        content = r.get("content")
        if not isinstance(content, str):
            sys.exit(f"doc-release: release {rid} is new: true without content")
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(content, encoding="utf-8", newline="\n")
        print(f"Applied new document {t[2]} from {rid}.")
        print(trailer)
        return
    if not dest.is_file():
        sys.exit(f"doc-release: target file does not exist: {dest}")
    keep_idx = None
    if matter_id:
        res = UC.closure(r, matter_id, lambda oid: json.loads(store.read(f"{oid}.json") or "null"))
        keep_idx = [i - 1 for i in res["own"]]
    cur = dest.read_text(encoding="utf-8")
    if UC.is_list(r):
        doc = json.loads(cur)
        sets = []
        dec_map = {d.get("edit"): d for d in (decs or []) if isinstance(d, dict)}
        for i, e in enumerate(r.get("edits") or [], 1):
            if keep_idx is not None and (i - 1) not in keep_idx:
                continue
            d = dec_map.get(i, {})
            if d.get("decision") == "discarded":
                continue
            item = e.get("item") or (r["file"].split("#", 1)[1] if "#" in r["file"] else "")
            sets.append((item, e.get("to")))
        for item_id, vals in sets:
            hit = next((x for x in doc.get("items") or [] if isinstance(x, dict) and x.get("id") == item_id), None)
            if not hit:
                sys.exit(f"doc-release: list entry {item_id} not found")
            for k in ("text", "note"):
                if vals.get(k) is None:
                    hit.pop(k, None)
                else:
                    hit[k] = vals[k]
        dest.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
        print(f"Applied {len(sets)} list entry edit(s) to {t[2]} from {rid}.")
        print(trailer)
        return
    nxt, applied, skipped, err = apply_edits_to_text(cur, r.get("edits") or [], decs, keep_idx)
    if err:
        sys.exit(f"doc-release: could not apply {rid} cleanly: {err}")
    dest.write_text(nxt, encoding="utf-8", newline="\n")
    print(f"Applied {applied} edit(s) ({skipped} already present) to {t[2]} from {rid}.")
    print(trailer)


def cmd_close(argv, store_dir):
    argv, by = UC.flag(argv, "--by")
    if len(argv) < 4:
        sys.exit("doc-release: close ID DECISION [NOTE] [--by AGENT]")
    rid, decision = argv[2], argv[3]
    note = argv[4] if len(argv) > 4 else ""
    store = ReleaseStore(store_dir)
    r = store.release(rid)
    now = UC.stamp()
    status = "released" if decision.strip().lower() in RELEASED_DECISIONS else "closed"
    r.update(status=status, updated=now, closed={"at": now, "decision": decision, "note": note})
    existing = store.read(f"{rid}.decisions.jsonl") or ""
    entry = {"answer": decision, "decision": decision, "note": note, "at": now, "file": r.get("file", ""),
             **({"by": by} if by else {})}
    next_log = existing + ("" if not existing or existing.endswith("\n") else "\n") + json.dumps(entry, ensure_ascii=False) + "\n"
    written = store.write_many(
        {f"{rid}.json": json.dumps(r, indent=2, ensure_ascii=False) + "\n", f"{rid}.decisions.jsonl": next_log},
        f"doc release {rid}: {status}, {decision}",
    )
    print(written[0])


def cmd_closure(argv, store_dir):
    as_json = "--json" in argv
    argv = [a for a in argv if a != "--json"]
    if len(argv) < 4:
        sys.exit("doc-release: closure ID_OR_DRAFT MATTER")
    store = None

    def other(oid):
        nonlocal store
        try:
            store = store or ReleaseStore(store_dir)
            return json.loads(store.read(f"{oid}.json") or "null")
        except (SystemExit, Exception):
            return None

    p = Path(argv[2])
    c = json.loads(p.read_text(encoding="utf-8")) if p.suffix == ".json" and p.exists() else other(argv[2])
    if c is None:
        sys.exit(f"doc-release: no release {argv[2]} in store or file")
    try:
        res = UC.closure(c, argv[3], other)
    except ValueError as e:
        sys.exit(f"doc-release: {e}")
    print(json.dumps(res, indent=2, ensure_ascii=False) if as_json else "\n".join(UC.closure_lines(res)))


def cmd_patch(argv, store_dir):
    if len(argv) < 3:
        sys.exit("doc-release: patch ID")
    rows = ReleaseStore(store_dir).decisions(argv[2])
    last = rows[-1] if rows else {}
    if not last.get("patch"):
        sys.exit(f"doc-release: latest decision for {argv[2]} carries no patch")
    sys.stdout.write(last["patch"] if last["patch"].endswith("\n") else last["patch"] + "\n")


def cmd_grant(argv, store_dir):
    """Record the owner's grant letting one delegate release or discard a
    listed set of held releases, until it expires."""
    if len(argv) >= 4 and argv[2] == "show":
        g = ReleaseStore(store_dir).read(f"{GRANT_DIR}/{argv[3]}.json")
        if g is None:
            sys.exit(f"doc-release: no grant {argv[3]} on main")
        sys.stdout.write(g)
        return
    if len(argv) >= 4 and argv[2] == "revoke":
        argv, by = UC.flag(argv, "--by")
        if not by:
            sys.exit("doc-release: grant revoke <grant-id> --by AGENT")
        store = ReleaseStore(store_dir)
        g = json.loads(store.read(f"{GRANT_DIR}/{argv[3]}.json") or "null")
        if not isinstance(g, dict):
            sys.exit(f"doc-release: no grant {argv[3]} on main")
        import datetime
        g["revoked"] = {"by": by, "at": datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()}
        print(store.write(f"{GRANT_DIR}/{g['id']}.json", json.dumps(g, indent=2, ensure_ascii=False) + "\n",
                          f"doc release grant {g['id']}: revoked by {by}"))
        print(f"Grant {g['id']} revoked; apply refuses decisions made under it.")
        return
    argv, to = UC.flag(argv, "--to")
    argv, ids = UC.flag(argv, "--ids")
    argv, words = UC.flag(argv, "--words")
    argv, said = UC.flag(argv, "--said")
    argv, allow = UC.flag(argv, "--allow")
    argv, hours = UC.flag(argv, "--hours")
    if not (to and ids and (words or "").strip() and (said or "").strip()):
        sys.exit("doc-release: grant --to AGENT --ids ID[,ID] --words TEXT --said WHERE_WHEN "
                 "[--allow released,discarded] [--hours N]")
    acts = [a.strip() for a in (allow or "released,discarded").split(",") if a.strip()]
    if not acts or set(acts) - GRANT_ACTIONS:
        sys.exit(f"doc-release: --allow takes {', '.join(sorted(GRANT_ACTIONS))}")
    try:
        span = float(hours) if hours else GRANT_HOURS
    except ValueError:
        sys.exit("doc-release: --hours takes a number")
    store = ReleaseStore(store_dir)
    rids = list(dict.fromkeys(i.strip() for i in ids.split(",") if i.strip()))
    for rid in rids:
        if store.release(rid).get("status") != "held":
            sys.exit(f"doc-release: {rid} is not held; a grant lists held releases only")
    import datetime
    import secrets
    now = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)
    gid = f"g-{now:%y%m%d}-{secrets.token_hex(3)}"
    g = {
        "schema": GRANT_SCHEMA, "id": gid, "to": to, "releases": rids, "allow": acts,
        "words": words.strip(), "said": said.strip(),
        "granted": now.isoformat(), "expires": (now + datetime.timedelta(hours=span)).isoformat(),
    }
    print(store.write(f"{GRANT_DIR}/{gid}.json", json.dumps(g, indent=2, ensure_ascii=False) + "\n",
                      f"doc release grant {gid}: {len(rids)} release(s) to {to}"))
    print(f"Grant {gid}: {to} may {' or '.join(acts)} {len(rids)} release(s) until {g['expires']}.")


def cmd_decide(argv, store_dir):
    """A delegate's decision on one release under a grant, written to the
    release's decisions log for `apply` to act on."""
    argv, gid = UC.flag(argv, "--grant")
    argv, by = UC.flag(argv, "--by")
    argv, note = UC.flag(argv, "--note")
    if len(argv) < 4 or not gid or not by:
        sys.exit("doc-release: decide ID released|discarded --grant G --by AGENT [--note TEXT]")
    rid, decision = argv[2], argv[3]
    store = ReleaseStore(store_dir)
    r = store.release(rid)
    if r.get("status") != "held":
        sys.exit(f"doc-release: {rid} is {r.get('status')}, not held")
    now = UC.stamp()
    g = json.loads(store.read(f"{GRANT_DIR}/{gid}.json") or "null")
    bad = grant_problem(g, rid, by, decision, now)
    if bad:
        sys.exit(f"doc-release: {bad}")
    if decision == "discarded" and not (note or "").strip():
        sys.exit("doc-release: a discard under a grant needs --note, the reason")
    existing = store.read(f"{rid}.decisions.jsonl") or ""
    entry = {"answer": f"{decision} under grant {gid}", "decision": decision, "by": by, "grant": gid,
             "note": (note or "").strip(), "at": now, "file": r.get("file", "")}
    log = existing + ("" if not existing or existing.endswith("\n") else "\n") + json.dumps(entry, ensure_ascii=False) + "\n"
    print(store.write(f"{rid}.decisions.jsonl", log, f"doc release {rid}: {decision} by {by} under grant {gid}"))


def main(argv):
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", newline="\n")
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")
    argv, store_dir = UC.flag(argv, "--store")
    if len(argv) < 2 or argv[1] not in {"draft", "review", "hold", "list", "decisions", "apply", "close", "closure", "patch", "grant", "decide"}:
        sys.exit(__doc__)
    cmd = argv[1]
    if cmd == "draft":
        return cmd_draft(argv)
    if cmd == "review":
        return cmd_review(argv)
    if cmd == "hold":
        return cmd_hold(argv, store_dir)
    if cmd == "list":
        return cmd_list(argv, store_dir)
    if cmd == "decisions":
        return cmd_decisions(argv, store_dir)
    if cmd == "apply":
        return cmd_apply(argv, store_dir)
    if cmd == "close":
        return cmd_close(argv, store_dir)
    if cmd == "closure":
        return cmd_closure(argv, store_dir)
    if cmd == "patch":
        return cmd_patch(argv, store_dir)
    if cmd == "grant":
        return cmd_grant(argv, store_dir)
    if cmd == "decide":
        return cmd_decide(argv, store_dir)


if __name__ == "__main__":
    main(sys.argv)
