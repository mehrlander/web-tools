using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace WebTools.Desktop;

public sealed record ScriptReply(int Status, object? Value);

public sealed class SaveScriptRequest
{
    public string? Id { get; set; }
    public string? ExpectedRevision { get; set; }
    public string? Name { get; set; }
    public string? Script { get; set; }
    public string? WorkingRoot { get; set; }
    public string? WorkingPath { get; set; }
    public int TimeoutSeconds { get; set; } = 300;
}

public sealed class StartScriptRequest
{
    public string? RequestId { get; set; }
    public string? Revision { get; set; }
}

public sealed class ScriptUpdateRequest
{
    public string? RequestId { get; set; }
    public int Seconds { get; set; } = 120;
}

public sealed class ScriptUpdateResumeRequest
{
    public string? LeaseId { get; set; }
}

public sealed record SavedScript(string Id, string Name, string Revision, DateTimeOffset UpdatedAt,
    string Script, string WorkingRoot, string WorkingPath, int TimeoutSeconds);

public sealed record ScriptRun(string Id, string ScriptId, string ScriptName, string Revision,
    DateTimeOffset CreatedAt, DateTimeOffset? StartedAt, DateTimeOffset? FinishedAt, string Status,
    int? ExitCode, string Stdout, string Stderr, bool StdoutTruncated, bool StderrTruncated,
    int TimeoutSeconds, string WorkingRoot, string WorkingPath, string Message, string Script);

/// <summary>A local durable queue. The browser submits reviewed snapshots; opening a page never submits work.</summary>
public sealed class ScriptRunner : IAsyncDisposable
{
    public const int MaxScriptBytes = 65536;
    public const int MaxOutputBytes = 262144;
    private const int MaxQueued = 4;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly UTF8Encoding Utf8 = new(false, true);
    private static readonly object[] WorkingRoots = [new { key = "home", label = "Home" },
        new { key = "gh", label = "Repositories" }, new { key = "downloads", label = "Downloads" },
        new { key = "outputs", label = "Assistant outputs" }];
    private readonly object gate = new();
    private readonly string directory;
    private readonly string catalogDirectory;
    private readonly string runsDirectory;
    private readonly IScriptProcess process;
    private readonly Func<string, string, (int Status, string Path)> resolveDirectory;
    private readonly Dictionary<string, SavedScript> scripts = new(StringComparer.Ordinal);
    private readonly Dictionary<string, RunState> runs = new(StringComparer.Ordinal);
    private readonly SemaphoreSlim wake = new(0);
    private readonly CancellationTokenSource shutdown = new();
    private readonly Task worker;
    private string? storageError;
    private bool stopping;
    private string? activeRunId;
    private CancellationTokenSource? activeCancellation;
    private Task? disposal;
    private string? updateLeaseId;
    private DateTimeOffset updateLeaseExpiresAt;

    private sealed class RunState(ScriptRun value)
    {
        public ScriptRun Value = value;
        public readonly StringBuilder Out = new(value.Stdout);
        public readonly StringBuilder Err = new(value.Stderr);
        public int OutBytes = Encoding.UTF8.GetByteCount(value.Stdout);
        public int ErrBytes = Encoding.UTF8.GetByteCount(value.Stderr);
        public DateTimeOffset PersistedAt = DateTimeOffset.MinValue;
        public bool UserCancelled;
        public ScriptRun Snapshot() => Value with { Stdout = Out.ToString(), Stderr = Err.ToString() };
    }

    public ScriptRunner(string stateDirectory, IScriptProcess process,
        Func<string, string, (int Status, string Path)>? resolveDirectory = null)
    {
        this.process = process;
        this.resolveDirectory = resolveDirectory ?? ResolveDirectory;
        directory = Path.Combine(stateDirectory, "script-runs");
        catalogDirectory = Path.Combine(directory, "scripts");
        runsDirectory = Path.Combine(directory, "runs");
        try {
            Directory.CreateDirectory(directory);
            RejectLink(directory);
            Directory.CreateDirectory(catalogDirectory);
            RejectLink(catalogDirectory);
            Directory.CreateDirectory(runsDirectory);
            RejectLink(runsDirectory);
            Load();
        } catch (Exception e) when (StorageException(e)) {
            storageError = "Saved scripts could not be read. Check the companion's local storage before running a script.";
        }
        worker = Task.Run(Work);
    }

