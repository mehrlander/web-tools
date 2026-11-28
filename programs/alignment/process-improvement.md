# Process improvement

Use a process map to decide what to change, then compare the result with the starting condition. This guide connects the estate's existing maps, diagram methods and process experiments. The estate is the owner's repositories and the work organized through them.

Alignment keeps the connections between cases and resources. The program that owns a process keeps its operating instructions and decides how an accepted change enters practice.

## Cases

| Case | Question and trial |
| --- | --- |
| [Work channels](#work-channels) | Can queued work finish with fewer owner prompts? Test automatic Codex pickup and a draft-PR return. |
| [Critic review](#critic-review) | Can reviews stay traceable with less repetition? Test approved review changes on similar document edits. |

Both cases have visualizations. Their proposed process changes still need trials; a completed visualization does not establish an operational gain.

## Choose a view

| Reader's question | Useful view | Existing example or method |
| --- | --- | --- |
| Who hands work to whom? | Actor lanes with explicit handoffs | [Work channels](../../docs/prototypes/work-channels.html) |
| What happens next, including a return or retry? | Steps, branches and loops | [Flow](https://github.com/mehrlander/web-tools/pull/1463), proposed reusable viewer |
| What would change? | Current and proposed views at the same level of detail | [Flow's stacked Compare view](https://mehrlander.github.io/web-tools/pages/toss-render.html?top#gh=mehrlander/web-tools@356b884642e4:pages/flow.html#v=compare) on its branch |
| What belongs where? | Ownership matrix or dependency map | [Text boundaries](current/boundaries.html) |
| Which representation communicates the subject? | Competing concepts with a reader's selection | [Design Sprint](../../skills/design-sprint/SKILL.md) |
| Which production method gives useful results? | Shared tasks, visible outputs and explicit grading | [Diagram-method bake-off](https://github.com/mehrlander/web-tools-private/pull/228), under review |
| Where does time accumulate across delivery? | Flow with measured work time, waiting time and volume | [Value-stream mapping](https://www.lean.org/lexicon-terms/value-stream-mapping/) |

Use [page design loop](../../skills/page-design-loop/SKILL.md) to inspect and revise a page's information structure. Use the proposed [Inspection extension](https://github.com/mehrlander/web-tools/pull/1488) to compare visual outputs with their shared input and judgments. A method comparison and a choice among finished concepts answer different questions.

## Work through a change

1. **Name the problem and decision.** Identify the reader, the process boundary and the outcome that matters. Identify the program responsible for changing the process.
2. **Describe the starting condition.** Link the process instructions, records and map. Distinguish observed runs, implemented code, documented provider capabilities and proposed connections.
3. **Draw the proposed change.** Keep actors and step detail comparable with the starting view. State why the change should affect the named outcome.
4. **Try one bounded change.** Record the input, the route actually taken, the observations and any failed attempts. Compare similar work and keep the measure's definition consistent.
5. **Decide from the result.** Record whether to adopt, revise or stop the change, with the reason and evidence. When adopting, update the owning program's instructions and the maintained current map.

The [Testing program](../testing/README.md) supplies an existing example of measures and a bounded trial of a process change.

The [current-map contract](current/README.md) applies when a case becomes a maintained Alignment map. A dated exhibit remains a snapshot until its facts have data and a repeatable check. Keep proposals in [future/](future/).

## Work channels

**Decision:** choose how to start an assistant from a queued request. A request can wait for the owner to start its intended assistant; repository access alone does not establish automatic pickup or a completed return path.

[Sessions](../sessions/README.md) covers the automation that starts sessions and returns their work.

The [four-stage visualization](../../docs/prototypes/work-channels.html) compares Request, Wake, Run and Return across four assistants. Its 24 November 2026 snapshot predates shared tickets. The queue implementation inspected for this case supports the following routes:

| Assistant | Queue pickup | Result path |
| --- | --- | --- |
| Gemini | Lenovo daemon polls for Gemini errands and eligible shared tickets | Daemon files the result; a successful ticket returns a draft PR |
| Codex | Owner starts pickup of Codex errands or eligible shared tickets | Agent closes the request; a successful ticket returns a draft PR |
| Claude | Owner starts queue pickup in the selected venue for a Claude errand, or takes an eligible shared ticket | Agent closes the request; a successful ticket returns a draft PR |
| Grok Bot | Queue recipient and adapter not found in the inspected implementation | Queue return not established |

[Agent errands and tickets](https://github.com/mehrlander/web-tools-private/blob/0d44061837/sessions/tools/agent_errand.py) and the [daemon runner](https://github.com/mehrlander/web-tools-private/blob/0d44061837/sessions/tools/errand_runner.py) are the implementation sources. Shared tickets are owner requests eligible for Gemini, Claude and Codex, restricted by `open_to`; agent errands target a recipient and can specify a venue. The [recorded run methods](../../docs/run-methods.csv) include other wake mechanisms. Those mechanisms do not establish an automatic queue connection.

**Proposed change:** connect a Codex wake mechanism to existing ticket pickup and return. Claude can follow the same investigation. Grok first needs recipient support as well as wake and return adapters.

**First trial:** after a connection can start Codex from a queued ticket, compare one owner-started ticket with one automatically started ticket of similar scope. Use `open_to: ["codex"]` so Gemini cannot claim the test request. Each ticket makes a narrow, reversible fixture edit and ends in a draft PR. Trace the request through its claim to the result naming that PR. The pair checks the connection; a performance comparison needs repeated comparable requests.

Record request-to-claim time, claim-to-result time and owner prompts per completed request. Count failures, cancellations, duplicate executions and claims without a terminal result. Prefer a route that reduces owner prompts while preserving a traceable result and recovery from failure.

**Outcome:** the visualization and shared-ticket code have landed. The new automatic pickup and its trial remain proposed. No comparative timing or completion rate is recorded in this case.

## Critic review

**Decision:** test report provenance and the treatment of findings the main session keeps with a reason. The current review tool accepts report text supplied by the session; accepting that text does not establish which critic run produced it.

[Content](../content/README.md) covers the documentation review rules; [Sessions](../sessions/README.md) covers the user-call envelope and viewer.

[Doc Craft's Review](../../skills/doc-craft/SKILL.md#review), the [critic definition](../../skills/agents/peeves-critic.md) and the [review tool](../../skills/user-calls/user-call.py) state the current process: edit and commit the document, number the edits, run a fresh critic, record its report, answer findings, and repeat until PASS before asking the owner to approve the wording. A reason to keep a finding does not turn a failing critic verdict into a pass.

The [Flow comparison](https://mehrlander.github.io/web-tools/pages/toss-render.html?top#gh=mehrlander/web-tools@356b884642e4:pages/flow.html#v=compare) and its [example data](https://github.com/mehrlander/web-tools/blob/356b884642e4/pages/demos/flow-critic-review.json) show proposed changes: resolve the critic's actual run from a transcript, carry retained findings and reasons forward while their quoted text remains unchanged, rerun after the text changes, and finish when every finding inside an edit has an answer. The branch implements the viewer and its stacked comparison; the review implementation and stopping rule remain unchanged.

**First trial:** after an approved implementation exists, compare reviews of document edits of similar scope. Record critic runs, elapsed time, available token-use measurements, manually transferred reports and repeated findings on unchanged retained text. Check that each report resolves to its source run and each retained finding remains visible with its reason. Ask the owner whether the changed process preserves useful scrutiny before adopting it.

**Outcome:** [Flow](https://github.com/mehrlander/web-tools/pull/1463) is an open proposal. No operational before-and-after trial of the review processes has been recorded.

## Related maps and theory

- [The estate's pages](current/pages.md) and [Text boundaries](current/boundaries.html) describe structure and ownership. Those maps help locate a process without asserting a sequence or a performance problem.
- [Documentation kinds](https://github.com/mehrlander/web-tools-private/pull/227) explores classification. The [document-audit process](https://github.com/mehrlander/home/blob/main/projects/text/doc-audit/process/index.html) explores reusable steps and selectable recipes.
- The [Library](https://github.com/mehrlander/home/blob/main/projects/library/README.md) keeps outside studies. Its [Bertin and Mackinlay applications study](https://github.com/mehrlander/home/blob/main/projects/library/2026-10-16-what-bertin-and-mackinlay-say-about-expressing-content.md) addresses how visual form expresses relationships.
- Lean Enterprise Institute's [value-stream mapping](https://www.lean.org/lexicon-terms/value-stream-mapping/) connects current and target flows across delivery. Its [Plan, Do, Check, Act cycle](https://www.lean.org/lexicon-terms/pdca/) connects a proposed change to a trial, measured result and decision about future practice. The case procedure above adapts those ideas to the estate's work; the two initial diagrams are process comparisons, without a measured value-stream analysis.
