using System.Text.Json;
using System.Text;
using WebTools.Desktop;

static class PhoneChecks
{
    public static void Run(Action<bool, string> check)
    {
        check(NavigationPolicy.FilesUrl("https://laptop.fixture.ts.net/") == "https://laptop.fixture.ts.net/#view=files",
            "The native Files entry opens the configured private Now root at its Files view.");
        check(new string?[] { null, "", "http://laptop.fixture.ts.net/", "https://laptop.fixture.ts.net:8443/",
            "https://user:secret@laptop.fixture.ts.net/", "https://laptop.fixture.ts.net/?token=secret",
            "https://laptop.fixture.ts.net/#view=now", "https://laptop.fixture.ts.net/other",
            "https://laptop.fixture.ts.net.evil.test/", "https://fixture.example/", "file:///private" }
            .All(url => NavigationPolicy.FilesUrl(url) is null),
            "The native Files entry accepts only a private HTTPS root without credentials, query data or alternate routes.");
        var now = DateTimeOffset.UtcNow;
        var job = new Errand("test-1", "A result", "Private request note", "complete", now, now,
            "private host", "Settled", new string('r', 25000), true, true, true);
        var local = new LocalSession("local", "Codex", "Working locally", "working", now, "C:\\private\\workspace", "Checking changes");
        var cloud = new LocalSession("cloud", "Claude", "Cloud choice", "recorded", now, "", "Recorded: choice needed", "Cloud");
        var snapshot = new LenovoSnapshot(new(now, now, "revision", true, null, [job]),
            new("detected", "Process present", now), [], [new("private", "Private place", "C:\\private")],
            [new("download", "private-file.txt", now, 42)], "Fixture Lenovo", now,
            new([local], []), 8, new([cloud], now, null), []);
        var phone = PhoneActivity.Create(snapshot, now);
        var text = JsonSerializer.Serialize(phone);
        check(!new[] { "Private request note", "private host", "private-file.txt", "workspace", "Places", "Downloads" }.Any(text.Contains),
            "The phone snapshot omits filesystem paths, downloads, host metadata and request notes.");
        check(!text.Contains(new string('r', 100)), "Reply bodies are excluded from the phone activity list.");
        check(PhoneActivity.Reply(snapshot, "test-1")?.Length == 20000 && PhoneActivity.Reply(snapshot, "missing") is null,
            "Result bodies are bounded and only existing results are available.");
        var result = PhoneActivity.Result(snapshot, "test-1");
        check(result is { SourceKind: "reply", Message: "Settled", Files.Count: 0, FilesUnavailable: false } && result.RecordedAt == now
            && result.Reply == PhoneActivity.Reply(snapshot, "test-1") && result.SourceUrl == NavigationPolicy.ErrandUrl("test-1", true)
            && PhoneActivity.Result(snapshot, "missing") is null && PhoneActivity.Result(snapshot, "../test-1") is null,
            "Selected result metadata preserves the backward-compatible reply, recorded message, timestamp and exact saved source without a polling file list.");
        var report = Activity.Join("report-1", JsonSerializer.Deserialize<JsonElement>("""{"run":{"method":"codex-errand"}}"""), default,
            JsonSerializer.Deserialize<JsonElement>("""{"ok":false,"closedAt":"2026-11-21T12:00:00Z","message":"Migration blocked: active-session","data":{"report":"PRECONDITIONS\nChecked the folders"}}"""), true, default)!;
        var reportSnapshot = snapshot with { Activity = snapshot.Activity with { Errands = [report] } };
        check(report.State == "failed" && PhoneActivity.Result(reportSnapshot, report.Id) is {
                SourceKind: "report", Reply: "PRECONDITIONS\nChecked the folders", Message: "Migration blocked: active-session" }
            && !JsonSerializer.Serialize(PhoneActivity.Create(reportSnapshot, now)).Contains("ReplySourceKind"),
            "A saved report remains a report and an explicit failed result retains its stored error rather than becoming a live classification.");
        check(phone.Items.Single(i => i.Kind == "cloud") is { State: "recorded", NeedsAttention: true, Location: "Cloud" },
            "Published cloud choices need attention without becoming running sessions.");
        check(phone.Items.Single(i => i.Kind == "session").Url is null && phone.Items.Single(i => i.Kind == "errand").Url!.Contains("view=files"),
            "Phone links use Web Tools results and omit desktop folder actions.");
        check(PhoneActivity.Create(snapshot with { Activity = snapshot.Activity with { Connected = false, Revision = null } }, now)
            .Sources is { QueueAvailable: false, RecordsConnected: false }, "An unavailable queue remains distinct from a clear queue.");
        var blankTitle = CloudSessions.Parse(JsonSerializer.Serialize(new { rows = new[] {
            new { id = "cloud", agent = "https://claude.ai/code/session_test", title = "", ask = "A named session", ended = now }
        } }), now);
        check(blankTitle.Items.Single().Title == "A named session", "A blank cloud title falls back to the session request.");
        const string thread = "00000000-0000-0000-0000-000000000001";
        const string instance = "00000000-0000-0000-0000-000000000002-v2";
        var geminiUrl = $"https://antigravity.google.com/r/{instance}?p=c%2F{thread}";
        var claudeUrl = "https://claude.ai/code/session_original";
        check(SessionLinks.For("Codex",thread) == "codex://threads/" + thread
            && SessionLinks.For("Gemini",thread,geminiInstance:instance) == geminiUrl
            && SessionLinks.For("Claude","short",claudeUrl) == claudeUrl,
            "Session links use the technical Codex thread, actual Gemini instance and original Claude source.");
        check(SessionLinks.For("Codex","new") is null && SessionLinks.For("Gemini",thread) is null
            && SessionLinks.For("Claude","short") is null,
            "Missing routing never becomes a guessed session or a new-conversation link.");
        check(new[] { "javascript:alert(1)", "codex://threads/new", "codex://threads/" + thread + "?prompt=run",
            "https://claude.ai.evil.test/code/session_original", "https://name@claude.ai/code/session_original",
            "https://claude.ai:8443/code/session_original", claudeUrl + "?q=send", claudeUrl + "#other",
            geminiUrl + "&action=run", geminiUrl.Replace(instance,"../../other"), geminiUrl.Replace("c%2F","file%2F")
        }.All(url => SessionLinks.Safe(url) is null), "Provider session navigation rejects injection, credentials, alternate ports and unsupported actions.");
        check(NavigationPolicy.IsExternalPage(geminiUrl) && NavigationPolicy.IsExternalPage(claudeUrl)
            && NavigationPolicy.IsExternalPage("codex://threads/" + thread),
            "Known exact session routes may leave the desktop WebView through the system handler.");
        check(NavigationPolicy.ExternalTarget("codex://threads/" + thread) == "codex://threads/" + thread
            && new[] { "codex://threads/new", "codex://settings", "file:///private", "javascript:alert(1)" }
                .All(url=>NavigationPolicy.ExternalTarget(url) is null),
            "The final shell dispatcher accepts the exact Codex thread URI and rejects unrelated native actions and schemes.");
        check(new[] { "https://chatgpt.com/", "https://antigravity.google.com/", "https://claude.ai/code",
            geminiUrl,claudeUrl,"codex://threads/" + thread,NavigationPolicy.ErrandUrl("saved"),NavigationPolicy.ErrandUrl("saved",true),
            NavigationPolicy.AppUrl + "?view=sessions&session=older" }.All(url=>NavigationPolicy.IsExternalPage(url) && NavigationPolicy.ExternalTarget(url) is not null)
            && !NavigationPolicy.IsExternalPage("https://mehrlander.github.io.evil.test/web-tools/app/"),
            "Every launcher destination category passes both the WebView boundary and final dispatcher, including saved Web Tools records.");
        var historical = CloudSessions.Parse(JsonSerializer.Serialize(new { rows = new[] {
            new { id = "older", agent = claudeUrl, ended = now.AddDays(-2) }
        } }),now);
        check(historical.Items.Count == 0 && historical.SessionUrls?["older"] == claudeUrl,
            "Original Claude URLs remain available for older recent cards without reviving old sessions as current work.");
        var linked = PhoneActivity.Create(snapshot with {
            Sessions = new([local with { Id = thread },local with { Id = thread, Provider = "Gemini" }],[]),
            Cloud = historical, GeminiInstanceId = instance,
            Changes = [new("cloud:older","journal-id","Claude","Older work","idle",now,"Reply","Cloud",null),
                new("errand:" + thread,"errand-change","Gemini","A saved errand","complete",now,"Result","Lenovo",NavigationPolicy.ErrandUrl(thread,true))]
        },now);
        check(linked.Items.Single(i=>i.Provider == "Codex").SessionUrl == "codex://threads/" + thread
            && linked.Items.Single(i=>i.Provider == "Gemini" && i.Kind == "session").SessionUrl == geminiUrl
            && linked.Changes?.Single(c=>c.Key == "cloud:older").SessionUrl == claudeUrl,
            "The phone projects direct provider links for current local work and historical Claude records separately from Web Tools detail URLs.");
        check(linked.Changes?.Single(c=>c.Key.StartsWith("errand:")).SessionUrl is null,
            "An errand whose ID resembles a conversation UUID never gains a fabricated provider session link.");
        var jobs = new[] { "Gemini", "Codex", "Claude" }.SelectMany(provider =>
            new[] { "queued", "claimed", "reply", "complete", "declined" }.Select(state => job with {
                Id = provider.ToLowerInvariant() + "-" + state, Provider = provider, State = state,
                Message = state == "declined" ? "Cancelled by owner" : job.Message
            })).ToList();
        var routed = PhoneActivity.Create(snapshot with { Activity = snapshot.Activity with { Errands = jobs },
            Sessions = new([], []), Cloud = new([], now, null) }, now);
        check(routed.Items.Count == 15 && jobs.All(j => routed.Items.Any(i => i.Id == j.Id
            && i.Provider == j.Provider && i.State == j.State && i.SessionUrl is null)),
            "The phone projects every assistant's queued, claimed, arriving, completed and declined errands without inventing conversation links.");
        check(routed.Items.Where(i => i.Provider != "Gemini").All(i => i.Location == "")
            && routed.Items.Where(i => i.Provider == "Gemini").All(i => i.Location == "Lenovo"),
            "Only the lenovo-daemon method establishes an errand's execution location.");
        check(routed.Items.All(i => i.Url == NavigationPolicy.ErrandUrl(i.Id, i.State is "reply" or "complete" or "declined")),
            "Every assistant's errand links to its matching Web Tools request or result.");
        var cancelled = job with { State = "declined", Reply = "An earlier interim reply", Message = "Cancelled by owner" };
        var cancelledSnapshot = snapshot with { Activity = snapshot.Activity with { Errands = [cancelled] } };
        check(PhoneActivity.Errands(cancelledSnapshot, now).Items.Single() is { State: "declined", NeedsAttention: false }
            && PhoneActivity.Reply(cancelledSnapshot, cancelled.Id) == "Cancelled by owner",
            "A declined errand exposes its cancellation reason ahead of old interim prose without implying failure or requiring attention.");
        var old = job with { Id = "older-result", UpdatedAt = now.AddDays(-10), Reply = "  ", Message = "A useful result", Provider = "Claude", Venue = "anthropic-cloud", ClaimedAt = now.AddDays(-11) };
        var errandSnapshot = snapshot with { Activity = snapshot.Activity with { Errands = [old] } };
        var errandPhone = PhoneActivity.Errands(errandSnapshot, now);
        check(!PhoneActivity.Create(errandSnapshot, now).Items.Any(i => i.Id == old.Id)
            && errandPhone.Items.Single() is { Location: "Cloud", ClaimedAt: not null, NeedsAttention: false },
            "The dedicated queue retains older results and execution venue without extending the Now feed's horizon.");
        check(PhoneActivity.Reply(errandSnapshot, old.Id) == "A useful result",
            "An empty or whitespace reply falls back to the recorded result message.");
        check(!JsonSerializer.Serialize(errandPhone).Contains("Private request note")
            && !JsonSerializer.Serialize(errandPhone).Contains("private host"),
            "The focused errand API preserves the phone's request-note and host boundary.");
        var journalPath = Path.Combine(Path.GetTempPath(), "errand-lanes-" + Guid.NewGuid().ToString("N") + ".json");
        try {
            var changes = new ChangeJournal(journalPath).Observe([], jobs, now);
            check(jobs.All(j => changes.Any(c => c.Key == "errand:" + j.Id && c.Provider == j.Provider
                && c.Location == j.Location && (!c.Detail.Contains("Gemini") || j.Provider == "Gemini"))),
                "The saved change journal retains the assistant and avoids Gemini worker wording on other assistants' errands.");
            check(jobs.Where(j => j.State == "declined").All(j => changes.Any(c => c.Key == "errand:" + j.Id
                && c.Detail == "Errand declined · Cancelled by owner" && c.Url == NavigationPolicy.ErrandUrl(j.Id, true))),
                "The change journal preserves a decline's reason and saved-result link without claiming success.");
        } finally { File.Delete(journalPath); File.Delete(journalPath + ".tmp"); }
    }

