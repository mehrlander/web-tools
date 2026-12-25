#!/usr/bin/env python3
"""UserPromptSubmit, and PostToolUse on send_later, on update_trigger and on
ReadNotifications: the idle prod, a message a session schedules for itself, to
run shortly before its prompt cache lapses.

THE WHY. A session's prompt cache lives one hour from its last model call. The
first call after that hour writes the whole context to the cache again, at
eighty times the read price (docs/environment/container.md, "The prompt
cache"). A session that wakes itself at 55 minutes keeps the cache warm while a
call still costs the read price, and tends its own open work; a second wake an
hour on writes its recap and closes its work out. Before either, a wake at ten
minutes writes an action recap, since by then the owner has likely gone to
another session and will come back cold. A call of its own to keep the
timer current would cost a model call on every turn, so the hook asks for the
move only at a prompt the owner types, sent beside the turn's first other tool
call, and re-arms a message that still arrives early.

THE MESSAGE is what the session sends itself with send_later. Its id is the UTC
time at which the hook wrote it, so a later id sorts after an earlier one. Two
ids written in one second are told apart by a suffix on the second:

    ⏱ idle-prod 20261113T221500Z. The idle-prod hook says what to do with this when it is read; if no such instruction follows, end the turn with no text.

send-later-guard.sh refuses every send_later whose message opens otherwise.

THE OLD MARK. A message that opens "⏱ check-in <id>." is read, tracked and moved
as an idle prod, and passes the guard, because a session can hold a pending one
under that name. Its state file is under `check-in` in the temp directory, and
is read where the session has none under `idle-prod`. What the hook writes, a
message or a state file, carries the new name.

ARMING. On a prompt the owner typed, in a cloud session, when no idle prod is
pending, the hook asks for the message to be sent with a delay of RECAP
minutes, whatever the context's size: a recap is for the reader, not for the
cache. A session's first prompt arms nothing, since the transcript shows no
response yet: a worker or a scheduled session opens on a prompt that reads like
the owner's, and nobody comes back to it for a recap. A cloud session is one whose
environment has CLAUDE_CODE_REMOTE=true, the test .claude/hooks/session-start.sh
makes; send_later is a tool of that session's remote server, so no other
session is asked. The owner's prompt is told
from a wake as session-detail-caption.py tells it, by how the prompt opens. The
action recap arms the next message, at DELAY minutes, only where the context is
at least FLOOR tokens, the size above which lib/kits/session-usage.js counts an
idle re-load, read as context-size-hint.py reads it. The hook asks again at
each such prompt until an idle prod is pending. The instruction still says to
ignore it where there is no send_later tool: a cloud session whose remote
server did not connect has none.

TRACKING. After a send_later whose message opens with the mark and an id, the
hook records that id as the latest, that an idle prod is pending, when it fires
(fire_at in the tool's result, or now plus the delay), and the trigger_id the
result gives. An idle prod stays pending until it is read. One that is still
unread GRACE minutes after its time counts as lost, so that a message the
scheduler never delivered does not end the practice for the session.

MOVING IT. An idle prod armed at one prompt fires at its set time, however long
the owner then keeps the session busy, so a busy session reads it early. At each later prompt the owner types in a cloud session, while an
idle prod is pending, its trigger_id is known and its time is still ahead, the
hook asks for it to be moved to RECAP minutes from the prompt: an
update_trigger call with that trigger_id and a run_once_at the hook writes,
sent in the same response as the turn's first other tool call, so that it
costs no model call of its own. A turn that makes no tool call skips it, and
its idle prod may then arrive early and be sent again, as below, or late, and
its recap with it. A turn still answering more than RECAP - RECAP_DUE
minutes after the prod was armed or moved also reads it early, which costs one
short turn to send it again. After an
update_trigger on the pending trigger the hook records the time it now fires: next_run_at or run_once_at in the tool's
result, or else the run_once_at it was given. A time that names no zone is
passed over, so a local time is never read as UTC.

WHEN AN IDLE PROD IS READ, in a ReadNotifications result, the hook prints one of
the instructions below. The newest id in the batch is the one judged.

    duplicate   The state holds a later id. The turn ends with no text.
    early       The session's last main-conversation response before the wake
                was under RECAP_DUE minutes ago where the action recap is
                still to come, or under DUE minutes ago after it, because the owner or an event has
                kept the session busy since the message was armed. The message
                is sent again for the minutes that remain, and the
                reply is one line the hook supplies, saying when it now fires.
    recap       No action recap has run since the owner last typed, and the last
                response was at least RECAP_DUE and under DUE minutes ago: the
                owner's last prompt, what happened since, the terms the last
                reply left undefined, and a list of action items, then the idle
                prod DELAY minutes on. Past DUE minutes the recap is skipped and
                the idle prod is a first or a standing one.
    first       Due, and no idle prod has run since the owner last typed: a look
                at the session's own open work, acting on what changed, a second
                idle prod armed, and one line the hook supplies as the reply,
                with no caption and no closing state. Where the look changed
                something, one line above it says what.
    second      Due, and the first has run since the owner last typed, so the
                last: a recap for a reader coming back cold, the session closed
                out with no further idle prod armed, and the caption.
    standing    Due, in a program's standing session (below), in place of first
                and second.
    retired     Due, in a session whose standing role has passed (below).

STEP 2 FOR A PROGRAM'S STANDING SESSION lists the open inquiry records whose
Next: names that session or its program, as `inquiry_check.py pending` finds
them (skills/inquiries, loaded from beside this hook's folder), those whose
Next: opens on the owner last, and asks the session to take the next step of
one of them. The records are read from the store's origin/main, since a
standing session's checkout is often days behind; main_records() there bounds
the fetch and says what is read where it fails. Where none is found, or the store cannot be read, step 2 reads as
for any session.

The lines the hook supplies give times in the owner's zone, by
session-detail-caption.py's clock, which this hook loads from beside it; where
that fails they are in UTC with a Z. The harness asks for visible output after
a turn that ends with no text, so a supplied line takes the place of silence.

The wake is the newest entry in the transcript that opens a turn or was queued
into one: a `user` entry that is not a tool result, or a queued_command
attachment. The last response is the newest main-conversation `assistant` entry
before that wake that used any tokens.

A turn this hook told to end at once, with one line or with no text (early,
duplicate), makes responses of its own: the call that read the idle prod and the
call that sent the next one. Counted as the session's last response, they would
make the re-armed idle prod early in its turn, and no idle prod would ever come
due. So the hook keeps, for SLACK minutes after such an instruction, the time of
the last response before it, and a last response found inside those minutes is
read as that earlier one. Work the same turn does past SLACK counts as a
response, and a prompt the owner types drops the kept time.

A prompt the owner types also sets the count of idle prods run back to zero and
makes an action recap due again. A
message the owner sends mid-turn fires no UserPromptSubmit, so at an idle prod the
hook reads the transcript from where it ended when the action recap or the first
idle prod ran, and a message of the owner's found there does the same.

HOW A SCHEDULED MESSAGE ARRIVES, read on 2026-11-13 from the session archive
(web-tools-private, sessions/). The session is woken by a task notification
whose prompt is only an envelope, so UserPromptSubmit sees a prompt opening
`<task-notification>`. The message's text arrives in the ReadNotifications
result, at the start of the line under a `--- Notification` header whose origin
reads "scheduled trigger". The archive holds six such reads, the last on
2026-10-13. The path has run live since 2026-11-14: one session read eighteen
idle prods by 2026-11-16, twelve of them early, four first and two second, and
its send_later results carried fire_at, now and trigger_id as JSON in a text
block. The twelve early reads are why the hook now moves a pending idle prod at
the owner's prompts.

THE STATE is one small JSON file per session id under `idle-prod` in the temp
directory, as session-detail-caption.py keeps its own: `latest`, the id the
hook last asked for or last saw sent; `pending`, `due` and `trigger`, the
pending idle prod's time and trigger_id; `ran`, the idle prods run since the owner last typed;
`recapped`, whether the action recap has run since then;
`mark`, the transcript's length when the recap or the first one ran; and `quiet`, the kept
time and the minute it holds until. The state is saved before an instruction
is printed. Where the state cannot be saved the hook says nothing, and a
session that reads an idle prod with no instruction after it ends the turn, as
the message itself says. A new container starts without the state, so a due
idle prod read there runs as a first.

THE OFF SWITCH. Removing this script's four entries from hooks.json ends the
practice. An idle prod already armed then arrives with no instruction after it,
and the turn ends with no text. send-later-guard.sh still lets the message
through; restoring its refusal is a separate edit there.

A PROGRAM'S STANDING SESSION is armed like any other, and a due idle prod it
reads is always the standing one, with no cap: it is meant to stay open between
the owner's visits, so no idle prod closes it out. Its step 1 says so, and its
step 3 arms the next idle prod only where step 2 took a step; where it took
none, the session replies with one line and arms no further idle prod until the
owner's next prompt arms one.
session-detail-caption.py's standing() names such a session, and this hook
loads it from beside it.

A PASSED ROLE. standing-pass.py gives a standing role to a new session and
lists the earlier holder in the role's `past`. A due idle prod read in a session
that a role lists there, and that holds no role, gets standing-sessions.py's
wind-down words as its instruction, which arms nothing; the owner's next prompt
in that session arms an idle prod as in any other. So does a holder that ran
`standing-pass.py hand-off` and whose successor has not taken the role yet
(standing-sessions.py, HANDED OFF): its instruction is one line that takes no
step and arms nothing. That mark is a local file, so it applies where GitHub
does not answer too. A due idle prod read by any other holder of a role whose
`since` is more than PASS_DAYS days old carries one more line, a reminder for
the owner that names the standard prompt, "pass the baton". The reminder is all
it is: nothing schedules or forces a pass. The wind-down and the reminder read
the declarations on GitHub's main within ROLE_WAIT seconds and apply only where
that read answers, since a checkout made before a pass still names the earlier
holder.

A subagent's prompt or tool call is passed over. Silent and exit 0 on anything
else: another event or tool, an unparseable payload, no session id, a transcript
that shows no response before the wake, or any failure along the way. It never
blocks a prompt or a tool.
"""
import json
import os
import re
import sys
import time

