# Constellation architecture (portable kernel)

The theory of what goes where, and why, across a set of related repos. This is
the portable kernel: the principles that travel to any such set. The full,
worked doctrine (with the account's own repos, the triggering cases, the history
mechanics) lives in the private `home` repo at
`created/2026-06-27-constellation-architecture.md`, with mechanics in the
`2026-06-27-constellation-mechanics.md` companion. This file is the public,
reusable statement; that one is the instance.

The Web Tools app's **Map** view applies it: its Distribution tab renders the
crosswalk of what travels, and each repo's card sets the repo's own scope
statement beside a live read of how far it carries the set.

## The constraint that selects everything: the ephemeral fresh clone

Every session starts from a fresh, ephemeral clone, in a container reclaimed
afterward, holding a credential scoped to the repo being worked on. Nothing
persists between sessions except what is committed, and nothing is reachable that
the repo-scoped token cannot reach. The test for any structural question is:
what does this look like when the repo is cloned cold by an agent with only its
own credential? Mechanisms that need per-clone setup, a second credential scope,
or a manual update step are the ones that fail quietly in this model.

## Principle 1: commit discipline

Committable is small, diffable source: text, code, markdown, small structured
inputs that are the source of truth. Not committable is generated, large, or
binary output. Keep the latter out by gitignore-and-regenerate (the default), an
external store fetched on demand, or git-LFS in its one narrow case (a large,
many-revision input a session usually does not need, with skip-smudge).
"Regenerable" is safe only when the builder is committed and deterministic and
the inputs are durably sourced; otherwise it is data loss with extra steps.

Commits follow two modes: GitHub flow, a branch and a pull request, for code,
features, refactors and documentation; and Real-time, committed direct to `main`
and pushed as you go, for shared state that concurrent sessions and tools rely on
as live truth (task trackers, capture lists, session telemetry, crawl caches),
because an ephemeral container cannot read a sibling session's unmerged branch.
[`direct-to-main.csv`](direct-to-main.csv) lists each writer that commits to
`main` this way and the paths it owns.

## Principle 2: visibility is the (almost) only thing that forces a repo boundary

Once discipline rather than size keeps a repo clean, most reasons to split
evaporate. "It got big" is first the commit rule's job; "it is a different
topic" is first a folder's job. The one thing a folder cannot express is
visibility: you cannot make one folder of a private repo public, or one folder
of a public repo private. So the split rule is crisp: a repo boundary exists where a visibility
boundary exists, and otherwise usually does not. Generalize "visibility" to the
unit of publication and access (an independent collaborator set, release surface,
or the option to open-source one part later) and it covers the near neighbors
too.

A boundary can also be earned. A workspace that has grown into a big, discrete
topic graduates to its own repo once it is cleaner and easier to work with as a
distinct entity than mixed in with general work, as budget-drs did from home on
2026-11-10. A new topic still starts as a folder.

## Principle 3: bootstrapping and staying-in-sync are one operation

