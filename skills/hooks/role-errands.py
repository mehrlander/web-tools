#!/usr/bin/env python3
"""SessionStart and UserPromptSubmit: show the holder of a standing role each open
errand left for that role.

An errand is a request file at errands/requests/<id>.json on the `background`
branch of web-tools-private. agent_errand.py there files one for a role with
`--to <role>`, which the request keeps in `to`. The errand is live until
errands/results/<id>.json exists or the request is withdrawn, and this hook
prints one line for it at each prompt until then. It goes to whichever session
.web-tools.json on GitHub's main declares as the role's holder at that moment, so
a role that is passed takes its errands along, an earlier holder's unfinished claim
included. An errand some other session has claimed is that session's to finish, so
it is not shown.

A holder's prompt looks again once CHECK_EVERY has passed since the last look, and
prints what that look found until then. A session that holds no role looks for one
every ROLE_EVERY. Where GitHub does not answer, the last role and lines stand.

The branch is read through a depth-1 mirror under the temp directory, by the
Mirror class of topic-context.py, whose docstring says why not in the checkout.

Silent and exit 0 on anything else: a subagent, no cloud session id, no
web-tools-private checkout, or any failure. It wakes no session: an idle holder
sees the errand at its next prompt, its idle prod included.
"""
import importlib.util
import json
import os
import re
import sys
import time

import strings_file

HERE = os.path.dirname(os.path.abspath(__file__))
wording = strings_file.read("hook-strings.csv")
CHECK_EVERY = 60
ROLE_EVERY = 15 * 60
ROLE_WAIT = 3     # seconds GitHub has to name the role's holder
FETCH_WAIT = 5    # seconds the mirror has for its fetches; hooks.json stops the hook at 10
MAX = 5
REQUESTS, RESULTS, CLAIMS = "errands/requests", "errands/results", "errands/claims"
REF = "refs/heads/background"


def sibling(name):
    """A hook beside this one, loaded by path since its name is hyphenated."""
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), os.path.join(HERE, name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


TC, SS = sibling("topic-context"), sibling("standing-sessions")
CAP = TC.CAP


def fetched(m, url):
    """Bring the mirror to the branch's tip; False when that fails."""
    if not os.path.isdir(os.path.join(m.path, "objects")):
        os.makedirs(m.path, exist_ok=True)
        if m.git("init", "-q", "--bare") is None:
            return False
    return (m.git("config", "remote.origin.url", url) is not None
            and not m.fetch("--depth=1", "origin", f"+{REF}:{REF}"))


def names(m, folder):
    listed = m.git("ls-tree", "-z", REF, "--", folder + "/") or ""
    rows = (entry.partition("\t") for entry in listed.split("\0") if entry)
    return {os.path.basename(path)[:-len(".json")]: meta.split()[2]
            for meta, _, path in rows if path.endswith(".json")}


def live(m, role):
    """[(id, request, claim or None)] of the role's open errands, oldest first,
    or None when a file did not come."""
    requests, results, claims = names(m, REQUESTS), names(m, RESULTS), names(m, CLAIMS)
    waiting = {rid: oid for rid, oid in requests.items() if rid not in results}
    got = m.blobs([*waiting.values(), *(claims[rid] for rid in waiting if rid in claims)])
    if m.missing:
        return None

    def parsed(oid):
        try:
            value = json.loads(got.get(oid) or "null")
        except ValueError:
            value = None
        return value if isinstance(value, dict) else None
    found = [(rid, req, (parsed(claims[rid]) or {}) if rid in claims else None)
             for rid, oid in waiting.items() if (req := parsed(oid)) and req.get("to") == role]
    return sorted(found, key=lambda e: (str(e[1].get("createdAt") or ""), e[0]))


def lines(found, row, store, mine):
    script = os.path.join(store, "sessions", "tools", "agent_errand.py")
    out, shown = [], []
    earlier = {SS.key(p["session"]) for p in row["past"]}
    for rid, req, claim in found:
        holder = SS.key(str((claim or {}).get("session") or "").rsplit("/", 1)[-1])
        said = (wording("role_errand_open") if claim is None else
                wording("role_errand_mine") if holder == SS.key(mine) else
                wording("role_errand_passed") if holder in earlier else "")
        if said:
            shown.append((rid, req, claim, said))
    for rid, req, claim, said in shown[:MAX]:
        out.append(said.format(
            title=" ".join(str(req.get("title") or "").split()), id=rid, role=SS.title(row), script=script,
            filed=req.get("createdAt") or "an unknown time",
            by=(claim or {}).get("session")))
    if len(shown) > MAX:
        out.append(f"+{len(shown) - MAX} more: python3 {script} --agent claude list")
    return out


def main():
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        return
    mine = (os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "").strip()
    if not isinstance(payload, dict) or payload.get("agent_id") or not re.fullmatch(r"\w+_\w+", mine):
        return
    now = float(os.environ.get("ROLE_ERRANDS_NOW") or time.time())  # a fixed clock, for the tests
    base = os.path.join(CAP.temp_dir(), "role-errands")
    state_path = os.path.join(base, SS.key(mine) + ".json")
    state = CAP.load(state_path)
    every = CHECK_EVERY if state.get("role") else ROLE_EVERY
    if payload.get("hook_event_name") == "SessionStart" or now - float(state.get("checked") or 0) >= every:
        store = SS.archive(os.environ)
        if not store:
            return
        state["checked"] = now
        CAP.save(state_path, state)  # before the network, so a run the harness stops waits too
        declared = SS.declared(os.environ, ROLE_WAIT)
        if declared:
            row = SS.holding(declared, mine, SS.title_check(os.environ, mine))
            if not row or row["name"] != state.get("role"):
                state["lines"] = []
            state["role"] = row["name"] if row else ""
            url = TC.Mirror(store, 0).git("config", "--get", "remote.origin.url") if row else ""
            if url:
                m = TC.Mirror(os.path.join(base, SS.key(mine) + ".git"), time.monotonic() + FETCH_WAIT)
                found = live(m, row["name"]) if fetched(m, url.strip()) else None
                if found is not None:
                    state["lines"] = lines(found, row, store, mine)
        CAP.save(state_path, state)
    if state.get("lines"):
        print("\n".join(state["lines"]))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # a hook never fails into the session
        import hook_log
        hook_log.note("role-errands", e)
    sys.exit(0)