FLOOR = 150_000  # context tokens below which no idle prod follows the action recap
RECAP = 10       # minutes from a session's last response to its action recap
RECAP_DUE = 5    # minutes of idleness from which an idle prod read counts as due for the recap
DELAY = 55       # minutes from a session's last response, the recap included, to its next idle prod
DUE = 50         # minutes of idleness from which an idle prod read counts as due
GRACE = 10       # minutes past its time that an unread idle prod still counts as pending
SLACK = 5        # minutes a turn told to end at once may take to do so
WORK_ROWS = 3    # inquiry steps a standing session's idle prod lists
PASS_DAYS = 7    # days a session holds a standing role before its idle prods remind the owner
                 # to pass it; the interval is the owner's to confirm (inquiry standing-baton-lystgi)
ROLE_WAIT = 2    # seconds a due idle prod gives GitHub for the declarations; hooks.json stops it at 5
FOLDER = "idle-prod"      # the state files' folder under the temp directory
OLD_FOLDER = "check-in"   # the same under the old name, read where the new one has no file
TAIL = 400_000
WAKE_TAIL = 4_000_000
USAGE = ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")
NOT_OWNER = ("<task-notification", "<agent-message", "[SYSTEM", "<system", "Another Claude")

# The message's opening, sent and read: the mark, with the variation selector a
# model may add when it copies the clock, then the id and its full stop.
# `check-in` is the old mark.
SENT = re.compile("\\s*\u23f1\ufe0f? (?:idle-prod|check-in) ([\\w:-]+)\\.")
READ = re.compile("^[ \\t]*\u23f1\ufe0f? (?:idle-prod|check-in) ([\\w:-]+)\\.", re.M)
TRIGGER = re.compile(r"trigger_id\W+(trig_[\w-]+)")
OWNER_FIRST = re.compile(r"\s*(?:the )?owner\b", re.I)

