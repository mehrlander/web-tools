# Domain

Domain keeps the owner's content repositories: the repositories whose work is a body of subject matter, mostly Washington pension and budget material, rather than the estate's tools. It keeps each one's membership, instructions and verification current, and watches the sessions that work in them. The files the Domain program governs in web-tools are declared under `programs` in [`.web-tools.json`](../../.web-tools.json) and listed in the Map view's [Programs tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=programs); a program is defined in [CONSTELLATION.md](../../docs/CONSTELLATION.md#projects-and-research).

## Members

A repository is a member when its `.web-tools.json` sets `estate: true` and its declared `scope` or its README names a body of subject matter as what it holds or studies, rather than tools, conventions, coordination or session records. A satellite, a repository of fetched files that a member's scripts read by path (`satellites` in [`manifest-fields.csv`](../../docs/manifest-fields.csv)), is kept through its member and is not a member itself.

| Repository | Holds | Satellites |
| --- | --- | --- |
| [budget-drs](https://github.com/mehrlander/budget-drs) | the Department of Retirement Systems (agency 124) budget: source data, the relational database and app built from it, and the submittal, CEM, QSR and fiscal-note workstreams | budget-drs-acfr |
| [budget-wa](https://github.com/mehrlander/budget-wa) | the Washington State budget record, organized by publishing source, including the State Actuary's pension valuations | budget-wa-osa, budget-wa-abr, budget-wa-lbn, page-captures |
| [spend-wa](https://github.com/mehrlander/spend-wa) | state payments, contracts and vendor identity, with a pension corpus | |
| [fn-data](https://github.com/mehrlander/fn-data) | Washington fiscal notes, the DRS-scored notes first | |
| [wa-bills](https://github.com/mehrlander/wa-bills) | Washington legislation: bill texts, legislature metadata, fiscal-note pulls and the RCW | |
| [legal-data](https://github.com/mehrlander/legal-data) | legal documents by publisher, the pension contractual-rights case line first | |
| [art-of-memory](https://github.com/mehrlander/art-of-memory) | mnemonic systems, their datasets and the pages built on them | |

home is not a member, though four of its project folders hold pension and budget work that members cite: `projects/bills/`, `projects/pension-landscape/`, `projects/wa-budget-landscape/` and `projects/wa-compensation/`.

## Areas

| Area | Covers |
| --- | --- |
| Members | the repositories above and their satellites, and what each reads from the others: the satellites feed budget-wa and budget-drs, and budget-drs's verification reads budget-wa, spend-wa, fn-data, legal-data and budget-drs-acfr |
| Pension bill pages | the web-tools pages under [`pages/wsl-sync/`](../../pages/wsl-sync/README.md), which display wa-bills data, and the kits that classify bills as pension-related, [`wsl-core.js`](../../lib/kits/wsl-core.js) and [`wsl.js`](../../lib/kits/wsl.js) |

## Processes

A process is a recurring question or duty the program answers for; [`manager.md`](manager.md) says how the manager answers each one.

| Process | Starts when |
| --- | --- |
| Membership | a repository is created, renamed, archived or changes its declared scope, or the owner or a session asks whether a repository is a member |
| Repository health | the owner or a session asks whether a member's README, CLAUDE.md or verification command is current, or a session starts substantial work in a member |
| Worker oversight | the owner asks what sessions are doing in member repositories, or a session working in one stalls or fails |
| Cross-repository reads | a member's build or verification step fails, or is skipped, because it could not find another member or a satellite |

## Measures

None yet. The manager proposes the first measure once a Repository health run shows what is worth counting.

## Other programs

Content's writing and house-style rules apply to member documents and pages. Testing answers check questions in member repositories, as its Coverage process already does for another repository. Sessions keeps session mechanics. Alignment keeps the `estate` and `satellites` manifest fields that membership rests on.

## Reviewers

A proposed change to a governed file goes to [owner-proxy](../../skills/agents/owner-proxy.md) and [peeves-critic](../../skills/agents/peeves-critic.md) before the owner sees it.
