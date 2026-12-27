using WebTools.Desktop;
using System.Text.Json;

if (args.Length == 1 && args[0] == "--models-only") { await ModelReaderChecks.Run(); return; }
if (args.Length == 2 && args[0] == "--model-probe") { await ModelReaderChecks.Probe(args[1]); return; }

var checks = 0;
void Check(bool condition, string description)
{
    if (!condition) throw new InvalidOperationException(description);
    checks++;
}
if (args.Contains("--result-output-only")) {
    await ActivityCollectorResultChecks.Run(Check);
    Console.WriteLine($"{checks} focused saved-result fallback checks passed.");
    return;
}

var writerProbe = WorkspaceWriter.Start("root with spaces", "state", null, "probe", null,
    "{\"scheme\":\"windows-file-id-v1\",\"volume\":\"0000000000000001\",\"fileId\":\"00000000000000000000000000000001\"}");
Check(writerProbe.ArgumentList.Contains("probe") && writerProbe.ArgumentList.Contains("--store-identity")
    && !writerProbe.ArgumentList.Contains("--checkout") && !writerProbe.ArgumentList.Contains("--branch"),
    "The runtime guard probe passes only a typed identity and never dispatches a fetch.");
Check(!writerProbe.Environment.Keys.Any(key => key.StartsWith("GIT_CONFIG", StringComparison.OrdinalIgnoreCase)
    || key.Equals("GIT_DIR", StringComparison.OrdinalIgnoreCase) || key.Equals("GIT_WORK_TREE", StringComparison.OrdinalIgnoreCase)),
    "The guard worker cannot inherit repository redirects or injected Git configuration.");
var writerFetch = WorkspaceWriter.Start("root", "state", "private/main", "activity-fetch", "background");
Check(writerFetch.ArgumentList.Contains("--checkout") && writerFetch.ArgumentList.Contains("activity-fetch")
    && writerFetch.ArgumentList.Contains("background"), "Activity fetches use the shared Python mutation guard.");

string BlockedCode(string reason)
{
    using var document = JsonDocument.Parse(JsonSerializer.Serialize(new { protocol = 1, state = "blocked", reason }));
    try { WorkspaceWriter.RequireActivityFetchReady(document.RootElement); }
    catch (SyncFetchException failure) { return failure.Code; }
    throw new InvalidOperationException("A blocked activity fetch was accepted.");
}
Check(BlockedCode("updater-busy") == "local-busy" && BlockedCode("workspace-maintenance") == "local-maintenance",
    "Activity fetches retain local contention and maintenance without inventing a GitHub failure.");
Check(BlockedCode("fetch-failed") == "fetch-failed",
    "A real download failure remains distinct from a local repository hold.");
Check(BlockedCode("identity-changed") == "local-access-blocked"
    && BlockedCode("workspace-layout-unavailable") == "local-access-blocked"
    && BlockedCode("unrecognized private guard detail") == "local-access-blocked",
    "Other guard holds and unrecognized reasons use a fixed access code without leaking raw details.");
using (var ready = JsonDocument.Parse("""{"protocol":1,"state":"ready"}"""))
    WorkspaceWriter.RequireActivityFetchReady(ready.RootElement);
using (var malformed = JsonDocument.Parse("""{"protocol":1,"state":"blocked","reason":{"private":"detail"}}""")) {
    var safe = false;
    try { WorkspaceWriter.RequireActivityFetchReady(malformed.RootElement); }
    catch (SyncFetchException failure) { safe = failure.Code == "local-access-blocked" && !failure.Message.Contains("private"); }
    Check(safe, "An unexpected guard reason shape stays a local access failure with a fixed safe message.");
}
await ActivityFetchRetryChecks.Run(Check);
await ActivityCollectorResultChecks.Run(Check);

var redirected = Path.Combine(Path.GetTempPath(), "redirected downloads", "résult with spaces");
Check(FileRoots.TryGet("downloads", () => redirected, out var root)
    && root.Id == "downloads" && root.FullPath == Path.GetFullPath(redirected),
    "Downloads uses the current known-folder location, including redirection and Unicode.");