    public static async Task RunOutputChecks(Action<bool, string> check)
    {
        var revision = new string('a', 40);
        var sha = new string('b', 40);
        var calls = new List<string[]>();
        var body = Encoding.UTF8.GetBytes("# Stored report\n\nA report body.");
        string tree = $"100644 blob {sha} {body.Length}\terrands/output/result-1/nested/report.md\0"
            + $"100644 blob {sha} {body.Length}\terrands/output/other-result/report.md\0"
            + $"120000 blob {sha} 16\terrands/output/result-1/link.txt\0"
            + $"160000 commit {sha} -\terrands/output/result-1/submodule\0"
            + $"100644 blob {sha} 10\terrands/output/result-1/../escape.txt\0";
        string probe = $"{sha} blob {body.Length}\n";
        var bytes = body;
        var reader = new ErrandOutputReader("unused-fixture", (arguments, input, maximum, stop) => {
            calls.Add(arguments);
            var command = arguments.SkipWhile(argument => argument is not ("ls-tree" or "cat-file")).ToArray();
            return Task.FromResult(command[0] == "ls-tree" ? Encoding.UTF8.GetBytes(tree)
                : command.Contains("--batch-check") ? Encoding.ASCII.GetBytes(probe) : bytes);
        });
        var listed = await reader.List(revision, "result-1");
        check(listed.Status == 200 && listed.Value is { Files.Count: 1 } && listed.Value.Files[0] is {
            Name: "report.md", Path: "nested/report.md" } && listed.Value.Files[0].Bytes == body.Length,
            "An owned immutable tree lists relative regular blobs and excludes another errand, symlink, submodule and traversal entries.");
        var catalog = listed.Value!;
        var count = calls.Count;
        foreach (var path in new[] { "../report.md", "/report.md", "C:/private/report.md", "nested\\report.md", "nested//report.md", ".git/config", "nested/CON.txt", "nested/report.md ", "nested/report.md\0" })
            check((await reader.Open(catalog, path, false)).Status == 400, "Result file validation rejects " + JsonSerializer.Serialize(path) + " before reading Git.");
        check((await reader.Open(catalog, "other/report.md", false)).Status == 404 && calls.Count == count,
            "A valid-looking path absent from this result's catalog does not read arbitrary Git objects.");
        var opened = await reader.Open(catalog, "nested/report.md", false);
        check(opened.Status == 200 && opened.Value is { ContentType: "text/plain; charset=utf-8", DownloadName: null }
            && opened.Value.Bytes.SequenceEqual(body), "A committed UTF-8 Markdown output is available for the app's own rendered preview.");
        check((await reader.Open(catalog, "nested/report.md", true)).Value is { ContentType: "application/octet-stream", DownloadName: "report.md" },
            "An explicit result download uses a safe attachment while preserving the original name.");
        probe = sha + " missing\n";
        check((await reader.Open(catalog, "nested/report.md", false)).Status == 404,
            "A missing local immutable blob returns not found without an implicit remote fetch.");
        probe = $"{sha} tree {body.Length}\n";
        check((await reader.Open(catalog, "nested/report.md", false)).Status == 503,
            "A non-blob object cannot masquerade as an output file.");
        probe = $"{sha} blob {body.Length + 1}\n";
        count = calls.Count;
        check((await reader.Open(catalog, "nested/report.md", false)).Status == 503 && calls.Count == count + 1,
            "A length mismatch is rejected by the size probe before the blob read.");
        var oversized = catalog with { Files = [catalog.Files[0] with { Bytes = ErrandOutputReader.MaximumBytes + 1L }] };
        count = calls.Count;
        check((await reader.Open(oversized, "nested/report.md", false)).Status == 413 && calls.Count == count,
            "The 32 MiB output bound is enforced before starting any object read.");
        probe = $"{sha} blob {body.Length}\n";
        bytes = new byte[body.Length + 1];
        check((await reader.Open(catalog, "nested/report.md", false)).Status == 503,
            "A blob stream exceeding its independently checked length is rejected by the bounded reader.");
        var empty = catalog with { Files = [new("stderr.log", "stderr.log", sha, 0)] };
        probe = $"{sha} blob 0\n";
        bytes = [];
        check((await reader.Open(empty, "stderr.log", false)).Value is { Bytes.Length: 0, ContentType: "text/plain; charset=utf-8" },
            "A legitimate empty stderr output remains available, including the zero-byte representation served by HEAD.");
        var html = catalog with { Files = [new("report.html", "report.html", sha, 14)] };
        probe = $"{sha} blob 14\n";
        bytes = "<h1>Hello</h1>"u8.ToArray();
        check((await reader.Open(html, "report.html", false)).Value is { ContentType: "application/octet-stream", DownloadName: "report.html" },
            "Active HTML output is an attachment rather than executable inline content.");
        tree = $"100644 blob {sha} {body.Length}\terrands/output/result-1/nested/%2e%2e/100% complete.md\0";
        probe = $"{sha} blob {body.Length}\n";
        bytes = body;
        var percentCatalog = (await reader.List(revision, "result-1")).Value!;
        check(percentCatalog.Files.Single().Path == "nested/%2e%2e/100% complete.md"
            && (await reader.Open(percentCatalog, "nested/%2e%2e/100% complete.md", false)).Value?.Bytes.SequenceEqual(body) == true,
            "A literal percent or escape-looking output name opens only as the exact immutable catalog entry without another decode.");
        check((await reader.Open(percentCatalog, "nested/../100% complete.md", false)).Status == 400
            && (await reader.Open(percentCatalog, "nested/%252e%252e/100%25 complete.md", false)).Status == 404,
            "A traversal or differently escaped name never aliases the literal percent output entry.");
        check(calls.All(arguments => arguments.Take(3).SequenceEqual(new[] { "--no-lazy-fetch", "--no-replace-objects", "--literal-pathspecs" })
            && arguments.Contains("--no-optional-locks") && arguments.Contains("core.fsmonitor=false")
            && arguments.Contains("gc.auto=0") && arguments.Contains("maintenance.auto=false")
            && arguments.Contains("credential.interactive=never")
            && arguments.Count(argument => argument is "ls-tree" or "cat-file") == 1),
            "Every selected output operation is a local immutable tree or blob read with lazy fetch and object replacement disabled.");
    }
}
