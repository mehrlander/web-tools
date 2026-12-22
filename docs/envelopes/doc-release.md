# Document releases: the envelope contract

A **document release** (`doc-release/1`) holds proposed edits to an existing document or the full text of a new document directly on web-tools-private's `main` branch without creating a separate `docs/` holding branch. [`doc-release.py`](../../skills/documentation/doc-release.py) writes, validates, applies, and closes releases; the Web Tools app's Docs view displays held documents and records owner decisions beside them.

## Storage

Each release lives in web-tools-private's `doc-releases/` folder on `main` as `<session>-<slug>.json`, where `<session>` is the eight-hex short session id and `<slug>` is a short lowercase name. Decisions append to `<session>-<slug>.decisions.jsonl` beside it.

## Schema (`doc-release/1`)

```json
{
  "schema": "doc-release/1",
  "id": "a4e46375-tighten-guide",
  "status": "held",
  "created": "2026-12-12T17:00:00+00:00",
  "updated": "2026-12-12T17:00:00+00:00",
  "session": "a4e46375",
  "slug": "tighten-guide",
  "file": "owner/repo:docs/guide.md",
  "base": "main",
  "base_blob_sha": "0123456789abcdef0123456789abcdef01234567",
  "summary": "Trim duplicated setup steps in the guide.",
  "why": "Keep setup rules in one place.",
  "edits": [
    {
      "from": "Old paragraph.",
      "to": "New paragraph.",
      "why": "Removes repetition.",
      "notes": [{"kind": "clarify", "text": "Cuts duplicated steps."}]
    }
  ],
  "review": {"runs": []}
}
```

- **`file` and `base_blob_sha`:** `file` names `owner/repo:path` (or `owner/repo@branch:path` only when coupled to an open code pull request). For an existing file, `base_blob_sha` records the 40-hex git blob SHA of `path` on `base` (default `main`) when drafted so readers can detect drift on `main`. For a list entry release (`lists/<name>.json`), `file` may carry `#<id>`.
- **New documents:** Set `"new": true` with `"content"` holding the full text and omit `edits` and `base_blob_sha`.
- **`edits`, `needs`, `matters`, and `review`:** Follow the same structure as [`user-call.md`](user-call.md#needs-and-matters) for edit hunks (`{from, to}`, list entries, `why`, `notes`, `needs`), `matters`, and peeves-critic `review.runs`.
- **`status` and `closed`:** Active releases carry `"status": "held"`. One held release per `owner/repo:path` at a time unless `--replaces <id>` replaces an earlier release atomically. Closing records `"status": "released"` or `"closed"` with `"closed": {"decision", "note", "at"}`.

## Decisions

Owner actions append one JSON line to `<id>.decisions.jsonl` beside the release file (`answer` or `decision`, `decisions` per edit, `note`, `at`, `file`, and optional `patch` or `apply`), using the same per-edit verdicts (`confirmed`, `amended`, `discarded`, `open`) as [`user-call.md`](user-call.md#answers). Sessions apply confirmed and amended edits onto `main` with `doc-release.py apply <id>` and commit with `Doc-change-approved:`.