foreach (var invalid in new string?[] { null, "", "  ", "relative/downloads", @"C:downloads", @"\downloads", redirected + '\0' })
    Check(!FileRoots.TryGet("downloads", () => invalid, out _),
        "An unavailable or invalid known-folder path cannot become a Downloads root.");

foreach (var id in new[] { "", "unknown", "Downloads", "downloads/.." })
    Check(!FileRoots.TryGet(id, () => throw new InvalidOperationException("Unexpected Downloads lookup."), out _),
        "Only a fixed known root ID can request a Downloads lookup.");

Check(FileRoots.TryGet("outputs", () => throw new InvalidOperationException("Unexpected Downloads lookup."), out var outputs)
    && outputs.FullPath == Path.GetFullPath(FileRoots.OutputsDirectory),
    "The outputs root remains independent of the Downloads resolver.");

foreach (var path in new[] { "../outside.txt", "folder/.git/config", "file.txt:stream", @"folder\file.txt" })
    Check(FileRoots.Resolve(root, path, file: true, out _) == 400,
        "Downloads retains traversal, Git administrative, stream and separator checks.");

if (OperatingSystem.IsWindows()) {
    var native = KnownFolders.DownloadsPath();
    Check(native is not null && Path.IsPathFullyQualified(native)
        && FileRoots.TryGet("downloads", out var current)
        && current.FullPath == Path.GetFullPath(native),
        "The production resolver reads the Windows Downloads location without creating or reading its files.");
}

