using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using WebTools.Desktop;

var checks = new (string Name, Action Run)[] {
    ("Captured files and process evidence", Observed),
    ("Frozen hashes and later file drift", Frozen),
    ("Unavailable absolute bindings", InvalidBindings),
    ("Unavailable missing and oversized bundles", InvalidBundles),
    ("Reparse directory and file refusal", Reparse),
    ("Frozen publication and binding comparison", Publication),
    ("Publication refuses a reparse destination", PublishReparse),
};
var failures = 0;
foreach (var (name, run) in checks) {
    try { run(); Console.WriteLine("PASS " + name); }
    catch (Exception error) { failures++; Console.Error.WriteLine("FAIL " + name + ": " + error); }
}
Console.WriteLine($"Runtime witness checks: {checks.Length - failures}/{checks.Length} passed.");
return failures == 0 ? 0 : 1;

static void Observed()
{
    using var fixture = new Fixture();
    var captured = fixture.Capture();
    Assert.Observed(captured);
    var value = captured.Snapshot;
    Assert.That(value.GetProperty("pid").GetInt32() == Environment.ProcessId, "process ID");
    Assert.That(value.GetProperty("processFileTime").GetString() is { Length: 16 }, "process creation evidence");
    Assert.That(value.GetProperty("root").GetString() == fixture.Root, "repository binding");
    Assert.That(value.GetProperty("stateDirectory").GetString() == fixture.State, "state binding");
    Assert.That(value.GetProperty("source").GetProperty("sourceDirty").ValueKind == JsonValueKind.False, "source dirty flag");
    var files = value.GetProperty("files");
    Assert.That(files.EnumerateObject().Count() >= 7, "complete fake package inventory");
    var dll = files.GetProperty("companion/WebTools.Companion.dll");
    Assert.That(dll.GetProperty("sha256").GetString() == Fixture.Hash(fixture.CompanionDll), "linked real collector hashes bytes");
    Assert.That(dll.GetProperty("bytes").GetInt64() == new FileInfo(fixture.CompanionDll).Length, "file size");
    Assert.That(files.TryGetProperty("worker/workspace_writer.py", out _), "desktop worker copy");
    Assert.That(files.TryGetProperty("companion/worker/workspace_writer.py", out _), "companion worker copy");
    Assert.That(!files.EnumerateObject().Any(file => file.Name.Contains('\\') || file.Name.StartsWith("../")), "portable contained inventory paths");
}

static void Frozen()
{
    using var fixture = new Fixture();
    var captured = fixture.Capture();
    Assert.Observed(captured);
    var before = captured.Snapshot.GetRawText();
    var original = captured.Snapshot.GetProperty("files").GetProperty("companion/worker/workspace_writer.py").GetProperty("sha256").GetString();
    File.WriteAllText(fixture.Worker, "# replacement runtime bytes\n");
    Assert.That(captured.Snapshot.GetRawText() == before, "startup evidence must stay frozen");
    Assert.That(Fixture.Hash(fixture.Worker) != original, "later drift is visible against startup hash");
    var replacement = fixture.Capture();
    Assert.Observed(replacement);
    Assert.That(replacement.Snapshot.GetProperty("files").GetProperty("companion/worker/workspace_writer.py").GetProperty("sha256").GetString() == Fixture.Hash(fixture.Worker), "fresh capture sees changed bytes");
    captured.Publish();
    using var saved = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(fixture.State, WorkspaceRuntimeWitness.FileName)));
    Assert.That(saved.RootElement.GetRawText() == before, "publication cannot restamp a running witness");
}

static void InvalidBindings()
{
    using var fixture = new Fixture();
    var relative = WorkspaceRuntimeWitness.Capture("relative-root", fixture.State, 47831, fixture.Companion);
    Assert.That(relative.Snapshot.GetProperty("state").GetString() == "unavailable", "relative root rejected");
    Assert.That(relative.Snapshot.GetProperty("reason").GetString() == "runtime-binding-unavailable", "bounded binding reason");
    var missing = WorkspaceRuntimeWitness.Capture(Path.Combine(fixture.Base, "absent-root"), fixture.State, 47831, fixture.Companion);
    Assert.That(missing.Snapshot.GetProperty("state").GetString() == "unavailable", "missing absolute directory rejected");
    var absentState = WorkspaceRuntimeWitness.Capture(fixture.Root, Path.Combine(fixture.Base, "absent-state"), 47831, fixture.Companion);
    Assert.That(absentState.Snapshot.GetProperty("state").GetString() == "unavailable", "missing state is not observed");
}

