---
class: specification
---

# Doc holds: the record format

A **doc hold** is a record of proposed edits to an existing document, or of the full text of a new document. Each doc hold is an entry in the `documents` list of a [proposition](proposition.md) on web-tools-private's `main` branch. [`doc-hold.py`](../../skills/documentation/doc-hold.py) writes, validates, applies, and closes holds. The Web Tools app's Props view displays held documents and records owner decisions beside them.

## Storage

Entry 2 of proposition 44 is the doc hold `44-2`. [`proposition.md`](proposition.md#storage) lists the files of a proposition.

Before 2026-12-24 each doc hold was a separate file. Those closed by then stay as files `<session>-<slug>.json` in `doc-holds/`. The decisions on each are in `<session>-<slug>.decisions.jsonl` beside it.

## Schema (`doc-release/1`)

An entry in a proposition omits the schema's `schema` and `id` fields. `doc-hold.py` adds both when it reads the entry.

```json
{
  "status": "held",
  "draft": 1,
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
- **`draft`:** The number of the wording the doc hold now has. It starts at 1 and rises by 1 each time a session replaces the wording.
- **New documents:** Set `"new": true` with `"content"` holding the full text and omit `edits` and `base_blob_sha`.
- **`edits`, `needs`, and `review`:** Follow the structure [`user-call.md`](user-call.md#needs-and-matters) gives these fields. An edit's `needs` names what the edit cannot land without.
- **`about`:** Optional, one line of at most 200 characters naming what the hold is about. `--about` on `draft` or `hold` sets it. Each commit that `doc-hold.py hold` makes ends with an `About:` trailer that quotes it.
- **`status` and `closed`:** An active hold has `"status": "held"`. Closing records `"status": "released"` or `"closed"` with `"closed": {"decision", "note", "at"}`.
- **Several holds on one document:** Doc holds of different propositions can edit one `owner/repo:path` when their edits change different lines, even in one list or paragraph block. Added lines count as a change to the line they follow. A proposition has at most one doc hold per document with `"status": "held"`. To change a doc hold's wording, draft the document again with all of its edits, and run `doc-hold.py hold --replaces <id>`. The doc hold keeps its id.
- **After a landing:** `doc-hold.py close <id> released` moves other held edits on the document onto its new text, except edits the owner amended. It moves an edit only when the lines the edit removes and adds stay the same. A move does not raise `draft`. `close` lists the edits it could not move; redraft those with `hold --replaces`. If `close` ran before the landing reached `main`, run `doc-hold.py refit <id>` afterwards.

## Decisions

Each owner action appends one JSON line to the proposition's decisions log. A line has `answer` or `decision`, `decisions` per edit, `note`, `at`, `file`, the `document` and `draft` it decides on, and optional `patch` or `apply`. The line's per-edit verdicts (`confirmed`, `amended`, `discarded`, `open`) are those of [`user-call.md`](user-call.md#answers). Sessions apply confirmed and amended edits onto `main` with [`doc-hold.py`](../../skills/documentation/doc-hold.py) `apply <id>` and commit with a `Doc-change-approved:` trailer. When [`docs/doc-versions.csv`](../doc-versions.csv) lists the document, `apply` adds the document's next version there. Commit that file with the document.

A decision line counts only while the doc hold's `draft` is the one the line names.

When the owner approved a hold in chat, run `doc-hold.py apply <hold id> --owner-words "<owner's words>" --said "<session or chat>, <UTC time>"`. That command writes every edit in the hold and prints a `Doc-change-approved:` trailer that quotes the owner's words. Commit with that trailer.

## Grants

A grant (`doc-hold-grant/1`) records the owner's authorization for one assistant session, the delegate, to release or discard listed holds. Each grant is one file, `propositions/grants/<grant id>.json`, written by `doc-hold.py grant`:

```json
{
  "schema": "doc-hold-grant/1",
  "id": "g-261213-a1b2c3",
  "to": "gemini:5f2e9c1a",
  "holds": ["44-2"],
  "drafts": {"44-2": 1},
  "allow": ["released", "discarded"],
  "words": "Release the tend edit.",
  "said": "chat 5f2e9c1a, 2026-12-13T01:00Z",
  "granted": "2026-12-13T01:02:00+00:00",
  "expires": "2026-12-15T01:02:00+00:00"
}
```

- `to`: the delegate, as `<assistant>:<session>`.
- `holds`: the hold ids the grant covers; each was held when the grant was written.
- `drafts`: the draft each hold had when the grant was written.
- `allow`: `released`, `discarded`, or both.
- `words`: the owner's words, quoted.
- `said`: where and when the owner gave those words.
- `granted`, `expires`: UTC timestamps; `expires` is 48 hours after `granted` unless `--hours` sets another span.

`doc-hold.py decide` appends the delegate's decision to the proposition's decisions log as a line with `answer`, `decision` (`released` or `discarded`), `by` (the delegate), `grant` (the grant id), `note`, `at`, `file`, `document` and `draft`.

`doc-hold.py apply <hold id>` reads the decisions log from the last line back. It acts on the first line of either of two kinds. A Props view line has an `answer` and no `decision` field. Its `by` is the owner's GitHub login. A grant line has a `grant` field. For a grant line, `apply` stops unless all of these are true:

- the grant's `holds` lists the hold;
- the grant's `drafts` gives the draft the hold has now;
- the grant's `to` equals the line's `by`;
- the grant's `allow` includes the line's `decision`;
- the grant has no `revoked` field set;
- the line's `at` is no later than the grant's `expires`.