var workspaceFixture = Path.Combine(Path.GetTempPath(), "web-tools-workspace-paths-" + Guid.NewGuid().ToString("N"));
var workspaceRoot = Path.Combine(workspaceFixture, "gh");
Directory.CreateDirectory(workspaceRoot);
void CheckoutMarker(string path, bool linked = false)
{
    Directory.CreateDirectory(path);
    if (linked) File.WriteAllText(Path.Combine(path, ".git"), "gitdir: synthetic-worktree-metadata");
    else Directory.CreateDirectory(Path.Combine(path, ".git"));
}
try {
    var legacyPrivate = Path.Combine(workspaceRoot, "web-tools-private");
    CheckoutMarker(legacyPrivate);
    Check(KnownFolders.RepositoryPath(workspaceRoot, "web-tools-private") == legacyPrivate,
        "An existing flat private checkout remains the default before any folders move.");
    var legacyMain = Path.Combine(workspaceRoot, "web-tools-private-main");
    CheckoutMarker(legacyMain, linked: true);
    Check(KnownFolders.RepositoryPath(workspaceRoot, "web-tools-private") == legacyMain,
        "The legacy default-branch worktree can supply the private checkout.");
    var nestedPrivate = Path.Combine(legacyPrivate, "main");
    Directory.CreateDirectory(nestedPrivate);
    Check(KnownFolders.RepositoryPath(workspaceRoot, "web-tools-private") == legacyMain,
        "An unfinished container with no main checkout cannot displace the working private checkout.");
    CheckoutMarker(nestedPrivate, linked: true);
    var nestedSettings = new UserSettings { RepositoriesRoot = workspaceRoot };
    Check(nestedSettings.PrivateRepositoryPath == nestedPrivate
        && LenovoSignals.PlacePaths(workspaceRoot)["activity"] == nestedPrivate,
        "Private readers and desktop activity links select the nested main checkout ahead of legacy folders.");
    Check(!JsonSerializer.Serialize(nestedSettings).Contains("PrivateRepositoryPath", StringComparison.Ordinal),
        "Settings store the repository root rather than a derived private path that could become stale.");

    var alphaMain = Path.Combine(workspaceRoot, "alpha", "main");
    var betaMain = Path.Combine(workspaceRoot, "beta", "main");
    CheckoutMarker(alphaMain); CheckoutMarker(betaMain);
    Check(KnownFolders.RepositoryPath(workspaceRoot, "alpha") == alphaMain
        && KnownFolders.RepositoryPath(workspaceRoot, "beta") == betaMain,
        "Identical main leaf names resolve within their own repository containers.");
    var source = Path.Combine(alphaMain, "src"); Directory.CreateDirectory(source);
    var nestedFile = Path.Combine(source, "note.txt"); File.WriteAllText(nestedFile, "fixture");
    var taskFolder = Path.Combine(workspaceRoot, "alpha", "worktrees", "topic"); Directory.CreateDirectory(taskFolder);
    var archiveFolder = Path.Combine(workspaceRoot, "alpha", "archive"); Directory.CreateDirectory(archiveFolder);
    var workspaceFiles = new FileRoot("gh", workspaceRoot);
    Check(FileRoots.Resolve(workspaceFiles, "alpha", file: false, out var container) == 200
        && container == Path.Combine(workspaceRoot, "alpha")
        && FileRoots.Resolve(workspaceFiles, "alpha/main/src", file: false, out var child) == 200 && child == source
        && FileRoots.Resolve(workspaceFiles, "alpha/main/src/note.txt", file: true, out var fileTarget) == 200 && fileTarget == nestedFile,
        "Physical containers, nested folders and their files retain direct safe navigation.");
    Check(FileRoots.Resolve(workspaceFiles, "alpha/worktrees/topic", file: false, out var taskTarget) == 200 && taskTarget == taskFolder
        && FileRoots.Resolve(workspaceFiles, "alpha/archive", file: false, out var archiveTarget) == 200 && archiveTarget == archiveFolder,
        "Worktree and archive branches remain physical browsable folders without being treated as the main checkout.");
    foreach (var invalid in new[] { "alpha/../beta/main", "alpha/main/.git/config", "alpha//main", @"alpha\main", "/alpha/main", "alpha/main:stream" })
        Check(FileRoots.Resolve(workspaceFiles, invalid, file: false, out _) == 400,
            "Nested navigation retains traversal, metadata, separator and stream exclusions.");
    var rejectedName = false;
    try { KnownFolders.RepositoryPath(workspaceRoot, "../outside"); }
    catch (ArgumentException) { rejectedName = true; }
    Check(rejectedName, "A repository selector cannot escape the configured root.");
} finally {
    if (!FileRoots.Contains(Path.GetFullPath(Path.GetTempPath()), Path.GetFullPath(workspaceFixture)))
        throw new InvalidOperationException("The temporary workspace escaped its fixture directory.");
    if (Directory.Exists(workspaceFixture)) Directory.Delete(workspaceFixture, recursive: true);
}

bool Busy(RepositoryRefreshSchedule value, params string[] keys) =>
    value.BusyKeys.ToHashSet(StringComparer.Ordinal).SetEquals(keys);

var keyA = new string('a', 24);
var keyB = new string('b', 24);
var schedule = new RepositoryRefreshSchedule();
Check(schedule.TryQueue(keyA) && !schedule.TryQueue(keyA),
    "A queued repository rejects a duplicate request.");
Check(schedule.CaptureCompleted().Count == 0,
    "A scan cannot acknowledge a request that has not completed.");
schedule.Complete(keyA);
Check(!schedule.TryQueue(keyA) && Busy(schedule, keyA),
    "A completed fetch stays busy until its observation is published.");
Check(schedule.TryQueue(keyB),
    "One fetch awaiting publication does not block another repository request.");
var scanStart = schedule.CaptureCompleted();
Check(scanStart.Count == 1 && scanStart.ContainsKey(keyA),
    "A scan captures only the fetches completed before that scan starts.");
schedule.Complete(keyB);
Check(schedule.CaptureCompleted().Count == 2,
    "Another repository can finish before the prior completion is published.");
Check(scanStart.Count == 1 && !scanStart.ContainsKey(keyB),
    "Later fetch completions do not change an earlier scan capture.");
Check(Busy(schedule, keyA, keyB) && !schedule.TryQueue(keyA) && !schedule.TryQueue(keyB),
    "An unpublished or failed scan capture leaves completed requests busy.");