static void InvalidBundles()
{
    using var fixture = new Fixture();
    File.Delete(fixture.Worker);
    Assert.That(fixture.Capture().Snapshot.GetProperty("state").GetString() == "unavailable", "required protocol worker missing");
    File.WriteAllText(fixture.Worker, "# fixture\n");
    using (var oversized = new FileStream(Path.Combine(fixture.Companion, "oversized.dll"), FileMode.CreateNew, FileAccess.Write))
        oversized.SetLength(16L * 1024 * 1024 + 1);
    Assert.That(fixture.Capture().Snapshot.GetProperty("state").GetString() == "unavailable", "individual file bound");
}

static void Reparse()
{
    using var fixture = new Fixture();
    var redirectedRoot = Path.Combine(fixture.Base, "redirected-root");
    Fixture.DirectoryLink(redirectedRoot, fixture.Root);
    var captured = WorkspaceRuntimeWitness.Capture(redirectedRoot, fixture.State, 47831, fixture.Companion);
    Assert.That(captured.Snapshot.GetProperty("state").GetString() == "unavailable", "root reparse refused");
    var redirectedFile = Path.Combine(fixture.Companion, "redirected.dll");
    if (Fixture.TryFileLink(redirectedFile, fixture.CompanionDll)) {
        Assert.That(fixture.Capture().Snapshot.GetProperty("state").GetString() == "unavailable", "candidate file reparse refused");
        File.Delete(redirectedFile);
    } else Console.WriteLine("SKIP candidate file symlink subcase: Windows symlink privilege unavailable.");
    var redirectedWorker = Path.Combine(fixture.Companion, "worker-original");
    Directory.Move(Path.GetDirectoryName(fixture.Worker)!, redirectedWorker);
    Fixture.DirectoryLink(Path.GetDirectoryName(fixture.Worker)!, redirectedWorker);
    Assert.That(fixture.Capture().Snapshot.GetProperty("state").GetString() == "unavailable", "worker directory reparse refused");
}

static void Publication()
{
    using var fixture = new Fixture();
    var captured = fixture.Capture();
    Assert.Observed(captured);
    Assert.That(captured.MatchesBindings(fixture.Root + Path.DirectorySeparatorChar, fixture.State), "trailing separator normalized");
    Assert.That(!captured.MatchesBindings(Path.Combine(fixture.Base, "different-root"), fixture.State), "different root rejected");
    Assert.That(!captured.MatchesBindings(fixture.Root, "relative-state"), "relative state rejected");
    Assert.That(captured.MatchesBindings(fixture.Root.ToUpperInvariant(), fixture.State) == OperatingSystem.IsWindows(), "platform path case comparison");
    var target = Path.Combine(fixture.State, WorkspaceRuntimeWitness.FileName);
    File.WriteAllText(target, "stale file");
    captured.Publish();
    using var saved = JsonDocument.Parse(File.ReadAllBytes(target));
    Assert.That(saved.RootElement.GetRawText() == captured.Snapshot.GetRawText(), "atomic replacement publishes frozen snapshot");
    Assert.That(!Directory.EnumerateFiles(fixture.State, "workspace-runtime.json.*.tmp").Any(), "successful publication leaves no incomplete temporary");
}

static void PublishReparse()
{
    using var fixture = new Fixture();
    var captured = fixture.Capture();
    Assert.Observed(captured);
    var target = Path.Combine(fixture.State, WorkspaceRuntimeWitness.FileName);
    var unrelated = Path.Combine(fixture.Base, "unrelated.txt");
    File.WriteAllText(unrelated, "untouched fixture bytes");
    if (!Fixture.TryFileLink(target, unrelated)) {
        // Windows directory junctions need no symlink privilege and exercise
        // the same reparse check in Publish when file symlinks are unavailable.
        Fixture.DirectoryLink(target, fixture.Root);
    }
    captured.Publish();
    Assert.That(File.ReadAllText(unrelated) == "untouched fixture bytes", "publication cannot overwrite a redirected file");
    Assert.That((File.GetAttributes(target) & FileAttributes.ReparsePoint) != 0, "redirected target retained");
}

static class Assert
{
    public static void That(bool value, string message)
    { if (!value) throw new InvalidOperationException(message); }
    public static void Observed(WorkspaceRuntimeWitness value)
    { That(value.Snapshot.GetProperty("state").GetString() == "observed", value.Snapshot.GetRawText()); }
}