MESSAGE = ("\u23f1 idle-prod {id}. The idle-prod hook says what to do with this when it is read; "
           "if no such instruction follows, end the turn with no text.")
ARM = ("No idle prod is pending for this session. Before this reply ends, call the send_later "
       "tool with delay_minutes {delay} and exactly this message: \u00ab{msg}\u00bb. Do it once; the "
       "idle-prod hook tracks it from here. If the session has no send_later tool, ignore this.")
MOVE = ("An idle prod is pending for this session, as trigger {trigger}. Move it to {delay} minutes "
        "from now: call the update_trigger tool with trigger_id {trigger} and run_once_at {at}, "
        "sent in the same response as this turn's first other tool call and not in a response "
        "of its own. If the turn makes no tool call, skip it.")
DUPLICATE = "This idle prod is a duplicate of one armed later. End the turn with no text."
EARLY = ("This idle prod is early: the session's last response was {ago} ago. Call send_later "
         "with delay_minutes {d} and exactly this message: \u00ab{msg}\u00bb. Then reply with exactly "
         "this line, below any reply that other work in this turn calls for, with no caption and "
         "no closing state: \u00abIdle prod fired while we were talking; moved to {at}.\u00bb")
RECAP_TEXT = "\n".join((
    "Action recap. The session has been idle for {n} minutes, so the owner has likely gone to another "
    "session and will come back to this one cold. This turn is automatic: the owner has not written. Take no "
    "other step of work in it.",
    "1. Reply with these parts, in this order, each as short as it can be:",
    "   - **You asked:** the owner's last prompt, quoted where it is short and restated in a sentence or two "
    "where it is long.",
    "   - **What happened:** what was done and found since that prompt, for a reader who saw none of it. Leave "
    "out tool calls, and messages that changed nothing.",
    "   - **Action items:** one bullet for each action done, under way or waiting on the owner. Open it with the "
    "glyph of the closing state that fits, then a bold lead of one to three words that names the item's topic and "
    "ends in a colon. Where the item waits on the owner, the rest of the bullet is the question. Link "
    "each document the bullet names where it names it. Where pages bear on the question, close the bullet with a "
    "walkthrough \U0001f441\ufe0f\u200d\U0001f5e8\ufe0f of them. List first any item the owner called a hot "
    "ticket, meaning one to carry through without further questions, with the choices made on it.",
    "2. Before sending it, reread the session's last reply. Where that reply used a term, a name or a reference "
    "that a reader coming back cold may not place, define it where the recap first uses it. Do not add subjects "
    "the last reply did not raise.",
    "3. {next}",
    "4. Close with the caption and one closing state. When several items wait on the owner, close on "
    "the one best suited to be resolved next. Give the question enough context to be judged without "
    "the bullets: what the item is, what the recommended answer would do, and why. Link the thing in "
    "question, such as a report, a page or a pull request, so that the owner can look at it before "
    "answering. Where there is nothing to open, say so.",
))
RECAP_NEXT = ("Arm the next idle prod: call send_later with delay_minutes {delay} and exactly this message: "
              "\u00ab{msg}\u00bb.")
