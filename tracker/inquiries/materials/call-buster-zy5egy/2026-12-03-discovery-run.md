# First run: the Discovery standing session's open calls

This record applies the draft [call-buster skill](../../../../skills/call-buster/SKILL.md) to four open [user calls](../../../../skills/user-calls/SKILL.md). The skill came out of the [call-buster inquiry](https://github.com/mehrlander/web-tools/blob/claude/call-buster-inquiry/tracker/inquiries/call-buster-zy5egy.md). The run took place on 2026-12-03, over the calls the Discovery standing session filed or carries. A user call is one question for the owner, kept as a JSON file in web-tools-private's [`user-calls/`](https://github.com/mehrlander/web-tools-private/tree/main/user-calls) folder and answered on its page in the Web Tools app. A standing session is the long-running Claude session that manages one program, here Discovery. Each call was read at the commits named under Evidence, together with the answers recorded on it so far and every open call on the same document. The run proposes changes to the calls; the calls stay as filed until you answer.

## Result

Four calls become three questions. Every call is reduced: you still answer part of it, but a smaller part. The patterns are the skill's checks, defined in its Checks table.

| Call | Verdict | Patterns | What is left |
| --- | --- | --- | --- |
| [Discovery charter](https://mehrlander.github.io/web-tools/pages/session.html#id=04ad1bc1&user-call=04ad1bc1-programs-discovery) | Reduce | Partly answered; Moved, not rewritten; Twin wording | One reworded sentence, plus the name pick below |
| [Bake-off name](https://mehrlander.github.io/web-tools/pages/session.html#id=8873f981&user-call=8873f981-bakeoff-name) | Reduce | A question inside a document under review | Joins the charter card as one pick |
| [Owner-proxy agent](https://mehrlander.github.io/web-tools/pages/session.html#id=8873f981&user-call=8873f981-owner-proxy-fit-pointer) | Reduce | Follows code or a ruling | Three edits, recommended as written |
| [Topic kinds and areas](https://mehrlander.github.io/web-tools/pages/session.html#id=8873f981&user-call=8873f981-topics-codebook) | Reduce | Waits on an unasked judgment | Two yes-or-no answers, with the sample they rest on |

## Cards

### 1. Discovery's charter: one sentence and one name

- **The questions.** (a) Approve the new quality rule below? (b) Keep the name "bake-off", or rename it "trial"?
- **What it is.** A program is a standing area of work, such as Discovery or Content. Each has a charter, its `README.md` under [`programs/`](https://github.com/mehrlander/web-tools/tree/main/programs). Until this week each also had a companion file, `manager.md`, holding the steps of its recurring processes. On 2026-12-03 you approved the plan to fold each `manager.md` into its charter ("Go ahead please"). Discovery's folded charter waits, unmerged, on [web-tools#1565](https://github.com/mehrlander/web-tools/pull/1565). A bake-off is Discovery's process for comparing methods by their output: several methods get the same task, or one method gets varied subjects, and you record a verdict on each output.
- **The new sentence.** It replaces "Assess quality only with detailed guidance from the owner. Where a task calls for assessment, present the outputs as clearly and conveniently as possible for the owner to judge." with: "Where a process calls for judging quality, such as which bake-off candidate did better, give the owner the outputs and their recorded properties and leave the verdict to the owner, unless the owner has stated criteria for that judgment."
- **Settled already.** On 2026-12-02 you confirmed the charter's other change, a row listing the case studies among Discovery's sources. Of `manager.md`'s 51 sentences, 45 moved word for word. Two of the other six are the old quality rule above. One became a bulleted list without a change of words.
  The remaining three of the six open the section of recurring processes. Content's charter opens its section with the same three sentences. One phrase differs: Discovery's say "takes the program up with", and Content's say "starts the program with". Content's charter has [its own open call](https://mehrlander.github.io/web-tools/pages/session.html#id=84a39b3f&user-call=84a39b3f-content-charter). If Discovery adopts Content's phrase, your answer on Content's opening covers Discovery's too.
- **Recommended.** (a) Approve, because the new sentence names when your judgment is needed: whenever you have not stated criteria. (b) "Trial", because a search of web-tools' [`docs/glossary/`](https://github.com/mehrlander/web-tools/tree/main/docs/glossary) and [`docs/vocabularies.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/vocabularies.csv) found no definition of "bake-off". The rename would touch four lines of the charter, two closed calls, a data file's title and a branch name. Against it: "bake-off" is familiar and in use.
- **If unanswered.** web-tools#1565 stays unmerged, and main keeps `manager.md` beside the charter. The name stays "bake-off".

### 2. The owner-proxy agent: three edits

- **The question.** Take these edits to the owner-proxy agent?
- **What it is.** The owner-proxy agent, [`skills/agents/owner-proxy.md`](https://github.com/mehrlander/web-tools/blob/main/skills/agents/owner-proxy.md), predicts your reaction to a draft before a session shows it to you. Today it comments on wording only.
- **The edits.**
  1. A new section: "**Fit first.** When the subject is a change to a document, or a message joining a thread, judge how it fits that document or thread before judging its wording. Use the outlining skill's assessment." Here a thread is a running exchange such as a pull request's comments. The assessment is [`skills/outlining/assessment.md`](https://github.com/mehrlander/web-tools/blob/main/skills/outlining/assessment.md). It asks seven questions of a whole document: its premise, scope, audience, level of detail, flow, organization and placement. Placement asks where the document belongs and how readers reach it.
  2. In the agent's report, findings about fit come before points on wording.
  3. A finding may cite one of the seven questions as its source.
- **Settled already.** On 2026-11-27 you asked that the agent point to a skill rather than define its own questions; [the commit that added the pointer](https://github.com/mehrlander/web-tools/commit/b1d6d812c) records the request.
- **Recommended.** Take, because the edits carry out that request.
- **If unanswered.** The agent keeps commenting on wording only.

### 3. Gemini's topic tags: keep the kinds, split one area?

- **The questions.** (a) Keep the four kinds Gemini gives each topic? (b) Split the Budget DRS area?
- **What it is.** Gemini, running on your Lenovo, reads each session and names its topics. The Topics view, a planned page in the Web Tools app, will group topics by Gemini's tags.
  - A stretch is a run of consecutive turns on one subject. One topic can span several stretches in a session.
  - Gemini tags each stretch with a topic name, a kind, and an area.
  - An area is a subject group from a fixed list of 48, such as Budget DRS or Map view. Budget DRS is the largest, with 828 stretches. The next largest, Docs and registries, has 272.
  - The kinds, as Gemini's prompt defines them, with stretch counts: `improve`, a change to something that existed, 1,485; `new`, something that did not exist, 1,356; `explore`, a question or design discussion that changed nothing, 928; `fix`, something broken made to work, 357.
- **The sample.** Whether names mean something on their own bears on both answers, and no call has asked you to judge it. Forty names, each from a different area within its kind. The four from Budget DRS are marked ★.
  - `new`: Data view split links on note surfaces; Cloud environment check; ★ Benefits view with ACFR reader; Page building guide in showing.md; Design sprint skill; Fab claims extraction in pilot; Fifty-state pension catalog; Custom touch selection handles; Slug addressing and fragment routing; Watch tab in Map view.
  - `improve`: Constellation repo roles and PR readiness; Showing runtime boundaries and versioning; Tending principles; ★ Canonical vocabulary and diverges flag; Markdown aim icon and header layout; Authored rubric and intake files; Single change containers in md-diff; Idle session prods; Em-dash rule moved from policy to peeve; PDF inspect pinch-zoom and touch.
  - `fix`: Life journal export dates clamp; Stale guidance crosswalk comments; Pages-shots public sibling guard; Gemini summary reliability; Wide table horizontal scroll; Shallow clone guidance in in-flight skill; Source manifest untracked PDF handling; ★ Budget DRS build defect fixes; Orphan detection in shortcut tools; Tend skill diff comments instruction.
  - `explore`: ★ Budget-drs submittal package status; Playwright session closure approval; UI codebook jobs hierarchy; Usage reset time; Shell parameter and chrome naming; ButtonsLinks tool definition; CORE PAM decision package scripts; Proposals mode for documentation diffs; CFL adjustments for CL FT and RDX; SEIU 775 Secure Retirement Trust slides.
- **Settled already.** Counted once per session, there are 3,488 distinct topics. Of their names, 4.4% contain a file name, path, number, session id or code term. The rest rely on their wording alone.
- **Recommended.** (a) Keep the four kinds, because each separates a different kind of work and each holds hundreds of stretches. If no, name the kind that misfits and Discovery proposes a replacement. (b) Split Budget DRS. It holds a fifth of all stretches, so choosing it narrows a search too little. If you say yes, Discovery drafts the sub-areas for your review. If the names above read poorly to you, say so too: a split helps less when names cannot be scanned.
- **If unanswered.** Gemini keeps tagging as it does now, and the design of the Topics view waits.

## Evidence

- Discovery charter, at [the branch's README](https://github.com/mehrlander/web-tools/blob/c412074ea/programs/discovery/README.md): the recorded answers hold one `confirmed`, for the Case studies row. The sentence counts compare main's `programs/discovery/manager.md` with this README. The opening comparison is against [Content's charter](https://github.com/mehrlander/web-tools/blob/40be1de6f/programs/content/README.md) at that commit; this call already lists Content's call as a dependency.
- Bake-off name: the term sits at lines 20, 25, 43 and 45 of the branch's README, linked above. The case study [term out of context](https://github.com/mehrlander/web-tools-private/blob/claude/case-studies/research/case-studies/2026-11-30-term-out-of-context.md) holds that a question about a document under review belongs in that document's call.
- Owner-proxy agent, at [the branch's file](https://github.com/mehrlander/web-tools/blob/a51acb664/skills/agents/owner-proxy.md): the diff against main adds a four-line section and changes two lines, six lines in all. The 2026-11-27 request is recorded in [the commit that made the pointer](https://github.com/mehrlander/web-tools/commit/b1d6d812c).
- Topic codebook: the call's own reason reads "keeping it has a case until names are judged", and no call asked for that judgment. The counts come from the inquiry's tally of kinds and areas, [`codebook.md`](https://github.com/mehrlander/web-tools/blob/main/tracker/inquiries/materials/topics-view-b7jhda/codebook.md), which counts stretches, and [`qualification.md`](https://github.com/mehrlander/web-tools/blob/claude/topics-q2-4/tracker/inquiries/materials/topics-view-b7jhda/qualification.md) on [web-tools#1726](https://github.com/mehrlander/web-tools/pull/1726), which counts distinct topics and draws the sample. The kind definitions are from Gemini's prompt, [`followup_prompt.md`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/followup_prompt.md) in web-tools-private.

## What the run taught

- **Most reductions came from reading across calls.** Three of the four came from other open calls and the inquiry records, not from the call itself. A run limited to one call misses them.
- **Three patterns were new.** Twin wording, moved not rewritten, and waits on an unasked judgment were absent from the inquiry's survey. That survey drew ten patterns from 15 open items.
- **A card must carry its material.** A card that links to the sentence, edit or sample under judgment, or uses a term it does not define, cannot be answered from a phone. The skill's card section now requires both on the card.
- **One check is mechanical.** The sentence comparison took a ten-line script, which suits a command in [`user-call.py`](../../../../skills/user-calls/user-call.py) over a call's edits.
- **This run graded its own calls.** The session that filed the calls also ran the checks. The next run should go to an agent with no part in filing the calls, to test whether the reductions hold.
- **Every call was reduced, none closed.** These calls are a day old and passed a critic's review when filed. The survey's closable items were weeks old. An older queue may give more to close; that is untested.
