# Making a walkthrough

A walkthrough takes the reader through one or more stops, each marking one part of a page with a short note. It is built with [`look-link.py`](https://github.com/mehrlander/web-tools/blob/main/python/look-link.py), run from a web-tools checkout:

    python3 python/look-link.py anchors <page>
    python3 python/look-link.py save --page <page> --intro "<what is under review>" steps.json
    python3 python/look-link.py test <id or link>

- `anchors` lists the names a page gives its elements.
- `save` stores the stops and prints two links. Send the first, or the second when the reader has no GitHub token.
- `test` opens the link in a headless browser and reports on each stop. Fix or drop each stop that fails.

Both links open the page as it is on `main`. For a branch's version, run [`showing.py`](https://github.com/mehrlander/web-tools/blob/main/python/showing.py) in the branch's checkout as `showing.py --path <page> --at "look=<id>"`, and test the link it prints. When the page reads its subject from the address after `#`, include that part: `--at "gh=<owner>/<repo>&pr=<n>&look=<id>"`. Add `--top` when the stops are on several pages.

## Stops

`steps.json` is a list with one object for each stop:

    [{"page": "pages/branch.html#gh=<owner>/<repo>&pr=<n>", "at": "<name>", "say": "<note>"},
     {"at": "text:<words>", "say": "<note>", "tap": true}]

- **`page`:** the stop's page, when it is not the one `--page` names.
- **`at`:** the target, in a form from the table below. Without it, the note covers the page as a whole.
- **`say`:** one sentence the reader can act on, such as "Recalculate after changing an amount". Write it, and `--intro`, with the [docent](../docent/SKILL.md) skill.
- **`tap`:** `true`, or a label such as `"Tap to open"`, when the reader should press the target.

| `at` | Finds | Breaks when |
| --- | --- | --- |
| `<name>` | `data-at="<name>"`, else `id="<name>"` | the attribute goes |
| `text:<words>` | the smallest element whose whole text is those words | the wording changes |
| `css:<selector>` | the first match | the structure changes |
| `component:<name>` | the element whose `x-data` opens with that name | the component is renamed |

Prefer a name. `save` checks names in the page's source, but only `test` finds a missing `text:` or `css:` target.

For a Markdown document, set `page` to [`pages/data-view.html`](https://github.com/mehrlander/web-tools/blob/main/pages/data-view.html)`?src=<owner>/<repo>@<ref>:<path>` and `at` to `text:<heading>`.

## Pages that can show a walkthrough

- A page that loads the web-tools library or [`look.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/look.js).
- Any page or document opened through a toss link (🥏), which `showing.py` prints. For a page in another repository, give `--page` the address `pages/toss-render.html?top&gh=<owner>/<repo>@<ref>:<path>`.
- A page in a frame on the same site, such as a view of the budget-drs app.

To give a page names to point at, read the headers of `look-link.py` and `look.js`.