RECAP_LAST = "Arm no further idle prod: the context is small enough that a lapsed prompt cache costs little."
CLOSE_STEP = ("1. If the session's work is closed (its last reply closed on \u26ab, \u26aa, \U0001f7e3 or "
              "\U0001f534), close the session out now: unsubscribe from every pull request this session is "
              "subscribed to, arm no further idle prod, and reply with one line saying so. Steps 2 to 4 "
              "then do not apply.")
WORK_STEP = ("2. Check this session's open work: the merge state and checks of each pull request it opened, "
             "and whether the owner has decided any doc hold or user call it filed. Act on what changed: merge "
             "the base into a conflicted pull request, fix a failing check, land a decided hold. Hand a fix that "
             "needs more than one further step to a subagent and go on to step 3 without waiting for it. Leave any "
             "choice that is the owner's. Where nothing changed, do nothing.")
INQUIRY_STEP = ("2. Do work that needs no directional commitment, meaning no choice that is the owner's to "
                "make, such as the tend skill's Prod list. Hand anything longer than two calls to a "
                "subagent. As a program's standing session, take the next step of one open inquiry whose Next: "
                "names this session or its program: the first listed whose step does not wait on the owner, "
                "by the inquiries skill, with a log entry that ends with Next:. `inquiry_check.py pending "
                "{sid} --main` in skills/inquiries lists them all.\n{rows}\n   Where none of them has a step that "
                "is this session's to take now, do none.")
FIRST = "\n".join((
    "Idle prod, first of two. The session has been idle for {n} minutes and its prompt cache "
    "lapses at 60. This turn is automatic: the owner has not written.",
    "{close}",
    "{work}",
    "3. Arm the second idle prod: call send_later with delay_minutes {delay} and exactly this "
    "message: \u00ab{msg}\u00bb.",
    "4. Reply with exactly this line, with no caption and no closing state, and, where step 2 changed "
    "something, one line above it that says what: \u00abQuiet idle prod at {at}: the cache is warm, and a "
    "recap follows at {then} if the session stays idle.\u00bb",
))
STANDING_STEP = ("1. This is a program's standing session, which stays open between the owner's "
                 "visits. Do not close it out; go on to step 2.")
STANDING_TEXT = "\n".join((
    "Idle prod {k} of this program's standing session. The session has been idle for {n} minutes "
    "and its prompt cache lapses at 60. This turn is automatic: the owner has not written.",
    STANDING_STEP,
    "{work}",
    "3. If step 2 took a step, arm the next idle prod: call send_later with delay_minutes {delay} and "
    "exactly this message: \u00ab{msg}\u00bb, and reply with exactly this line, with no caption and no "
    "closing state: \u00abIdle prod at {at}: took a step; the next one is at {then}.\u00bb",
    "4. If it took none, arm no further idle prod and reply with exactly this line, with no caption "
    "and no closing state: \u00abIdle prod at {at}: no step waits on this session; the next prompt "
    "re-arms the idle prod.\u00bb",
))
HANDED = ("This session gave the owner the prompt that hands its standing role on, and no session is known to have "
          "taken the role yet. Take no step of the role's work and arm no further idle prod. Reply with exactly this "
          "line, with no caption and no closing state: \u00abThis session has retired; its hand-off prompt waits for the "
          "owner to start the next one.\u00bb")
RETIRED = "{wind} This idle prod is the last for this session: arm no further idle prod."
REMINDER = ("\nOne more line, a reminder for the owner: this session has held the standing role {title} for "
            "{days} days, past the {limit} after which a role is due to pass. Add this line after the reply "
            "the steps above call for: \u00abThis session has held {title} for {days} days. Say "
            "\u201cpass the baton\u201d here for the prompt that starts its successor.\u00bb")
SECOND = "\n".join((
    "Idle prod, second of two, and the last. The owner has not written since the first. This "
    "turn is automatic.",
    "1. Write a recap for a reader coming back cold: how the session started and where to pick up. "
    "Give each decision that waits on the owner one bullet: a bold lead of one to three words that names its "
    "topic and ends in a colon, then the question. Link each document the "
    "bullet names where it names it. Close the bullet with a walkthrough \U0001f441\ufe0f\u200d\U0001f5e8\ufe0f of the pages that bear "
    "on the question, even when that is one page; its intro says what the pages are.",
    "2. Close the session out: write a pick-up point wherever one is missing, such as an open "
    "pull request's guide; unsubscribe from every pull request this session is subscribed to; "
    "and arm no further idle prod.",
    "3. Close with the caption and one closing state, and say that this is the second and last "
    "idle prod.",
))


