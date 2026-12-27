"""Real Git fixtures for the portable cloud-turn hook; no external service calls."""
import datetime as dt
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SOURCE = Path(__file__).resolve().parents[2] / "skills/hooks/session-activity.py"
spec = importlib.util.spec_from_file_location("session_activity", SOURCE)
activity = importlib.util.module_from_spec(spec)
spec.loader.exec_module(activity)


class CloudActivityChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="cloud-turn-check-")
        self.root = Path(self.temp.name)
        self.remote = self.root / "remote.git"
        self.repo = self.root / "records"
        subprocess.run(["git", "init", "--bare", "--initial-branch=background", str(self.remote)], check=True, capture_output=True)
        subprocess.run(["git", "init", "--initial-branch=main", str(self.repo)], check=True, capture_output=True)
        self.git("config", "user.name", "Turn fixture")
        self.git("config", "user.email", "fixture@example.test")
        self.git("config", "core.hooksPath", ".git/hooks")
        self.git("config", "commit.gpgsign", "false")
        self.git("remote", "add", "origin", str(self.remote))
        (self.repo / "sessions/tools").mkdir(parents=True)
        (self.repo / "sessions/tools/on-stop.sh").write_text("exit 0\n", encoding="utf-8")
        (self.repo / ".web-tools.json").write_text('{"sessions":"sessions"}', encoding="utf-8")
        (self.repo / "worker.txt").write_text("original", encoding="utf-8")
        self.git("add", ".")
        self.git("commit", "-m", "Seed fixture")
        self.git("push", "origin", "main:background")
        (self.repo / "worker.txt").write_text("uncommitted edit", encoding="utf-8")
        self.env = dict(os.environ, CLAUDE_PROJECT_DIR=str(self.repo), SESSIONS_ACTIVITY_STAGE=str(self.root / "stage"),
                        CLAUDE_CODE_REMOTE_SESSION_ID="cse_0123456789abcdefghijklmn")
        self.env.pop("SESSIONS_STORE", None)
        self.now = dt.datetime.now(dt.timezone.utc)
        self.payload = {"hook_event_name":"UserPromptSubmit", "session_id":"aabbccdd-1111-2222-3333-444444444444",
                        "prompt":"Inspect the queue", "cwd":str(self.repo)}

    def tearDown(self):
        self.temp.cleanup()

    def git(self, *args):
        return activity.git(self.repo, *args).decode().strip()

    def read(self, staged):
        return json.loads(staged[1].read_text(encoding="utf-8"))

    def test_prompt_tool_stop_lifecycle_and_throttle(self):
        start = activity.capture(self.payload, self.env, self.now)
        self.assertEqual(self.read(start)["state"], "working")
        self.assertEqual(self.read(start)["agent"], "https://claude.ai/code/session_0123456789abcdefghijklmn")
        started_at = self.read(start)["startedAt"]
        tool = dict(self.payload, hook_event_name="PreToolUse", tool_name="Read", tool_input={"path":"private/secret"})
        signal = activity.capture(tool, self.env, self.now + dt.timedelta(seconds=2))
        self.assertEqual(self.read(signal)["lastTool"], "Read")
        self.assertEqual(self.read(signal)["updatedAt"], (self.now + dt.timedelta(seconds=2)).isoformat(timespec="microseconds"))
        self.assertNotIn("private/secret", json.dumps(self.read(signal)))
        self.assertIsNone(activity.capture(tool, self.env, self.now + dt.timedelta(seconds=3)))
        self.assertIsNone(activity.capture(tool, self.env, self.now + dt.timedelta(seconds=91)))
        self.assertIsNotNone(activity.capture(tool, self.env, self.now + dt.timedelta(seconds=92)))
        stop = activity.capture(dict(self.payload, hook_event_name="Stop", last_assistant_message="Ready"), self.env, self.now + dt.timedelta(seconds=93))
        self.assertEqual(self.read(stop)["state"], "idle")
        self.assertEqual(self.read(stop)["response"], "Ready")
        self.assertEqual(self.read(stop)["prompt"], "Inspect the queue")
        self.assertEqual(self.read(stop)["startedAt"], started_at)

    def test_first_tool_after_prompt_stages_without_blank_noise(self):
        staged = activity.capture(self.payload, self.env, self.now)
        tool = dict(self.payload, hook_event_name="PreToolUse", tool_name="")
        self.assertIsNone(activity.capture(tool, self.env, self.now + dt.timedelta(seconds=1)))
        staged = activity.capture(dict(tool, tool_name="Read"), self.env, self.now + dt.timedelta(seconds=2))
        self.assertEqual(self.read(staged)["lastTool"], "Read")
        current = self.read(staged)
        for second, name in ((3, "Write"), (6, "bad tool"), (95, "")):
            self.assertIsNone(activity.capture(dict(tool, tool_name=name), self.env, self.now + dt.timedelta(seconds=second)))
            self.assertEqual(self.read(staged), current)

    def test_tool_signals_wait_ninety_seconds_whatever_the_tool(self):
        self.assertEqual(activity.TOOL_SIGNAL_SECONDS, 90)
        activity.capture(self.payload, self.env, self.now)
        tool = dict(self.payload, hook_event_name="PreToolUse", tool_name="Read")
        staged = activity.capture(tool, self.env, self.now + dt.timedelta(seconds=1))
        current = self.read(staged)
        for second, name in ((2, "Bash"), (30, "Write"), (90, "Edit")):
            self.assertIsNone(activity.capture(dict(tool, tool_name=name), self.env, self.now + dt.timedelta(seconds=second)))
            self.assertEqual(self.read(staged), current)
        staged = activity.capture(dict(tool, tool_name="Bash"), self.env, self.now + dt.timedelta(seconds=91))
        self.assertEqual(self.read(staged)["lastTool"], "Bash")
        stop = activity.capture(dict(self.payload, hook_event_name="Stop", last_assistant_message="Done"),
                                self.env, self.now + dt.timedelta(seconds=92))
        self.assertEqual(self.read(stop)["state"], "idle")
        staged = activity.capture(dict(self.payload, prompt="Next turn"), self.env, self.now + dt.timedelta(seconds=93))
        self.assertEqual(self.read(staged)["state"], "working")
        staged = activity.capture(dict(tool, tool_name="Grep"), self.env, self.now + dt.timedelta(seconds=94))
        self.assertEqual(self.read(staged)["lastTool"], "Grep", "a new turn's first tool stages at once")
        for event in ("Stop", "StopFailure", "SessionEnd"):
            staged = activity.capture(dict(self.payload, hook_event_name=event), self.env, self.now + dt.timedelta(seconds=95))
            self.assertIsNotNone(staged, event + " stages inside the tool window")

    def test_tool_reporting_keeps_main_actor_isolation(self):
        staged = activity.capture(self.payload, self.env, self.now)
        tool = dict(self.payload, hook_event_name="PreToolUse", tool_name="Read")
        staged = activity.capture(tool, self.env, self.now + dt.timedelta(seconds=1))
        current = self.read(staged)
        self.assertIsNone(activity.capture(dict(tool, agent_id="delegated-agent", tool_name="Bash"), self.env,
                                           self.now + dt.timedelta(seconds=2)))
        self.assertEqual(self.read(staged), current)
        other = dict(self.env, CLAUDE_CODE_REMOTE_SESSION_ID="cse_zzzzzzzzzzzzzzzzzzzzzzzz")
        staged = activity.capture(tool, other, self.now + dt.timedelta(seconds=2))
        self.assertEqual(self.read(staged)["agent"], "https://claude.ai/code/session_zzzzzzzzzzzzzzzzzzzzzzzz")
        self.assertEqual(self.read(staged)["lastTool"], "Read")
        self.assertEqual(self.read(staged)["prompt"], "", "another actor cannot inherit the prior prompt")
        self.assertNotEqual(self.read(staged)["startedAt"], current["startedAt"])

    def test_stale_changed_tool_cannot_backdate_a_stopped_or_new_turn(self):
        activity.capture(self.payload, self.env, self.now)
        staged = activity.capture(dict(self.payload, hook_event_name="Stop", last_assistant_message="Done"),
                                  self.env, self.now + dt.timedelta(seconds=8))
        stopped = self.read(staged)
        tool = dict(self.payload, hook_event_name="PreToolUse", tool_name="Bash")
        for second in (7, 8):
            self.assertIsNone(activity.capture(tool, self.env, self.now + dt.timedelta(seconds=second)))
            self.assertEqual(self.read(staged), stopped)
        staged = activity.capture(dict(self.payload, prompt="Next turn"), self.env, self.now + dt.timedelta(seconds=10))
        current = self.read(staged)
        self.assertIsNone(activity.capture(tool, self.env, self.now + dt.timedelta(seconds=9)))
        self.assertEqual(self.read(staged), current)

    def test_inert_local_missing_store_and_subagent(self):
        self.assertIsNone(activity.capture(self.payload, dict(self.env, CLAUDE_CODE_REMOTE_SESSION_ID="")))
        self.assertIsNone(activity.capture(self.payload, dict(self.env, SESSIONS_STORE=str(self.root / "missing"))))
        self.assertIsNone(activity.capture(dict(self.payload, agent_id="subagent"), self.env))
        self.assertIsNone(activity.capture(dict(self.payload, session_id="../../escape"), self.env))

    def test_bounded_payload_and_failure_body(self):
        staged = activity.capture(dict(self.payload, prompt="x" * 5000), self.env, self.now)
        self.assertEqual(len(self.read(staged)["prompt"]), 2000)
        staged = activity.capture(dict(self.payload, hook_event_name="Stop", last_assistant_message="y" * 6000), self.env, self.now)
        self.assertEqual(len(self.read(staged)["response"]), 4000)
        staged = activity.capture(dict(self.payload, hook_event_name="StopFailure", error_details="secret error body"), self.env, self.now)
        self.assertEqual(self.read(staged)["state"], "interrupted")
        self.assertNotIn("secret error", json.dumps(self.read(staged)))

    def test_store_attached_midturn_recovers_prompt_without_tool_results(self):
        transcript = self.root / (self.payload["session_id"] + ".jsonl")
        transcript.write_text("\n".join(json.dumps(row) for row in [
            {"type":"user", "message":{"role":"user", "content":"First prompt"}},
            {"type":"user", "message":{"role":"user", "content":[{"type":"text", "text":"Current prompt"}]}},
            {"type":"user", "message":{"role":"user", "content":[{"type":"tool_result", "content":"Private result"}]}},
        ]), encoding="utf-8")
        staged = activity.capture(dict(self.payload, hook_event_name="PreToolUse", tool_name="Read", transcript_path=str(transcript)), self.env, self.now)
        self.assertEqual(self.read(staged)["prompt"], "Current prompt")
        self.assertEqual(self.read(staged)["lastTool"], "Read")
        self.assertEqual(self.read(staged)["state"], "working")
        self.assertNotIn("Private result", json.dumps(self.read(staged)))

    def test_recovered_prompt_is_bounded(self):
        transcript = self.root / (self.payload["session_id"] + ".jsonl")
        transcript.write_text(json.dumps({"type":"user", "message":{"role":"user", "content":"z" * 5000}}), encoding="utf-8")
        staged = activity.capture(dict(self.payload, hook_event_name="PreToolUse", tool_name="Read", transcript_path=str(transcript)), self.env, self.now)
        self.assertEqual(len(self.read(staged)["prompt"]), 2000)

    def test_git_publish_preserves_checkout_and_rejects_late_start(self):
        before = (self.git("rev-parse", "HEAD"), self.git("status", "--porcelain"), self.git("write-tree"))
        staged = activity.capture(self.payload, self.env, self.now)
        original = self.read(staged)
        activity.publish(*staged)
        target = "sessions/activity/" + self.now.strftime("%Y-%m-%d") + "/aabbccdd.json"
        self.assertEqual(json.loads(self.git("show", "origin/background:" + target))["state"], "working")
        staged = activity.capture(dict(self.payload, hook_event_name="Stop", last_assistant_message="Finished"), self.env, self.now + dt.timedelta(seconds=1))
        activity.publish(*staged)
        activity.atomic(staged[1], original)
        activity.publish(*staged)
        self.assertEqual(json.loads(self.git("show", "origin/background:" + target))["state"], "idle")
        after = (self.git("rev-parse", "HEAD"), self.git("status", "--porcelain"), self.git("write-tree"))
        self.assertEqual(before, after)
        self.assertEqual((self.repo / "worker.txt").read_text(encoding="utf-8"), "uncommitted edit")
        self.assertFalse((self.repo / "sessions/activity").exists())

    def test_concurrent_background_writer_is_preserved_on_retry(self):
        staged = activity.capture(self.payload, self.env, self.now)
        original_git = activity.git
        raced = []

        def interleaved(repo, *args, **kwargs):
            if args[0] == "push" and not raced:
                base = original_git(repo, "ls-remote", "origin", "refs/heads/background").decode().split()[0]
                tree = original_git(repo, "rev-parse", base + "^{tree}").decode().strip()
                commit = original_git(repo, "commit-tree", tree, "-p", base, "-m", "Concurrent worker update").decode().strip()
                original_git(repo, "push", "origin", commit + ":refs/heads/background")
                raced.append(commit)
            return original_git(repo, *args, **kwargs)

        activity.git = interleaved
        try:
            activity.publish(*staged)
        finally:
            activity.git = original_git
        self.assertEqual(self.git("rev-parse", "origin/background^"), raced[0])

    def objects(self):
        counts = dict(line.split(": ") for line in self.git("count-objects", "-v").splitlines())
        return int(counts["count"]) + int(counts["in-pack"])

    def fetches_around_another_writer(self, shallow):
        """The objects each fetch received, publishing before and after another writer's commit."""
        # The store's shape: background shares no history with main, and another writer owns most of it.
        writer = self.root / "writer"
        subprocess.run(["git", "init", "--initial-branch=background", str(writer)], check=True, capture_output=True)

        def write(*args):
            return activity.git(writer, *args).decode().strip()

        for setting in (("user.name", "Other writer"), ("user.email", "writer@example.test"), ("commit.gpgsign", "false")):
            write("config", *setting)
        write("remote", "add", "origin", str(self.remote))
        for number in range(40):
            (writer / ("errand-%d.txt" % number)).write_text(str(number), encoding="utf-8")
            write("add", ".")
            write("commit", "-m", "Daemon write %d" % number)
        write("push", "--force", "origin", "background")
        self.git("config", "remote.origin.fetch", "+refs/heads/main:refs/remotes/origin/main")
        self.git("update-ref", "-d", "refs/remotes/origin/background")
        if shallow:
            (self.repo / ".git/shallow").write_text(self.git("rev-parse", "HEAD") + "\n", encoding="utf-8")

        received = []
        original_git = activity.git

        def counting(repo, *args, **kwargs):
            if args[0] != "fetch":
                return original_git(repo, *args, **kwargs)
            before = self.objects()
            result = original_git(repo, *args, **kwargs)
            received.append(self.objects() - before)
            return result

        activity.git = counting
        try:
            activity.publish(*activity.capture(self.payload, self.env, self.now))
            write("pull", "--quiet", "origin", "background")
            (writer / "later.txt").write_text("later", encoding="utf-8")
            write("add", ".")
            write("commit", "-m", "Daemon write after the turn signal")
            write("push", "origin", "background")
            stop = dict(self.payload, hook_event_name="Stop", last_assistant_message="Finished")
            activity.publish(*activity.capture(stop, self.env, self.now + dt.timedelta(seconds=1)))
        finally:
            activity.git = original_git
        return received

    def test_second_fetch_is_small_where_the_clone_tracks_main_only(self):
        received = self.fetches_around_another_writer(shallow=False)
        self.assertGreaterEqual(received[0], 120)
        self.assertLess(received[1], 20, received)
        self.assertEqual(self.git("rev-parse", "--is-shallow-repository"), "false")

    def test_shallow_clone_first_fetches_the_tip_alone(self):
        received = self.fetches_around_another_writer(shallow=True)
        self.assertLess(received[0], 60, received)
        self.assertLess(received[1], 20, received)
        # The push from one commit of history leaves the branch's history whole: 40 writes, a signal, a write, a signal.
        count = subprocess.run(["git", "-C", str(self.remote), "rev-list", "--count", "background"], check=True, capture_output=True)
        self.assertEqual(int(count.stdout), 43)

    def test_coalesced_publisher_skips_superseded_staged_signal(self):
        first = activity.capture(self.payload, self.env, self.now)
        first_at = self.read(first)["updatedAt"]
        second = activity.capture(dict(self.payload, hook_event_name="Stop", last_assistant_message="Done"),
                                  self.env, self.now + dt.timedelta(seconds=1))
        second_at = self.read(second)["updatedAt"]
        head_before = self.git("rev-parse", "origin/background")
        activity.publish(*first, expected_at=first_at, coalesce_sec=0.01)
        self.assertEqual(self.git("rev-parse", "origin/background"), head_before)
        activity.publish(*second, expected_at=second_at, coalesce_sec=0.01)
        target = "sessions/activity/" + self.now.strftime("%Y-%m-%d") + "/aabbccdd.json"
        self.assertEqual(json.loads(self.git("show", "origin/background:" + target))["state"], "idle")

    def test_rapid_turn_signals_coalesce_to_only_the_latest_publication(self):
        staged = activity.capture(self.payload, self.env, self.now)
        prompt_at = self.read(staged)["updatedAt"]
        tool = dict(self.payload, hook_event_name="PreToolUse", tool_name="Read")
        staged = activity.capture(tool, self.env, self.now + dt.timedelta(seconds=1))
        read_at = self.read(staged)["updatedAt"]
        staged = activity.capture(dict(self.payload, hook_event_name="Stop", last_assistant_message="Done"),
                                  self.env, self.now + dt.timedelta(seconds=2))
        stop_at = self.read(staged)["updatedAt"]
        count_before = int(self.git("rev-list", "--count", "origin/background"))
        activity.publish(*staged, expected_at=prompt_at, coalesce_sec=0.01)
        activity.publish(*staged, expected_at=read_at, coalesce_sec=0.01)
        self.assertEqual(int(self.git("rev-list", "--count", "origin/background")), count_before)
        activity.publish(*staged, expected_at=stop_at, coalesce_sec=0.01)
        target = "sessions/activity/" + self.now.strftime("%Y-%m-%d") + "/aabbccdd.json"
        self.assertEqual(json.loads(self.git("show", "origin/background:" + target))["state"], "idle")
        self.assertEqual(int(self.git("rev-list", "--count", "origin/background")), count_before + 1)


if __name__ == "__main__":
    unittest.main()