    public ScriptReply Catalog()
    {
        lock (gate) return new(200, new { schemaVersion = 1, available = Available,
            reason = UnavailableReason, observedAt = DateTimeOffset.UtcNow,
            scripts = scripts.Values.OrderBy(s => s.Name, StringComparer.OrdinalIgnoreCase).Select(s => new {
                s.Id, s.Name, s.Revision, s.UpdatedAt, s.WorkingRoot, s.WorkingPath, s.TimeoutSeconds,
                lastRun = runs.Values.Where(r => r.Value.ScriptId == s.Id).OrderByDescending(r => r.Value.CreatedAt)
                    .Select(r => Summary(r.Value)).FirstOrDefault()
            }).ToArray(), workingRoots = WorkingRoots, maxScriptBytes = MaxScriptBytes });
    }

    public ScriptReply ReadScript(string id)
    {
        lock (gate) {
            if (!Id(id, out id)) return Error(400, "Choose a valid saved script.");
            return scripts.TryGetValue(id, out var script) ? new(200, script) : Error(404, "The saved script was not found.");
        }
    }

    public ScriptReply Save(SaveScriptRequest request)
    {
        lock (gate) {
            if (storageError != null || stopping) return Error(503, UnavailableReason!);
            var name = request.Name?.Trim();
            var source = request.Script;
            var root = request.WorkingRoot ?? "home";
            var relative = request.WorkingPath ?? "";
            if (name == null || name.Length is < 1 or > 128 || name.Any(char.IsControl))
                return Error(400, "Give the script a name of 1 to 128 characters.");
            try {
                if (string.IsNullOrWhiteSpace(source) || source.Contains('\0') || Utf8.GetByteCount(source) > MaxScriptBytes)
                    return Error(400, "A script must contain PowerShell code and fit within 64 KiB.");
            } catch (EncoderFallbackException) { return Error(400, "The script contains invalid Unicode."); }
            if (request.TimeoutSeconds is < 1 or > 3600) return Error(400, "Choose a time limit from 1 to 3600 seconds.");
            var resolved = Resolve(root, relative);
            if (resolved.Status != 200) return DirectoryError(resolved.Status);
            var id = request.Id;
            if (id == null) {
                if (request.ExpectedRevision != null) return Error(400, "A new script cannot replace an existing revision.");
                if (scripts.Count >= 256) return Error(409, "The saved script limit has been reached.");
                id = Guid.NewGuid().ToString("D");
            } else {
                if (!Id(id, out id)) return Error(400, "Choose a valid saved script.");
                if (!scripts.TryGetValue(id, out var previous)) return Error(404, "The saved script was not found.");
                if (!string.Equals(request.ExpectedRevision, previous.Revision, StringComparison.Ordinal))
                    return Error(409, "The saved script changed. Reload the script before saving again.");
            }
            var revision = ContentRevision(name, source!, root, relative, request.TimeoutSeconds);
            var value = new SavedScript(id, name, revision, DateTimeOffset.UtcNow, source!, root, relative, request.TimeoutSeconds);
            if (!Persist(Path.Combine(catalogDirectory, id + ".json"), value)) return StorageFailure();
            var created = !scripts.ContainsKey(id);
            scripts[id] = value;
            return new(created ? 201 : 200, new { script = value });
        }
    }