# ── The rules ───────────────────────────────────────────────────────────────

def message(stamp):
    """The message a session sends itself, under the id `stamp`."""
    return MESSAGE.format(id=stamp)


def owner(prompt):
    """Whether a submitted prompt is one the owner typed, not a wake."""
    return isinstance(prompt, str) and not prompt.lstrip().startswith(NOT_OWNER)


def cloud(environ):
    """Whether an environment is a cloud session's, the one kind that has a
    send_later tool."""
    return environ.get("CLAUDE_CODE_REMOTE") == "true"


def owner_clock(at):
    """The time `at` as the owner reads it, as 12:15pm, by
    session-detail-caption.py's clock and zone; in UTC with a Z where that file
    cannot be loaded."""
    try:
        import importlib.util
        spec = importlib.util.spec_from_file_location("session_detail_caption", os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "session-detail-caption.py"))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.clock(at).split(" ", 1)[1]
    except Exception:
        utc = time.gmtime(at)
        return f"{utc.tm_hour}:{utc.tm_min:02d}Z"


def program_session(environ):
    """Whether this is a program's standing session, by
    session-detail-caption.py's standing(); False where that file cannot be
    loaded."""
    try:
        import importlib.util
        spec = importlib.util.spec_from_file_location("session_detail_caption", os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "session-detail-caption.py"))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.standing(environ) is not None
    except Exception:
        return False


def arming(prompt, remote, pending, context, fresh):
    """The instruction a submitted prompt calls for, or None. `remote` says the
    session is a cloud session, `context` is its context in tokens, and `fresh`
    is the id a message armed now would carry."""
    if not owner(prompt) or not remote or pending or not context:
        return None
    return ARM.format(delay=RECAP, msg=message(fresh))


def moving(trigger, due, now):
    """The instruction that moves a pending idle prod to RECAP minutes from now,
    or None when its trigger_id is unknown or its time is not still ahead."""
    if (not isinstance(trigger, str) or not re.fullmatch(r"[\w-]+", trigger)
            or not isinstance(due, (int, float)) or now >= due):
        return None
    at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now + RECAP * 60))
    return MOVE.format(trigger=trigger, delay=RECAP, at=at)


def work_step(work=None, sid=""):
    """Step 2: the general step or, for a program's standing session, the open
    inquiries whose Next: names it, as `work` rows {id, next}."""
    if not work:
        return WORK_STEP
    rows = "\n".join(f"   - {row['id']}: {shorten(row['next'], 300)}" for row in work[:WORK_ROWS])
    return INQUIRY_STEP.format(sid=sid or "<session>", rows=rows)


def shorten(text, n):
    text = " ".join(str(text).split())
    return text if len(text) <= n else text[:n].rsplit(" ", 1)[0].rstrip(",;:") + "\u2026"