schedule.Published(scanStart);
Check(Busy(schedule, keyB),
    "Publication clears only completions captured at that scan's start.");
Check(schedule.TryQueue(keyA),
    "A successfully published repository accepts its next request.");
schedule.Published(scanStart);
Check(Busy(schedule, keyA, keyB) && !schedule.CaptureCompleted().ContainsKey(keyA),
    "An old publication cannot clear a newly queued request for the same repository.");
schedule.Complete(keyA);
var newer = schedule.CaptureCompleted();
Check(newer[keyA] > scanStart[keyA],
    "A later fetch completion retains a newer generation after an earlier publication.");
schedule.Published(scanStart);
Check(Busy(schedule, keyA, keyB),
    "An old publication cannot clear a newer completion for the same repository.");
schedule.Published(newer);
Check(Busy(schedule) && schedule.TryQueue(keyA) && schedule.TryQueue(keyB),
    "Publishing the captured generations releases both repositories for later requests.");

var wakeSchedule = new RepositoryRefreshSchedule();
Check(wakeSchedule.TryQueue(keyA) && wakeSchedule.TryQueue(keyB),
    "Independent repository requests can share the scan wake mechanism.");
wakeSchedule.Complete(keyA);
wakeSchedule.Complete(keyB);
var wake = wakeSchedule.WaitForScan(TimeSpan.FromMinutes(1), CancellationToken.None);
await wake.WaitAsync(TimeSpan.FromSeconds(5));
Check(wake.IsCompletedSuccessfully,
    "A burst of fetch completions wakes the next repository scan.");
using var stopWaiting = new CancellationTokenSource();
var pendingWake = wakeSchedule.WaitForScan(TimeSpan.FromMinutes(1), stopWaiting.Token);
Check(!pendingWake.IsCompleted,
    "A completion burst is coalesced into one wake rather than repeated scans.");
stopWaiting.Cancel();
var canceled = false;
try { await pendingWake.WaitAsync(TimeSpan.FromSeconds(5)); }
catch (OperationCanceledException) when (stopWaiting.IsCancellationRequested) { canceled = true; }
Check(canceled,
    "Explicit cancellation stops a pending scan wait without repository I/O.");

var cadence = new RepositoryRefreshSchedule().WaitForScan(TimeSpan.Zero, CancellationToken.None);
await cadence.WaitAsync(TimeSpan.FromSeconds(5));
Check(cadence.IsCompletedSuccessfully,
    "The periodic scan interval still completes when no fetch supplies a wake.");

var progress = new RepositoryRefreshSchedule();
Check(progress.Progress is { Active: null, Queued.Count: 0, AwaitingObservation.Count: 0, LastCompleted: null, Scanning: false, ScanStartedAt: null },
    "A new schedule has no resurrected live jobs, completions or scan activity.");
Check(progress.TryQueue(keyA, updateMain: true) && progress.TryQueue(keyB),
    "Automatic update and manual check requests can both enter the queue.");
var queuedProgress = progress.Progress;
Check(queuedProgress.Queued.Select(j => j.Key).SequenceEqual(new[] { keyA, keyB })
    && queuedProgress.Queued[0] is { Mode: "update", StartedAt: null, FinishedAt: null, Outcome: null }
    && queuedProgress.Queued[1].Mode == "check",
    "Queued progress preserves request order and distinguishes requested update from check-only work.");
Check(!progress.Start("unknown") && progress.Start(keyA) && !progress.Start(keyB),
    "Only a queued job can start, and a second repository cannot become active concurrently.");
var activeProgress = progress.Progress;
Check(activeProgress.Active is { Key: var activeKey, Mode: "update", StartedAt: not null, FinishedAt: null, Outcome: null }
    && activeKey == keyA && activeProgress.Queued.Count == 1 && activeProgress.Queued[0].Key == keyB,
    "The active job has a start time and leaves the queued list without pretending an update succeeded.");
