using System.Diagnostics;
using System.Text.Json;

namespace WebTools.Desktop;

// One Python implementation owns state parsing, native store IDs and OS leases.
public static class WorkspaceWriter
{
    public static Task<JsonElement> ProbeAsync(string root, string state, JsonElement storeIdentity,
        CancellationToken stop = default) => Run(root, state, null, "probe", null, stop, storeIdentity.GetRawText());

    public static async Task FetchActivityAsync(string root, string state, string checkout,
        string branch, CancellationToken stop = default)
    {
        if (branch is not ("main" or "background")) throw new ArgumentException("Unsupported activity branch.", nameof(branch));
        var value = await Run(root, state, checkout, "activity-fetch", branch, stop);
        RequireActivityFetchReady(value);
    }

    internal static void RequireActivityFetchReady(JsonElement value)
    {
        if (value.GetProperty("state").GetString() == "ready") return;
        var reason = value.TryGetProperty("reason", out var detail) && detail.ValueKind == JsonValueKind.String
            ? detail.GetString() : null;
        throw new SyncFetchException(reason switch {
            "updater-busy" => "local-busy",
            "workspace-maintenance" => "local-maintenance",
            "fetch-failed" => "fetch-failed",
            _ => "local-access-blocked"
        });
    }

    internal static ProcessStartInfo Start(string root, string state, string? checkout, string operation, string? branch,
        string? storeIdentity = null)
    {
        var start = new ProcessStartInfo("python") { UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var argument in new[] { "-B", "-u", Path.Combine(AppContext.BaseDirectory, "worker", "workspace_writer.py"),
            "--root", root, "--state", state, "--operation", operation })
            start.ArgumentList.Add(argument);
        if (checkout is not null) { start.ArgumentList.Add("--checkout"); start.ArgumentList.Add(checkout); }
        if (storeIdentity is not null) { start.ArgumentList.Add("--store-identity"); start.ArgumentList.Add(storeIdentity); }
        if (branch is not null) { start.ArgumentList.Add("--branch"); start.ArgumentList.Add(branch); }
        string[] redirects = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY",
            "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_CEILING_DIRECTORIES", "GIT_NAMESPACE", "GIT_PREFIX",
            "GIT_SUPER_PREFIX", "GIT_REPLACE_REF_BASE", "GIT_EXEC_PATH"];
        foreach (var key in start.Environment.Keys.ToArray())
            if (redirects.Contains(key, StringComparer.OrdinalIgnoreCase) || key.StartsWith("GIT_CONFIG", StringComparison.OrdinalIgnoreCase)
                || key.StartsWith("GIT_TRACE", StringComparison.OrdinalIgnoreCase)) start.Environment.Remove(key);
        start.Environment["PYTHONIOENCODING"] = "utf-8";
        start.Environment["PYTHONUTF8"] = "1";
        if (OperatingSystem.IsWindows()) {
            var git = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Git");
            start.Environment.TryGetValue("PATH", out var inheritedPath);
            start.Environment["PATH"] = string.Join(';', new[] { Path.Combine(git, "mingw64", "bin"),
                Path.Combine(git, "usr", "bin"), Path.Combine(git, "bin"), inheritedPath ?? "" });
        }
        return start;
    }

    private static async Task<JsonElement> Run(string root, string state, string? checkout, string operation,
        string? branch, CancellationToken stop, string? storeIdentity = null)
    {
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(stop);
        budget.CancelAfter(TimeSpan.FromSeconds(60));
        using var process = Process.Start(Start(root, state, checkout, operation, branch, storeIdentity));
        if (process is null) throw new IOException("Workspace guard could not start.");
        using var cancel = budget.Token.Register(() => { try { if (!process.HasExited) process.Kill(true); } catch { } });
        var output = process.StandardOutput.ReadToEndAsync(budget.Token);
        var errors = process.StandardError.BaseStream.CopyToAsync(Stream.Null, budget.Token);
        await Task.WhenAll(process.WaitForExitAsync(budget.Token), output, errors);
        if (output.Result.Length > 65_536) throw new IOException("Workspace guard response exceeded its bound.");
        using var document = JsonDocument.Parse(output.Result);
        var result = document.RootElement;
        if (result.ValueKind != JsonValueKind.Object || !result.TryGetProperty("protocol", out var protocol)
            || !protocol.TryGetInt32(out var version) || version != 1 || !result.TryGetProperty("state", out var status)
            || status.GetString() is not ("ready" or "blocked" or "observed") || process.ExitCode is not (0 or 2))
            throw new IOException("Workspace guard response unavailable.");
        if ((status.GetString() == "blocked") != (process.ExitCode == 2)
            || operation == "probe" && status.GetString() is not ("observed" or "blocked")
            || operation == "activity-fetch" && status.GetString() is not ("ready" or "blocked"))
            throw new IOException("Workspace guard result contradicted its exit status.");
        return result.Clone();
    }
}
