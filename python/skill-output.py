#!/usr/bin/env python3
"""skill-output.py: create, render, and validate private skill-output bundles
(skill-output/1) stored under web-tools-private/skill-outputs/<skill>/<date>-<slug>/.

Each bundle folder holds output.json (schema: "skill-output/1"), a primary
entry artifact (.html, .json, or .md), and optional sibling files. Naming the
manifest output.json leaves run.json free for page-design-loop.

Subcommands:
    init      Create a bundle directory and output.json manifest.
    diff      Render a standalone show-diff HTML artifact and output.json.
    validate  Verify one output.json, one bundle folder, or a skill-outputs/ tree.

Standard library only; compatible with Python 3.11+.
"""
import argparse
import datetime
import html
import json
import re
import sys
import zoneinfo
from pathlib import Path

SCHEMA = "skill-output/1"
ROOT = "skill-outputs"
MANIFEST = "output.json"
STATUSES = ("active", "specimen", "archived")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
REPO_ROOT = Path(__file__).resolve().parent.parent


def find_private_root(explicit_root=None):
    """Locate the web-tools-private checkout root."""
    if explicit_root:
        p = Path(explicit_root).expanduser().resolve()
        if not p.exists():
            raise SystemExit("private root does not exist: %s" % p)
        return p
    candidates = [
        REPO_ROOT.parent / "web-tools-private" / "main",
        REPO_ROOT.parent.parent / "web-tools-private" / "main",
        REPO_ROOT.parent / "web-tools-private",
        REPO_ROOT.parent.parent / "web-tools-private",
    ]
    for cand in candidates:
        resolved = cand.resolve()
        if (resolved / ".web-tools.json").is_file():
            return resolved
    raise SystemExit(
        "could not locate web-tools-private checkout; pass --root DIR"
    )


def parse_kv_inputs(items):
    """Parse repeatable --input addr=note arguments into manifest dicts."""
    out = []
    for raw in items or []:
        if "=" in raw:
            addr, note = raw.split("=", 1)
        else:
            addr, note = raw, ""
        addr = addr.strip()
        if not addr:
            continue
        out.append({"addr": addr, "note": note.strip()})
    return out


def parse_artifacts(items):
    """Parse repeatable --artifact path:role:label arguments into manifest dicts."""
    out = []
    for raw in items or []:
        parts = raw.split(":", 2)
        path = parts[0].strip().lstrip("/")
        if not path:
            continue
        role = parts[1].strip() if len(parts) > 1 else ""
        label = parts[2].strip() if len(parts) > 2 else path
        out.append({"path": path, "role": role, "label": label})
    return out


