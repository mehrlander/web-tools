using System.Diagnostics;
using System.Text.Json.Serialization;

namespace WebTools.Desktop;

public record CollectedActivity(DateTimeOffset ObservedAt, LenovoSnapshot Snapshot, double SyncMilliseconds)
{
    [JsonIgnore] public ErrandReader? ResultReader { get; init; }
}

// One owner of the readers and journal, independent of any browser or window.
public sealed class ActivityCollector
{
    private readonly SessionReader sessions = new(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));
    private readonly ActivityJournal journal = new(Path.Combine(UserSettings.DataDirectory, "activity-history.json"));
    private readonly ChangeJournal changes = new(Path.Combine(UserSettings.DataDirectory, "activity-changes.json"));
    private readonly UsageRunner usage = new();
    private readonly SessionLinkRunner sessionLinks = new();
    private ErrandReader? reader;
    private string root = "";
    private string privateRepository = "";
    private DateTimeOffset processesChecked;
    private List<ApplicationSignal> applications = [];
    private DaemonSignal daemon = new("unknown", "Checking the worker process.", null);
    private CollectedActivity? latest;
    private string? error;
    public CollectedActivity? Latest => Volatile.Read(ref latest);
    public string? Error => Volatile.Read(ref error);
    public (int Status, int RetryAfterSeconds) RequestSync() => Volatile.Read(ref reader)?.RequestRetry() ?? (503, 0);

    private bool CurrentResult(CollectedActivity selected, string id)
    {
        var current = Latest;
        var job = selected.Snapshot.Activity.Errands.Find(job => job.Id == id);
        return current is not null && ReferenceEquals(current.ResultReader, selected.ResultReader)
            && current.Snapshot.Activity.Revision == selected.Snapshot.Activity.Revision
            && job is not null && current.Snapshot.Activity.Errands.Any(candidate => candidate.Id == id
                && candidate.State == job.State && candidate.UpdatedAt == job.UpdatedAt);
    }

    public async Task<(int Status, PhoneResult? Value)> ReadResult(string id, CancellationToken stop)
    {
        if (!Activity.ValidId(id)) return (400, null);
        if (Latest is not { } selected || selected.ResultReader is not { } selectedReader) return (503, null);
        if (PhoneActivity.Result(selected.Snapshot, id) is not { } result) return (404, null);
        var files = await selectedReader.ResultFiles(selected.Snapshot.Activity, id, stop);
        if (!CurrentResult(selected, id)) return (409, null);
        return files.Value is { } catalog
            ? (200, result with { Files = catalog.Files.Select(file => new PhoneResultFile(file.Name, file.Path, file.Bytes)).ToList() })
            : (200, result with { FilesUnavailable = true });
    }

    public async Task<(int Status, ErrandOutputContent? Value)> ReadResultFile(string id, string path, bool download, CancellationToken stop)
    {
        if (!Activity.ValidId(id) || !ErrandOutputReader.ValidPath(path)) return (400, null);
        if (Latest is not { } selected || selected.ResultReader is not { } selectedReader) return (503, null);
        if (!selected.Snapshot.Activity.Errands.Any(job => job.Id == id
            && job.State is "reply" or "complete" or "failed" or "declined")) return (404, null);
        var files = await selectedReader.ResultFiles(selected.Snapshot.Activity, id, stop);
        if (!CurrentResult(selected, id)) return (409, null);
        if (files.Value is not { } catalog) return (files.Status, null);
        var content = await selectedReader.ResultFile(catalog, path, download, stop);
        return CurrentResult(selected, id) ? content : (409, null);
    }
    // Raised after each completed scan, on the scan's own two-second cadence.
    public event Action<CollectedActivity>? Observed;

    public async Task Run(CancellationToken stop)
    {
        // Network reads never block the two-second local sampling loop.
        var synchronize = Synchronize(stop);
        var quotas = usage.Run(stop);
        var routes = Task.Run(() => sessionLinks.Run(stop),stop);
        try {
            using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
            do {
                try {
                    var settings = UserSettings.Load();
                    var repository = settings.PrivateRepositoryPath;
                    if (reader is null || root != settings.RepositoriesRoot || privateRepository != repository) {
                        root = settings.RepositoriesRoot;
                        privateRepository = repository;
                        var selectedRoot = root;
                        var selectedRepository = privateRepository;
                        Volatile.Write(ref reader, new ErrandReader(privateRepository,
                            guardedFetch: branch => WorkspaceWriter.FetchActivityAsync(selectedRoot,
                                UserSettings.DataDirectory, selectedRepository, branch, stop)));
                        processesChecked = default;
                    }
                    var active = reader;
                    var watch = Stopwatch.StartNew();
                    var activity = active.Cached(settings.SeenThrough);
                    activity = activity with { Errands = activity.Errands.Select(j => j with {
                        HasLocalOutput = Directory.Exists(LenovoSignals.Outbox(j.Id)) }).ToList() };
                    var now = DateTimeOffset.UtcNow;
                    if (now - processesChecked > TimeSpan.FromSeconds(10)) {
                        daemon = LenovoSignals.Daemon(privateRepository);
                        applications = LenovoSignals.Applications();
                        processesChecked = now;
                    }
                    var current = LocalWorkReader.Join(sessions.Read(now), Path.Combine(UserSettings.DataDirectory, "work", "summaries.json"), now);
                    current = current with { Items = current.Items.Select(s => s with {
                        SourceUrl = SessionLinks.For(s.Provider,s.Id,s.SourceUrl,sessionLinks.GeminiInstance)
                    }).ToList() };
                    var events = journal.Observe(current.Items, now);
                    var cloud = active.Cloud;
                    var updates = SessionLinks.HydrateChanges(changes.Observe(current.Items.Concat(cloud.Items), activity.Errands, now),
                        cloud.SessionUrls,sessionLinks.GeminiInstance);
                    var snapshot = new LenovoSnapshot(activity, daemon, applications, LenovoSignals.Places(root),
                        LenovoSignals.Downloads(), Environment.MachineName, settings.SeenThrough, current,
                        watch.Elapsed.TotalMilliseconds, cloud, events, updates, usage.Latest, sessionLinks.GeminiInstance);
                    var collected = new CollectedActivity(now, snapshot, active.SyncMilliseconds) { ResultReader = active };
                    Volatile.Write(ref latest, collected);
                    Volatile.Write(ref error, null);
                    // An observer's failure never marks the scan as failed.
                    try { Observed?.Invoke(collected); } catch { }
                } catch { Volatile.Write(ref error, "The latest local activity scan failed. Showing the last observation."); }
            } while (await timer.WaitForNextTickAsync(stop));
        } catch (OperationCanceledException) when (stop.IsCancellationRequested) { }
        finally { await Task.WhenAll(synchronize, quotas, routes); }
    }

    private async Task Synchronize(CancellationToken stop)
    {
        try {
            // Give the first scan time to create its reader.
            await Task.Delay(300, stop);
            using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
            do {
                var active = Volatile.Read(ref reader);
                if (active is not null) {
                    await active.Bootstrap();
                    await active.Synchronize();
                }
            } while (await timer.WaitForNextTickAsync(stop));
        } catch (OperationCanceledException) when (stop.IsCancellationRequested) { }
    }
}