    public ScriptReply Start(string id, StartScriptRequest request)
    {
        lock (gate) {
            if (!Id(id, out id) || !Id(request.RequestId, out var requestId) || !Revision(request.Revision))
                return Error(400, "A run needs a saved script revision and a unique request ID.");
            // The old accepted request remains authoritative after edits or a restart.
            if (runs.TryGetValue(requestId, out var accepted))
                return accepted.Value.ScriptId == id && accepted.Value.Revision == request.Revision
                    ? new(200, new { run = accepted.Snapshot(), replayed = true })
                    : Error(409, "The request ID already belongs to a different run.");
            if (!Available) return Error(503, UnavailableReason!);
            if (!scripts.TryGetValue(id, out var script)) return Error(404, "The saved script was not found.");
            if (script.Revision != request.Revision) return Error(409, "The script changed. Review and save the current script before running.");
            if (runs.Values.Count(r => r.Value.Status == "queued") >= MaxQueued)
                return Error(429, "Four scripts are already waiting. Let a run finish before adding another.");
            var resolved = Resolve(script.WorkingRoot, script.WorkingPath);
            if (resolved.Status != 200) return DirectoryError(resolved.Status);
            var value = new ScriptRun(requestId, id, script.Name, script.Revision, DateTimeOffset.UtcNow,
                null, null, "queued", null, "", "", false, false, script.TimeoutSeconds, script.WorkingRoot,
                script.WorkingPath, "Waiting for the current script to finish.", script.Script);
            // The snapshot is an immutable execution input. Acceptance is durable before the queue is signalled.
            if (!PersistSnapshot(requestId, script.Script) || !Persist(Path.Combine(runsDirectory, requestId + ".json"), value))
                return StorageFailure();
            runs.Add(requestId, new(value));
            wake.Release();
            return new(202, new { run = value, replayed = false });
        }
    }

    public ScriptReply History()
    {
        lock (gate) return new(200, new { schemaVersion = 1, available = Available, reason = UnavailableReason,
            observedAt = DateTimeOffset.UtcNow, activeRunId,
            runs = runs.Values.OrderByDescending(r => r.Value.CreatedAt).Take(100).Select(r => Summary(r.Value)).ToArray() });
    }

    public ScriptReply ReadRun(string id)
    {
        lock (gate) {
            if (!Id(id, out id)) return Error(400, "Choose a valid run.");
            return runs.TryGetValue(id, out var run) ? new(200, run.Snapshot()) : Error(404, "The run was not found.");
        }
    }

    public ScriptReply Cancel(string id)
    {
        lock (gate) {
            if (!Id(id, out id)) return Error(400, "Choose a valid run.");
            if (!runs.TryGetValue(id, out var run)) return Error(404, "The run was not found.");
            if (run.Value.Status == "queued") {
                run.Value = run.Value with { Status = "cancelled", FinishedAt = DateTimeOffset.UtcNow, Message = "Cancelled before execution." };
                if (!PersistRun(run)) return StorageFailure();
            } else if (run.Value.Status == "running") {
                run.UserCancelled = true;
                run.Value = run.Value with { Message = "Cancellation requested. Stopping this run and its child processes." };
                activeCancellation?.Cancel();
            }
            return new(200, new { run = run.Snapshot() });
        }
    }

    // Only local authenticated deployment controls map these methods. The
    // atomic idle-and-pause transition prevents a phone submission from racing
    // the host's retirement. A lost controller cannot leave admission closed.
    public ScriptReply PauseForUpdate(ScriptUpdateRequest request)
    {
        lock (gate) {
            if (!Id(request.RequestId, out var lease) || request.Seconds is < 1 or > 120)
                return Error(400, "An update pause needs a unique request ID and a duration from 1 to 120 seconds.");
            if (stopping || storageError != null) return Error(503, UnavailableReason!);
            if (UpdatePaused && updateLeaseId != lease) return Error(409, "Another update pause is already active.");
            if (runs.Values.Any(r => r.Value.Status is "queued" or "running"))
                return Error(409, "A script is queued or running. Let the scripts finish before updating the companion.");
            updateLeaseId = lease;
            updateLeaseExpiresAt = DateTimeOffset.UtcNow.AddSeconds(request.Seconds);
            return new(200, new { leaseId = lease, expiresAt = updateLeaseExpiresAt, idle = true });
        }
    }

    public ScriptReply ResumeForUpdate(ScriptUpdateResumeRequest request)
    {
        lock (gate) {
            if (!Id(request.LeaseId, out var lease)) return Error(400, "Choose a valid update pause.");
            if (UpdatePaused && updateLeaseId != lease) return Error(409, "The update pause belongs to a different request.");
            updateLeaseId = null;
            updateLeaseExpiresAt = default;
            return new(200, new { resumed = true });
        }
    }

