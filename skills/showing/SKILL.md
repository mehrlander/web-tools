---
name: showing
description: "Hand the owner links that open pages, documents and records at the part that matters. Use when the owner says show or dish, and unprompted when a reply would tell the reader where to look or what to tap on a page, or when a change needs a preview link or a walkthrough."
---

# Showing

A **look link** opens a [walkthrough](walkthrough.md) of one or more pages. A **dish** hands over what the owner names, one item or what exists on a topic, each linked.

## Process

The scripts are in the `python/` folder of a [web-tools](https://github.com/mehrlander/web-tools) checkout. Run [`showing.py`](https://github.com/mehrlander/web-tools/blob/main/python/showing.py) from inside the checkout that holds the change or the file.

1. **Choose the items.** For a dish, start with what the session already holds, and search for the rest as step 1 of [find](../find/SKILL.md#process) describes. For one item, link it. For a topic, list the items by kind, with one clause on what each adds, and make a walkthrough of the three to seven whose pages best explain it, starting with where it stands. For `dish on <topic> since <time>`, keep to what changed since then.
2. **Link each item:**

   | To show | Use |
   | --- | --- |
   | The pages and files a branch changed | `showing.py` |
   | Any one file | `showing.py --path <path>` |
   | A session, an inquiry or another record | [`cite.py`](https://github.com/mehrlander/web-tools/blob/main/python/cite.py) `<kind> <id>`; `--list` prints the kinds |
   | A view of the app | the address in [`docs/app-routes.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/app-routes.csv) |

3. **Point at the part that matters.** When a reply would say in words where to look on a page, make and test a [walkthrough](walkthrough.md) instead, even for one stop.
4. **When no link reaches a change,** say so and send a screenshot.
5. **Log a dish** as step 3 of [find](../find/SKILL.md#process) describes, with `--kind dish` after `finds.py add`.

If a preview link shows the wrong version of a page, read [`docs/showing.md`](https://github.com/mehrlander/web-tools/blob/main/docs/showing.md).