"How do we start a new repo from the same base" and "how do we keep repos
current as conventions evolve" are the same question, answered by one mechanism.
Commit the marketplace subscription block
([MARKETPLACE.md](MARKETPLACE.md#how-to-subscribe)) into a new repo's
`.claude/settings.json` and it pulls the current conventions on its first
session. There is no separate initialize step to drift from the update step. The
only thing ever copied is that block, the minimal thing that lets everything else
be pulled; a repo cannot pull the mechanism by which it
pulls.

## Principle 4: the repo owns its own story

A repo's account of what it holds and why is a property of the repo, not of the
set. It is stated on the repo's own terms and does not change when a sibling
appears or disappears. Housing it centrally invites writing it comparatively, as
differentiation, which rots the moment the roster changes. So each repo declares
its own scope in its `.web-tools.json` `scope` field (see
[`manifest.md`](manifest.md)); the cross-repo picture is a view that stacks those
statements, never an authored central list.

## Projects and research

A project gathers related work that needs an ongoing home. Its README states
what belongs there. A tracker records the work to do when coordination across
sessions needs one; a project does not need a tracker to exist. Repositories
declare their projects in `.web-tools.json`, which the Map's Projects view and
the project navigation both read.

A program is created to organize work and related resources around an ongoing
concern. It has a folder of its own, `programs/<name>/`, whose README.md is its
charter and where its material accumulates; the files it governs stay where they
sit, declared under `programs` in `.web-tools.json`. A session takes on its
manager role through `/portable:programs <name>`.

A process organizes recurring work: what starts or paces it, the steps it
follows, what it produces and, where useful, how to tell that it is working.
Processes nest, and no fixed level separates a large process from a small one.
A process is split into sub-processes where its parts are worth handling apart,
for example when they start differently, produce different things, or will be
measured or improved separately. Discovery's bake-off, which compares methods by
their output, is one such part of Discovery.

A program is a process with a charter, governed files and a standing manager
session. Its charter's Processes table lists its sub-processes, and its
`manager.md` gives each one's steps, as in
[Discovery's](../programs/discovery/manager.md). A sub-process that accumulates
material can gain its own folder inside the program's folder. Any process can
gain a charter and a manager session, and it is then a program.

Research keeps a question together with what was tried or gathered, the
findings, and the material that lets someone inspect them. It lives outside
`docs/`, in web-tools-private's `research/` or inside the project it serves,
since most research reads private material; web-tools holds only the
conventions. A small probe can stand alone. Continuing work can gain a project
without losing the original findings or requiring a new name for every method.

The Map's Research view offers two entrances: **[Probes](probes.md)** test our tools,
workflows, data, or assumptions, often by building something and trying it;
**Exploration** gathers information from outside sources. These describe the
inquiry's main direction. A mixed inquiry can stay together. Words such as
experiment, benchmark, instrument, and lab remain ordinary descriptions, not
additional filing categories.

Each repository's `research` declarations name the retained accounts and their
direction. The Map links to those accounts, whose own links reach scripts,
workbooks, captures, and sources. Research is excluded from the Docs inventory;
documentation can explain a finding we now rely on and link to the research.
Historical captures keep their original bytes, with later corrections written
in the surrounding account. Maintained tools stay with their callers.

## Principle 5: documentation has four places, and everything else is a question

Four slots. A markdown file in none of them is a **residual**. Research a repository
declares sits outside all four, its `README.md` included, and is not a residual.

| Slot | Holds |
| --- | --- |
| `docs/`, at a workspace root | documentation about the workspace |
| `README.md`, in any folder | what that folder is |
| beside the files it describes | a reference about that folder's own contents |
| `CLAUDE.md` or `AGENTS.md`, at a repo root | the agent contract |

A **workspace** is a repo, or a project folder inside one. A project that accumulates
documents gets its own `docs/` rather than sending them up to the repo's, which is the
same move as principle 2 one level down: a folder can express topic, and `docs/` is
where it expresses genre.

**`docs/` is the default and the third slot is narrow.** The third holds a reference
whose subject is the files sitting with it, so it is decided by what the document is
about, never by what moving it would cost. A folder that has quietly accumulated
documents about the workspace is a `docs/` nobody made, whatever the inbound reference
count says.

The Web Tools project view reads the first slot: its Docs pill renders the
workspace's `docs/README.md` above the mechanical listing (or `DOCS.md`, the older
name, where that is all there is), and counts the markdown inside source packages
(`data/source/`, `source-docs/`) rather than listing it, since a pull's provenance
README is material, not documentation.

A residual is a question, not a defect, and two answers close it: a document about one
folder becomes that folder's `README.md`; a document about the workspace moves to its
`docs/`. Where neither reading fits, leave it and say which it failed.

Counted by [`python/doc-placement.py`](../python/doc-placement.py)
(`npm run doc-placement`), which takes repo paths and reports the four slots plus the
residual by directory. It sorts on basename shape, so it cannot separate the third slot
from a file that drifted, and reports what else is in the directory instead: eight
capitalised documents beside sixteen CSVs is a data-design folder documenting itself,
one beside nothing is a document with nowhere to be. Advisory, never gates.