var activeObservation = progress.Observe();
Check(activeObservation.BusyKeys.ToHashSet().SetEquals(activeObservation.Sync.Queued.Select(j => j.Key)
    .Concat(activeObservation.Sync.AwaitingObservation.Select(j => j.Key)).Append(activeObservation.Sync.Active!.Key)),
    "The busy keys and phase lists are captured together as one coherent schedule observation.");
Check(queuedProgress.Queued[0].StartedAt is null && queuedProgress.Active is null,
    "Previously returned job records remain unchanged when a request starts.");
queuedProgress.Queued.Clear();
Check(progress.Progress.Queued.Count == 1,
    "A caller cannot mutate the live queue through a returned progress list.");
var beforeCompletion = progress.BeginScan();
Check(progress.Progress is { Scanning: true, ScanStartedAt: not null } && beforeCompletion.Count == 0,
    "Beginning an observation exposes scan activity and atomically captures only prior completions.");
progress.Complete(keyA, "{\"fetched\":true,\"automaticMain\":true}");
var completedProgress = progress.Progress;
Check(activeObservation.Sync.Active?.Key == keyA && activeObservation.Sync.AwaitingObservation.Count == 0,
    "An earlier coherent observation stays unchanged after an active job completes.");
Check(completedProgress.Active is null && completedProgress.AwaitingObservation.Single() is { Outcome: "checked", FinishedAt: not null }
    && completedProgress.LastCompleted?.Outcome == "checked" && Busy(progress, keyA, keyB),
    "A successful GitHub check awaits publication and reports checked, without claiming the main checkout was updated.");
progress.Published(beforeCompletion);
Check(progress.Progress.AwaitingObservation.Count == 1 && Busy(progress, keyA, keyB),
    "A scan that began before completion cannot remove the awaiting-observation job.");
progress.EndScan();
Check(progress.Progress is { Scanning: false, ScanStartedAt: null },
    "Finishing or canceling an observation clears only its live scan activity.");
Check(progress.Start(keyB), "Another queued repository can start while a prior completion awaits observation.");
var coveringScan = progress.BeginScan();
progress.Complete(keyB, "{\"fetched\":false}");
Check(progress.Progress.LastCompleted is { Key: var failedKey, Outcome: "failed", StartedAt: not null, FinishedAt: not null }
    && failedKey == keyB,
    "A completed worker's explicit false result is a failed check with bounded completion history.");
var failedCompletion = progress.Progress.LastCompleted;
progress.Complete(keyB, "{\"fetched\":true}");
progress.Complete("unknown", "{\"fetched\":true}");
Check(progress.Progress.LastCompleted == failedCompletion,
    "Duplicate or unknown completions cannot overwrite a real outcome or invent a successful job.");
progress.Published(coveringScan);
Check(progress.Progress.AwaitingObservation.Single().Key == keyB && Busy(progress, keyB),
    "Publication removes only the covered generation while a later completion remains awaiting observation.");
progress.EndScan();
progress.Published(progress.CaptureCompleted());
Check(!progress.BusyKeys.Any() && progress.Progress.AwaitingObservation.Count == 0
    && progress.Progress.LastCompleted == failedCompletion,
    "The last completion remains available after all busy jobs are published.");
foreach (var missing in new string?[] { null, "", "{}", "not JSON", "{\"fetched\":\"true\"}", "{\"fetched\":null}", "true" }) {
    Check(progress.TryQueue(keyA) && progress.Start(keyA), "An unconfirmed worker fixture starts from an actual queued job.");
    progress.Complete(keyA, missing);
    Check(progress.Progress.LastCompleted?.Outcome == "unconfirmed"
        && progress.Progress.LastCompleted.FinishedAt.HasValue && progress.Progress.Active is null,
        "Timeout, cancellation or missing/malformed worker results finish without a phantom successful check.");
    progress.Published(progress.CaptureCompleted());
}
Check(new RepositoryRefreshSchedule().Progress.LastCompleted is null,
    "Completion history is owned by the running schedule rather than restored from another reader instance.");