    public void Stop()
    {
        lock (gate) {
            if (stopping) return;
            stopping = true;
            foreach (var run in runs.Values.Where(r => r.Value.Status == "queued")) {
                run.Value = run.Value with { Status = "interrupted", FinishedAt = DateTimeOffset.UtcNow,
                    Message = "The companion stopped before execution. Review the script and start a new run when ready." };
                PersistRun(run);
            }
            shutdown.Cancel();
            activeCancellation?.Cancel();
        }
    }

    public ValueTask DisposeAsync()
    {
        lock (gate) {
            Stop();
            return new(disposal ??= CompleteDisposal());
        }
    }

    private async Task CompleteDisposal()
    {
        await worker.ConfigureAwait(false);
        shutdown.Dispose();
        wake.Dispose();
    }

    private bool UpdatePaused => updateLeaseId != null && updateLeaseExpiresAt > DateTimeOffset.UtcNow;
    private bool Available => storageError == null && !stopping && !UpdatePaused && process.Available;
    private string? UnavailableReason => storageError ?? (stopping ? "The companion is stopping. Start a new run after reconnecting."
        : UpdatePaused ? "The companion is being updated. Start a new run after reconnecting."
        : process.Available ? null : process.UnavailableReason ?? "Windows PowerShell is unavailable on this computer.");

    private async Task Work()
    {
        try {
            while (!shutdown.IsCancellationRequested) {
                await wake.WaitAsync(shutdown.Token).ConfigureAwait(false);
                RunState? run;
                string? workingDirectory = null;
                lock (gate) {
                    if (stopping || storageError != null) continue;
                    run = runs.Values.Where(r => r.Value.Status == "queued").OrderBy(r => r.Value.CreatedAt).FirstOrDefault();
                    if (run == null) continue;
                    var resolved = Resolve(run.Value.WorkingRoot, run.Value.WorkingPath);
                    if (resolved.Status != 200) {
                        run.Value = run.Value with { Status = "failed", FinishedAt = DateTimeOffset.UtcNow,
                            Message = "The working folder is no longer available. Choose an existing folder before starting a new run." };
                        PersistRun(run);
                        continue;
                    }
                    workingDirectory = resolved.Path;
                    run.Value = run.Value with { Status = "running", StartedAt = DateTimeOffset.UtcNow, Message = "Running on this computer." };
                    if (!PersistRun(run)) continue;
                    activeRunId = run.Value.Id;
                    activeCancellation = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
                }
                ScriptProcessResult result;
                try {
                    result = await process.Run(new(Path.Combine(runsDirectory, run.Value.Id + ".ps1"), workingDirectory!, run.Value.TimeoutSeconds,
                        Convert.ToHexString(SHA256.HashData(SnapshotBytes(run.Value.Script))).ToLowerInvariant()),
                        (error, text) => Output(run, error, text), activeCancellation.Token).ConfigureAwait(false);
                } catch (OperationCanceledException) when (activeCancellation.IsCancellationRequested) {
                    result = new(null, Cancelled: true);
                } catch (Exception e) when (e is not OutOfMemoryException and not StackOverflowException) {
                    result = new(null, Cancelled: activeCancellation.IsCancellationRequested, Error: "PowerShell could not complete the run.");
                }
                if (!string.IsNullOrWhiteSpace(result.Error)) Output(run, error: true, result.Error + Environment.NewLine);
                lock (gate) {
                    var status = stopping && !run.UserCancelled ? "interrupted" : result.Cancelled || run.UserCancelled ? "cancelled"
                        : result.TimedOut ? "timedOut" : result.Error != null || result.ExitCode != 0 ? "failed" : "succeeded";
                    var message = status switch {
                        "interrupted" => "The companion stopped during execution. Review the output before starting another run.",
                        "cancelled" => "The run was cancelled.",
                        "timedOut" => "The time limit was reached. The run and its child processes were stopped.",
                        "succeeded" => "The script finished successfully.",
                        _ => result.Error != null ? "PowerShell could not complete the run. Check the output for details." : "The script finished with an error."
                    };
                    run.Value = run.Value with { Status = status, FinishedAt = DateTimeOffset.UtcNow, ExitCode = result.ExitCode, Message = message };
                    PersistRun(run);
                    activeRunId = null;
                    activeCancellation.Dispose();
                    activeCancellation = null;
                }
            }
        } catch (OperationCanceledException) when (shutdown.IsCancellationRequested) { }
    }

