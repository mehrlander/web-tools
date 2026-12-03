---
id: line-endings-5o7lo8
title: How the repositories use .gitattributes, line endings first, and whether that use is observable
status: open
opened: 2026-12-03
origin: session_01Ug8CXAiSNSBWpWwU9Vb1ge
---
# How the repositories use .gitattributes, line endings first, and whether that use is observable

Goal: a decision, per repository, on the line-ending rule its `.gitattributes` declares and on how a session or the owner learns that a file's line endings or any other declared attribute has gone wrong, before the change merges.

Every line of a text file ends with an invisible marker: one character (LF) on Linux and macOS, two (CRLF) on Windows. Git compares bytes, so a file rewritten from one to the other shows every line as changed though no text moved. A `.gitattributes` file at a repository's root tells Git how to treat paths that match a pattern; one of the things it can declare is the line ending Git stores and checks out. The question arose in budget-drs when Gemini's commits from the Lenovo twice rewrote LF files with CRLF on one branch, and the owner asked for a look at the repositories' use of `.gitattributes` generally.

## Where things stand (2026-12-03, at `main`, and budget-drs at `claude/sharp-faraday-vldker`)

What each repository's `.gitattributes` declares:

| Repository | Line endings | Edit policy | Merge driver | Folded in GitHub diffs | Text files Git stores with CRLF or mixed endings |
| --- | --- | --- | --- | --- | --- |
| web-tools | `* text=auto eol=lf` | yes | `merge=derived-csv`, 13 CSVs | `linguist-generated` | 1 (`pages/wsl-sync/rcw/rcw-full.json`) |
| budget-drs | none | yes | none | `linguist-generated` | 315, of them 198 under `data/source/` and 53 under `data/derived/`; the branch adds the Agency 740 package's 60-odd files |
| home | none | yes | none | none | 558, of them 375 under `projects/text/` |
| web-tools-private | none | yes, write-once lines only | none | none | 36 |

