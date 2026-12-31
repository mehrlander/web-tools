---
class: specification
---

# Propositions: the record format

A **proposition** is a numbered record of one proposed documentation change: the reason for it, and its wording in each document it changes. The number stays the same through every redraft. Its schema is `proposition/1`. The wording proposed for one document is a [doc hold](doc-release.md). The Web Tools app lists the open propositions on the floor panel's Propositions tab. [`pages/matter.html`](../../pages/matter.html)`#id=<number>` shows one on a page of its own.

## Writing one

[`doc-hold.py`](../../skills/documentation/doc-hold.py) writes propositions:

- `hold <draft> --new-matter "<title>" --matter-why "<why>"` starts a proposition with its first doc hold.
- `matter file` starts a proposition that has no wording yet.
- `hold <draft> --matter <n>` adds a doc hold to proposition `n`.
- `--pairs <category>,<category>` on any of these commands sets the [categories](#categories).

Two more commands change a proposition already filed:

- `matter title <n> "<title>"` changes its title.
- `matter needs <n> <owner/repo#n>,<m>` replaces its `needs`.

## Storage

Propositions are files in the `propositions/` folder on web-tools-private's `main`:

- `<n>.json`: proposition `n`.
- `<n>.decisions.jsonl`: the decisions on it, one per line.
- `ids.json`: a list of other ids that lead to a proposition, each with its number or numbers. It holds the ids of the doc holds and matters converted on 2026-12-24, and the `<session>-<slug>` id of each draft held since. A matter was a separate record of the reason for a change. Links that carry one of these ids open the proposition.
- `grants/<grant id>.json`: the owner's [grants](doc-release.md#grants).

## Schema (`proposition/1`)

These are the fields a reader needs in order to follow and land a proposition. [`propositions.py`](../../skills/documentation/propositions.py) lists every field.

- **`n`, `title`, `why`:** the number, a one-line title and the reason for the change.
- **`animal`:** one animal emoji, given when the proposition is filed. Two open propositions never have the same one.
- **`pairs`:** a list of the change's [categories](#categories), the main one first. Each category is a pair of words.
- **`status`:** `open`, `released` or `dropped`. `closed` holds the date, decision and note once the status is no longer `open`.
- **`documents`:** the proposition's doc holds of every status, in the order they were added. The list is empty until a session holds wording.
- **`needs`:** what must be on `main` first, each `{proposition: n}` or `{pull: "owner/repo#n"}`.
- **`was`:** the ids of the matter and doc holds the proposition replaced, including doc holds already closed by 2026-12-24.

## Categories

A category joins one word from each of these two lists with a hyphen, such as `prescriptive-new`. A proposition can have several.

What the text does:

- **`prescriptive`:** the text says what someone should do.
- **`descriptive`:** the text says what is so.

What the edit does:

- **`new`:** the edit covers what did not exist before, such as a new rule, practice, name or behavior.
- **`correct`:** the text was wrong about what already existed, or left it out.
- **`clarify`:** the text was right, and the edit makes it clearer or shorter.

## Caption

[`python/cite.py`](../../python/cite.py) `proposition <n>` prints the caption that mentions a proposition in a reply. It has the animal and the title in italics as one link to the proposition's page, the number of documents as a link, and these tags where they apply:

- **`rule`:** a category is prescriptive.
- **`new`:** a category's second word is `new`.
- **`fix`:** a category's second word is `correct`.
- **`bulk`:** the proposition adds at least 250 more words than it removes, and has no `new` tag.

Before the tags, one emoji shows the size of the edits. The first of these rules that fits applies:

1. **🪓 (cut):** the proposition removes at least 20 more words than it adds.
2. **No emoji:** the proposition has no wording yet, holds a new document, or adds more than 100 words and removes fewer than 15% as many.
3. **🪛 (tweak):** the words added and removed total at most 100.
4. **⚒️ (rebuild):** the words added and removed total more than 100.
