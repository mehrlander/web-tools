# Discovery

Discovery is the owner's research, into their own work and into what others know. The files the discovery program governs are declared under `programs` in [`.web-tools.json`](../../.web-tools.json) and listed in the Map view's [Programs tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=programs); a program is defined in [CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

## Areas

| Area | Covers |
| --- | --- |
| Probes | investigations that test the owner's tools, workflows, data or assumptions, often by building something and trying it. Each write-up is listed under `research` in its repository's `.web-tools.json` with the kind `probe`, kept in [web-tools-private `research/`](https://github.com/mehrlander/web-tools-private/tree/main/research) unless a project keeps its own, and shown in the Map's [Probes tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=research). budget-drs's [probes](https://github.com/mehrlander/budget-drs/tree/main/data/design/probes) and home's [text project](https://github.com/mehrlander/home/tree/main/projects/text) keep their own. The text project's probes are read on the [Text Lab page](../../pages/text-lab.html) |
| Provenance | how content, data and claims tie back to their sources. It covers material taken in from outside as [source bundles](../../docs/source-bundles.md), a probe's [sources](../../docs/probes.md#sources), the [source-anchoring](../../skills/source-anchoring/SKILL.md) skills, the [content registry](../../skills/content-registry/SKILL.md) of what produced each artifact, and [gold sets](../../skills/gold-set/SKILL.md), which test correctness against an independently labeled sample. [Provenance in practice](https://github.com/mehrlander/web-tools-private/blob/main/research/2026-11-20-provenance-in-practice/README.md) surveys current practice. Source-anchoring is also one of the checks in the [document audit](https://github.com/mehrlander/home/blob/main/projects/text/doc-audit/process/index.html). The [Content](../content/README.md) program owns that audit's process model |
| Exploration | information gathered from outside sources, listed with the kind `exploration` and shown in the Map's [Exploration tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=exploration). The skills that gather it include [scour](../../skills/scour/SKILL.md) and [wayback](../../skills/wayback/SKILL.md). The news pipeline is the scheduled tasks in the `news-` rows of [`scheduled-tasks.csv`](https://github.com/mehrlander/web-tools-private/blob/main/data/design/scheduled-tasks.csv). They fetch articles from the sources in home's [`news/sources.json`](https://github.com/mehrlander/home/blob/main/news/sources.json). The [News page](../../pages/news/news.html) shows the fetched articles |
| Case studies | short accounts of finished episodes in the owner's own work, each filed with the document that links it, as `docs/case-studies.md` describes (held on [web-tools#1592](https://github.com/mehrlander/web-tools/pull/1592)); the Map's [Probes tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=research) lists them |

## Processes

A process is a recurring question or duty the program answers for. The program's standing session, which takes the program up with `/portable:programs discovery` ([programs skill](../../skills/programs/SKILL.md)), answers each one as its subsection below says.

Before any process, the standing session reads the owner's rulings, the [notes](../../skills/notes/SKILL.md) addressed to `mehrlander/web-tools:programs/discovery/README.md`, and names any source it could not read.

Where a process calls for judging quality, such as which bake-off candidate did better, give the owner the outputs and their recorded properties and leave the verdict to the owner, unless the owner has stated criteria for that judgment.

| Process | Starts when |
| --- | --- |
| Prior work | a session or the owner asks what existing probes, explorations and gathered source files already establish on a subject before starting a new investigation |
| Bake-off | a session or the owner wants several skills, tools or methods run on the same task, or one method run on varied subjects, to compare what they produce |
| Research inventory | a session or the owner asks for a list of the probes, explorations or [scour](../../skills/scour/SKILL.md) and [wayback](../../skills/wayback/SKILL.md) runs that exist |

### Prior work

Inputs: the subject and candidate repositories. Read three sources, starting with the manifests:

- **Declared research:** the `research` arrays in `.web-tools.json` across the named checkouts, together with [`research/README.md`](https://github.com/mehrlander/web-tools-private/blob/main/research/README.md) in web-tools-private, list declared write-ups and mark each `probe` or `exploration`.
- **Research and probe folders on disk:** `research/` and `probes/` directories on `origin/main` in those checkouts hold write-ups, scripts and CSV outputs not yet declared in `.web-tools.json`.
- **Gathered sources and readership:** fetched external material sits in three places. A [scour](../../skills/scour/SKILL.md) corpus keeps `roster.json` and `content/*.md`. A [wayback](../../skills/wayback/SKILL.md) run keeps capture lists and saved pages. Each checkout declares source bundles under `bundles` in `.web-tools.json`. [`state/doc-reads.json`](https://github.com/mehrlander/web-tools-private/blob/background/state/doc-reads.json) on web-tools-private's `background` branch shows whether later sessions opened a write-up.

Return one line for each matching write-up or source folder, newest first, or one `none found` line:

```
<probe | exploration | undeclared | gathered> · <repo:path> · <date or commit[:8]> · <code/data | prose only> · <finding or scope>
none found · <repositories searched>
```

### Bake-off

A bake-off compares methods by what they produce. It either gives several candidate methods the same task, or gives one candidate several varied subjects to find where it fails. A [design sprint](../../skills/design-sprint/SKILL.md) differs. It generates several competing outcomes, keeps one, and uses its methods only to make the outcomes vary.

Inputs: the task, the candidates (skills, tools, prompts or processes), and two or more subjects.

1. **Vet every candidate.** Read its files. Report what it installs, which hosts it reaches and what it writes outside its output folder. Run the candidates whose reports raise no concern. Show the owner every report. A candidate left out can then be run at the owner's request.
2. **Add baselines.** Run a session given no method, and any method Claude already has for the task.
3. **Fix the brief.** Every run gets the same brief, its own folder and no installs beyond what vetting cleared. Each run logs its steps, minutes, tool calls and tokens.
4. **Choose subjects that differ** in the ways the method's real use will differ.
5. **Describe the outputs.** Record for each output:
   - its form, such as SVG, Mermaid source or Excalidraw JSON;
   - whether it can be edited and diffed as text;
   - the toolchain that renders it;
   - the layouts it uses, such as lanes, sequence or graph;
   - where it fails to render, or where its text overlaps or is clipped.
6. **Show everything.** The owner sees, for each candidate, its vetting report, every run's full log and output, and the step 5 record. Use an [`inspection/1`](../../docs/envelopes/inspection.md) payload with one run per candidate and one output per subject. The owner's verdicts and notes then save back for the session to read.
7. **Report.** The write-up gives the method, a table of each candidate's recorded properties and costs, and the caveats, such as runs per candidate. It states where candidates tie and where a figure rests on one run. Where adopting or dropping a candidate is the owner's decision, file a [user call](../../skills/user-calls/SKILL.md) that lists the observations.

### Research inventory

The question is which probes, explorations and gathering runs exist, listed by repository, kind (`probe` or `exploration`), status (`living`, `measured` or `record`) or date. A gathering run is a [scour](../../skills/scour/SKILL.md) or [wayback](../../skills/wayback/SKILL.md) run that fetched outside material. The caller names the filters; with none, list everything. Three sources answer the question:

- **Cached declarations:** [`state/configs.json`](https://github.com/mehrlander/web-tools-private/blob/main/state/configs.json) in web-tools-private copies each repository's `.web-tools.json` as of its `generatedAt` time. Its `research` arrays give each declaration's path, label, kind and status. A checkout's own manifest on `origin/main` supersedes the copy.
- **Probe registries:** a declared probes folder's `probes.csv` gives one row per probe ([`probes.md`](../../docs/probes.md)).
- **Undeclared work and runs:** the folders that Prior work's second source names, and the `roster.json` or capture list each gathering run keeps.

Return one line for each item, newest first, or one `none found` line:

```
<probe | exploration | undeclared | run> · <repo:path> · <date or commit[:8]> · <status or none> · <label>
none found · <repositories searched>
```

Give the `generatedAt` time of `state/configs.json`.

## Measures

None yet.

## Reviewers

A proposed change to a governed file goes to [owner-proxy](../../skills/agents/owner-proxy.md) and [peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it.

## Not this program's

- Searching the owner's own files and records: the [Alignment](../alignment/README.md) program.
- The checks that guard code and data: the [Testing](../testing/README.md) program.
- The registry model in [`registries.md`](../../docs/registries.md), including its authored, derived and captured classes: the [Alignment](../alignment/README.md) program.