sealed class Fixture : IDisposable
{
    public string Base { get; } = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "workspace-witness-" + Guid.NewGuid().ToString("N")));
    public string Root => Path.Combine(Base, "gh");
    public string State => Path.Combine(Base, "state");
    public string Package => Path.Combine(Base, "package");
    public string Companion => Path.Combine(Package, "companion");
    public string CompanionDll => Path.Combine(Companion, "WebTools.Companion.dll");
    public string Worker => Path.Combine(Companion, "worker", "workspace_writer.py");
    private readonly string owner = Guid.NewGuid().ToString("N");

    public Fixture()
    {
        Directory.CreateDirectory(Root); Directory.CreateDirectory(State);
        Directory.CreateDirectory(Path.GetDirectoryName(Worker)!);
        Directory.CreateDirectory(Path.Combine(Package, "worker"));
        File.WriteAllText(Path.Combine(Base, ".fixture-owner"), owner);
        File.WriteAllText(CompanionDll, "fixture companion DLL bytes");
        File.WriteAllText(Path.Combine(Companion, "WebTools.Companion.exe"), "fixture apphost bytes");
        File.WriteAllText(Path.Combine(Package, "WebTools.Desktop.dll"), "fixture desktop DLL bytes");
        File.WriteAllText(Path.Combine(Package, "WebTools.Desktop.exe"), "fixture desktop apphost bytes");
        File.WriteAllText(Worker, "# fixture protocol worker\n");
        File.WriteAllText(Path.Combine(Package, "worker", "workspace_writer.py"), "# fixture protocol worker\n");
        File.WriteAllText(Path.Combine(Package, "build-info.json"), JsonSerializer.Serialize(new {
            schemaVersion = 1, sourceCommit = new string('a', 40), sourceDirty = false,
            interfaceVersion = "26.24", usageInterface = true, companionSha256 = Hash(CompanionDll)
        }));
    }

    public WorkspaceRuntimeWitness Capture() => WorkspaceRuntimeWitness.Capture(Root, State, 47831, Companion);
    public static string Hash(string path) => Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(path))).ToLowerInvariant();

    public static bool TryFileLink(string path, string target)
    {
        try { File.CreateSymbolicLink(path, target); return true; }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.ComponentModel.Win32Exception) { return false; }
    }

    public static void DirectoryLink(string path, string target)
    {
        try { Directory.CreateSymbolicLink(path, target); return; }
        catch (Exception error) when (OperatingSystem.IsWindows() && error is IOException or UnauthorizedAccessException or System.ComponentModel.Win32Exception) {
            // Fixed command, quoted fixture paths, and no shell metacharacters.
            if ((path + target).IndexOfAny("&|<>^()%!\"\r\n".ToCharArray()) >= 0) throw;
            using var process = Process.Start(new ProcessStartInfo("cmd.exe", "/c mklink /J \"" + path + "\" \"" + target + "\"") {
                UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden,
                RedirectStandardOutput = true, RedirectStandardError = true
            }) ?? throw new IOException("Unable to create fixture junction.");
            if (!process.WaitForExit(15000)) { process.Kill(entireProcessTree: true); process.WaitForExit(); throw new IOException("Fixture junction timed out."); }
            if (process.ExitCode != 0) throw new IOException("Unable to create fixture junction.");
        }
    }

    public void Dispose()
    {
        var parent = Path.TrimEndingDirectorySeparator(Path.GetFullPath(Path.GetTempPath()));
        var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        if (!string.Equals(Path.GetDirectoryName(Base), parent, comparison)
            || !Path.GetFileName(Base).StartsWith("workspace-witness-", StringComparison.Ordinal)
            || (File.GetAttributes(Base) & FileAttributes.ReparsePoint) != 0
            || File.ReadAllText(Path.Combine(Base, ".fixture-owner")) != owner)
            throw new IOException("Refusing to remove an unverified fixture root.");
        var pending = new Stack<string>();
        pending.Push(Base);
        while (pending.Count > 0) {
            foreach (var entry in Directory.EnumerateFileSystemEntries(pending.Pop()).ToArray()) {
                var absolute = Path.GetFullPath(entry);
                if (!absolute.StartsWith(Base + Path.DirectorySeparatorChar, comparison))
                    throw new IOException("Fixture cleanup escaped its verified root.");
                var attributes = File.GetAttributes(entry);
                if ((attributes & FileAttributes.ReparsePoint) != 0) {
                    // Unlink the entry itself. Recursive deletion must never
                    // traverse a junction or symlink, even to another fixture.
                    if ((attributes & FileAttributes.Directory) != 0) Directory.Delete(entry, recursive: false);
                    else File.Delete(entry);
                } else if ((attributes & FileAttributes.Directory) != 0) pending.Push(entry);
            }
        }
        Directory.Delete(Base, recursive: true);
    }
}