    private void Output(RunState run, bool error, string text)
    {
        lock (gate) {
            var bytes = error ? run.ErrBytes : run.OutBytes;
            var remaining = MaxOutputBytes - bytes;
            var accepted = text.Length;
            var count = Encoding.UTF8.GetByteCount(text);
            if (count > remaining) {
                accepted = 0;
                foreach (var rune in text.EnumerateRunes()) {
                    if (rune.Utf8SequenceLength > remaining) break;
                    remaining -= rune.Utf8SequenceLength;
                    accepted += rune.Utf16SequenceLength;
                }
                count = Encoding.UTF8.GetByteCount(text.AsSpan(0, accepted));
                run.Value = error ? run.Value with { StderrTruncated = true } : run.Value with { StdoutTruncated = true };
            }
            if (error) { run.Err.Append(text.AsSpan(0, accepted)); run.ErrBytes += count; }
            else { run.Out.Append(text.AsSpan(0, accepted)); run.OutBytes += count; }
            if (DateTimeOffset.UtcNow - run.PersistedAt >= TimeSpan.FromSeconds(1)) PersistRun(run);
        }
    }

    private void Load()
    {
        foreach (var path in Directory.EnumerateFiles(catalogDirectory, "*.json")) {
            RejectLink(path);
            if (new FileInfo(path).Length > 524288) throw new InvalidDataException();
            var value = JsonSerializer.Deserialize<SavedScript>(File.ReadAllBytes(path), Json) ?? throw new InvalidDataException();
            if (!Id(value.Id, out var id) || Path.GetFileName(path) != id + ".json" || !Revision(value.Revision)
                || !Configuration(value.Name, value.Script, value.WorkingRoot, value.WorkingPath, value.TimeoutSeconds)
                || value.UpdatedAt == default
                || value.Revision != ContentRevision(value.Name, value.Script, value.WorkingRoot, value.WorkingPath, value.TimeoutSeconds)) throw new InvalidDataException();
            scripts.Add(id, value);
        }
        foreach (var path in Directory.EnumerateFiles(runsDirectory, "*.json")) {
            RejectLink(path);
            if (new FileInfo(path).Length > 4194304) throw new InvalidDataException();
            var value = JsonSerializer.Deserialize<ScriptRun>(File.ReadAllBytes(path), Json) ?? throw new InvalidDataException();
            if (!Id(value.Id, out var id) || Path.GetFileName(path) != id + ".json" || !Id(value.ScriptId, out _)
                || !Revision(value.Revision) || value.Stdout == null || value.Stderr == null || value.Script == null
                || !Configuration(value.ScriptName, value.Script, value.WorkingRoot, value.WorkingPath, value.TimeoutSeconds)
                || value.CreatedAt == default || value.Message == null
                || value.Status is not ("queued" or "running" or "succeeded" or "failed" or "timedOut" or "cancelled" or "interrupted")
                || Encoding.UTF8.GetByteCount(value.Stdout) > MaxOutputBytes || Encoding.UTF8.GetByteCount(value.Stderr) > MaxOutputBytes
                || value.Revision != ContentRevision(value.ScriptName, value.Script, value.WorkingRoot, value.WorkingPath, value.TimeoutSeconds)) throw new InvalidDataException();
            var run = new RunState(value);
            runs.Add(id, run);
            if (value.Status is "queued" or "running") {
                run.Value = value with { Status = "interrupted", FinishedAt = DateTimeOffset.UtcNow,
                    Message = "The companion restarted before the result was recorded. Review the output; the script will not be rerun automatically." };
                if (!PersistRun(run)) throw new IOException();
            }
        }
    }

    private bool PersistSnapshot(string id, string source)
    {
        try {
            WriteAtomic(Path.Combine(runsDirectory, id + ".ps1"), SnapshotBytes(source), overwrite: false);
            return true;
        } catch (Exception e) when (StorageException(e)) { storageError = "The companion could not save the run. Check local storage before starting another script."; return false; }
    }