def baton(environ, now):
    """What a passed or long-held standing role adds to a due idle prod:
    (retired, reminder). `retired` is the wind-down instruction for a session a
    role lists as an earlier holder, or the one-line instruction for a holder
    that has handed its role off, and `reminder` the line for a holder whose
    `since` is more than PASS_DAYS days old; each is None where it does not
    apply, and both where the declarations cannot be read."""
    try:
        import importlib.util
        spec = importlib.util.spec_from_file_location("standing_sessions", os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "standing-sessions.py"))
        ss = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(ss)
        kind, row, entry = ss.role(ss.declared(environ, ROLE_WAIT), environ.get("CLAUDE_CODE_REMOTE_SESSION_ID"))
        if kind == "past":
            return RETIRED.format(wind=ss.wind_down(row, entry)), None
        if ss.title_check(environ, environ.get("CLAUDE_CODE_REMOTE_SESSION_ID")).get("prompt"):
            return HANDED, None
        since = epoch(row["since"]) if kind == "holder" else None
        if since is not None and now - since > PASS_DAYS * 86400:
            return None, REMINDER.format(title=ss.title(row), days=int((now - since) // 86400), limit=PASS_DAYS)
    except Exception:
        pass
    return None, None


def decide(read, latest, minutes, ran, fresh, now, work=None, sid="", standing=False,
           retired=None, reminder=None, recapped=False, context=None):
    """What an idle prod that was just read calls for: its kind and the
    instruction. `read` is its id and `latest` the newest id the state holds;
    `minutes` is how long ago the session last responded before the wake; `ran`
    counts the idle prods run since the owner last typed; `now` is when it was
    read. `work` is the inquiry steps naming a standing session, as
    inquiry_work() finds them, and `sid` its id.
    `standing` says this is a program's standing session, which an idle prod
    never closes out. `retired` and `reminder` are baton()'s: the first
    replaces a due idle prod's instruction, the second follows it. `recapped`
    says the action recap has run since the owner last typed, and `context` is
    the session's context in tokens."""
    if latest and read < latest:
        return "duplicate", DUPLICATE
    minutes = max(0, minutes)
    awaited = not recapped and not ran  # the action recap is still to come
    if minutes < (RECAP_DUE if awaited else DUE):
        ago = "1 minute" if minutes == 1 else f"{minutes} minutes"
        d = max(1, (RECAP if awaited else DELAY) - minutes)
        return "early", EARLY.format(ago=ago, d=d, msg=message(fresh), at=owner_clock(now + d * 60))
    if retired:
        return "retired", retired
    if awaited and minutes < DUE:
        then = RECAP_NEXT.format(delay=DELAY, msg=message(fresh)) if (context or 0) >= FLOOR else RECAP_LAST
        return "recap", RECAP_TEXT.format(n=minutes, next=then)
    kind, text = due(minutes, ran, fresh, now, work, sid, standing)
    return kind, text + (reminder or "")


def due(minutes, ran, fresh, now, work, sid, standing):
    """decide(), for an idle prod that is due in a session that holds its place."""
    work_text = work_step(work, sid)
    if standing:
        return "standing", STANDING_TEXT.format(
            k=ran + 1, n=minutes, delay=DELAY, msg=message(fresh), work=work_text,
            at=owner_clock(now), then=owner_clock(now + DELAY * 60))
    if not ran:
        return "first", FIRST.format(n=minutes, delay=DELAY, msg=message(fresh), close=CLOSE_STEP,
                                     work=work_text, at=owner_clock(now),
                                     then=owner_clock(now + DELAY * 60))
    return "second", SECOND


# ── The state ───────────────────────────────────────────────────────────────

def temp_dir():
    """tempfile.gettempdir()'s answer without importing tempfile, whose import
    would be paid at every prompt."""
    for name in ("TMPDIR", "TEMP", "TMP"):
        path = os.environ.get(name)
        if path and os.path.isdir(path):
            return path
    if os.path.isdir("/tmp"):
        return "/tmp"
    import tempfile
    return tempfile.gettempdir()


def load(path):
    """The state at `path`, or where there is none yet, the one kept under the
    old folder name."""
    if not os.path.exists(path):
        path = os.path.join(os.path.dirname(os.path.dirname(path)), OLD_FOLDER, os.path.basename(path))
    try:
        with open(path, encoding="utf-8") as fh:
            state = json.load(fh)
        return state if isinstance(state, dict) else {}
    except (OSError, ValueError):
        return {}


def save(path, state):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    scratch = f"{path}.{os.getpid()}"
    with open(scratch, "w", encoding="utf-8") as fh:
        json.dump(state, fh)
    os.replace(scratch, path)


def waiting(state, now):
    """Whether an armed idle prod is still to come: sent, not yet read, and not
    more than GRACE minutes past its time."""
    if not state.get("pending"):
        return False
    due = state.get("due")
    return not isinstance(due, (int, float)) or now < due + GRACE * 60


def settled(state):
    """Mark the state as holding no pending idle prod."""
    state["pending"] = False
    state.pop("due", None)
    state.pop("trigger", None)


def new_id(now, after=None):
    """The id of a message written now: the UTC time, and should that not sort
    after the id `after`, that id with a suffix that does."""
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime(now))
    return stamp if not after or stamp > after else after + "-1"


def epoch(stamp):
    """An ISO timestamp as seconds since the epoch, or None."""
    from datetime import datetime, timezone
    try:
        at = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    except (AttributeError, TypeError, ValueError):
        return None
    return (at if at.tzinfo else at.replace(tzinfo=timezone.utc)).timestamp()


def stamp_in(value, name, zoned=False):
    """The time a tool's input or result gives under `name`, whatever its shape,
    as seconds since the epoch, or None. `zoned` passes over a time that names
    no zone."""
    zone = r"(?:Z|[+-]\d\d:\d\d)" + ("" if zoned else "?")
    found = re.search(name + r"\W+(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?" + zone + ")",
                      json.dumps(value))
    return epoch(found.group(1)) if found else None


def failed(result):
    return isinstance(result, dict) and bool(result.get("is_error") or result.get("isError"))


# ── The transcript ──────────────────────────────────────────────────────────

def tail(transcript, size):
    """The whole lines in the last `size` bytes of the transcript."""
    with open(transcript, "rb") as fh:
        fh.seek(0, os.SEEK_END)
        start = max(0, fh.tell() - size)
        fh.seek(start)
        lines = fh.read().split(b"\n")
    return lines[1:] if start else lines  # the first line is cut partway


def tokens(entry):
    """The context tokens of a main-conversation response, or 0 for any other
    entry. A notice the harness writes in the model's place counts none."""
    if not isinstance(entry, dict) or entry.get("type") != "assistant" or entry.get("isSidechain"):
        return 0
    reply = entry.get("message")
    usage = reply.get("usage") if isinstance(reply, dict) else None
    return sum(int(usage.get(k) or 0) for k in USAGE) if isinstance(usage, dict) else 0


def context_size(transcript):
    """Context tokens of the last main-conversation response, or None."""
    for raw in reversed(tail(transcript, TAIL)):
        if b'"usage"' not in raw:
            continue
        try:
            used = tokens(json.loads(raw))
        except ValueError:
            continue
        if used:
            return used
    return None


def tool_result(entry):
    if "toolUseResult" in entry:
        return True
    sent = entry.get("message")
    content = sent.get("content") if isinstance(sent, dict) else None
    return isinstance(content, list) and any(
        isinstance(block, dict) and block.get("type") == "tool_result" for block in content)


def opens_wake(entry):
    """Whether an entry opens a turn or was queued into one."""
    if entry.get("type") == "user":
        return not tool_result(entry)
    if entry.get("type") == "attachment":
        sent = entry.get("attachment")
        return isinstance(sent, dict) and sent.get("type") == "queued_command"
    return False


def last_response(transcript):
    """When the last main-conversation response before the newest wake was
    written, as seconds since the epoch, or None when the transcript's tail
    shows no such response."""
    woke = False
    for raw in reversed(tail(transcript, WAKE_TAIL)):
        if woke and b'"usage"' not in raw:
            continue
        try:
            entry = json.loads(raw)
        except ValueError:
            continue
        if not isinstance(entry, dict) or entry.get("isSidechain"):
            continue
        if not woke:
            woke = opens_wake(entry)
        elif tokens(entry):
            at = epoch(entry.get("timestamp"))
            if at is not None:
                return at
    return None


def before_quiet(last, quiet):
    """The session's last response, with a response made inside a turn this
    hook told to end at once read as the one before that turn."""
    if (last is not None and isinstance(quiet, dict)
            and isinstance(quiet.get("until"), (int, float))
            and isinstance(quiet.get("since"), (int, float)) and last <= quiet["until"]):
        return min(last, quiet["since"])
    return last


def human(origin):
    return isinstance(origin, dict) and origin.get("kind") == "human"


def owner_entry(entry):
    """Whether a transcript entry is a message the owner typed, by
    session-detail-caption.py's test: between turns or mid-turn."""
    if not isinstance(entry, dict) or entry.get("isSidechain"):
        return False
    if entry.get("type") == "user":
        return (human(entry.get("origin")) and not entry.get("isMeta")
                and not entry.get("isCompactSummary") and not tool_result(entry))
    if entry.get("type") == "attachment":
        sent = entry.get("attachment")
        return isinstance(sent, dict) and sent.get("type") == "queued_command" and human(sent.get("origin"))
    return False


def owner_since(transcript, mark):
    """Whether the owner has typed since the transcript was `mark` bytes long."""
    if not isinstance(mark, int) or not 0 <= mark <= os.path.getsize(transcript):
        return False
    with open(transcript, "rb") as fh:
        fh.seek(mark)
        for raw in fh:
            if b'"human"' not in raw:
                continue
            try:
                if owner_entry(json.loads(raw)):
                    return True
            except ValueError:
                continue
    return False


def inquiry_work(environ):
    """For a program's standing session, the open inquiry records whose Next:
    names it or its program, as inquiry_check.py's `pending --main` finds them: rows
    of {id, next}. [] for any other session, or where no store is found."""
    sid = str(environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "").strip()
    if not sid or not program_session(environ):
        return []
    import importlib.util
    from pathlib import Path
    spec = importlib.util.spec_from_file_location("inquiry_check", os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "inquiries", "inquiry_check.py"))
    ic = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ic)
    root = Path(environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())
    rows, deadline = [], time.monotonic() + ic.MAIN_WAIT
    for repo in ic.tracker_checkouts(root):
        rows += ic.nexts(ic.main_records(repo, deadline), sid, ic.programs(environ, repo))
    # A step that waits first on the owner goes after one the session can take now.
    rows.sort(key=lambda r: bool(OWNER_FIRST.match(r["next"])))
    return [{"id": r["id"], "next": r["next"]} for r in rows]


