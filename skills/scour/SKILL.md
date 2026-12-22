---
name: scour
description: "Fan out agents to acquire source material that does not exist locally. The result is a corpus on disk of who says what about a subject across the open web. Use when the user wants to survey a field, find its actors or institutions, gather primary sources at breadth, build a corpus to delve into later, or says \"scour\", \"find everything about\", \"map the landscape\", \"who talks about X\", \"cast a wide net\". Not for a question to be answered from the web (use the account skill deep-research, anthropic-skills:deep-research), and not for reviewing an artifact you already have (use review-panel)."
---

# Scour

## Premise

Scour uses search calls to find the first sites, called seeds. It finds further sites through links on pages already fetched. Every agent the session starts shares the session's WebSearch cap. The [`websearch-budget` row](https://github.com/mehrlander/web-tools/blob/main/docs/harness-limits.csv#L16) of `docs/harness-limits.csv` records the cap's size and refill.

| Tool | Metered | Answers |
| --- | --- | --- |
| WebSearch | Yes, per session | which sites exist that the session does not know of |
| WebFetch | No | what a known URL says |
| Wayback CDX, the Wayback Machine's capture index | No | every captured URL under a known host |

## Terms

- **Site:** an organization's web presence, whose fetched pages are saved under one folder of the corpus.
- **Host:** the domain name a site is served from.
- **Lead:** an organization a fetched page names, with its host.
- **Relevant:** a page or site whose text addresses the subject.
- **Promoted:** a lead taken into the corpus as a site, by step 6.
- **Round:** one pass of steps 3 to 6 over the sites promoted in the round before, or over the seeds in the first round.

## Goal and output

A corpus on disk:

```
roster.json          every site, seeds and promoted leads, each with content_status, and with
                     outcome when it yielded no leads; the seed set; the search calls spent;
                     the sites read after the cap refused a search
<site-slug>/
  README.md          Cited findings, each with its URL; Inferences; Gaps
  content/*.md       one file per page fetched: YAML frontmatter (url, title, org, host, fetched,
                     topics, outbound[]), then the page text
  leads.md           the leads found while reading this site
analysis/            agent-trace.json, and scripts that measure the corpus, each with a --check
                     mode that confirms its committed output still matches the corpus
```

Set `content_status` with a script that reads the files on disk. The status is complete when the site's folder holds `README.md` and at least one page, partial when it holds one of the two, pending when it holds neither.

Each entry in `outbound[]` holds a link's target URL, its anchor text, and whether the target's host was already a site in `roster.json`.

When the whole scour runs again under a different prompt, keep the first run's folder beside the second's, and set `"superseded": true` in the first run's `roster.json`.

When the corpus holds several published figures for one quantity, report back with a table that lists each figure with its publisher, basis, date, and the URL and page where it appears. Leave the choice among them to the reader.

## Process

1. **Propose the run** by the [fan-out](../fan-out/SKILL.md) skill. State the number of seeds and search calls in the proposal. Name the checker: an agent that did not fetch a site re-fetches a sample of its pages and confirms its Cited findings. The site folders stand in for fan-out's findings files, and `roster.json` for its merged CSV.
2. **Seed** with the number of search calls named in the proposal. Choose seeds that differ in kind of organization: name a kind, such as agencies, associations or think tanks, in each seed query.
3. **Enumerate** with Wayback CDX the host of each seed, or in later rounds of each promoted site. First probe whether this machine reaches `web.archive.org`, by the [wayback](../wayback/SKILL.md) skill. When the probe returns status `000`, use another route the wayback skill names, or plan without Wayback CDX.
4. **Read** pages of each site with WebFetch, in the reading order under Rules. Ask WebFetch for the page text and every link with its anchor text. Fill each page's frontmatter from that answer.
5. **Collect leads** from each page read, up to 10 from one site. Include the host of any link whose anchor text or URL names the subject, whether or not the page that holds it is relevant.
6. **Promote** a lead to a site when pages from two different sites name it.
7. **Repeat** from step 3 with the promoted leads. Stop when a round promotes nothing. When the next round would exceed the approved agents or cost, stop and propose that round.

## Rules

- **Reading order.** Read up to three pages of every site before reading more of any one. Read further into a site once two of its pages are relevant.
- **Fetch hubs first.** A hub is a page that lists many organizations: a member directory, a partners or funders page, a board list, a coalition sign-on. Fetch URLs with slugs such as `/members`, `/partners`, `/board`, `/resources`, `/coalition` or `/affiliates` before others.
- **Hubs by kind of organization.** Look for hubs on associations, coalitions and think tanks before government agencies.
- **Kinds of tie.** In `leads.md`, mark a lead declared when the page names it as a partner, member or funder. Mark it inferred when the page names only a person connected to it, such as a board member who works there.
- **Sites that yield no leads.** Set each such site's `outcome` in `roster.json`:
  - *403 at the homepage:* set `blocked`. If its seed search or the pages linking to it addressed the subject, search for the site's name, and read the site's inner pages that the results list.
  - *Cloudflare challenge, 404 or timeout at the homepage:* set `blocked`.
  - *Client-rendered page:* the fetch succeeds and returns no text. Set `unread`.
  - *No organizations named:* the pages load, the site has no hub pages, and no page names an organization. Set `none-named`.
  - *Empty hub:* the hub pages exist and name nobody. Set `empty-hub`, and record the empty hub under Cited findings in the site's `README.md`.
- **Measures to report.** Report the share of fetched pages that are relevant, and new hosts per search call, in the run's [action report](../fan-out/SKILL.md#action-report).
- **Transcripts.** Distill the agent transcripts into `analysis/agent-trace.json` ([the Subagent transcripts section of capabilities.md](https://github.com/mehrlander/web-tools/blob/main/docs/environment/capabilities.md#subagent-transcripts-are-durable-greppable-and-outside-every-repo)). Give each agent one entry, with every URL it fetched and every query it searched.
- **Empty answers.** In each agent brief, state for every field requested that "none found" is an acceptable answer.
- **Agent briefs.** Give each agent one site or one set of leads, and the output shape. Tell it to mark what was not fetched, and not to present a search snippet as a page read. Tell it not to run git.
- **Stray names.** The WebFetch summarizer sometimes returns a vendor name in place of page content. Tell each agent to exclude the names [the Subagent transcripts section of capabilities.md](https://github.com/mehrlander/web-tools/blob/main/docs/environment/capabilities.md#subagent-transcripts-are-durable-greppable-and-outside-every-repo) lists.
- **Refused searches.** Continue from the pages and leads found so far. Do not wait for the cap to refill. Do not query search engines with curl or wget, or through a third-party reader, proxy or archive service.
