using System.Diagnostics;
using System.Globalization;
using System.Text;

namespace WebTools.Desktop;

public sealed record ErrandOutputBlob(string Name, string Path, string Sha, long Bytes);
public sealed record ErrandOutputCatalog(string Revision, string Id, IReadOnlyList<ErrandOutputBlob> Files);
public sealed record ErrandOutputContent(byte[] Bytes, string ContentType, string? DownloadName);

// The selected result may expose only regular blobs committed beneath its own
// output directory. Report prose and the machine's checkout paths are never inputs.
public sealed class ErrandOutputReader(string repository,
    Func<string[], byte[]?, int, CancellationToken, Task<byte[]>>? executeGit = null)
{
    public const int MaximumBytes = 32 * 1024 * 1024;
    public const int TextLimit = 1024 * 1024;
    public const int MaximumFiles = 512;
    private const int TreeLimit = 2 * 1024 * 1024;
    private static readonly UTF8Encoding Utf8 = new(false, true);
    private static readonly HashSet<string> TextExtensions = new(StringComparer.OrdinalIgnoreCase) {
        ".txt", ".md", ".csv", ".json", ".log", ".yaml", ".yml", ".ps1"
    };

    public static bool ValidPath(string path)
    {
        if (path.Length is < 1 or > 1024 || path.Contains('\\') || path.Any(c => char.IsControl(c) || ":<>\"|?*".Contains(c))) return false;
        var parts = path.Split('/');
        return parts.Length <= 32 && parts.All(part => part.Length > 0 && part is not ("." or "..")
            && !part.Equals(".git", StringComparison.OrdinalIgnoreCase) && !part.EndsWith(' ') && !part.EndsWith('.')
            && !DeviceName(part.Split('.')[0]));
    }

    private static bool DeviceName(string name) => name.ToUpperInvariant() is "CON" or "PRN" or "AUX" or "NUL" or "CONIN$" or "CONOUT$"
        || name.Length == 4 && (name.StartsWith("COM", StringComparison.OrdinalIgnoreCase) || name.StartsWith("LPT", StringComparison.OrdinalIgnoreCase))
        && name[3] is >= '1' and <= '9';
    private static bool ValidSha(string sha) => sha.Length is 40 or 64 && sha.All(char.IsAsciiHexDigit);

    public async Task<(int Status, ErrandOutputCatalog? Value)> List(string revision, string id, CancellationToken stop = default)
    {
        if (!ValidSha(revision) || !Activity.ValidId(id)) return (400, null);
        try {
            var prefix = "errands/output/" + id + "/";
            var tree = Utf8.GetString(await Git(["ls-tree", "-r", "-z", "-l", revision, "--", prefix], null, TreeLimit, stop));
            var files = new List<ErrandOutputBlob>();
            foreach (var entry in tree.Split('\0', StringSplitOptions.RemoveEmptyEntries)) {
                var tab = entry.IndexOf('\t');
                if (tab < 0) return (503, null);
                var fields = entry[..tab].Split(' ', StringSplitOptions.RemoveEmptyEntries);
                var full = entry[(tab + 1)..];
                // Do not follow a symlink or submodule, even when its contents look like a path.
                if (fields.Length != 4 || fields[0] is not ("100644" or "100755") || fields[1] != "blob") continue;
                if (!ValidSha(fields[2]) || !long.TryParse(fields[3], NumberStyles.None, CultureInfo.InvariantCulture, out var size) || size < 0)
                    return (503, null);
                if (!full.StartsWith(prefix, StringComparison.Ordinal)) continue;
                var relative = full[prefix.Length..];
                if (!ValidPath(relative)) continue;
                if (files.Count >= MaximumFiles || files.Any(file => file.Path == relative)) return (413, null);
                files.Add(new(relative.Split('/')[^1], relative, fields[2], size));
            }
            return (200, new(revision, id, files.OrderBy(file => file.Path, StringComparer.Ordinal).ToList().AsReadOnly()));
        } catch (OperationCanceledException) when (stop.IsCancellationRequested) { throw; }
        catch (Exception error) when (error is IOException or DecoderFallbackException or UnauthorizedAccessException) { return (503, null); }
    }

    public async Task<(int Status, ErrandOutputContent? Value)> Open(ErrandOutputCatalog catalog, string path,
        bool download, CancellationToken stop = default)
    {
        if (!Activity.ValidId(catalog.Id) || !ValidSha(catalog.Revision) || !ValidPath(path)) return (400, null);
        var file = catalog.Files.SingleOrDefault(file => file.Path == path);
        if (file is null) return (404, null);
        if (!ValidSha(file.Sha) || file.Bytes < 0) return (503, null);
        if (file.Bytes > MaximumBytes) return (413, null);
        try {
            // Check the existing immutable object's type and length before asking
            // Git for bytes. Missing promisor objects never start a network fetch.
            var probe = Encoding.ASCII.GetString(await Git(["cat-file", "--batch-check"], Encoding.ASCII.GetBytes(file.Sha + "\n"), 256, stop)).TrimEnd('\n', '\r').Split(' ');
            if (probe is [var missing, "missing"] && missing == file.Sha) return (404, null);
            if (probe.Length != 3 || probe[0] != file.Sha || probe[1] != "blob"
                || !long.TryParse(probe[2], NumberStyles.None, CultureInfo.InvariantCulture, out var size) || size != file.Bytes) return (503, null);
            var bytes = await Git(["cat-file", "blob", file.Sha], null, checked((int)file.Bytes), stop);
            if (bytes.LongLength != file.Bytes) return (503, null);
            var type = download ? "application/octet-stream" : ContentType(file.Name, bytes);
            return (200, new(bytes, type, type == "application/octet-stream" ? file.Name : null));
        } catch (OperationCanceledException) when (stop.IsCancellationRequested) { throw; }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException) { return (503, null); }
    }

    private static string ContentType(string name, byte[] bytes)
    {
        var extension = Path.GetExtension(name);
        if (extension.Equals(".png", StringComparison.OrdinalIgnoreCase) && bytes.AsSpan().StartsWith(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })) return "image/png";
        if ((extension.Equals(".jpg", StringComparison.OrdinalIgnoreCase) || extension.Equals(".jpeg", StringComparison.OrdinalIgnoreCase))
            && bytes.AsSpan().StartsWith(new byte[] { 255, 216, 255 })) return "image/jpeg";
        if (extension.Equals(".gif", StringComparison.OrdinalIgnoreCase) && (bytes.AsSpan().StartsWith("GIF87a"u8) || bytes.AsSpan().StartsWith("GIF89a"u8))) return "image/gif";
        if (extension.Equals(".webp", StringComparison.OrdinalIgnoreCase) && bytes.Length >= 12
            && bytes.AsSpan(0, 4).SequenceEqual("RIFF"u8) && bytes.AsSpan(8, 4).SequenceEqual("WEBP"u8)) return "image/webp";
        if (extension.Equals(".pdf", StringComparison.OrdinalIgnoreCase) && bytes.AsSpan().StartsWith("%PDF-"u8)) return "application/pdf";
        if (TextExtensions.Contains(extension) && bytes.Length <= TextLimit) {
            try {
                _ = Utf8.GetCharCount(bytes);
                if (!bytes.Contains((byte)0)) return "text/plain; charset=utf-8";
            } catch (DecoderFallbackException) { }
            if (extension.Equals(".ps1", StringComparison.OrdinalIgnoreCase) && bytes.Length >= 2
                && (bytes[0] == 255 && bytes[1] == 254 || bytes[0] == 254 && bytes[1] == 255)) {
                try {
                    var bigEndian = bytes[0] == 254;
                    if (!new UnicodeEncoding(bigEndian, true, true).GetString(bytes, 2, bytes.Length - 2).Contains('\0'))
                        return "text/plain; charset=" + (bigEndian ? "utf-16be" : "utf-16le");
                } catch (DecoderFallbackException) { }
            }
        }
        return "application/octet-stream";
    }

    private async Task<byte[]> Git(string[] arguments, byte[]? input, int maximum, CancellationToken stop)
    {
        string[] safe = ["--no-lazy-fetch", "--no-replace-objects", "--literal-pathspecs", "--no-optional-locks",
            "-c", "core.fsmonitor=false", "-c", "gc.auto=0", "-c", "maintenance.auto=false",
            "-c", "credential.interactive=never", .. arguments];
        if (executeGit is not null) {
            var fixture = await executeGit(safe, input, maximum, stop);
            if (fixture.Length > maximum) throw new IOException("Git output exceeded its bound.");
            return fixture;
        }
        var info = new ProcessStartInfo("git") {
            WorkingDirectory = repository, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = input is not null
        };
        GitIsolation.ClearInheritedEnvironment(info, discardTracing: true);
        foreach (var argument in safe) info.ArgumentList.Add(argument);
        // No credential helper or transport should ever be reached for this local read.
        info.Environment["GIT_NO_LAZY_FETCH"] = "1";
        info.Environment["GIT_TERMINAL_PROMPT"] = "0";
        info.Environment["GIT_NO_REPLACE_OBJECTS"] = "1";
        info.Environment["GIT_OPTIONAL_LOCKS"] = "0";
        info.Environment["GCM_INTERACTIVE"] = "Never";
        info.Environment["GH_PROMPT_DISABLED"] = "1";
        info.Environment["GIT_TRACE2"] = "0";
        info.Environment["GIT_TRACE2_EVENT"] = "0";
        info.Environment["GIT_TRACE2_PERF"] = "0";
        using var process = new Process { StartInfo = info };
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stop);
        timeout.CancelAfter(TimeSpan.FromSeconds(25));
        using var output = new MemoryStream();
        Task read = Task.CompletedTask, errors = Task.CompletedTask, wait = Task.CompletedTask;
        var started = false;
        try {
            started = process.Start();
            if (!started) throw new IOException("Git output unavailable.");
            async Task ReadBounded() {
                var buffer = new byte[65536];
                int count;
                while ((count = await process.StandardOutput.BaseStream.ReadAsync(buffer, timeout.Token)) > 0) {
                    if (output.Length + count > maximum) {
                        try { process.Kill(entireProcessTree: true); } catch { }
                        throw new IOException("Git output exceeded its bound.");
                    }
                    output.Write(buffer, 0, count);
                }
            }
            read = ReadBounded();
            errors = process.StandardError.BaseStream.CopyToAsync(Stream.Null, timeout.Token);
            wait = process.WaitForExitAsync(timeout.Token);
            if (input is not null) {
                await process.StandardInput.BaseStream.WriteAsync(input, timeout.Token);
                process.StandardInput.Close();
            }
            await Task.WhenAll(read, errors, wait);
            if (process.ExitCode != 0) throw new IOException("Git output unavailable.");
            return output.ToArray();
        } catch (OperationCanceledException) when (!stop.IsCancellationRequested) { throw new IOException("Git output timed out."); }
        catch (Exception error) when (error is InvalidOperationException or System.ComponentModel.Win32Exception) { throw new IOException("Git output unavailable."); }
        finally {
            timeout.Cancel();
            try { if (started && !process.HasExited) process.Kill(entireProcessTree: true); } catch { }
            static async Task Observe(Task task) { try { await task; } catch { } }
            await Task.WhenAny(Task.WhenAll(Observe(read), Observe(errors), Observe(wait)), Task.Delay(1000));
        }
    }
}