def strings(value):
    """Every string in a tool's response, whose shape is not guaranteed."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from strings(item)


# ── The four events ─────────────────────────────────────────────────────────

def on_prompt(payload, path, now):
    prompt = payload.get("prompt")
    if not owner(prompt):
        return None
    state = load(path)
    was = dict(state)
    if state.get("ran") or state.get("recapped"):
        state["ran"] = 0
        state.pop("mark", None)
        state.pop("recapped", None)
    state.pop("quiet", None)
    text = None
    if cloud(os.environ) and waiting(state, now):
        text = moving(state.get("trigger"), state.get("due"), now)
    elif cloud(os.environ):
        transcript = payload.get("transcript_path")
        found = isinstance(transcript, str) and os.path.isfile(transcript)
        fresh = new_id(now, state.get("latest") if isinstance(state.get("latest"), str) else None)
        text = arming(prompt, True, False, context_size(transcript) if found else None, fresh)
        if text:
            settled(state)
            state["latest"] = fresh
    if state != was:
        save(path, state)
    return text


def on_send(payload, path, now):
    given = payload.get("tool_input")
    sent = given.get("message") if isinstance(given, dict) else None
    mark = SENT.match(sent) if isinstance(sent, str) else None
    if not mark:
        return None
    result = payload.get("tool_response", payload.get("tool_result"))
    if failed(result):
        return None
    due = stamp_in(result, "fire_at")
    if due is None:
        delay = given.get("delay_minutes")
        due = now + 60 * (delay if isinstance(delay, (int, float)) and delay > 0 else DELAY)
    trigger = TRIGGER.search(json.dumps(result))
    state = load(path)
    state.update(latest=mark.group(1), pending=True, due=due)
    if trigger:
        state["trigger"] = trigger.group(1)
    else:
        state.pop("trigger", None)
    save(path, state)
    return None


def on_move(payload, path, now):
    given = payload.get("tool_input")
    trigger = given.get("trigger_id") if isinstance(given, dict) else None
    result = payload.get("tool_response", payload.get("tool_result"))
    if not isinstance(trigger, str) or failed(result):
        return None
    state = load(path)
    if not state.get("pending") or state.get("trigger") != trigger:
        return None
    due = stamp_in(result, "next_run_at", True)
    if due is None:
        due = stamp_in(result, "run_once_at", True)
    if due is None:
        due = stamp_in(given, "run_once_at", True)
    if due is None:
        return None
    state["due"] = due
    save(path, state)
    return None


def on_read(payload, path, now):
    body = "\n".join(strings(payload.get("tool_response", payload.get("tool_result"))))
    ids = READ.findall(body)
    if not ids:
        return None
    read = max(ids)
    state = load(path)
    latest = state.get("latest") if isinstance(state.get("latest"), str) else None
    duplicate = bool(latest and read < latest)
    transcript = payload.get("transcript_path")
    found = isinstance(transcript, str) and os.path.isfile(transcript)
    last = before_quiet(last_response(transcript) if found else None, state.get("quiet"))
    if last is None and not duplicate:
        return None
    minutes = 0 if last is None else max(0, int(now - last)) // 60
    ran = state.get("ran") if isinstance(state.get("ran"), int) else 0
    recapped = bool(state.get("recapped"))
    if (ran or recapped) and found and owner_since(transcript, state.get("mark")):
        ran, recapped = 0, False
    fresh = new_id(now, max(read, latest or ""))
    work = None
    if not duplicate and minutes >= DUE:
        try:
            work = inquiry_work(os.environ)
        except Exception:
            work = None
    sid = str(os.environ.get("CLAUDE_CODE_REMOTE_SESSION_ID") or "")
    standing = not duplicate and minutes >= DUE and program_session(os.environ)
    live = not duplicate and minutes >= (DUE if recapped or ran else RECAP_DUE)
    retired, reminder = baton(os.environ, now) if live else (None, None)
    kind, text = decide(read, latest, minutes, ran, fresh, now, work, sid, standing, retired, reminder,
                        recapped, context_size(transcript) if found else None)
    if kind in ("duplicate", "early"):
        if last is not None:
            state["quiet"] = {"until": now + SLACK * 60, "since": last}
    else:
        state.pop("quiet", None)
    if kind != "duplicate":  # the later idle prod a duplicate gives way to is still to come
        settled(state)
    if kind == "recap" or recapped:
        state["recapped"] = True
    elif kind != "duplicate":
        state.pop("recapped", None)
    if kind == "early":
        state["latest"] = fresh
    elif kind == "recap":
        state.update(latest=fresh, ran=0, mark=os.path.getsize(transcript))
    elif kind == "first" or (kind == "standing" and not ran):
        state.update(latest=fresh, ran=1, mark=os.path.getsize(transcript))
    elif kind == "standing":
        state.update(latest=fresh, ran=ran + 1)
    elif kind == "second":
        state["ran"] = ran + 1
    save(path, state)
    return text


def main():
    try:
        payload = json.loads(sys.stdin.buffer.read().decode("utf-8", "replace") or "{}")
    except ValueError:
        return
    if not isinstance(payload, dict) or payload.get("agent_id"):
        return
    session = str(payload.get("session_id") or "")
    if not re.fullmatch(r"[\w.-]+", session):
        return
    event = payload.get("hook_event_name")
    tool = str(payload.get("tool_name") or "")
    path = os.path.join(temp_dir(), FOLDER, session)
    now = time.time()
    if event == "UserPromptSubmit":
        text = on_prompt(payload, path, now)
    elif event == "PostToolUse" and re.fullmatch(r"mcp__.+__send_later", tool):
        text = on_send(payload, path, now)
    elif event == "PostToolUse" and re.fullmatch(r"mcp__.+__update_trigger", tool):
        text = on_move(payload, path, now)
    elif event == "PostToolUse" and tool == "ReadNotifications":
        text = on_read(payload, path, now)
    else:
        return
    if text:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": event, "additionalContext": text}}))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
