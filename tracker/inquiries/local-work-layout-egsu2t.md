---
id: local-work-layout-egsu2t
title: Bring the Local work view's layout in line with the app's mature views
status: open
opened: 2026-12-02
origin: session_01Ug8CX9c2PcM1454jNwGA5H
---
# Bring the Local work view's layout in line with the app's mature views

Goal: a decision on the Local work view's layout (its header, its pane switch, its rows and its notices), drawn from the patterns the app's more developed views already share, and a pull request that carries it out.

The owner raised the question in the Alignment standing session on 2026-12-02. Local work (`?view=local`, under Activity) shows the Lenovo's observed checkouts, captured Codex and Gemini conversations, and standalone files. Its markup is 103 lines in one component and has not followed the shared view frame the other Activity views adopted.

## Where things stand (2026-12-02, at 9015fed11)

- **The component.** [`lib/alpineComponents/local-work.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/local-work.js), described in [`docs/app-routes.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/app-routes.csv) row `local`. Its last layout commits were 2026-11-11 (labels, conversation links, observed-file wording); 2026-11-16 and 2026-11-23 changed tooltips and renamed the laptop to the Lenovo.
- **Header.** An `h2` "Local work", the observation time, a "Read latest" button and two text links (GitHub observation, Tending findings) in one wrapping row. The mature views put the title in the shell and keep the row for controls.
- **Standing prose.** A paragraph under the header, and another at the head of the Standalone files pane, explain what the counts do and do not establish. The [html-style](https://github.com/mehrlander/web-tools/blob/main/skills/html-style/SKILL.md) skill rules out explanatory prose on a page; the mature views carry such caveats in a title tip or a row card.
- **Pane switch.** Three `btn-sm` buttons, `btn-primary` when selected. The Sessions and Activity views use the segmented tablist marked `data-slot="frame:tabs"` (`rounded-lg bg-base-200/60 p-0.5`) in [`estate.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/estate.js).
- **Rows.** Each checkout is an `article` with a top border: repo link, path, branch, counts, a "GitHub checked" line, a notice, and links to captured conversations. There are no count chips, no filter, no sort and no row card. The Sessions list and the Branches view offer each of these.

## Questions

1. **Which view sets the pattern.** (A) the Sessions list, whose rows nest a session's branches as this view nests a checkout's conversations; (B) the Branches view, a flat list with state scopes, closest to a list of checkouts; (C) the UI codebook in [`data/ui-units/`](https://github.com/mehrlander/web-tools/blob/main/data/ui-units/codebook.md), naming the parts each view shares, with the layout chosen from it rather than from one view.
2. **The panes.** Whether Checkouts, Conversations and Standalone files stay as three panes in the frame's tablist, or Conversations folds into the checkout rows it already links from, leaving checkouts and standalone files.
3. **The caveats.** Where the two prose paragraphs go: a title tip on the observation time, a row card, or a coverage chip that states only a shortfall ("Directory coverage is incomplete" already works this way).
4. **States as chips.** Whether a checkout's state (clean, working-file changes, ahead, behind, unreadable) becomes count chips that filter, as the Sessions list's state chips do.
5. **Phone width.** What the row keeps at phone width, where the path and branch now wrap under the repo name.

## Prior discussion

- The owner, in the Alignment standing session ([c145e062](https://claude.ai/code/session_01Ug8CX9c2PcM1454jNwGA5H)), 2026-12-02 21:48Z: "I'll look at those in a moment. For now can you start an inquiry on the Activity Local work page focused on its overall layout and wanting it to align with more mature pages. Also start an inquiry on our content maturity model, to assess its state and implementation. And do we have an inquiry that has touched on walkthroughs? We have a walkthroughs tab under Activity but hmm I wonder if we could reconceive of Walkthroughs as Views or Pages and then we'd see activity from a page focus and walkthroughs would naturally fit in. That could be a nice way to see activity from more of an output perspective. Could even be like Results or Outputs but maybe the rendered concept makes more sense. And we could try to have docs as a form of activity but we have the Calls process for that and possibly that works better. We could also start an inquiry on the Usage/State/Traffic set and whether they belong in Activity"

## Related

- [activity-scope-51a6xp](activity-scope-51a6xp.md): open; asks which views belong under Activity, which bears on where Local work sits.
- [sessions-list-table-0pgckp](sessions-list-table-0pgckp.md): open; reshapes the Sessions view this record may take its pattern from (question 1).

## Progress log

- 2026-12-02: Opened by the Alignment standing session at the owner's request; no lead set. `inquiry_check.py related` found no open record containing the question. Next: the owner names a lead, or Alignment takes it and records a position on questions 1 to 5 with a phone-width shot of the view as it stands.
