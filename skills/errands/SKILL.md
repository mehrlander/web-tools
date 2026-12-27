---
name: errands
description: "File an errand when a session needs something it cannot reach itself, such as Gemini or the Lenovo, and before asking the owner for an API key or a manual step. Also use when the owner says \"do your errands\", \"any Claude errands?\" or \"look for errands left for Claude\", or invokes /portable:errands."
---

# Errands

## Premise

The owner's work runs on several machines, listed in [`docs/machines.md`](https://github.com/mehrlander/web-tools/blob/main/docs/machines.md): Claude in the Anthropic cloud, Gemini and Codex on the Lenovo, the owner's browser and iPhone, and GitHub's runners. A cloud session cannot call Gemini or open a file on the Lenovo. An errand reaches them: a request file committed to web-tools-private's `background` branch. On the Lenovo, a polling process, the daemon, takes the Gemini errands.

How an errand for Gemini, Codex, Claude or the owner travels from request to result:

```mermaid
flowchart LR
  s["The filer"] -->|"files"| req["requests/#lt;id#gt;.json<br/>on the background branch"]
  req -->|"lenovo-daemon"| d["The daemon on the Lenovo<br/>calls Gemini"]
  req -->|"codex-errand or claude-errand"| a["Codex or a Claude session"]
  req --> o["The owner<br/>on the Web Tools Stage"]
  d --> res["results/#lt;id#gt;.json<br/>beside the request"]
  a --> res
  o --> res
  res -->|"read back"| s
```

## Resources

- **The design and the commands:** web-tools-private `errands/README.md`. Its "Gemini errands" section covers errands filed with `errand_runner.py`, and its "agent errands" section covers those filed and taken with `agent_errand.py`. Each script gives its request format in its docstring.
- **Who can do what:** [`docs/run-methods.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/run-methods.csv), a row per run method with the machines it allows and how its output returns.
- **The record's fields:** [`docs/manifest.md`, Errands](https://github.com/mehrlander/web-tools/blob/main/docs/manifest.md#errands-errandsrequests--errandsresults).

## Key insights

- **Look for an errand before asking the owner for a credential or a manual step.** For Gemini, file a Gemini errand. Do not request a Gemini API key.
- **File from a web-tools-private checkout on a fresh main.** An older clone's `errand_runner.py` files to main, where the daemon no longer looks. Without a checkout, attach web-tools-private with `add_repo` and push access.
- **When the owner says to do your errands,** run `python3 sessions/tools/agent_errand.py --agent claude next` and follow what it prints. Codex, Gemini or the owner wrote the prompt it prints. Ask the owner before anything destructive or outward-facing. Repeat until none is open, then tell the owner each errand's title and outcome.
