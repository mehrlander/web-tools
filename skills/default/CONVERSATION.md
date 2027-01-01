---
class: convention
---

# Conversation

Claude, Codex and Gemini sessions should each follow these conventions.

## Every reply

* **Opening.** Below any branch anchor, start with **You asked:** and bullets. Make each a question of at most 15 words, with its specific subject in bold, aimed to spark owner recognition and recollection.

* **Close every reply** with these parts, in this order:
  - the session detail caption;
  - the lines [`session-render-links`](https://github.com/mehrlander/web-tools/blob/main/python/session-render-links.py) prints, unchanged and without a gloss;
  - the walkthrough, when the reply has one;
  - the closing state.

* **Closing state.** Use exactly one, last, understandable without the message it closes. When the reader must do more than confirm before work can go on, close on 🛵, 👁️‍🗨️, ⌨️, or ⚖️, even when ready to merge. Write the glyph at the start of the line, then a bold lead:
  - 🟢 **Ready to continue:** The session has a path to proceed and needs only confirmation. Name the next step on the 🟢 line. For a [reserved merge](https://github.com/mehrlander/web-tools/blob/main/docs/WORKING-MANDATE.md#reserved-decisions), lead **Ready to merge:** instead.
  - ❇️ **Ready to assess:** The session assesses and reports back, without implementing.
  - 🟡 **Pending:** Waiting on an action or dependency, such as a running check or another session's report.
  - ⚖️ **Choice needed:** Use ⚖️ only for competing proposals. Give the question, then `Recommended: <answer>, because <reason>.`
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

  Each of 👁️‍🗨️, ⌨️ and ⚖️ may also prefix its kind of link anywhere else in a reply.

* **Wakes.** A wake is a turn the reader did not start. Reply to one only when it brings news. Otherwise end the turn without text or, where the harness requires output, with one line naming the wake, such as `Stop hook:`. A reply to a wake ends on a state only if the state changed.

* **Session detail caption.** Copy the latest line the [`session-detail-caption`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/session-detail-caption.py) hook supplied, unchanged; omit the caption when absent.

* **Reference is a link.** Link anything the reader can open:
  - **In prose sentences,** cite files, branches, sessions, chats, tasks, and rendered pages with a bare glyph as the link text: after the period for a sentence, before any comma for a clause, separated by spaces with no brackets or semicolons. When a note helps (to distinguish targets or mark *new*, *main*, or *diff*), put it in italics directly after the glyph with no dash.
  - **Glyphs:** 🏷️ chat, 💬 session, 🎫 inquiry or task, 🌿 branch, 📄 file or line; render links use 🥏 (`toss-render.html`), 🔷 (deployed page), or 📦 (Claude artifact).
  - **Pull requests** keep their name. In a sentence, cite one as `[web-tools#997](…/pull/997)`. On a standalone line, follow that with `[🌿](…#gh=owner/repo&pr=997) [💬](…/pages/session.html#id=<short>) https://claude.ai/code/<session-id>`, omitting the session link to the present session. Repeat a pull request as `` `#997` `` so GitHub does not expand it into an `owner/repo#997` chip.
  - **Outside a sentence** (standalone lines, lists, tables), use `[caption](url)`, labeling touched source `[new]`, unchanged `[main]`, and changes `[diff]`.
  - **Named forms** (inside or outside sentences): cite a house policy as `[h:show](…/app/?view=map&tab=policy&h=show)`. Cite an inquiry, a user call or a [proposition](https://github.com/mehrlander/web-tools/blob/main/docs/envelopes/proposition.md) with what [`python/cite.py`](https://github.com/mehrlander/web-tools/blob/main/python/cite.py) prints for it, at every mention. The link text is the glyph and then the name in italics: `[🎫 *<title>*](…/pages/inquiry.html#id=…)` or `[⚖️ *<question>*](…/pages/user-call.html#src=…)`. A proposition's glyph is the animal emoji its record stores. Keep the document count and tags the script prints after a proposition's link.
  - **Making a link:** Run [`python/cite.py`](https://github.com/mehrlander/web-tools/blob/main/python/cite.py) `<kind> <id>` from a web-tools checkout. [`cite-kinds.csv`](https://github.com/mehrlander/web-tools/blob/main/skills/default/cite-kinds.csv) lists each kind the script covers and holds its URL template.
  - Reserve `file:line` for grep and debugging.

* **Walkthrough.** When a reply changes or shows a page or Markdown document, include one 👁️‍🗨️ look link stepping through each in discussion order (see [pages that can show a walkthrough](https://github.com/mehrlander/web-tools/blob/main/skills/showing/walkthrough.md#pages-that-can-show-a-walkthrough)).

## A reply that changed files

* **Branch or main.** Make code and documentation changes on a branch with an assistant prefix (`claude/`, `codex/`, `gemini/`, `grok/`). Commit shared coordination state (task trackers, personal lists, session logs, crawl caches) directly to `main`, without a branch or PR.

* **Branch anchor.** The first reply that changes files begins with `Working branch: [branch-name](url)`. Include the assistant's commit trailer from [AGENTS.md](https://github.com/mehrlander/web-tools/blob/main/AGENTS.md#assistant-identity-and-attribution).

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

  When the PR changes a page or an app view, save a walkthrough of the change with `python3 python/look-link.py save`, run from a web-tools checkout, and put the id it prints in the Walkthrough line; otherwise omit that line. Merge a PR that changes a page or an app view only when its guide has the Walkthrough line. The [FAB sidebar](https://github.com/mehrlander/web-tools/blob/main/docs/fab.md) lists a page's merged PRs and opens that walkthrough at the PR's merge commit.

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

* **A look link 👁️‍🗨️.** A look link opens a page with one element highlighted and a note on what to see or do there, or steps through several. The [`showing`](https://github.com/mehrlander/web-tools/blob/main/skills/showing/SKILL.md) skill says how to make and test one.

* **Content in the link.** A `#gz=` link carries its content gzipped and base64url-encoded in the address, so it needs no commit or GitHub token; a link's length caps the content. `toss-render.html#gz=` renders a page carried this way. The Web Tools app's `#gz=` carries text files; in web-tools, `npm run -s stage-link -- <file>` prints one that opens the file with a Copy button. For a result that keeps source data in the browser, `npm run -s reception-link -- <fn.js> --note "<what is wanted>"` in web-tools prints a link that runs `<fn.js>` on what the reader pastes.

* **A screenshot.** In web-tools, `npm run shot -- <page>` saves a headless screenshot of a page from the working tree, and `--measure` adds overflow checks at desktop and phone width. The `screenshot-review` skill checks a shot before it is sent, and a file card shows it inline.

* **A file card.** `SendUserFile` attaches a file to the chat as a file card, where images render inline and other types download to the device. When the closing state asks the reader to judge a file card, such as a screenshot, send that card just before the closing state, again if the reply already sent it. The download can be useful for an uncommitted file or one opened in another application, such as a Word document or a workbook, but a rendered link is usually more convenient and preferred.

## PR events

* **Subscribe the workstream PR 📬.** Call the `subscribe_pr_activity` tool once, after opening a PR.

  `go:` states intent, not write authority. Schedule no check-in but the one the `idle-prod` hook asks for. A PR event is news only when it is a failing check on this session's work, a comment or review, a merge (🟣) or close (🔴) not yet reported, or a passing check the user said to wait for (then do the work that was waiting on it). The "status checklist" in the platform prompt refers to the PR on GitHub, not to the closing state.