    private bool PersistRun(RunState run)
    {
        var written = Persist(Path.Combine(runsDirectory, run.Value.Id + ".json"), run.Snapshot());
        if (written) run.PersistedAt = DateTimeOffset.UtcNow;
        return written;
    }

    private bool Persist<T>(string path, T value)
    {
        try { WriteAtomic(path, JsonSerializer.SerializeToUtf8Bytes(value, Json), overwrite: true); return true; }
        catch (Exception e) when (StorageException(e)) { storageError = "The companion could not save script history. Check local storage before starting another script."; return false; }
    }

    private static void WriteAtomic(string path, byte[] bytes, bool overwrite)
    {
        if (File.Exists(path)) RejectLink(path);
        var temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try {
            using (var file = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                file.Write(bytes);
                file.Flush(flushToDisk: true);
            }
            File.Move(temporary, path, overwrite);
        } finally { if (File.Exists(temporary)) File.Delete(temporary); }
    }

    private (int Status, string Path) Resolve(string root, string relative)
    {
        if (root is not ("home" or "gh" or "downloads" or "outputs") || !FileRoots.ValidPath(relative)) return (400, "");
        try { return resolveDirectory(root, relative); }
        catch (Exception e) when (StorageException(e)) { return (503, ""); }
    }

    private static (int Status, string Path) ResolveDirectory(string id, string relative)
    {
        FileRoot root;
        if (id == "home") root = new(id, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));
        else if (!FileRoots.TryGet(id, out root!)) return (404, "");
        var status = FileRoots.Resolve(root, relative, file: false, out var path);
        return (status, path);
    }

    private static void RejectLink(string path)
    {
        if ((File.GetAttributes(path) & (FileAttributes.ReparsePoint | FileAttributes.Device)) != 0) throw new IOException();
    }
    private static bool StorageException(Exception e) => e is IOException or InvalidDataException or UnauthorizedAccessException or JsonException
        or ArgumentException or NotSupportedException;
    private static bool Id(string? value, out string id)
    {
        var valid = Guid.TryParseExact(value, "D", out var parsed);
        id = valid ? parsed.ToString("D") : "";
        return valid;
    }
    private static bool Revision(string? value) => value is { Length: 64 } && value.All(c => c is >= '0' and <= '9' or >= 'a' and <= 'f');
    private static bool Configuration(string? name, string? source, string? root, string? relative, int timeout) =>
        name is { Length: >= 1 and <= 128 } && !name.Any(char.IsControl)
        && !string.IsNullOrWhiteSpace(source) && !source.Contains('\0') && Utf8.GetByteCount(source) <= MaxScriptBytes
        && root is "home" or "gh" or "downloads" or "outputs" && relative != null && FileRoots.ValidPath(relative)
        && timeout is >= 1 and <= 3600;
    private static string ContentRevision(string name, string source, string root, string relative, int timeout) =>
        Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new { name, script = source,
            workingRoot = root, workingPath = relative, timeoutSeconds = timeout }, Json))).ToLowerInvariant();
    private static byte[] SnapshotBytes(string source) => new UTF8Encoding(true, true).GetPreamble().Concat(Utf8.GetBytes(source)).ToArray();
    private ScriptReply StorageFailure() => Error(503, storageError ?? "The companion could not save the run.");
    private static ScriptReply Error(int status, string message) => new(status, new { message });
    private static ScriptReply DirectoryError(int status) => Error(status, status == 400 ? "Choose a valid relative working folder."
        : status == 403 ? "The working folder cannot be used. Choose a folder without links or Git metadata."
        : "The working folder is unavailable. Choose an existing folder.");
    private static object Summary(ScriptRun run) => new { run.Id, run.ScriptId, run.ScriptName, run.Revision, run.CreatedAt,
        run.StartedAt, run.FinishedAt, run.Status, run.ExitCode, run.TimeoutSeconds, run.WorkingRoot, run.WorkingPath,
        run.Message, run.StdoutTruncated, run.StderrTruncated };
}
