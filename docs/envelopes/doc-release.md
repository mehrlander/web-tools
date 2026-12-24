# Doc holds: the record format

A **doc hold** is a record of proposed edits to an existing document, or of the full text of a new document, kept on web-tools-private's `main` branch rather than on a `docs/` holding branch. Its schema is `doc-release/1`. [`doc-hold.py`](../../skills/documentation/doc-hold.py) writes, validates, applies, and closes holds. The Web Tools app's Docs view displays held documents and records owner decisions beside them.

## Storage

Each hold is a file `<session>-<slug>.json` on web-tools-private's `main`, where `<session>` is the eight-hex short session id and `<slug>` is a short lowercase name. New holds go to the folder that web-tools-private's `.web-tools.json` names under `doc-holds`, else under `doc-releases`. Readers look in both folders until the records in `doc-releases/` move to `doc-holds/` and `.web-tools.json` names `doc-holds`. After that move, readers drop `doc-releases/`. A record in `doc-holds/` wins over one with the same id in `doc-releases/`. Decisions append to `<session>-<slug>.decisions.jsonl` beside the record.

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
  "about": "Setup guide cleanup",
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

- **`file` and `base_blob_sha`:** `file` names `owner/repo:path` (or `owner/repo@branch:path` only when coupled to an open code pull request). For an existing file, `base_blob_sha` records the 40-hex git blob SHA of `path` on `base` (default `main`) at drafting time. Readers compare it with `main` to detect drift. For a hold on a list entry (`lists/<name>.json`), `file` may end in `#<id>`.
- **New documents:** Set `"new": true` with `"content"` holding the full text and omit `edits` and `base_blob_sha`.
- **`edits`, `needs`, `matters`, and `review`:** Follow the structure [`user-call.md`](user-call.md#needs-and-matters) gives these fields. An edit's `needs` names what the edit cannot land without. A matter groups edits the owner can approve ahead of the rest.
- **`about`:** Optional, one line of at most 200 characters naming what the hold is about. `--about` on `draft` or `hold` sets it. Each commit that writes the hold ends with an `About:` trailer that quotes it.
- **`status` and `closed`:** An active hold has `"status": "held"`. Closing records `"status": "released"` or `"closed"` with `"closed": {"decision", "note", "at"}`.
- **Several holds on one document:** One `owner/repo:path` can have several holds when their edits touch different text. When a new hold edits the same text as an earlier hold, copy the earlier hold's other edits into the new hold. Then run `doc-hold.py hold --replaces <id>` with the earlier hold's id. The command writes the new hold and closes the earlier hold.

## Decisions

Each owner action appends one JSON line to the hold's decisions log. A line has `answer` or `decision`, `decisions` per edit, `note`, `at`, `file`, and optional `patch` or `apply`. Its per-edit verdicts (`confirmed`, `amended`, `discarded`, `open`) are those of [`user-call.md`](user-call.md#answers). Sessions apply confirmed and amended edits onto `main` with [`doc-hold.py`](../../skills/documentation/doc-hold.py) `apply <id>` and commit with a `Doc-change-approved:` trailer.

When the owner approved a hold in chat, run `doc-hold.py apply <hold id> --owner-words "<owner's words>" --said "<session or chat>, <UTC time>"`. That command writes every edit in the hold and prints a `Doc-change-approved:` trailer that quotes the owner's words. Commit with that trailer.

## Grants

A grant (`doc-hold-grant/1`) records the owner's authorization for one assistant session, the delegate, to release or discard listed holds. Each grant is one file, `grants/<grant id>.json` in the folder new holds go to, written by `doc-hold.py grant`:

```json
{
  "schema": "doc-hold-grant/1",
  "id": "g-261213-a1b2c3",
  "to": "gemini:5f2e9c1a",
  "holds": ["537f7a2a-wt-tend-no-trackers"],
  "allow": ["released", "discarded"],
  "words": "Release the tend edit.",
  "said": "chat 5f2e9c1a, 2026-12-13T01:00Z",
  "granted": "2026-12-13T01:02:00+00:00",
  "expires": "2026-12-15T01:02:00+00:00"
}
```

- `to`: the delegate, as `<assistant>:<session>`.
- `holds`: the hold ids the grant covers; each was held when the grant was written.
- `allow`: `released`, `discarded`, or both.
- `words`: the owner's words, quoted.
- `said`: where and when the owner gave those words.
- `granted`, `expires`: UTC timestamps; `expires` is 48 hours after `granted` unless `--hours` sets another span.

`doc-hold.py decide` appends the delegate's decision to `<hold id>.decisions.jsonl` as a line with `answer`, `decision` (`released` or `discarded`), `by` (the delegate), `grant` (the grant id), `note`, `at`, and `file`.

`doc-hold.py apply <hold id>` reads the decisions log from the last line back. It acts on the first line of either of two kinds. A Docs view line has an `answer` and no `decision` field. Its `by` is the owner's GitHub login. A grant line has a `grant` field. For a grant line, `apply` stops unless all of these are true:

- the grant's `holds` lists the hold;
- the grant's `to` equals the line's `by`;
- the grant's `allow` includes the line's `decision`;
- the grant has no `revoked` field set;
- the line's `at` is no later than the grant's `expires`.
