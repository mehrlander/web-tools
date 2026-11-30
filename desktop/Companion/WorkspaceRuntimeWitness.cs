using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.Json;

namespace WebTools.Desktop;

// Frozen at startup so replacing files cannot attest an older running host.
public sealed class WorkspaceRuntimeWitness
{
    public const int Protocol = 1;
    public const string FileName = "workspace-runtime.json";
    private const int MaxFileBytes = 16 * 1024 * 1024;
    private const int MaxBundleBytes = 64 * 1024 * 1024;
    public JsonElement Snapshot { get; }
    public string Root { get; }
    public string State { get; }

    private WorkspaceRuntimeWitness(string root, string state, JsonElement snapshot)
    { Root = root; State = state; Snapshot = snapshot; }

    public static WorkspaceRuntimeWitness Capture(string root, string state, int port,
        string? baseDirectory = null)
    {
        using var process = Process.GetCurrentProcess();
        var image = Environment.ProcessPath ?? "";
        var started = process.StartTime.ToUniversalTime().ToFileTimeUtc().ToString("X16");
        string basis;
        try { root = Absolute(root); state = Absolute(state); basis = Absolute(baseDirectory ?? AppContext.BaseDirectory); }
        catch (ArgumentException) {
            var unavailable = JsonSerializer.SerializeToElement(new { schemaVersion = 1, protocol = Protocol,
                state = "unavailable", reason = "runtime-binding-unavailable", pid = process.Id,
                processFileTime = started, image });
            return new(root ?? "", state ?? "", unavailable);
        }
        var package = Path.GetFileName(basis).Equals("companion", StringComparison.OrdinalIgnoreCase)
            ? Directory.GetParent(basis)!.FullName : basis;
        var worker = Path.Combine(basis, "worker");
        if (!Directory.Exists(worker)) worker = Path.Combine(package, "worker");
        object value;
        try {
            PlainDirectory(package); PlainDirectory(basis); PlainDirectory(worker);
            PlainDirectory(root); PlainDirectory(state);
            var candidates = new List<string> { Path.Combine(package, "build-info.json") };
            candidates.AddRange(Directory.EnumerateFiles(basis, "*.dll"));
            candidates.AddRange(Directory.EnumerateFiles(basis, "*.exe"));
            candidates.AddRange(Directory.EnumerateFiles(basis, "*.runtimeconfig.json"));
            candidates.AddRange(Directory.EnumerateFiles(basis, "*.deps.json"));
            candidates.AddRange(Directory.EnumerateFiles(worker, "*.py"));
            var desktopWorkers = Path.Combine(package, "worker");
            if (!desktopWorkers.Equals(worker, StringComparison.OrdinalIgnoreCase) && Directory.Exists(desktopWorkers)) {
                PlainDirectory(desktopWorkers);
                candidates.AddRange(Directory.EnumerateFiles(desktopWorkers, "*.py"));
            }
            if (!package.Equals(basis, StringComparison.OrdinalIgnoreCase)) {
                candidates.AddRange(Directory.EnumerateFiles(package, "*.dll"));
                candidates.AddRange(Directory.EnumerateFiles(package, "*.exe"));
                candidates.AddRange(Directory.EnumerateFiles(package, "*.runtimeconfig.json"));
                candidates.AddRange(Directory.EnumerateFiles(package, "*.deps.json"));
            }
            candidates = candidates.Distinct(StringComparer.OrdinalIgnoreCase).Order(StringComparer.Ordinal).ToList();
            if (candidates.Count is < 5 or > 256
                || !File.Exists(Path.Combine(basis, "WebTools.Companion.dll"))
                || !File.Exists(Path.Combine(worker, "workspace_writer.py"))) throw new IOException();
            var files = new SortedDictionary<string, object>(StringComparer.Ordinal);
            byte[]? buildBytes = null;
            long total = 0;
            foreach (var path in candidates) {
                var relative = Path.GetRelativePath(package, path).Replace('\\', '/');
                if (relative.StartsWith("../", StringComparison.Ordinal) || Path.IsPathRooted(relative)) throw new IOException();
                var before = new FileInfo(path);
                if ((before.Attributes & FileAttributes.ReparsePoint) != 0 || before.Length > MaxFileBytes) throw new IOException();
                total += before.Length;
                if (total > MaxBundleBytes) throw new IOException();
                using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
                var hash = Convert.ToHexString(SHA256.HashData(stream)).ToLowerInvariant();
                if (relative == "build-info.json") {
                    stream.Position = 0;
                    using var copy = new MemoryStream();
                    stream.CopyTo(copy);
                    buildBytes = copy.ToArray();
                    if (Convert.ToHexString(SHA256.HashData(buildBytes)).ToLowerInvariant() != hash) throw new IOException();
                }
                var after = new FileInfo(path);
                if (before.Length != after.Length || before.LastWriteTimeUtc != after.LastWriteTimeUtc
                    || (after.Attributes & FileAttributes.ReparsePoint) != 0) throw new IOException();
                files[relative] = new { sha256 = hash, bytes = after.Length };
            }
            using var build = JsonDocument.Parse(buildBytes ?? throw new IOException(),
                new JsonDocumentOptions { MaxDepth = 8 });
            var source = new Dictionary<string, JsonElement>();
            foreach (var name in new[] { "schemaVersion", "sourceCommit", "sourceDirty", "interfaceVersion", "companionSha256", "usageInterface" })
                if (build.RootElement.TryGetProperty(name, out var field)) source[name] = field.Clone();
            value = new { schemaVersion = 1, protocol = Protocol, state = "observed", root, stateDirectory = state,
                port, pid = process.Id, processFileTime = started, image, packageRoot = package,
                workerRoot = worker, files, source };
        } catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or ArgumentException) {
            value = new { schemaVersion = 1, protocol = Protocol, state = "unavailable", root,
                stateDirectory = state, port, pid = process.Id, processFileTime = started, image,
                reason = "runtime-bundle-unavailable" };
        }
        var snapshot = JsonSerializer.SerializeToElement(value);
        return new(root, state, snapshot);
    }

    public bool MatchesBindings(string root, string state)
    {
        try {
            var comparison = OperatingSystem.IsWindows() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
            return string.Equals(Root, Absolute(root), comparison) && string.Equals(State, Absolute(state), comparison);
        } catch (ArgumentException) { return false; }
    }

    public void Publish()
    {
        if (!Path.IsPathFullyQualified(State)) return;
        var temporary = Path.Combine(State, FileName + "." + Guid.NewGuid().ToString("N") + ".tmp");
        try {
            PlainDirectory(State);
            var target = Path.Combine(State, FileName);
            if (File.Exists(target) && (File.GetAttributes(target) & FileAttributes.ReparsePoint) != 0) return;
            using (var stream = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                JsonSerializer.Serialize(stream, Snapshot);
                stream.Flush(flushToDisk: true);
            }
            File.Move(temporary, target, overwrite: true);
        } catch (Exception e) when (e is IOException or UnauthorizedAccessException) {
            // An unavailable witness never grants migration authority.
        }
    }

    private static string Absolute(string value)
    {
        if (string.IsNullOrWhiteSpace(value) || !Path.IsPathFullyQualified(value)) throw new ArgumentException("Expected an absolute runtime binding.");
        return Path.TrimEndingDirectorySeparator(Path.GetFullPath(value));
    }

    private static void PlainDirectory(string path)
    {
        for (var directory = new DirectoryInfo(path); directory is not null; directory = directory.Parent)
            if (!directory.Exists || (directory.Attributes & FileAttributes.ReparsePoint) != 0) throw new IOException();
    }
}
