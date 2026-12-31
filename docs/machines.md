---
class: reference
---

# Machines: where work can run

Each machine is a row of [machines.csv](machines.csv), and who works on each is a row of [writers.csv](writers.csv).

This account has no self-hosted Claude Code Remote pool (`ccpool_`), as of
2026-10-13.

- Dispatch's scheduled tasks need the desktop awake with the app open, as does a
  scheduled check in the Codex app (checked 2026-10-01, web-tools-private
  `probes/codex-commit-trigger/`). Antigravity is assumed to behave the same.
- The Lenovo daemon polls web-tools-private's `main`: errands and scheduled
  rows wait while the Lenovo sleeps, and after a reboot the daemon stays down
  until restarted.
- No machine is the default. Run unattended work where its inputs already are:
  work across repos fits the Lenovo's clones, as constellation-atlas and
  text-occurrences do. A script needs no model, so it fits a `daemon` row or
  GitHub's runners rather than a cloud session. A `daemon` row's script can
  still ask Gemini through the daemon's own engines; one that reads someone
  else's text asks the worker that cannot run commands, as news-connect does.
- Remote Control (on a session started there) and Dispatch reach the Lenovo
  from the phone.

Checked 2026-10-13 against this account's environments, the pull requests behind
the `codex/` branches, and press reports of Anthropic's Cowork and Dispatch
announcements.
