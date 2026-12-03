# Testing

Testing checks that the owner's code and data do what they claim, with evidence proportionate to the change and the time spent checking it. The files the testing program governs are declared under `programs` in [`.web-tools.json`](../../.web-tools.json) and listed in the Map view's [Programs tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=programs); a program is defined in [CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

## Areas

| Area | Covers |
| --- | --- |
| Suite | what the tests are and what each protects, starting from web-tools' [`node/test/`](../../node/test/) and its registries [`docs/tests.csv`](../../docs/tests.csv) and [`docs/tests-authored.csv`](../../docs/tests-authored.csv), shown in the Map view's [Tests tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=tests) |
| Venues | which checks run in which [venue](../../docs/machines.md), such as GitHub's runners, the Lenovo laptop and Anthropic's cloud; who starts each check and why; and whether one check runs in more than one venue |

## Processes

A process is a recurring question or duty the program answers for. The program's standing session, which takes the program up with `/portable:programs testing` ([programs skill](../../skills/programs/SKILL.md)), answers each one as its subsection below says.

Before any process, the standing session reads the owner's rulings, the [notes](../../skills/notes/SKILL.md) addressed to `mehrlander/web-tools:programs/testing/README.md`, and names any source it could not read.

The program owns checking procedures and assesses whether the checks provide the required evidence. Development sessions supply intended behavior and changed paths, then apply the program's procedures.

| Process | Starts when |
| --- | --- |
| Pull request checks | the owner or a session asks why a pull request lacks a green check, failed a check, or ran in one venue and not another |
| Main status | the owner or a session asks whether main is green, or what is failing on it |
| Coverage | the owner or a session asks which automated checks guard a file, page, kit or component, or where a named check runs |
| Cost and selection | a change needs a checking plan, or observations need review for checking cost and missed failures |

### Pull request checks

Inputs: the repository and the pull request or branch. Read three sources, starting with the pull request:

- **Pull request checks on GitHub:** the pull request's check runs and workflow runs on its head commit separate a failed job from a workflow that never started. A workflow can also sit queued because the account's hosted-runner minutes are spent.
- **Lenovo check logs** ([venues](../../docs/machines.md)): [`state/pr-checks/`](https://github.com/mehrlander/web-tools-private/tree/background/state/pr-checks) and [`state/scheduled-daemon.json`](https://github.com/mehrlander/web-tools-private/blob/background/state/scheduled-daemon.json) on web-tools-private's `background` branch record `state`, `exit`, `took`, `where` and log output for each Lenovo leg. The legs are `verify-artifacts` in WSL and `windows-regressions` on Windows. `scheduled-daemon.json` also records when the daemon last polled.
- **Check declarations:** the repository's `.web-tools.json` (`checking` and `checks`), its workflow files under `.github/workflows/`, and [`scheduled-tasks.csv`](https://github.com/mehrlander/web-tools-private/blob/main/data/design/scheduled-tasks.csv) in web-tools-private state which venue is meant to run each check.

Return one line for each expected check leg on the head commit:

```
<check leg> · <venue> · passed | failed | queued | never started · <duration, or last daemon poll> · <pull request or commit[:8]> · <first failing step or log clue>
```

### Main status

Inputs: the repository, web-tools when unnamed. Judge main's newest code commit: the newest commit on main other than a reach commit. A reach commit, titled `tests: retain observed reach for <sha>`, is pushed by the `publish-observations` job of [`test.yml`](../../.github/workflows/test.yml) and starts no workflow run. Main's head is often a reach commit with no runs. Read three sources:

- **Main's commit history:** `git log main` names the newest code commit.
- **Main's workflow runs on GitHub:** the [runs on main](https://github.com/mehrlander/web-tools/actions?query=branch%3Amain) give each workflow's result on that commit. The workflow files under [`.github/workflows/`](../../.github/workflows/) say which workflows a push to main starts.
- **The public reach file:** [`data/tests/reach.json`](../../data/tests/reach.json) on main gives `checkout_sha`, `exit_code` and `finished_at` for the latest complete, passing full suite run on main. The `publish-observations` job writes it only after such a run. A `checkout_sha` older than the newest code commit means the newer run failed, has not finished or did not publish. That run's workflow page says which. The file covers the suite step alone. A later step of the `test` job, or another job, can fail while the file records a pass.

Return a verdict line, then one line for each workflow run on the newest code commit in the [Pull request checks](#pull-request-checks) format, then the reach line:

```
main · green | not green | unknown · <newest code commit[:8]>
reach.json · <checkout_sha[:8]> · <finished_at>
```

For a failing run on a pull request, use [Pull request checks](#pull-request-checks) instead.

### Coverage

Inputs: the repository and paths. Read three sources:

- **Test registries:** [`tests.csv`](../../docs/tests.csv) and [`tests-authored.csv`](../../docs/tests-authored.csv) in web-tools list each test file's `runner` (`suite` in `npm test`, or a named script run on demand) and what behavior the test file protects.
- **Surface registries:** [`components.csv`](../../docs/components.csv), [`kits.csv`](../../docs/kits.csv) and [`harness.csv`](../../docs/harness.csv) record `tested` status for web-tools files; in another repository, list that repository's test and `verify-*` scripts on disk.
- **Test files:** the matching files under [`node/test/`](../../node/test/) (with sandbox limits in [`testing.md`](../../docs/environment/testing.md)) or the target repository's check folder show which assertions reach the named path.

Return one line for each check that reaches the path, or one `unguarded` line when none does:

```
<check path> · suite | on-demand script | repo verify · <venue> · <what the check asserts on the path>
unguarded · <target path> · <nearest check surface>
```

When the question names a check instead of a path, read the check declarations listed under [Pull request checks](#pull-request-checks) and return one line for the check:

```
<check> · <venue> · <workflow, daemon task or command that starts it>
```

### Cost and selection

Inputs: a repository, revision or changed paths, and the intended behavior.

Settle the required evidence first, through Coverage: the behavior the existing assertions check and the cases they miss. Where a mutation audit (a deliberate break of the code under test) exists, name the assertion that caught the break.

Then weigh cost against the [measures](#measures). Compare only runs that match on source, runtime, installed dependencies, concurrency and mode. Each compared run must have exited cleanly with complete observations. Read costs from the [private dated run records](https://github.com/mehrlander/web-tools-private/tree/background/data/tests/runs) and observed dependencies from the public [reach snapshot](../../data/tests/reach.json).

For a local selection, `npm run test:diff -- --list` prints its baseline, the files it picks and why. Report where it falls back to the full suite and which tests have no observed reads. Its local history under `node/.test-observations/runs/` covers only commands run through it.

Return a checking plan with:

- the protected behavior and the test files that check it;
- missing assertions or venue checks;
- the selection procedure, with comparable observations and their limits.

Count a test as safe to omit only when the reach snapshot records every file it read and none is a changed path. Propose a selection experiment only when a full run of the same revision exists to compare it with. A change to the selection procedure itself is a proposed change to this file, through its [reviewers](#reviewers).

## Measures

Main's full runs retain observations under [`data/tests/`](https://github.com/mehrlander/web-tools-private/tree/background/data/tests) on web-tools-private's `background` branch. The latest summary is the program's measure source; dated run records permit comparisons within a venue and runtime. Canceled jobs can stop before writing a record; use workflow and job timings to assess that cost.

| Measure | Working means |
| --- | --- |
| M1: suite wall time, runner total elapsed time and accumulated process elapsed time | a proposed improvement reduces measured cost on comparable runs; accumulated process time includes overlapping waits and is not CPU time |
| M2: candidate selected files, their accumulated elapsed time and omitted failing files, compared with an actual full run | selective checking saves work while the full run supplies evidence about omitted failures; a passing comparison alone does not prove dependency completeness |
| M3: full runs inside sessions and their elapsed time | repeated full runs during work decline; currently only the new runner's ignored local history is available, with no complete session archive measure or central rollup |

The [selection pilot](https://github.com/mehrlander/web-tools-private/blob/main/tracker/tasks/test-selection-by-reach-p2xtc5.md) keeps full verification and evaluates observations before changing the normal testing instructions.

The Map view's Tests tab joins protection claims to observed dependencies and separately stamped costs; an observed read or a `tested` inventory flag does not establish that the assertions protect a behavior.

## Reviewers

A proposed change to a governed file goes to [owner-proxy](../../skills/agents/owner-proxy.md) and [peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it.