var legacySnapshot = JsonSerializer.Deserialize<RepositorySnapshot>(
    "{\"schemaVersion\":1,\"machineName\":\"fixture\",\"observedAt\":\"2026-11-23T00:00:00Z\",\"repositories\":[],\"refreshing\":[]}",
    new JsonSerializerOptions(JsonSerializerDefaults.Web));
Check(legacySnapshot is { Sync: null, SchemaVersion: 1 },
    "Existing repository snapshots remain compatible when optional live progress is absent.");

var comparison = new RepositoryComparison("main", "current", 0, 0);
var nestedCheckout = new RepositoryCheckout(keyA, "legacy label", "main", "origin/main", 0, 0, 0,
    comparison, comparison, Path: "alpha/main", DisplayName: "main");
var otherMain = nestedCheckout with { Key = keyB, Name = "beta/main", Path = "beta/main" };
var nestedJson = JsonSerializer.Serialize(nestedCheckout, new JsonSerializerOptions(JsonSerializerDefaults.Web));
var nestedRoundTrip = JsonSerializer.Deserialize<RepositoryCheckout>(nestedJson, new JsonSerializerOptions(JsonSerializerDefaults.Web));
Check(nestedRoundTrip is { Path: "alpha/main", DisplayName: "main", Name: "legacy label" },
    "The API preserves explicit checkout paths and leaf labels without overloading a display name.");