def write_lf(path, text):
    """Write UTF-8 text with LF line endings."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)


def auto_artifacts(bundle_dir, entry):
    """Build a default artifacts list from files already present in bundle_dir."""
    found = set()
    if bundle_dir.is_dir():
        for p in sorted(bundle_dir.rglob("*")):
            if p.is_file():
                rel = p.relative_to(bundle_dir).as_posix()
                found.add(rel)
    found.add(entry)
    found.add(MANIFEST)
    out = []
    for rel in sorted(found):
        if rel == entry:
            role, label = "primary", "Primary artifact"
        elif rel == MANIFEST:
            role, label = "manifest", "Bundle manifest"
        else:
            role, label = "artifact", rel
        out.append({"path": rel, "role": role, "label": label})
    return out


def check_date(value):
    """Validate YYYY-MM-DD date string."""
    if not is_date(value):
        raise SystemExit("invalid date (expected YYYY-MM-DD): %s" % value)
    return value


def is_date(value):
    """Whether value is a day the calendar has, written YYYY-MM-DD."""
    try:
        return bool(DATE_RE.match(value)) and bool(datetime.date.fromisoformat(value))
    except ValueError:
        return False


def today():
    """The owner's day. A cloud machine's clock is UTC, a day ahead by evening;
    a machine without time zone data gives its own."""
    try:
        return datetime.datetime.now(zoneinfo.ZoneInfo("America/Los_Angeles")).date().isoformat()
    except zoneinfo.ZoneInfoNotFoundError:
        return datetime.date.today().isoformat()


def check_unused(bundle_dir, replace):
    """Stop before writing over an earlier bundle with this date and slug."""
    if (bundle_dir / MANIFEST).exists() and not replace:
        raise SystemExit("%s holds a bundle already; choose another slug, or pass --replace to write over it" % bundle_dir)


def build_manifest(skill, slug, title, entry, date, session="", status="", inputs=None, artifacts=None):
    """Return a clean skill-output/1 manifest dictionary."""
    data = {
        "schema": SCHEMA,
        "skill": skill,
        "date": date,
        "slug": slug,
        "title": title,
    }
    if session:
        data["session"] = session
    data["entry"] = entry.replace("\\", "/").lstrip("/")
    if status:
        data["status"] = status
    data["inputs"] = inputs if inputs is not None else []
    data["artifacts"] = artifacts if artifacts is not None else []
    return data


def cmd_init(args):
    """Create a bundle folder and output.json manifest."""
    date = check_date(args.date or today())
    if args.status and args.status not in STATUSES:
        raise SystemExit("invalid status %r; expected one of %s" % (args.status, ", ".join(STATUSES)))
    root = find_private_root(args.root)
    entry = args.entry.replace("\\", "/").lstrip("/")
    bundle_dir = root / ROOT / args.skill / ("%s-%s" % (date, args.slug))
    check_unused(bundle_dir, args.replace)
    bundle_dir.mkdir(parents=True, exist_ok=True)
    artifacts = parse_artifacts(args.artifact) if args.artifact else auto_artifacts(bundle_dir, entry)
    manifest = build_manifest(
        skill=args.skill,
        slug=args.slug,
        title=args.title,
        entry=entry,
        date=date,
        session=args.session or "",
        status=args.status or "active",
        inputs=parse_kv_inputs(args.input),
        artifacts=artifacts,
    )
    write_lf(bundle_dir / MANIFEST, json.dumps(manifest, indent=2) + "\n")
    print(bundle_dir)
    return 0


def render_diff_html(template_text, old_text, new_text, label, sub="proposed change", title=None):
    """Inject HTML-escaped before/after texts into the show-diff template."""
    a_esc = html.escape(old_text, quote=False)
    b_esc = html.escape(new_text, quote=False)
    label_esc = html.escape(label, quote=False)
    sub_esc = html.escape(sub, quote=False)
    page_title = html.escape(title or ("%s: %s" % (label, sub)), quote=False)

    out = re.sub(
        r"<title>.*?</title>",
        lambda _m: "<title>%s</title>" % page_title,
        template_text,
        count=1,
        flags=re.S,
    )
    out, n_a = re.subn(
        r'<pre id="a" hidden>.*?</pre>',
        lambda _m: '<pre id="a" hidden>%s</pre>' % a_esc,
        out,
        count=1,
        flags=re.S,
    )
    out, n_b = re.subn(
        r'<pre id="b" hidden>.*?</pre>',
        lambda _m: '<pre id="b" hidden>%s</pre>' % b_esc,
        out,
        count=1,
        flags=re.S,
    )
    out, n_name = re.subn(
        r'<span class="name">.*?</span></span>',
        lambda _m: '<span class="name">%s<span class="sub">%s</span></span>' % (label_esc, sub_esc),
        out,
        count=1,
        flags=re.S,
    )
    if n_a != 1 or n_b != 1 or n_name != 1:
        raise SystemExit(
            "unexpected doc-diff template structure (a=%d, b=%d, name=%d)" % (n_a, n_b, n_name)
        )
    return out


def cmd_diff(args):
    """Render a show-diff HTML bundle and output.json manifest."""
    date = check_date(args.date or today())
    if args.status and args.status not in STATUSES:
        raise SystemExit("invalid status %r; expected one of %s" % (args.status, ", ".join(STATUSES)))
    tpl_path = Path(args.template) if args.template else (REPO_ROOT / "skills" / "show-diff" / "assets" / "doc-diff.html")
    if not tpl_path.is_file():
        raise SystemExit("template not found: %s" % tpl_path)
    old_path = Path(args.old_file)
    new_path = Path(args.new_file)
    if not old_path.is_file():
        raise SystemExit("old file not found: %s" % old_path)
    if not new_path.is_file():
        raise SystemExit("new file not found: %s" % new_path)

    template_text = tpl_path.read_text(encoding="utf-8")
    old_text = old_path.read_text(encoding="utf-8").rstrip("\n")
    new_text = new_path.read_text(encoding="utf-8").rstrip("\n")
    sub = args.sub or "proposed change"
    title = args.title or ("%s: %s" % (args.label, sub))
    rendered = render_diff_html(template_text, old_text, new_text, args.label, sub=sub, title=title)

    root = find_private_root(args.root)
    bundle_dir = root / ROOT / "show-diff" / ("%s-%s" % (date, args.slug))
    check_unused(bundle_dir, args.replace)
    write_lf(bundle_dir / "diff.html", rendered)
    artifacts = [
        {"path": "diff.html", "role": "primary", "label": "Self-contained HTML diff"},
        {"path": MANIFEST, "role": "manifest", "label": "Bundle manifest"},
    ]
    manifest = build_manifest(
        skill="show-diff",
        slug=args.slug,
        title=title,
        entry="diff.html",
        date=date,
        session=args.session or "",
        status=args.status or "active",
        inputs=parse_kv_inputs(args.input),
        artifacts=artifacts,
    )
    write_lf(bundle_dir / MANIFEST, json.dumps(manifest, indent=2) + "\n")
    print(bundle_dir)
    return 0


def find_manifests(target):
    """Collect output.json paths from a file, bundle directory, or skill-outputs/ root."""
    p = Path(target).resolve()
    if p.is_file():
        return [p]
    if not p.is_dir():
        raise SystemExit("path not found: %s" % p)
    direct = p / MANIFEST
    if direct.is_file():
        return [direct]
    return sorted(p.rglob(MANIFEST))


def validate_manifest_file(manifest_path):
    """Return a list of error strings for one output.json file."""
    errs = []
    label = manifest_path.as_posix()
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        return ["%s: invalid JSON (%s)" % (label, exc)]

    if not isinstance(data, dict):
        return ["%s: manifest must be a JSON object" % label]

    if data.get("schema") != SCHEMA:
        errs.append("%s: schema must be %r, got %r" % (label, SCHEMA, data.get("schema")))

    for field in ("skill", "date", "slug", "title", "entry"):
        val = data.get(field)
        if not isinstance(val, str) or not val.strip():
            errs.append("%s: missing or empty required field %r" % (label, field))

    date = data.get("date", "")
    slug = data.get("slug", "")
    skill = data.get("skill", "")
    if isinstance(date, str) and date and not is_date(date):
        errs.append("%s: date %r is not a YYYY-MM-DD day" % (label, date))

    bundle_dir = manifest_path.parent
    expected_folder = "%s-%s" % (date, slug)
    if date and slug and bundle_dir.name != expected_folder:
        errs.append("%s: folder name %r does not match %r" % (label, bundle_dir.name, expected_folder))
    if skill and bundle_dir.parent.name != skill:
        errs.append("%s: parent folder %r does not match skill %r" % (label, bundle_dir.parent.name, skill))

    status = data.get("status")
    if status is not None and status not in STATUSES:
        errs.append("%s: invalid status %r (expected one of %s)" % (label, status, ", ".join(STATUSES)))

    entry = data.get("entry")
    if isinstance(entry, str) and entry.strip():
        entry_path = (bundle_dir / entry).resolve()
        try:
            entry_path.relative_to(bundle_dir.resolve())
        except ValueError:
            errs.append("%s: entry %r escapes bundle directory" % (label, entry))
        else:
            if not entry_path.is_file():
                errs.append("%s: entry file missing: %s" % (label, entry))

    artifacts = data.get("artifacts")
    if artifacts is not None:
        if not isinstance(artifacts, list):
            errs.append("%s: artifacts must be a list" % label)
        else:
            for idx, item in enumerate(artifacts):
                if not isinstance(item, dict) or not isinstance(item.get("path"), str) or not item["path"].strip():
                    errs.append("%s: artifacts[%d] missing non-empty path" % (label, idx))
                    continue
                art_rel = item["path"].strip()
                art_path = (bundle_dir / art_rel).resolve()
                try:
                    art_path.relative_to(bundle_dir.resolve())
                except ValueError:
                    errs.append("%s: artifacts[%d] path %r escapes bundle directory" % (label, idx, art_rel))
                else:
                    if not art_path.is_file():
                        errs.append("%s: artifact file missing: %s" % (label, art_rel))

    inputs = data.get("inputs")
    if inputs is not None and not isinstance(inputs, list):
        errs.append("%s: inputs must be a list" % label)

    return errs


def cmd_validate(args):
    """Validate one or more skill-output/1 manifests."""
    manifests = find_manifests(args.path)
    if not manifests:
        print("ERROR: no %s files found under %s" % (MANIFEST, args.path), file=sys.stderr)
        return 1
    all_errs = []
    for mp in manifests:
        all_errs.extend(validate_manifest_file(mp))
    if all_errs:
        for line in all_errs:
            print("ERROR: %s" % line, file=sys.stderr)
        return 1
    print("OK: %d bundle(s) valid" % len(manifests))
    return 0


def build_parser():
    """Construct the CLI argument parser."""
    parser = argparse.ArgumentParser(description="Create, render, and validate private skill-output/1 bundles.")
    sub = parser.add_subparsers(dest="command", required=True)

    p_init = sub.add_parser("init", help="Create a bundle folder and output.json manifest.")
    p_init.add_argument("skill", help="Skill folder name under skill-outputs/.")
    p_init.add_argument("slug", help="Bundle slug matching <date>-<slug>.")
    p_init.add_argument("--title", required=True, help="Human-readable bundle title.")
    p_init.add_argument("--entry", required=True, help="Relative path to the primary artifact.")
    p_init.add_argument("--date", help="ISO date YYYY-MM-DD (defaults to today).")
    p_init.add_argument("--session", help="Session id that produced the bundle.")
    p_init.add_argument("--status", choices=STATUSES, default="active", help="Bundle status.")
    p_init.add_argument("--input", action="append", default=[], help="Source input as addr=note (repeatable).")
    p_init.add_argument("--artifact", action="append", default=[], help="Artifact as path:role:label (repeatable).")
    p_init.add_argument("--root", help="Explicit web-tools-private checkout root.")
    p_init.add_argument("--replace", action="store_true", help="Write over a bundle with the same date and slug.")
    p_init.set_defaults(func=cmd_init)

    p_diff = sub.add_parser("diff", help="Render a show-diff HTML bundle and output.json manifest.")
    p_diff.add_argument("old_file", help="Path to the original file.")
    p_diff.add_argument("new_file", help="Path to the proposed file.")
    p_diff.add_argument("--slug", required=True, help="Bundle slug matching <date>-<slug>.")
    p_diff.add_argument("--label", required=True, help="Document label shown in the diff bar.")
    p_diff.add_argument("--sub", help="Subtitle shown beside the document label.")
    p_diff.add_argument("--title", help="Bundle title (defaults to '<label>: <sub>').")
    p_diff.add_argument("--date", help="ISO date YYYY-MM-DD (defaults to today).")
    p_diff.add_argument("--session", help="Session id that produced the bundle.")
    p_diff.add_argument("--status", choices=STATUSES, default="active", help="Bundle status.")
    p_diff.add_argument("--input", action="append", default=[], help="Source input as addr=note (repeatable).")
    p_diff.add_argument("--root", help="Explicit web-tools-private checkout root.")
    p_diff.add_argument("--template", help="Override path to assets/doc-diff.html.")
    p_diff.add_argument("--replace", action="store_true", help="Write over a bundle with the same date and slug.")
    p_diff.set_defaults(func=cmd_diff)

    p_val = sub.add_parser("validate", help="Validate one output.json, bundle folder, or skill-outputs/ tree.")
    p_val.add_argument("path", help="Path to output.json, a bundle directory, or skill-outputs/.")
    p_val.set_defaults(func=cmd_validate)

    return parser


def main(argv=None):
    parser = build_parser()
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
