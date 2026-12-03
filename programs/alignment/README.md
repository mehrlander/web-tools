# Alignment

Alignment owns how the estate, the owner's repositories and everything in them, fits together and stays consistent, both as it stands and as proposed: where pages live, how the Web Tools app is assembled, how the repositories align, and where two files say the same thing.

It keeps the files that describe the owner's repositories and record the work done in them. The files the alignment program governs are declared under `programs` in [`.web-tools.json`](../../.web-tools.json) and listed in the Map view's [Programs tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=programs). A program is defined in [CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

## Areas

| Area | Covers |
| --- | --- |
| Repositories | each repository's manifest, `.web-tools.json`, whose fields [`manifest-fields.csv`](../../docs/manifest-fields.csv) lists, and the app's views that browse a repository: [Repos](https://mehrlander.github.io/web-tools/app/?view=repos), [Branches](https://mehrlander.github.io/web-tools/app/?view=branches), [Files](https://mehrlander.github.io/web-tools/app/?view=files) and [Search](https://mehrlander.github.io/web-tools/app/?view=search) |
| Registries | the registries declared in [`registries.csv`](../../docs/registries.csv), under the model in [`registries.md`](../../docs/registries.md), with their columns in [`properties.csv`](../../docs/properties.csv) |
| Session records and chats | the record of each Claude Code session and the archive of exported chats, read in the [Sessions](https://mehrlander.github.io/web-tools/app/?view=sessions) and [Chats](https://mehrlander.github.io/web-tools/app/?view=chats) views |
| Trackers | each repository's task tracker, written to the schema in [`TRACKER.md`](../../docs/TRACKER.md) |
| Maps | current-state maps in [`current/`](current/), each checked against its data, and proposals to change them in [`future/`](future/). The first map covers [the estate's pages](current/pages.md) |
| Repeated prose | passages that two or more files state alike, found by [`duplicated-claims.py`](../../python/duplicated-claims.py), kept in [`themes.csv`](../../docs/themes.csv) and shown in the Map view's [Themes tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=themes) |
| Lists | the [Lists](https://mehrlander.github.io/web-tools/app/?view=lists) view and the list files it reads and writes in web-tools-private's [`lists/`](https://github.com/mehrlander/web-tools-private/tree/main/lists), through [`kits/lists.js`](../../lib/kits/lists.js). A list's items belong to the program their subject belongs to |

## Processes

A process is a recurring question or duty the program answers for. The program's standing session, which takes the program up with `/portable:programs alignment` ([programs skill](../../skills/programs/SKILL.md)), answers each one as its subsection below says.

Before any process, the standing session reads the owner's rulings, the [notes](../../skills/notes/SKILL.md) addressed to `mehrlander/web-tools:programs/alignment/README.md` or its earlier path `mehrlander/web-tools:programs/organization/README.md`, and names any source it could not read.

| Process | Starts when |
| --- | --- |
| Landing | the owner or a session asks whether earlier work landed, meaning that it reached `main` |
| Location | a session asks where a file, page or kind of content lives, or where a new one belongs |
| Ownership | a session asks which registry holds a property, or which document owns a topic. Also when two registries appear to hold one property |
| Drift | the owner or a session asks which copies of a file or passage no longer match |

### Landing

Inputs: the subject, repositories and period. Read three sources, starting with the pull requests:

- **Pull requests:** a GitHub search on the subject, asking for numbers and titles only, gives each pull request and whether it merged.
- **Branches:** [`in-flight.py`](../../skills/in-flight/in-flight.py)` <repo path> ... --fetch`, run from the web-tools checkout, lists the branches holding commits `main` lacks. It also lists stale tasks: tracker tasks still marked in progress whose branch has merged or gone. In a shallow checkout its counts of commits ahead are unreliable, and its pull request column does not replace the search.
- **Session records:** [`search.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/search.py) in web-tools-private finds the session behind a branch. Narrow a broad subject with `--since` and `--file <path>`; `--grep` alone matches most sessions.

Return one line for each pull request, or for each branch that has none, newest first, then one for each stale task:

```
<what the work was> · merged | open | branch only | not found · <pull request or branch> · <date merged, or of the last commit> · <first eight characters of the session id>
stale task · <task id> · <the branch it names>
```

### Location

Inputs: a file, page or kind of content, and whether it exists or is new. Read the source that matches the input:

- **A path the caller names:** run [`doc-catalog.py`](../../python/doc-catalog.py)` .. <repo>:<path>` from the web-tools checkout, with the other checkouts beside it. It prints the path's position and governing program, whether its wording needs the owner's approval, and how many files link to it.
- **A kind of file:** the `scope` column of [`registries.csv`](../../docs/registries.csv) names the population each registry covers. The registry whose scope covers the kind says where its members are kept. For code, [`code-layers.md`](../../docs/code-layers.md) says which folder a file belongs in.
- **A subject with no path:** search the checkouts for its name with `git grep`, and report the files that define it.

Return one line for each place, the defining file first:

```
<subject> · <repo>:<path> · defines | belongs here · <the registry or document that says so>
```

List files that only mention the subject when the caller asks for them. Where a given rule, convention or UI pattern is already stated is a question for the [Content program](../content/README.md).

### Ownership

Inputs: a property, with or without a target, or a topic. The rule, one owner per target and property, is in [`registries.md`](../../docs/registries.md#one-owner-per-assertion). Read three sources, then run the ownership test:

- **Declarations:** the rows of [`properties.csv`](../../docs/properties.csv) whose `property` matches give each registry that declares it, with `mode`, `exclusive` and the `deriver` for a computed one.
- **Registries:** for each declaring registry, its row in [`registries.csv`](../../docs/registries.csv) gives `target`, `scope`, `identity` and `inherits`. Two declarations collide only where both scopes cover the target and both keys compare. [Comparing keys across registries](../../docs/registries.md#comparing-keys-across-registries) says when keys compare.
- **A topic:** the `subject` column of [`docs.csv`](../../docs/docs.csv) gives each document's topic in one line. The owner is the document whose `subject` covers the topic and whose `status` is `living` or `measured`. A row with an empty `status` does not own a topic.
- **The ownership test:** `node --test` [`node/test/properties-registry.test.mjs`](../../node/test/properties-registry.test.mjs) fails for any target to which two registries give a nonblank value for one property.

Return one line for each declaring registry, the owner for the caller's target first:

```
<property> · <registry> · owns | other targets | inherits <registry> · <mode> · <scope, shortened>
```

The third field is one of these:

- `owns`: the registry holds the caller's target.
- `other targets`: the registry's scope does not cover it.
- `inherits <registry>`: the registry takes its descriptions from the one named.

Then say whether the test passed. Where two registries hold a value for one target, say so and give the resolution [`registries.md`](../../docs/registries.md) states.

### Drift

Inputs: the repositories, and optionally which of the two sources below to read. When the caller names no repositories, ask for them. Read vendored copies, then repeated prose:

- **Vendored copies:** [`state/vendored.json`](https://github.com/mehrlander/web-tools-private/blob/background/state/vendored.json) on web-tools-private's `background` branch compares each cross-repo copy with its source. Read its `checked_at`, its `summary`, and each file whose `copy_state` or `source_state` is not `ok`.
- **Repeated prose:** `npm run -s claims-scan`, which runs [`duplicated-claims.py`](../../python/duplicated-claims.py), lists file pairs sharing passages. It is advisory and reports false positives. Name a pair only with its shared count and sample.

The test suite reports generated files that no longer match their inputs. Stale tracker tasks are in [Landing](#landing)'s output.

Return one line for each item, grouped by source:

```
vendored | prose · <file, or the pair> · <state, or the shared count and sample> · <the date the source was read>
```

The date for a vendored copy is the file's `checked_at`, since the file is a cache.

## Measures

| Process or area | Measure | Working means |
| --- | --- | --- |
| Landing | [`state/landings.json`](https://github.com/mehrlander/web-tools-private/blob/background/state/landings.json) on web-tools-private's `background` branch: each week's sessions in which the owner asks that question | fewer sessions open on it |
| Repositories | [`state/vendored.json`](https://github.com/mehrlander/web-tools-private/blob/background/state/vendored.json) on web-tools-private's `background` branch: cross-repo vendored copies compared with their upstream sources (`copies_edited`, `sources_ahead` and missing files) | downstream copies stay unedited and current with their sources |

## Reviewers

A proposed change to a governed file goes to [owner-proxy](../../skills/agents/owner-proxy.md) and [peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it.

## Not this program's

- How a session's work reaches the owner: the [Sessions](../sessions/README.md) program.
- The wording of documents and how pages look: the [Content](../content/README.md) program.
- Inquiry into topics and practices, and its write-ups: the [Discovery](../discovery/README.md) program.
