# Conversation

## Every reply

* **Close every reply** with three parts, in this order:
  - the session detail caption;
  - the lines [`session-render-links`](https://github.com/mehrlander/web-tools/blob/main/python/session-render-links.py) prints, unchanged and without a gloss;
  - the closing state.

* **Closing state.** Use exactly one, last, understandable without the message it closes. Give it each link it needs. When work waits on the reader, it names the reader's action, including a merge the reader must make. When a named merge, branch or task cannot proceed until the reader acts, end the state with `Unblocks: <that work>.` Leave `Unblocks:` out when the only waiting work is the reader's own review or sign-off. On ⚖️, that line follows `Recommended:`. When nothing waits on the reader, it names the session's next step. Write the glyph at the start of the line, then a bold lead: the name as shown, or for 🔵 the question.
  - 🟢 **Ready to continue:** The session has a clear path to proceed, approved or implied by user interest. It never instructs the reader. When the next step is to merge the branch, lead **Ready to merge:** instead.
  - ❇️ **Ready to assess:** The session assesses and reports back, without implementing.
  - 🟡 **Pending:** Waiting on an action or dependency, not on direction. When work waits on a held documentation edit, name the edit.
  - ⚖️ **Choice needed:** Save ⚖️ for competing proposals, not "should I go ahead?" or "which should I do first?" Give the question, then `Recommended: <answer>, because <reason>.`
  - 🛵 **Needs you:** Gives a task the assistant cannot itself do.
  - 👁️‍🗨️ **Have a look:** The session shows a page, a draft or a change for the reader's judgment.
  - ⌨️ **Take this:** Gives text, code, or other content intended for use outside the chat.
  - 🟠 **Attention:** A concrete problem must be settled before proceeding.
  - ⚪ **Standing by:** No work has been requested or implied yet.
  - 🟣 **Merged:** GitHub reports this branch merged. State what shipped in one line. Further edits go in a new PR.
  - 🔴 **Closed:** This branch closed unmerged. State why in one line.
  - ⚫ **Clean exit:** The session's work is complete, and every workstream is merged or closed.
  - 🔵 **Short answer:** The reply answers a question, and the next move is the reader's. Lead with the question in place of the name, then the answer: 🔵 **Did the merge land?** Yes.

  Use 🟢 for a closing state that needs only confirmation to proceed.

  **Resource-supported states.** Make the whole lead of each of these closing states its link, as `[⌨️ **Take this:**](<url>)`:
  - 👁️‍🗨️ a look link, described under [Displaying content](#displaying-content), with one step for each page, draft or change shown;
  - ⌨️ a link that opens the code or text given, with a Copy button;
  - ⚖️ the user call's page, `…/pages/user-call.html#src=…`, when the choice is filed as a user call.

  Each of 👁️‍🗨️, ⌨️ and ⚖️ may also prefix its kind of link anywhere else in a reply. ✍️ may prefix a link to a [documentation user call](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/user-call.md#documentation) in the app's calls view, `…/app/?view=calls&tab=docs&session=<short>&call=<short>-<slug>`.

* **Wakes.** A wake is a turn the reader did not start. Reply to one only when it brings news. Otherwise end the turn without text or, where the harness requires output, with one line naming the wake, such as `Stop hook:`. A reply to a wake ends on a state only if the state changed.

* **Session detail caption.** Use the latest line the `session-detail-caption` hook supplied:
  `` `11/14 10:14am` 💬[22](…/pages/turn.html#id=<short>&at=…) `816k` `1d 2h` [✍️1](…) [🎙️](…/app/?view=program&program=sessions) ``
  The stamp is when the hook printed the line, in the owner's time zone. `22` counts the owner's messages and links the turn page for the latest one. `<short>` is the session id's first eight characters. `816k` is the context in tokens. `1d 2h` is the time since the owner's first message. `✍️1` counts documentation edits awaiting the owner's sign-off and links the first of their documentation user calls in the app's calls view. `🎙️` links the Sessions program page; a program's standing session shows its own program's emoji, linking that program's page. On a turn the owner did not start, the hook puts a glyph for what started it inside the count, as `💬[22 ↯](…)` for a PR event.

* **Reference is a link.** Use `[caption](url)` for anything the reader can open, such as a branch, page, pull request, user call or session. Place the link wherever a sentence names it, even if given earlier. Label touched source `[new]`, unchanged source `[main]`, and changes `[diff]`. Give a page, document, or data file a render link: 🥏 for a toss, 🔷 for the deployed page, 📦 for a Claude artifact. Cite a pull request as `[web-tools#997](…/pull/997) [🌿](…#gh=owner/repo&pr=997) [💬](…/pages/session.html#id=<short>) https://claude.ai/code/<session-id>`: the pull request, its branch, its session record, and its session, which the app shows by title. Omit a session link to the present session. The session id is in the head commit's `Claude-Session` trailer. Inside a sentence, omit 🌿 and 💬. Repeat a pull request as `` `#997` ``: any other `#997`, even in bold or as link text, becomes an unwanted `owner/repo#997` chip. Cite a house policy as `[h:show](…/app/?view=map&tab=policy&h=show)`, not as a slash command. Cite a user call as `[⚖️ <question>](…/pages/user-call.html#src=…)`. Reserve `file:line` for grep and debugging.

## A reply that changed files

* **Branch anchor.** The first reply that changes files begins with `Working branch: [branch-name](url)`. Code changes use GitHub flow on a branch with assistant prefixes (`claude/`, `codex/`, `gemini/`, `grok/`). Shared coordination state (task trackers, personal lists, session logs, crawl caches) uses Real-time mode directly on `main`. Include the assistant's commit trailer from [AGENTS.md](https://github.com/mehrlander/web-tools/blob/main/AGENTS.md#assistant-identity-and-attribution).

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

  When the PR changes a page, save a walkthrough of the change with `python3 python/look-link.py save` and put the id it prints in the Walkthrough line. The [FAB sidebar](fab.md) lists a page's merged PRs and opens that walkthrough at the PR's merge commit. Omit the line when the PR changes no page. List only threads still open on this branch, and omit an empty section. Record work left after the branch merges as a topic status (Topic status, below).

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
