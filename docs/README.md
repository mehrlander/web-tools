# docs

<!-- GENERATED from docs/docs.csv by node/build/docs-readme.mjs; do not hand-edit. -->

Reference docs that don't belong at the repo root. This index is generated from [`docs.csv`](docs.csv), the documentation registry, which also renders live in [the Web Tools app's Context view, Documents](https://mehrlander.github.io/web-tools/app/?view=docs&held=all&in=mehrlander/web-tools). A **record** (`edit=write-once` in `.gitattributes`) preserves a moment and is not edited once on main: a note corrects it; a **measured** doc carries dated observations and is corrected by re-probing; everything else is living and must stay correct.

**Reach** (derived by `node/build/docs-reach.mjs`):
165 files, each counted once, under the strongest channel that reaches it:
3 arrive in every session's context, 19 are named by a document sessions load,
35 by a skill, 43 by a page or component. None of those names the remaining 65:
26 records, and 39 marked *(orphan)* below. Other documents here may name them.
Files of these types are not listed: .html, .png, .svg, .xlsx.

## docs/

- [`APP.md`](APP.md): the Web Tools app: mission, durable goals, and the name split
- [`CONSTELLATION.md`](CONSTELLATION.md): the portable kernel of the what-goes-where doctrine
- [`MARKETPLACE.md`](MARKETPLACE.md): the plugin marketplace: how the set is published and subscribed to
- [`QUALIFIED-WRITING.md`](QUALIFIED-WRITING.md): the prose rules: qualify noun phrases, introduce before you refer, no em dashes
- [`README.md`](README.md): the docs folder's front door: the generated index of this registry
- [`aims-initiatives.csv`](aims-initiatives.csv): the eight strategic initiatives the estate is pursuing
- [`aims-goals.csv`](aims-goals.csv): the goals the estate's material is held to
- [`aims-reading.csv`](aims-reading.csv): the guided reading list Overview/Purpose offers a new reader
- [`aims.json`](aims.json): the mission sentence the estate's material serves; its goals and reading list moved to the two aims CSVs
- [`app-routes.csv`](app-routes.csv): the app's own destinations: every address, what it is for, and which files draw it
- [`artifacts.md`](artifacts.md) *(orphan)*: Claude Code artifacts and the link-choice matrix
- [`case-studies.md`](case-studies.md) *(orphan)*: what a case study is and how one is filed: a short account of a finished episode, linked from the document that states its lesson
- [`code-layers.md`](code-layers.md): the code layers and the admission rule that sorts a new file into one of them
- [`column-primitives.md`](column-primitives.md): the column primitives: which of four roles a column plays in its row (id, label, locator, value), the role axis and its crossing with position
- [`components.csv`](components.csv): the components registry: every Alpine component file, the names it registers, what it says it is, and what loads and mounts it
- [`delivery.json`](delivery.json) *(measured)*: historical snapshots of the retired injection routes and an unshipped proposal; current content routes are in Map / Harness / Context
- [`diagrams.md`](diagrams.md) *(orphan)*: the convention for a diagram the Web Tools app draws: where its data goes, what its code and its drawing must satisfy, and how a Map tab opens with one
- [`doc-growth.md`](doc-growth.md) *(orphan)*: the doc-growth chart: what it plots, how to generate its data file for a repo, and what makes the chart misleading
- [`docs.csv`](docs.csv): the documentation registry: what each file under docs/ is, on four axes
- [`estate-span.md`](estate-span.md) *(measured)*: what the hub knows about the rest of the estate: the outbound/inbound asymmetry, the three shapes a governed area takes, and the 2026-08-20 measurement behind the span column
- [`figures.csv`](figures.csv): the app's figures: each diagram and chart the Web Tools app draws, the code that builds it and what it reads
- [`harness.csv`](harness.csv): the harness registry: every script under node/, python/ and the platform folders (.githooks/, .github/workflows/, .claude/, skills/hooks/), its role, and how it is invoked
- [`harness-limits.csv`](harness-limits.csv): every limit observed in an assistant harness environment, with when it was recorded, last checked and retired
- [`harness-tools.csv`](harness-tools.csv): every tool each assistant harness offers the model, with the date it arrived and how that date was found
- [`headless-vendoring.md`](headless-vendoring.md) *(orphan)*: building with CDN libraries and rendering headless where the CDNs are blocked
- [`hop-addresses.csv`](hop-addresses.csv) *(orphan)*: the address shapes sessions hand the owner, where each should land and how many page loads it should cost
- [`inbound.md`](inbound.md) *(measured, orphan)*: the inbound map: how work reaches a session, the push-versus-pull split across the estate's channels, and the one channel an outside agent can reach
- [`ios-haptics.md`](ios-haptics.md) *(orphan)*: whether a web page can fire iPhone haptics on its own gesture: measured, and no
- [`ios-sheet-drags.md`](ios-sheet-drags.md): why a drag inside a sheet-presented in-app browser dismisses the sheet, and the two fixes, measured on device
- [`kits.csv`](kits.csv): the kits registry: every module on the kit shelf, its namespace, its own headline, and who loads it
- [`loader.md`](loader.md): the loader contract: the canonical head block, gh.load, the toss channels and the selection, timing rules, and the load-build duality
- [`manifest-fields.csv`](manifest-fields.csv): the field registry for root .web-tools.json: every key's type, consumer, and effect
- [`manifest.md`](manifest.md): the .web-tools.json manifest: the file's contract and the registry machinery (config cache, errands, proposals, editing from the app)
- [`pdf-structure.md`](pdf-structure.md) *(orphan)*: recovering structure from a PDF in the browser: what the kit does and honestly does not
- [`portable.csv`](portable.csv): the portable set: what travels to another repo, and how a consumer takes it
- [`properties.csv`](properties.csv): every column of every registry: what it means, how it arises, and what it may hold
- [`registries.csv`](registries.csv): every registry the estate declares: its file, target, scope, and gate
- [`registries.md`](registries.md): the registry model: targets, keys, identity spaces, properties, assertions; one owner per assertion; how to add a registry and what the suite checks
- [`routes-kinds.csv`](routes-kinds.csv): the content kinds: what a subject is, what opens it, and what a note can aim at inside it
- [`routes-modes.csv`](routes-modes.csv): the delivery modes toss-render accepts, and the trust posture each buys
- [`routes-paste.csv`](routes-paste.csv): what a paste becomes on each surface that reads the clipboard, and what each one declines to
- [`routes-routes.csv`](routes-routes.csv): the toss routes: which content type opens in which renderer page
- [`routes.json`](routes.json): what is left of the transport manifest once its three tables became CSVs: the address grammar, the parameter precedence, and the Showing tab's About text
- [`showing-mechanisms.csv`](showing-mechanisms.csv): which link reaches which kind of change, and what each one silently misses
- [`showing.md`](showing.md): the frame behind the Showing tab: what ?use= and a 🥏 toss each reach, what resists preview, and how subjects and kinds are typed
- [`stage.md`](stage.md): the stage: bench and Saved, intake, the walkable preview and diff, Out, save-as-surface, and the #stage= link grammar
- [`tests.csv`](tests.csv): the test registry: every check's test count, names, method and runner
- [`text-content.md`](text-content.md) *(measured, orphan)*: the estate's authored text: whether the data files holding it are organized, and how much never reached one
- [`text-fields.csv`](text-fields.csv) *(orphan)*: the names a prose-bearing CSV column or JSON key may take
- [`text-tools.md`](text-tools.md) *(orphan)*: the FAB's Text tab: why it exists, why the join is the path rather than a term, and an assessment of what it is not
- [`themes.csv`](themes.csv) *(measured)*: the duplication graph as committed data: every pair of markdown files sharing at least three ten-word windows, weighted, with the repeated passages themselves. Clusters of it are the Map view's themes, and which clusters exist is a function of the weight threshold, so the payload carries every edge and the reader carries the dial
- [`tools.csv`](tools.csv): which pages the Tools view shows, and the icon each is given
- [`vocabularies.csv`](vocabularies.csv): what each value of a closed domain means, one row per value
- [`direct-to-main.csv`](direct-to-main.csv): the writers that commit straight to main, and the paths each one owns
- [`assistant-branches.csv`](assistant-branches.csv): branches whose author is declared by a row, not read off a prefix or trailer, with the basis for each claim
- [`subjects.csv`](subjects.csv): the object types: what is on screen, what carries each, and how the address gives it away
- [`annotation.md`](annotation.md) *(orphan)*: annotating a document: the standoff format, the audit page, the pass, and the edit rules, for any vocabulary
- [`run-methods.csv`](run-methods.csv): how a person runs an errand's script: the machines each method allows and how its output returns
- [`csv-census.md`](csv-census.md): the per-repository tracked-CSV inventory: adoption, index measurements and Map reading
- [`locators.md`](locators.md): locators: the kinds, the container-and-part canonical form, inbound lookup, and how a reference is tested (broken or changed, follow or pin, the hash cascade, verdicts, cost tiers)
- [`fab.md`](fab.md): the FAB: what it signals, its sidebar's six tabs, its menus, and the one-per-viewport rule
- [`map-tabs.csv`](map-tabs.csv): the Map view's per-address descriptions and the longer account of each tab
- [`context-sources.csv`](context-sources.csv): the context registry: everything that enters a session, where it is defined, how it arrives, and who can change it
- [`context-topics.csv`](context-topics.csv): the topics two or more context sources speak to, each with a verdict on whether the overlap is by design
- [`context.md`](context.md) *(orphan)*: where a context-registry row goes, how topics and tally join it, and what the gate checks
- [`showing-consolidation.md`](showing-consolidation.md) *(record)*: the 2026-09-27 to 09-29 plan and evidence log for selecting versions in a toss: scenarios, the frame-versus-top-mode comparison, the harness evidence, and the experiment ids (E1 to E12) that tests and code comments cite
- [`outposts.md`](outposts.md): outposts: places outside git that hold estate material, and the four parts every one is held by (declared, observed, check, upkeep)
- [`outposts.csv`](outposts.csv): the outposts registry: each place outside git that holds estate material, with its declaration, observation, check, record, outpost protocol and upkeep
- [`account-skills.csv`](account-skills.csv): what the claude.ai account should hold: each skill on or off, and the plugin folder its copy should match
- [`upstream-skills.csv`](upstream-skills.csv): the upstream registry: skills written elsewhere that the estate watches, studies, holds or copies, each with its pin and our copy
- [`agents.csv`](agents.csv): the agent roster: every agent the hub ships as a definition file or spawns as a reader inside a skill, with its model, tools and preloads
- [`commit-rules.csv`](commit-rules.csv): the commit hook's rules: what each one's sources, command and outputs are, whether a commit writes them or only main does, and whether the repair on main runs it
- [`writers.csv`](writers.csv): every program that commits to an estate repository: what starts it, the machine it runs on, and where and how it sets
- [`context-links.csv`](context-links.csv): the directed delivery connections between Context sources and the conditions on each connection
- [`idea-board.md`](idea-board.md): the idea board form: one design-sprint Crazy 8s board, its addresses, fields and sketch rules
- [`house-policies.md`](house-policies.md): the house policies: one entry per policy, each a preference with its h: name and what backs it
- [`css-baseline.csv`](css-baseline.csv) *(measured)*: the CSS baseline: the most unexempt hand-written CSS declarations each file may carry, a ratchet on the house rule against vanilla CSS
- [`dropped-reads.csv`](dropped-reads.csv) *(measured, orphan)*: the failed reads each file may still drop: a count per file, held by a test, which converting a file lowers
- [`unmarked-content.csv`](unmarked-content.csv) *(measured, orphan)*: the views, tabs and pages whose first content the app does not time, each with why: a row goes as its place is marked
- [`hook-events.csv`](hook-events.csv): every event Claude Code accepts a hook on, with the summary its /hooks menu gives
- [`source-bundles.md`](source-bundles.md) *(orphan)*: the shared source-bundle convention: what a bundle is, its README frontmatter, the two tables and how a repository declares them
- [`probes.md`](probes.md) *(orphan)*: what a probe is and how probes are filed: alone, or several in a folder with a probes.csv registry that python/probes.py checks
- [`CONVERSATION.md`](CONVERSATION.md): the conversation rules: the chat-handoff mechanics every reply uses
- [`intents.csv`](intents.csv): what you might want done, each as a path through the Writers tab from what starts it to where it lands
- [`icon-families.csv`](icon-families.csv): the icon families: each set of icons the estate has settled on, the file that declares its members, and the passage that discusses them
- [`action-icons.csv`](action-icons.csv): the action icons: one Phosphor glyph per action a control performs, the label words that name the action, and the glyphs it retires
- [`fab-signals.csv`](fab-signals.csv): what the FAB says: each tint, glyph and badge it shows, when it shows, what it means and what a tap does
- [`tests-authored.csv`](tests-authored.csv): whether each test checks behavior or is a gate, and what breaks if it is deleted
- [`credentials.csv`](credentials.csv): the credentials writers commit with, one row each: its kind, the venue that holds it and whose name its commits carry
- [`machines.csv`](machines.csv): the machines work runs on, one row per machine: what each is and what work there reaches
- [`machines.md`](machines.md) *(measured)*: dated observations about the machines docs/machines.csv lists: what each product needs to keep running, and where unattended work fits
- [`formats.csv`](formats.csv): the JSON formats web-tools defines or renders: each one's contract, schema, id key, producer and envelope membership
- [`apps.csv`](apps.csv): the owner's apps the app switcher lists, one row per app: its name, its mark and the address of its home
- [`floor-anatomy.csv`](floor-anatomy.csv): the floor anatomy registry: each FAB floor panel tab's parts, the fields they show and each field's binding
- [`tooltips.csv`](tooltips.csv) *(orphan)*: the tooltip table: every tooltip the app's code writes, its mechanism, its form, and its words or expression
- [`doc-versions.csv`](doc-versions.csv): the version number of each document sessions work under: one row per version
- [`view-models.csv`](view-models.csv) *(orphan)*: the view models registry: each app view's declared data model, what one row is, what identifies it and the sources the rows are built from
- [`document-families.csv`](document-families.csv): the families of document: the zone each sits in and the sentence that defines it
- [`document-classes.csv`](document-classes.csv): the classes of document: each one's family, the properties it carries, and the contract and check that state its form
- [`WORKING-MANDATE.md`](WORKING-MANDATE.md): the working mandate: what a session decides itself, the act-or-ask test, and the decisions reserved for the owner; a byte-matched copy ships in the plugin's default skill
- [`authored-text.schema.json`](authored-text.schema.json) *(orphan)*: how to write each kind of short text that goes in a field: a title, a summary, a reason, a gloss
- [`front-matter.schema.json`](front-matter.schema.json) *(orphan)*: the front matter fields of a classed document and how to write each

## docs/envelopes/

- [`README.md`](envelopes/README.md) *(orphan)*: the content-envelope family: members, shared grammar, and the sibling decision
- [`chat-results.md`](envelopes/chat-results.md) *(orphan)*: the chat-results envelope contract
- [`data-view.md`](envelopes/data-view.md) *(orphan)*: the data-view envelope contract
- [`proposition.md`](envelopes/proposition.md): the proposition/1 contract: one numbered record of a proposed documentation change, its storage, its fields and its categories
- [`shorter.md`](envelopes/shorter.md): the shorter envelope contract: a document and a shortening to adjudicate
- [`surface.md`](envelopes/surface.md) *(orphan)*: the surface format contract
- [`workbook-extract.md`](envelopes/workbook-extract.md) *(orphan)*: the workbook-extract envelope contract: sheet readings and individual modeled objects
- [`approval.md`](envelopes/approval.md): the approval envelope: a surface that asks for a decision, and the verdict a commit gate resolves
- [`passage-reading.md`](envelopes/passage-reading.md): the passage-reading envelope contract: one passage read sentence by sentence
- [`audit.md`](envelopes/audit.md): the audit envelope contract: a document's units, each with a label from a declared vocabulary and a verdict
- [`inspection.md`](envelopes/inspection.md) *(orphan)*: the inspection envelope contract: what an AI process made from an input, each item anchored in it, for a note or a verdict apiece
- [`user-call.md`](envelopes/user-call.md): the user-call envelope contract: a question for the owner, its kinds, answers and a documentation call's critic review
- [`doc-release.md`](envelopes/doc-release.md): the doc-release/1 contract: branch-free held documentation edits and new documents on web-tools-private main

## docs/envelopes/schemas/

- [`surface-v2.schema.json`](envelopes/schemas/surface-v2.schema.json) *(orphan)*: the surface v2 JSON Schema
- [`workbook-extract-v1.schema.json`](envelopes/schemas/workbook-extract-v1.schema.json) *(orphan)*: the workbook-extract v1 JSON Schema
- [`workbook-extract-v2.schema.json`](envelopes/schemas/workbook-extract-v2.schema.json) *(orphan)*: the workbook-extract v2 JSON Schema for independent sheet and object choices
- [`passage-reading-v1.schema.json`](envelopes/schemas/passage-reading-v1.schema.json) *(orphan)*: the passage-reading v1 JSON Schema
- [`proposition-v1.schema.json`](envelopes/schemas/proposition-v1.schema.json) *(orphan)*: the proposition v1 JSON Schema: its authored fields

## docs/envelopes/schemas/profiles/

- [`branch-review-v1.schema.json`](envelopes/schemas/profiles/branch-review-v1.schema.json) *(orphan)*: the branch-review profile schema
- [`approval-v1.schema.json`](envelopes/schemas/profiles/approval-v1.schema.json) *(orphan)*: the approval profile schema

## docs/environment/

- [`README.md`](environment/README.md): the environment docs' front door, and their update discipline
- [`capabilities.md`](environment/capabilities.md) *(measured)*: what the sandbox can run and reach
- [`container.md`](environment/container.md) *(measured)*: what the box is and what persists across sessions
- [`extending.md`](environment/extending.md): the Claude Code component model, the hooks this repo and its plugin run, the settings they depend on, and the plugin's context cost
- [`testing.md`](environment/testing.md) *(measured)*: how to test HTML and JS in the sandbox
- [`antigravity-local.md`](environment/antigravity-local.md) *(measured, orphan)*: the Antigravity local host environment: daemon runtime, SQLite storage, and brain workspace
- [`lifetimes.json`](environment/lifetimes.json) *(measured)*: the Map view's Lifetimes data: what each event does to each layer a web session runs on, every effect citing container.md

## docs/favicons/

- [`README.md`](favicons/README.md): the favicon archive: active marks and retired ones

## docs/forms/

- [`README.md`](forms/README.md): what a form is, the five jobs a page does for the reader, and the answer each respond form asks for

## docs/github/

- [`README.md`](github/README.md) *(orphan)*: the github folder's front door: renderer, git treatment, MCP routing, surfacing
- [`github-surfacing.md`](github/github-surfacing.md): GitHub-native surfaces for exposing work: branches, compares, drafts, permalinks
- [`markdown.md`](github/markdown.md): what GitHub's static renderer turns markdown into
- [`mcp-server-routing.md`](github/mcp-server-routing.md) *(record)*: two GitHub MCP servers at once: the 2026-07-15 observation, superseded
- [`mcp.md`](github/mcp.md) *(measured, orphan)*: what the MCP layer does to a call and to the text it carries: which server answers, the 150-character write threshold, the HTML-stripping readback
- [`post-merge-branch-mutation.md`](github/post-merge-branch-mutation.md) *(orphan)*: why a merged branch stops being a live workspace: merged means closed

## docs/glossary/

- [`README.md`](glossary/README.md): the estate's one glossary: entry bar, files, importance caveat, and candidate scan
- [`senses.csv`](glossary/senses.csv): one row per sense of a glossary term: its domain, its gloss, the document that states it, and whether it is retired
- [`stats.csv`](glossary/stats.csv) *(measured)*: how the hub's Markdown uses each glossary term: uses, files, spread, markedness and the importance score
- [`terms.csv`](glossary/terms.csv): one row per glossary term: whether its plain sense is safe to use, its variant spellings, and the terms to read beside it

## docs/prototypes/

- [`content-maturity-ideas.json`](prototypes/content-maturity-ideas.json) *(record)*: the idea board for a diagram of content maturity: eight ways to draw four levels from Markdown notes to a view in the app, and the staircase selected with three grafts
- [`fab-front-ideas.json`](prototypes/fab-front-ideas.json) *(record)*: the idea board for the FAB bottom panel's Front tab: eight ways to give one overview of open calls, Gemini summaries, material to render and the standing sessions that docks well, and a column per source selected with three grafts
- [`fab-recent-ideas.json`](prototypes/fab-recent-ideas.json) *(record)*: the idea board for the FAB bottom panel's Recent tab: eight ways to lay out recent work on open pull requests for a wide screen, and an up-next card over a grid selected with three grafts
- [`gemini-figure-ideas.json`](prototypes/gemini-figure-ideas.json) *(record)*: the idea board for the Sessions Gemini figure on narrow screens: eight ways to preserve chunking, level bands, and flow above a swipeable detail strip, and Focus + Context selected with two grafts
- [`md-edit-ideas.json`](prototypes/md-edit-ideas.json) *(record)*: the idea board for the Markdown section editor: eight concepts drawn over the Intake section of docs/stage.md, and the selection the two built editors came from
- [`session-repos-ideas.json`](prototypes/session-repos-ideas.json) *(record)*: the idea board for the Sessions view's Repos tab: eight ways to draw which repos one repo is worked alongside and how heavily
- [`traffic-ideas.json`](prototypes/traffic-ideas.json) *(record)*: the idea board for the Traffic page: eight concepts for trimming the floor panel's Traffic page to the questions it answers, and the selection the pills came from
- [`harness-map-ideas.json`](prototypes/harness-map-ideas.json) *(record)*: the idea board for the harness picture: eight ways to draw how writers, the credentials they commit with and the machines they run on reach GitHub, and the selection docs/prototypes/harness-map.html builds
- [`lenovo-jobs-ideas.json`](prototypes/lenovo-jobs-ideas.json) *(record)*: the idea board for the Lenovo tab's compact diagram: eight ways to make fifteen jobs legible on a phone, and the numbered line selected with four grafts
- [`forms-tab-ideas.json`](prototypes/forms-tab-ideas.json) *(record)*: the idea board for the Map's Forms tab: eight ways to show the estate's forms with the pages that carry each, and the selection the tab builds
- [`finds-recognition-ideas.json`](prototypes/finds-recognition-ideas.json) *(record)*: the idea board for reading the Finds list for recognition: eight ways to make each find a memory cue, and cue headlines selected with three grafts
- [`finds-row-ideas.json`](prototypes/finds-row-ideas.json) *(record)*: the idea board for a row of the Finds list: eight ways to show where an ask was made, where its answer stands and what answered it, and the trace line selected with two grafts
- [`docs-held-ideas.json`](prototypes/docs-held-ideas.json) *(record)*: the idea board for the Activity view's Docs tab: eight ways to show the documentation edits held for sign-off with the branches that hold them, and the selection the tab builds
- [`code-comments-ideas.json`](prototypes/code-comments-ideas.json) *(record)*: the idea board for a view of the estate's code comments and docstrings: eight ways to show where comment text sits, how much there is beside the Markdown, and what it cites, and the selection a Docs sub-tab would build
- [`model-diagram-ideas.json`](prototypes/model-diagram-ideas.json) *(record)*: the idea board for redrawing the Map's Model diagram: eight ways to show a reader new to the codebook what a unit, its pattern, parts and frame codes are, drawn on the Docs tab, and the selection
- [`model-diagram-redraw.json`](prototypes/model-diagram-redraw.json) *(record)*: the second idea board for the Map's Model diagram: five ways to draw the taxonomy of screen, chrome, content, unit, collection, item, field and overlay on the Docs tab, and the selection
- [`program-icons-ideas.json`](prototypes/program-icons-ideas.json) *(record)*: the idea board for program icons: eight family cues that mark an icon as a program's rather than a project's, drawn for Surfacing and Testing, and the selection docs/prototypes/program-icons-options.html builds six of
- [`program-mark-picking-ideas.json`](prototypes/program-mark-picking-ideas.json) *(record)*: the idea board for choosing program marks: eight ways to star favorites, order them and send the choice, and the pick docs/prototypes/program-mark-ideas.html builds
- [`program-areas-ideas.json`](prototypes/program-areas-ideas.json) *(record)*: the idea board for the Program view's Areas tab: eight ways to show every area of a program at once, drawn on the Sessions program's five areas, and the bento of tiles each area declares its panels for
- [`talk-page-ideas.json`](prototypes/talk-page-ideas.json) *(record)*: the idea board for a Talk tab on the program view: eight ways to keep a standing conversation beside a program, and threads with a Log tab selected with two grafts
- [`ui-concepts-ideas.json`](prototypes/ui-concepts-ideas.json) *(record)*: the idea board for a diagram of the UI concepts: eight ways to draw how Alpine components, kits, units, patterns, parts and slots relate, and the selection
- [`agent-name-ideas.json`](prototypes/agent-name-ideas.json) *(record)*: the idea board for the names of the Opus and Fable generalist agents: ten candidates, with Bach and Scheherazade selected
- [`new-badge-ideas.json`](prototypes/new-badge-ideas.json) *(record)*: the idea board for the New badge: eight placements for a mark on merged app material, and the chip on the element with a dot on its parents, selected with three grafts
- [`types-tab-ideas.json`](prototypes/types-tab-ideas.json) *(record)*: the idea board for the Types tab: eight ways to show what kinds of documents the repositories hold, and a grid of types by repository selected with two grafts
