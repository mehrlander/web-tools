using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;
using System.Security.Cryptography;
using WebTools.Desktop;

var json = new JsonSerializerOptions(JsonSerializerDefaults.Web);
var scratch = Path.Combine(Path.GetTempPath(), "script-runner-checks-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(scratch);
var checks = 0;
void Check(bool condition, string message) { if (!condition) throw new Exception(message); checks++; }
JsonElement Data(ScriptReply reply) => JsonSerializer.SerializeToElement(reply.Value, json);
SaveScriptRequest Request(string source = "Write-Output 'hello'") => new() { Name = "Reviewed script", Script = source,
    WorkingRoot = "home", WorkingPath = "", TimeoutSeconds = 30 };
async Task<JsonElement> Wait(ScriptRunner runner, string id, string status)
{
    for (var i = 0; i < 300; i++) {
        var value = Data(runner.ReadRun(id));
        if (value.GetProperty("status").GetString() == status) return value;
        await Task.Delay(10);
    }
    throw new Exception("Run did not reach " + status);
}
async Task WaitCalls(FakeProcess process, int count)
{
    for (var i = 0; i < 300 && process.Calls.Count < count; i++) await Task.Delay(10);
    Check(process.Calls.Count == count, "The fake process accepted the expected number of launches.");
}
(int, string) Resolve(string root, string relative) => relative == "missing" ? (404, "") : (200, scratch);
try {
    var fake = new FakeProcess();
    var state = Path.Combine(scratch, "state");
    string firstId, firstRun, revision;
    await using (var runner = new ScriptRunner(state, fake, Resolve)) {
        var saved = runner.Save(Request("param()\nWrite-Output '世界 🐈'"));
        Check(saved.Status == 201, "A reviewed script can be saved.");
        var script = Data(saved).GetProperty("script");
        firstId = script.GetProperty("id").GetString()!;
        revision = script.GetProperty("revision").GetString()!;
        Check(runner.ReadScript(firstId).Status == 200 && Data(runner.ReadScript(firstId)).GetProperty("script").GetString()!.StartsWith("param()"), "GET returns the reviewed code directly.");
        Check(Data(runner.Catalog()).GetProperty("scripts")[0].TryGetProperty("script", out _) == false, "Catalog does not transfer every script body.");
        Check(runner.Save(new() { Id = firstId, Name = "Changed", Script = "exit 0" }).Status == 409, "An edit requires the exact revision.");
        Check(runner.Save(Request(new string('x', ScriptRunner.MaxScriptBytes + 1))).Status == 400, "Oversized code is rejected.");
        Check(runner.Save(Request(new string('世', ScriptRunner.MaxScriptBytes / 3 + 1))).Status == 400, "The source limit counts UTF-8 bytes.");
        var traversal = Request(); traversal.WorkingPath = "../outside";
        Check(runner.Save(traversal).Status == 400, "Working-folder traversal is rejected.");
        var metadata = Request(); metadata.WorkingPath = ".git";
        Check(runner.Save(metadata).Status == 400, "Git metadata is not a working-folder shortcut.");
        var missing = Request(); missing.WorkingPath = "missing";
        Check(runner.Save(missing).Status == 404, "A missing working folder is rejected.");
        var timeout = Request(); timeout.TimeoutSeconds = 0;
        Check(runner.Save(timeout).Status == 400, "A zero timeout is rejected.");
        Check(runner.Start(firstId, new() { RequestId = "../../run", Revision = revision }).Status == 400, "A run ID cannot become a file path.");
        Check(runner.Start(firstId, new() { RequestId = Guid.NewGuid().ToString("D"), Revision = new string('a', 64) }).Status == 409, "A stale revision is not executed.");
        firstRun = Guid.NewGuid().ToString("D");
        var submit = new StartScriptRequest { RequestId = firstRun, Revision = revision };
        var responses = await Task.WhenAll(Enumerable.Range(0, 16).Select(_ => Task.Run(() => runner.Start(firstId, submit))));
        Check(responses.Count(r => r.Status == 202) == 1 && responses.Count(r => r.Status == 200) == 15, "Concurrent duplicate submissions accept exactly once.");
        await Wait(runner, firstRun, "running");
        await WaitCalls(fake, 1);
        Check(fake.Calls.Count == 1, "A repeated request starts one process.");
        var snapshotPath = fake.Calls.Single().Request.ScriptPath;
        var snapshotBytes = File.ReadAllBytes(snapshotPath);
        Check(snapshotBytes.Take(3).SequenceEqual(new byte[] { 239, 187, 191 }) && Encoding.UTF8.GetString(snapshotBytes).Contains("世界 🐈"), "The execution snapshot is UTF-8 with a PowerShell 5 BOM.");
        Check(fake.Calls.Single().Request.SnapshotSha256 == Convert.ToHexString(SHA256.HashData(snapshotBytes)).ToLowerInvariant(), "Native launch receives the expected hash of the exact reviewed snapshot bytes.");
        var update = Request("Write-Output 'new revision'"); update.Id = firstId; update.ExpectedRevision = revision;
        Check(runner.Save(update).Status == 200, "The script can be edited while an immutable run exists.");
        Check(runner.Start(firstId, submit).Status == 200, "The original accepted request replays after a catalog edit.");
        Check(Encoding.UTF8.GetString(File.ReadAllBytes(snapshotPath)).Contains("世界 🐈"), "A later save does not change the execution snapshot.");
        Check(runner.Start(firstId, new() { RequestId = firstRun, Revision = Data(runner.ReadScript(firstId)).GetProperty("revision").GetString() }).Status == 409, "A request ID cannot be reused for a changed payload.");
        var output = fake.Calls.Single().Output;
        output(false, new string('世', 120000));
        output(true, new string('x', ScriptRunner.MaxOutputBytes + 100));
        output(false, "still draining");
        var flooded = Data(runner.ReadRun(firstRun));
        Check(Encoding.UTF8.GetByteCount(flooded.GetProperty("stdout").GetString()!) <= ScriptRunner.MaxOutputBytes && flooded.GetProperty("stdoutTruncated").GetBoolean(), "Stdout is bounded by UTF-8 bytes and marked truncated.");
        Check(flooded.GetProperty("stderr").GetString()!.Length == ScriptRunner.MaxOutputBytes && flooded.GetProperty("stderrTruncated").GetBoolean(), "Stderr has an independent bounded buffer.");
        fake.Calls.Single().Complete(new(7));
        var failed = await Wait(runner, firstRun, "failed");
        Check(failed.GetProperty("exitCode").GetInt32() == 7, "A nonzero exit is recorded.");
        var fresh = Data(runner.ReadScript(firstId));
        var freshRevision = fresh.GetProperty("revision").GetString()!;
        var active = Guid.NewGuid().ToString("D");
        runner.Start(firstId, new() { RequestId = active, Revision = freshRevision });
        await Wait(runner, active, "running");
        var busyLease = new ScriptUpdateRequest { RequestId = Guid.NewGuid().ToString("D") };
        Check(runner.PauseForUpdate(busyLease).Status == 409, "An active run prevents deployment from pausing and retiring the host.");
        var queued = new List<string>();
        for (var i = 0; i < 4; i++) {
            var id = Guid.NewGuid().ToString("D"); queued.Add(id);
            Check(runner.Start(firstId, new() { RequestId = id, Revision = freshRevision }).Status == 202, "A bounded pending run is accepted.");
        }
        Check(runner.Start(firstId, new() { RequestId = Guid.NewGuid().ToString("D"), Revision = freshRevision }).Status == 429, "A fifth pending run is rejected.");
        Check(runner.Cancel(queued[0]).Status == 200 && Data(runner.ReadRun(queued[0])).GetProperty("status").GetString() == "cancelled", "A queued run can be cancelled before execution.");
        Check(runner.Cancel(active).Status == 200, "A running run accepts cancellation.");
        await Wait(runner, active, "cancelled");
        await Wait(runner, queued[1], "running");
        runner.Stop();
        await Wait(runner, queued[1], "interrupted");
        Check(Data(runner.ReadRun(queued[2])).GetProperty("status").GetString() == "interrupted", "Shutdown interrupts queued work without replay.");
        Check(runner.Start(firstId, new() { RequestId = Guid.NewGuid().ToString("D"), Revision = freshRevision }).Status == 503, "A stopping companion refuses new work.");
        await runner.DisposeAsync();
        await runner.DisposeAsync();
        Check(true, "Repeated disposal and the final await-using disposal share one shutdown task.");
    }
    var restartFake = new FakeProcess();
    await using (var reopened = new ScriptRunner(state, restartFake, Resolve)) {
        Check(Data(reopened.History()).GetProperty("runs").GetArrayLength() == 6, "Completed and interrupted history survives reopening.");
        Check(Data(reopened.ReadRun(firstRun)).GetProperty("stdoutTruncated").GetBoolean(), "Output and truncation survive reopening.");
        Check(reopened.Start(firstId, new() { RequestId = firstRun, Revision = revision }).Status == 200, "Durable idempotency survives a restart.");
        await Task.Delay(50);
        Check(restartFake.Calls.Count == 0, "Reopening history never starts a process.");
    }
    // Simulate a host loss after durable acceptance, without executing any native code.
    var unfinished = JsonSerializer.Deserialize<ScriptRun>(File.ReadAllBytes(Path.Combine(state, "script-runs", "runs", firstRun + ".json")), json)!;
    File.WriteAllBytes(Path.Combine(state, "script-runs", "runs", firstRun + ".json"), JsonSerializer.SerializeToUtf8Bytes(unfinished with { Status = "running", FinishedAt = null }, json));
    await using (var recovered = new ScriptRunner(state, new FakeProcess(), Resolve)) {
        Check(Data(recovered.ReadRun(firstRun)).GetProperty("status").GetString() == "interrupted", "An uncertain old run is marked interrupted after host loss.");
    }
    var finalFake = new FakeProcess();
    var folderAvailable = true;
    await using (var runner = new ScriptRunner(Path.Combine(scratch, "outcomes"), finalFake,
        (_, _) => folderAvailable ? (200, scratch) : (404, ""))) {
        var saved = Data(runner.Save(Request())).GetProperty("script");
        var id = saved.GetProperty("id").GetString()!;
        var savedRevision = saved.GetProperty("revision").GetString()!;
        var successId = Guid.NewGuid().ToString("D");
        runner.Start(id, new() { RequestId = successId, Revision = savedRevision });
        await Wait(runner, successId, "running");
        await WaitCalls(finalFake, 1);
        finalFake.Calls.Single().Complete(new(0));
        await Wait(runner, successId, "succeeded");
        Check(true, "A zero exit is recorded as success.");
        var limitId = Guid.NewGuid().ToString("D");
        runner.Start(id, new() { RequestId = limitId, Revision = savedRevision });
        await Wait(runner, limitId, "running");
        await WaitCalls(finalFake, 2);
        var missingId = Guid.NewGuid().ToString("D");
        runner.Start(id, new() { RequestId = missingId, Revision = savedRevision });
        folderAvailable = false;
        finalFake.Calls.Single(c => c.Request.ScriptPath.Contains(limitId)).Complete(new(null, TimedOut: true));
        await Wait(runner, limitId, "timedOut");
        Check(true, "A native deadline result is recorded as timed out.");
        await Wait(runner, missingId, "failed");
        Check(finalFake.Calls.Count == 2, "A queued script rechecks its working folder before launch.");
        var updateId = Guid.NewGuid().ToString("D");
        Check(runner.PauseForUpdate(new() { RequestId = updateId, Seconds = 1 }).Status == 200, "An idle companion can atomically pause script admission for an update.");
        Check(!Data(runner.Catalog()).GetProperty("available").GetBoolean(), "The phone can see the temporary update pause.");
        Check(runner.Start(id, new() { RequestId = Guid.NewGuid().ToString("D"), Revision = savedRevision }).Status == 503, "A paused companion refuses new execution.");
        Check(runner.ResumeForUpdate(new() { LeaseId = Guid.NewGuid().ToString("D") }).Status == 409, "A different controller cannot release the update pause.");
        Check(runner.ResumeForUpdate(new() { LeaseId = updateId }).Status == 200, "The owning controller can release its pause.");
        Check(Data(runner.Catalog()).GetProperty("available").GetBoolean(), "Releasing a pause restores admission.");
        Check(runner.PauseForUpdate(new() { RequestId = updateId, Seconds = 1 }).Status == 200, "The idle update pause can be acquired again.");
        await Task.Delay(1100);
        Check(Data(runner.Catalog()).GetProperty("available").GetBoolean(), "A lost controller's pause expires automatically.");
        folderAvailable = true;
        var launchFailure = Guid.NewGuid().ToString("D");
        runner.Start(id, new() { RequestId = launchFailure, Revision = savedRevision });
        await Wait(runner, launchFailure, "running");
        await WaitCalls(finalFake, 3);
        finalFake.Calls.Single(c => c.Request.ScriptPath.Contains(launchFailure)).Complete(new(null, Error: "The script snapshot no longer matches the reviewed code."));
        var launchResult = await Wait(runner, launchFailure, "failed");
        Check(launchResult.GetProperty("stderr").GetString()!.Contains("no longer matches"), "A startup failure appears in output even when PowerShell emitted nothing.");
    }
    var unavailable = new FakeProcess { Available = false };
    await using (var runner = new ScriptRunner(Path.Combine(scratch, "unavailable"), unavailable, Resolve)) {
        var script = Data(runner.Save(Request())).GetProperty("script");
        Check(!Data(runner.Catalog()).GetProperty("available").GetBoolean(), "Unavailable PowerShell is explicit.");
        Check(runner.Start(script.GetProperty("id").GetString()!, new() { RequestId = Guid.NewGuid().ToString("D"), Revision = script.GetProperty("revision").GetString() }).Status == 503, "Unavailable PowerShell never accepts execution.");
    }
    // A corrupt existing record must remain on disk and make the queue unavailable.
    var corruptState = Path.Combine(scratch, "corrupt");
    var corruptDirectory = Path.Combine(corruptState, "script-runs", "scripts");
    Directory.CreateDirectory(corruptDirectory);
    var corruptPath = Path.Combine(corruptDirectory, Guid.NewGuid().ToString("D") + ".json");
    File.WriteAllText(corruptPath, "{broken");
    await using (var runner = new ScriptRunner(corruptState, new FakeProcess(), Resolve)) {
        Check(!Data(runner.Catalog()).GetProperty("available").GetBoolean() && File.ReadAllText(corruptPath) == "{broken", "Unreadable storage is preserved and prevents new runs.");
        Check(runner.Save(Request()).Status == 503, "An incomplete catalog cannot silently overwrite existing material.");
    }
    File.WriteAllText(corruptPath, "{}");
    await using (var runner = new ScriptRunner(corruptState, new FakeProcess(), Resolve)) {
        Check(!Data(runner.Catalog()).GetProperty("available").GetBoolean(), "Valid JSON with missing catalog fields also fails closed.");
    }
    Console.WriteLine($"Script runner checks passed: {checks}");
} finally {
    var temporaryRoot = Path.GetFullPath(Path.GetTempPath());
    var resolvedScratch = Path.GetFullPath(scratch);
    var relative = Path.GetRelativePath(temporaryRoot, resolvedScratch);
    if (Path.IsPathRooted(relative) || relative.StartsWith("..", StringComparison.Ordinal)
        || !Path.GetFileName(resolvedScratch).StartsWith("script-runner-checks-", StringComparison.Ordinal))
        throw new Exception("Refusing cleanup outside the owned temporary directory.");
    Directory.Delete(resolvedScratch, recursive: true);
}

sealed class FakeProcess : IScriptProcess
{
    public bool Available { get; set; } = true;
    public string? UnavailableReason => Available ? null : "PowerShell is unavailable for this check.";
    public ConcurrentBag<Call> Calls { get; } = new();
    public async Task<ScriptProcessResult> Run(ScriptProcessRequest request, Action<bool, string> output, CancellationToken stop)
    {
        var call = new Call(request, output);
        Calls.Add(call);
        return await call.Task.WaitAsync(stop);
    }
    public sealed class Call(ScriptProcessRequest request, Action<bool, string> output)
    {
        private readonly TaskCompletionSource<ScriptProcessResult> completion = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public ScriptProcessRequest Request { get; } = request;
        public Action<bool, string> Output { get; } = output;
        public Task<ScriptProcessResult> Task => completion.Task;
        public void Complete(ScriptProcessResult result) => completion.TrySetResult(result);
    }
}
