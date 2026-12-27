using System.Reflection;
using WebTools.Desktop;

static class ActivityCollectorResultChecks
{
    public static async Task Run(Action<bool, string> check)
    {
        var now = DateTimeOffset.UtcNow;
        var errand = new Errand("unavailable-output", "Saved report", "", "failed", now, now, null,
            "Worker stopped at an active session.", "The saved report is still readable.", true, false) { ReplySourceKind = "report" };
        var snapshot = new LenovoSnapshot(new(now, now, new string('a', 40), true, null, [errand]),
            new("detected", "", now), [], [], [], "Fixture", default, new([], []), 0, new([], now, null), []);
        // Publish an existing saved record without starting the machine scan.
        // An absent repository makes only the optional output catalog fail.
        var reader = new ErrandReader(Path.Combine(Path.GetTempPath(), "absent-output-repository-" + Guid.NewGuid().ToString("N")));
        var collector = new ActivityCollector();
        typeof(ActivityCollector).GetField("latest", BindingFlags.Instance | BindingFlags.NonPublic)!
            .SetValue(collector, new CollectedActivity(now, snapshot, 0) { ResultReader = reader });

        var result = await collector.ReadResult(errand.Id, CancellationToken.None);
        check(result.Status == 200 && result.Value is { FilesUnavailable: true, Files.Count: 0, SourceKind: "report" }
            && result.Value.Reply == errand.Reply && result.Value.Message == errand.Message,
            "An unavailable output catalog preserves the saved report and worker explanation with a separate attachments warning.");
        check((await collector.ReadResultFile(errand.Id, "report.md", false, CancellationToken.None)).Status == 503,
            "A saved-report fallback does not grant access to a file whose owned catalog could not be read.");
        check((await collector.ReadResult("missing-result", CancellationToken.None)).Status == 404
            && (await collector.ReadResult("../unavailable-output", CancellationToken.None)).Status == 400,
            "The optional-attachments fallback preserves missing-result and invalid-identifier responses.");
    }
}