- web-tools' rule carries its own reason in the file: generators and the CSV merge driver emit LF, and byte-for-byte verification should behave the same on Windows, macOS and Linux. Its checkout here is shallow, so when the rule arrived is not visible from it.
- The two incidents in budget-drs, both on the branch of [budget-drs#79](https://github.com/mehrlander/budget-drs/pull/79):
  - Gemini's Agency 740 commits rewrote ten LF files with CRLF; the branch's first commit returned them.
  - Commit `e552177`, which grouped the Agency 740 tabs, rewrote `data/design/catalog/authored-columns.csv` (944 lines), `data/design/catalog/tooltips.csv` (531 lines) and the first lines of five generated payloads. Commit `4a80b38` returned them; `git diff --ignore-cr-at-eol` between the two is empty.
- Two snags in the Snag list record the same problem from each side:
  - `csv-rewrite-restamps-every-line` (2026-09-10): Python's `csv` writer stamped CRLF onto a registry stored with LF, and the fix then broke four files stored with CRLF. "The estate is not uniform, and the convention is per file rather than per directory."
  - `autocrlf-rewrites-fetched-originals` (2026-10-18): Git for Windows on the Lenovo converted fetched originals to LF on commit, and 37 of 38 no longer matched their recorded hashes. "Nothing reported it." Its corrected move is a `* -text` rule before the first original lands.
- What reports a flip today:
  - budget-drs's `tools/verify-artifacts.sh` reports one in a file it rebuilds, through its drift check, but only when a session runs it; its GitHub workflow runs only when started by hand.
  - Nothing reports a flip in an authored file.
  - In web-tools, `lib/kits/git-attributes.js` reads `.gitattributes` for the app, and [`node/test/git-attributes-kit.test.mjs`](../../node/test/git-attributes-kit.test.mjs) holds it to `git check-attr`. The Map view shows edit policy; whether it shows line-ending attributes has not been checked.
  - The merge driver is inert in a clone where `npm run setup` has not registered it, as the file's own comment says. Whether `npm run ready` reports an unregistered driver has not been read.

## The proposal, charted

The rule that budget-drs would add, as web-tools has it, with one exemption:

```
* text=auto eol=lf
data/source/** -text
```

`text=auto` lets Git classify each file; binary files (PDF, XLSX, images) are left alone. For a text file, Git converts CRLF to LF as the file is staged, so the repository stores LF whatever the writer produced, and `eol=lf` writes LF on checkout on every machine, overriding each clone's own `core.autocrlf`. `-text` turns conversion off for a path, so its bytes are stored exactly as written.

```mermaid
flowchart LR
  W["A program writes the file:<br/>editor, builder, csv writer,<br/>Git for Windows"] -->|"LF or CRLF"| S["git add<br/>(attributes apply here)"]
  S -->|"text=auto eol=lf:<br/>CRLF becomes LF"| R[("Stored with LF")]
  S -->|"-text:<br/>bytes kept as written"| P[("Stored byte for byte<br/>(preserved sources)")]
  R -->|"checkout, eol=lf"| C["Working copy with LF<br/>on every machine"]
  P -->|checkout| C2["Working copy byte for byte"]
  H{{"Q4 (A): pre-commit hook<br/>warns at staging"}} -.-> S
  V{{"Q4 (B): suite check lists<br/>stored CRLF not exempted"}} -.-> R
  M{{"Q4 (C): Map view shows<br/>each file's eol attributes"}} -.-> R
```

## Questions

1. **The rule in each repository.**
   (A) budget-drs and home adopt web-tools' `* text=auto eol=lf`, with `-text` lines for stores of preserved bytes. web-tools runs it today, and its stated reason (generators write LF, verification compares bytes) holds in budget-drs, whose verifier compares rebuilt files to committed ones.
   (B) A narrower rule: `eol=lf` only on the paths sessions and builders write (catalogs, generated payloads, app code), leaving source stores and projects as they are. Smaller first diff; a new folder is unprotected until listed.
   (C) No repository rule: set `core.autocrlf` in the Lenovo's clones and correct the writers. The second snag shows a clone's setting can be wrong without anything reporting it, and a setting is not committed, so a new clone starts over.
2. **Which paths keep their exact bytes.** (A) A folder-wide line per store of originals, such as `data/source/** -text` in budget-drs. (B) One line per package whose own check compares bytes, such as the Agency 740 package's `_extract.py --check`. (C) An attribute that names the check holding each package. The first snag's lesson ("per file rather than per directory") bears on how coarse a line can be.
3. **The files already stored with CRLF.** (A) Normalize those outside the exempt paths once, as a commit of line endings only, with the repository's suite run on it. (B) Leave each as stored and exempt it. budget-drs's 53 under `data/derived/` and home's 375 under `projects/text/` are the bulk of the choice.
4. **How a flip becomes visible.** (A) Each repository's pre-commit hook warns when a staged text file changes only in line endings, or when a commit adds CRLF where the rule expects LF. A hook runs only in a clone that installed it, and whether the Lenovo's clones run them is not known. (B) Each repository's suite lists files stored with CRLF that no `-text` line exempts, as a backstop that does not depend on the committing clone. (C) The Web Tools app's Map view shows each file's line-ending attributes beside its edit policy, through the git-attributes kit it already has.
5. **The other attributes.** Edit policy (all four repositories, held by `check-edit-policy.py`, glossed in [`docs/vocabularies.csv`](../../docs/vocabularies.csv)), the merge driver (web-tools, inert until registered per clone) and `linguist-generated` (web-tools, budget-drs). For each, is there a check that reports when the attribute is wrong or inert, and is the attribute listed where a reader looks for it?

## Prior discussion

- The owner, in [this session](https://claude.ai/code/session_01Ug8CXAiSNSBWpWwU9Vb1ge), 2026-12-03 about 00:02Z: "Can you explain the gitattributes mechanism for unfamiliar reader? I'm not sure what you mean exactly."
- The owner, in the same session, 2026-12-03 about 00:08Z: "Ok maybe create an inquiry for it, and have it look at our use of gitattributes generally and whether that work is adequately observable. Does that work? And include the idea and chart it out."

## Positions

- [This session](https://claude.ai/code/session_01Ug8CXAiSNSBWpWwU9Vb1ge), 2026-12-03:
  1. (A) for budget-drs first, as its own pull request off `main`; home after questions 2 and 3 are settled for `projects/text/`.
  2. (A), a folder-wide line per store of originals. Both snags point to stores of originals as the place where a conversion does harm, and a folder line protects a package added later.
  3. (A) outside the exempt paths, one commit per repository, with the suite run on it.
  4. (B) first, since it reports whichever clone committed; (A) as the earlier warning where hooks run; (C) later.
  5. Start by listing each attribute with the check that holds it; read `npm run ready` for the merge driver before proposing anything there.

## Related

- [budget-drs#79](https://github.com/mehrlander/budget-drs/pull/79): the branch where both incidents landed and were returned; its guide carries this as an open thread.
- [`docs/registries.md`, storage rules](../../docs/registries.md#storage-rules): where the first snag points for a registry's line ending.
- The second snag's pointer, `docs/venues.md`, names a file no longer on `main`, and no document under `docs/` mentions `autocrlf` or a `-text` rule, so its corrected move is recorded only in the snag.

## Progress log

- 2026-12-03: Opened by session_01Ug8CXAiSNSBWpWwU9Vb1ge at the owner's request, with that session's position and the state of the four repositories' `.gitattributes`. Next: the owner answers question 1 for budget-drs, or names a lead to take the five questions further.
- 2026-12-03: Filled in web-tools-private's count: Git stores 36 of its text files with CRLF or mixed endings, read from the checkout's `claude/sharp-faraday-vldker` branch. Next: the owner answers question 1 for budget-drs, or names a lead to take the five questions further.
