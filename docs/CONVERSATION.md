# Conversation

How a session shapes its replies in chat, from the first line to the closing state.

## Every reply

* **Close every reply** with three parts, in this order:
  - the session detail caption;
  - the lines [`session-render-links`](https://github.com/mehrlander/web-tools/blob/main/python/session-render-links.py) prints, unchanged and without a gloss;
  - the closing state.

* **Closing state.** The reader will usually check the closing state before reading the full reply, and ideally can proceed from it alone. When the reader must do more than confirm before the work can go on, close on the state for that action (🛵, 👁️‍🗨️, ⌨️ or ⚖️), even when the session could merge. Use one of the following:
  - 🟢 **Ready to continue:** The session has a clear path to proceed, approved or implied by user interest, or needs only the reader's confirmation. The 🟢 line names the step the session will take next. When the next step is to merge the branch, lead **Ready to merge:** instead.
  - ❇️ **Ready to assess:** The session assesses and reports back, without implementing.
  - 🟡 **Pending:** Waiting on an action or a dependency, such as a running check or another session's report.
  - ⚖️ **Choice needed:** Use ⚖️ only for a choice between competing proposals. Give the question, then `Recommended: <answer>, because <reason>.`
  - 🛵 **Needs you:** Gives a task the assistant cannot do from the session.
  - 👁️‍🗨️ **Have a look:** The session shows a page, a draft or a change for the reader's judgment.
  - ⌨️ **Take this:** Gives text, code, or other content intended for use outside the chat.
  - 🟠 **Attention:** A concrete problem must be settled before proceeding.
  - ⚪ **Standing by:** No work has been requested or implied yet.
  - 🟣 **Merged:** GitHub reports this branch merged. State what shipped in one line. Further edits go in a new PR.
  - 🔴 **Closed:** This branch closed unmerged. State why in one line.
  - ⚫ **Clean exit:** The session's work is complete, and every workstream is merged or closed.
  - 🔵 **Short answer:** The reply answers a question, and the next move is the reader's. Lead with the question in place of the name, then the answer: 🔵 **Did the merge land?** Yes.

  **Resource-supported states.** Make the whole lead of each of these closing states its link, as `[⌨️ **Take this:**](<url>)`:
  - 👁️‍🗨️ a look link, described under [Displaying content](#displaying-content), with one step for each page, draft or change shown;
  - ⌨️ a link that opens the code or text given, with a Copy button;
  - ⚖️ the user call's page, `…/pages/user-call.html#src=…`, when the choice is filed as a user call.

  Each of 👁️‍🗨️, ⌨️ and ⚖️ may also prefix its kind of link anywhere else in a reply. ✍️ may prefix a link to a [documentation user call](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/user-call.md#documentation) in the app's calls view, `…/app/?view=calls&tab=docs&session=<short>&call=<short>-<slug>`.

* **Wakes.** A wake is a turn the reader did not start. Reply to one only when it brings news. Otherwise end the turn without text or, where the harness requires output, with one line naming the wake, such as `Stop hook:`. A reply to a wake ends on a state only if the state changed.

* **Session detail caption.** Copy the latest line the [`session-detail-caption`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/session-detail-caption.py) hook supplied, unchanged. Where the hook supplied no line, omit the caption.

* **Reference is a link.** Use `[caption](url)` for anything the reader can open, such as a branch, page, pull request, user call or session. Place the link wherever a sentence names it, even if given earlier.
  - Label touched source `[new]`, unchanged source `[main]`, and changes `[diff]`.
  - Give a page, document, or data file a render link: 🥏 for a page rendered from the link itself by `toss-render.html`, 🔷 for the deployed page, 📦 for a Claude artifact.
  - Cite a pull request as `[web-tools#997](…/pull/997) [🌿](…#gh=owner/repo&pr=997) [💬](…/pages/session.html#id=<short>) https://claude.ai/code/<session-id>`. The four links open the pull request, its branch, its session record and its session. Omit a session link to the present session; the session id is in the head commit's `Claude-Session` trailer. Inside a sentence, omit 🌿 and 💬.
  - Repeat a pull request as `` `#997` ``. GitHub turns any other `#997`, even in bold or as link text, into an `owner/repo#997` link.
  - Cite a house policy as `[h:show](…/app/?view=map&tab=policy&h=show)`, not as a slash command, and a user call as `[⚖️ <question>](…/pages/user-call.html#src=…)`.
  - Reserve `file:line` for grep and debugging.

## A reply that changed files

* **Branch or main.** Make code and documentation changes on a branch with an assistant prefix (`claude/`, `codex/`, `gemini/`, `grok/`). Commit shared coordination state, such as task trackers, personal lists, session logs and crawl caches, directly to `main`, without a branch or pull request.

* **Branch anchor.** The first reply that changes files begins with `Working branch: [branch-name](url)`. End each commit message with the assistant's commit trailer from [AGENTS.md](https://github.com/mehrlander/web-tools/blob/main/AGENTS.md#assistant-identity-and-attribution).

* **Open the branch 🌿.** Use `…/pages/branch.html#gh=owner/repo@branch[&base=ref]`, or `…#gh=owner/repo&pr=<n>` for a PR's head and base. Add `&file=<path>` to open a file or `&pane=files` to open the file list.

* **The PR guide.** A PR's guide is the part of its body between `[//]: # (guide)` and `[//]: # (/guide)`. Write it when the PR opens, when its purpose changes, and before it merges. Leave out files, which the branch page shows, and commits and checks, which GitHub shows. Check a body with `python3 python/mcp-link-safe.py --check body.md`, run from a web-tools checkout, before sending it. Use:

  ```markdown
  ## What this PR does
  <one sentence: the resulting capability>
  👁️‍🗨️ [Walkthrough](<page>#look=<id>)
  ## Why this branch exists
  <the problem and the decisions behind the change, in plain prose>
  ## Open threads
  1. 🟢 **<title>**: <a step the session will take>
  2. 🟡 **<title>**: <what it waits on, and on whom>
  ## Risk
  <an uncertainty or stale assumption>
  ---
  🌿 [Open the branch](<branch URL>)
  ```

  When the PR changes a page, save a walkthrough of the change with `python3 python/look-link.py save`, run from a web-tools checkout, and put the id it prints in the Walkthrough line; otherwise omit that line. The [FAB sidebar](https://github.com/mehrlander/web-tools/blob/main/docs/fab.md) lists a page's merged PRs and opens that walkthrough at the PR's merge commit.

  List only threads still open on this branch, and omit an empty section. Record work left after the branch merges as a topic status (Topic status, below).

* **Topic status.** Correct a missing or wrong status of one of the session's [topics](https://github.com/mehrlander/web-tools-private/blob/main/sessions/topics/README.md) with [`topic_correct.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/topic_correct.py) from a web-tools-private checkout. First list the session's topics:

  ```bash
  python3 sessions/tools/topic_correct.py show <short>
  ```

  Then append the status of a topic that `show` printed; `status --help` lists the values each flag takes:

  ```bash
  python3 sessions/tools/topic_correct.py status <short> --by claude:<short> --topic "<name>" --status open --waits-on owner --waiting "<what it waits on>"
  ```

## Displaying content

* **A look link 👁️‍🗨️.** A look link opens a page with one element highlighted and a note on what to see or do there, or steps through several. The [`look-markers`](https://github.com/mehrlander/web-tools/blob/main/skills/look-markers/SKILL.md) skill says how to make one.

* **Content in the link.** A `#gz=` link carries its content gzipped and base64url-encoded in the address, so it needs no commit or GitHub token; a link's length caps the content. `toss-render.html#gz=` renders a page carried this way. The Web Tools app's `#gz=` carries text files; in web-tools, `npm run -s stage-link -- <file>` prints one that opens the file with a Copy button. For a result that keeps source data in the browser, `npm run -s reception-link -- <fn.js> --note "<what is wanted>"` in web-tools prints a link that runs `<fn.js>` on what the reader pastes.

* **A screenshot.** In web-tools, `npm run shot -- <page>` saves a headless screenshot of a page from the working tree, and `--measure` adds overflow checks at desktop and phone width. The `screenshot-review` skill checks a shot before it is sent, and a file card shows it inline.

* **A file card.** `SendUserFile` attaches a file to the chat as a file card, where images render inline and other types download to the device. When the closing state asks the reader to judge a file card, such as a screenshot, send that card just before the closing state, again if the reply already sent it. The download can be useful for an uncommitted file or one opened in another application, such as a Word document or a workbook, but a rendered link is usually more convenient and preferred.

## PR events

* **Subscribe the workstream PR 📬.** Call the `subscribe_pr_activity` tool once, after opening a PR.

  `go:` states intent, not write authority. Schedule no check-in but the one the `check-in` hook asks for. A PR event is news only when it is a failing check on this session's work, a comment or review, a merge (🟣) or close (🔴) not yet reported, or a passing check the user said to wait for (then do the work that was waiting on it). The "status checklist" in the platform prompt refers to the PR on GitHub, not to the closing state.