var legacyCheckout = JsonSerializer.Deserialize<RepositoryCheckout>(
    """{"key":"aaaaaaaaaaaaaaaaaaaaaaaa","name":"legacy-folder","branch":"main","tracked":{"state":"current"},"main":{"state":"current"}}""",
    new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
Check(legacyCheckout is { Path: null, DisplayName: null, Name: "legacy-folder" },
    "Saved flat snapshots remain readable without the new optional checkout fields.");
var start = RepositoryReader.WorkerStart("root with spaces", "state with spaces", keyA,
    [nestedCheckout, otherMain], updateMain: true)!;
var arguments = start.ArgumentList.ToArray();
var checkoutArguments = arguments.Select((value, index) => (value, index))
    .Where(pair => pair.value == "--checkout").Select(pair => arguments[pair.index + 1]).ToArray();
Check(checkoutArguments.SequenceEqual(new[] { "alpha/main", "beta/main" })
    && arguments.Contains("--update-main") && !arguments.Contains("legacy label")
    && arguments[Array.IndexOf(arguments, "--root") + 1] == "root with spaces"
    && !start.UseShellExecute,
    "Fetch workers receive distinct explicit nested paths as individual arguments, never a main display label or shell command.");
var legacyStart = RepositoryReader.WorkerStart("root", "state", keyA, [legacyCheckout])!;
Check(legacyStart.ArgumentList.Last() == "legacy-folder",
    "Fetch workers retain the flat name fallback for older snapshots.");
foreach (var invalid in new[] { "", "../outside", "alpha/.git/config", @"alpha\main", "/alpha/main" })
    Check(RepositoryReader.WorkerStart("root", "state", keyA,
        [nestedCheckout with { Path = invalid }, otherMain]) is null,
        "A malformed explicit checkout path prevents the whole fetch rather than silently fetching a partial group.");
Check(RepositoryReader.WorkerStart("root", "state", keyA, []) is null,
    "A fetch with no known checkout cannot become an unconstrained worker request.");

var clock = new RepositoryCheckClock(new DateTimeOffset(2026, 11, 28, 12, 0, 0, TimeSpan.Zero));
var automatic = new RepositoryRefreshSchedule(clock);
var automaticKeys = new[] { keyA, keyB };
Check(automatic.TryQueueAutomatic([]).Count == 0
    && automatic.TryQueueAutomatic(automaticKeys).SequenceEqual(automaticKeys)
    && automatic.Progress.Queued.All(j => j.Mode == "update" && j.QueuedAt == clock.GetUtcNow()),
    "A live reader can start its automatic update pass immediately without a page request or an empty-pass cooldown.");
clock.Advance(TimeSpan.FromMinutes(7));
Check(automatic.TryQueueAutomatic(automaticKeys).Count == 0 && automatic.Start(keyA),
    "An overdue automatic interval cannot overlap repositories still queued in the current pass.");
Check(automatic.TryQueueAutomatic(automaticKeys).Count == 0,
    "An active automatic worker prevents another automatic pass.");
automatic.Complete(keyA, "{\"fetched\":true}");
automatic.Published(automatic.CaptureCompleted());
clock.Advance(TimeSpan.FromMinutes(7));
Check(Busy(automatic, keyB) && automatic.TryQueueAutomatic(automaticKeys).Count == 0,
    "Publishing an early completion cannot requeue that repository while another pass member remains queued.");
Check(automatic.TryQueue(keyA) && automatic.Progress.Queued.Single(j => j.Key == keyA).Mode == "check"
    && automatic.Start(keyB),
    "A manual check remains available for an already published repository during an automatic pass.");
var beforeAutomaticCompletion = automatic.BeginScan();
automatic.Complete(keyB, "{\"fetched\":false}");
automatic.Published(beforeAutomaticCompletion);
automatic.EndScan();
Check(automatic.Progress.AwaitingObservation.Single().Key == keyB && automatic.Start(keyA),
    "An observation started before the final automatic completion cannot end the pass, and a queued manual check can proceed.");
automatic.Complete(keyA);
clock.Advance(TimeSpan.FromMinutes(7));
var unpublishedAutomatic = automatic.BeginScan();
automatic.EndScan();
Check(unpublishedAutomatic.Count == 2 && automatic.TryQueueAutomatic(automaticKeys).Count == 0,
    "Completed workers and an unpublished or failed observation cannot start the automatic quiet interval.");
clock.Advance(TimeSpan.FromMinutes(7));
automatic.Published(automatic.CaptureCompleted());
Check(Busy(automatic) && automatic.TryQueueAutomatic(automaticKeys).Count == 0,
    "Successful publication of the drained pass starts a fresh quiet interval even after a slow or failed check.");
clock.Advance(TimeSpan.FromMinutes(4));
Check(automatic.TryQueueAutomatic(automaticKeys).Count == 0 && automatic.TryQueue(keyA) && automatic.Start(keyA),
    "The automatic cooldown lasts five minutes while manual checks remain responsive.");
automatic.Complete(keyA, "{\"fetched\":true}");
automatic.Published(automatic.CaptureCompleted());
clock.Advance(TimeSpan.FromMinutes(1) - TimeSpan.FromTicks(1));
Check(automatic.TryQueueAutomatic(automaticKeys).Count == 0,
    "The next automatic pass stays quiet until the final publication's exact five-minute deadline.");
clock.Advance(TimeSpan.FromTicks(1));
Check(automatic.TryQueueAutomatic(automaticKeys).SequenceEqual(automaticKeys)
    && automatic.Progress.Queued.All(j => j.Mode == "update"),
    "The next pass retries every repository, including failures, without resetting its deadline for intervening manual checks.");

var manualFirst = new RepositoryRefreshSchedule(clock);
Check(manualFirst.TryQueue(keyA) && manualFirst.TryQueueAutomatic([keyB]).Count == 0 && manualFirst.Start(keyA),
    "An automatic pass waits for existing manual work instead of adding a competing estate pass.");
manualFirst.Complete(keyA);
Check(manualFirst.TryQueueAutomatic([keyB]).Count == 0,
    "A manual completion awaiting observation also keeps automatic work from overlapping.");
manualFirst.Published(manualFirst.CaptureCompleted());
Check(manualFirst.TryQueueAutomatic([keyB]).SequenceEqual(new[] { keyB }),
    "Publishing manual work leaves the initial automatic pass eligible without an invented cooldown.");

await ModelReaderChecks.RunIsolated(Check);
Console.WriteLine($"{checks} file root, model and repository refresh checks passed.");

sealed class RepositoryCheckClock(DateTimeOffset now) : TimeProvider
{
    public override DateTimeOffset GetUtcNow() => now;
    public void Advance(TimeSpan elapsed) => now += elapsed;
}
