using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using WebTools.Desktop;

static class GitIsolationChecks
{
    private const string FixtureFlag = "--git-isolation-fixture";
    private static readonly string[] Poisoned = [
        "GIT_DIR", "git_work_tree", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY",
        "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_CEILING_DIRECTORIES", "GIT_NAMESPACE",
        "GIT_PREFIX", "GIT_SUPER_PREFIX", "GIT_REPLACE_REF_BASE", "GIT_EXEC_PATH",
        "GIT_CONFIG", "git_config_count", "GIT_CONFIG_KEY_0", "Git_Config_Value_0",
        "GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM", "GIT_CONFIG_NOSYSTEM", "GIT_CONFIG_PARAMETERS",
        "GIT_CONFIG_FUTURE_OPTION"
    ];
    private static readonly string[] Retained = [
        "PATH", "HOME", "USERPROFILE", "XDG_CONFIG_HOME", "APPDATA", "LOCALAPPDATA",
        "SYSTEMROOT", "TEMP", "TMP", "GH_TOKEN", "GITHUB_TOKEN", "GH_CONFIG_DIR",
        "GIT_SSH", "GIT_TERMINAL_PROMPT", "GIT_TRACE", "WEBTOOLS_COMPANION_DATA",
        "WEBTOOLS_COMPANION_PORT", "WEBTOOLS_TEST_STEREO_PORT", "WEBTOOLS_ISOLATION_SENTINEL"
    ];

    private static Dictionary<string, string?> Snapshot() => Environment.GetEnvironmentVariables()
        .Cast<System.Collections.DictionaryEntry>().ToDictionary(e => (string)e.Key, e => (string?)e.Value,
            OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal);

    private static bool Same(IReadOnlyDictionary<string, string?> before, IReadOnlyDictionary<string, string?> after) =>
        before.Count == after.Count && before.All(p => after.TryGetValue(p.Key, out var value) && value == p.Value);

    private static string Fingerprint(Dictionary<string, string?> environment) => Convert.ToHexString(
        SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(environment.OrderBy(p => p.Key, StringComparer.Ordinal)))));

    private static ProcessStartInfo Fixture(string mode)
    {
        var executable = Environment.ProcessPath ?? throw new InvalidOperationException("The isolation fixture needs its test executable.");
        var start = new ProcessStartInfo(executable) {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true
        };
        if (Path.GetFileNameWithoutExtension(executable).Equals("dotnet", StringComparison.OrdinalIgnoreCase))
            start.ArgumentList.Add(typeof(GitIsolationChecks).Assembly.Location);
        start.ArgumentList.Add(FixtureFlag);
        start.ArgumentList.Add(mode);
        return start;
    }

    private static async Task<string> Run(ProcessStartInfo start)
    {
        using var process = Process.Start(start) ?? throw new Exception("The isolation fixture could not start.");
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        try {
            var output = process.StandardOutput.ReadToEndAsync(deadline.Token);
            var errors = process.StandardError.BaseStream.CopyToAsync(Stream.Null, deadline.Token);
            await Task.WhenAll(output, errors, process.WaitForExitAsync(deadline.Token));
            if (process.ExitCode != 0) throw new Exception("The isolation fixture did not finish successfully.");
            return await output;
        } finally {
            try { if (!process.HasExited) process.Kill(entireProcessTree: true); } catch { }
        }
    }

    public static async Task<bool> RunFixture(string[] args)
    {
        if (args.Length != 2 || args[0] != FixtureFlag) return false;
        if (args[1] == "observe") {
            // Compare inherited environments without emitting their values.
            Console.Write(Fingerprint(Snapshot()));
            return true;
        }
        if (args[1] != "clean") throw new Exception("Unknown isolation fixture mode.");
        var before = Snapshot();
        GitIsolation.ClearInheritedEnvironment();
        var after = Snapshot();
        var removed = Poisoned.All(name => !after.Keys.Contains(name, StringComparer.OrdinalIgnoreCase));
        var preserved = Retained.All(name => before.TryGetValue(name, out var value)
            && after.TryGetValue(name, out var current) && value == current);
        GitIsolation.ClearInheritedEnvironment();
        var stable = Same(after, Snapshot());
        var descendant = await Run(Fixture("observe"));
        Console.Write(JsonSerializer.Serialize(new { removed, preserved, stable, inherited = Fingerprint(after) == descendant }));
        return true;
    }

    public static async Task Run(Action<bool, string> check)
    {
        var parent = Snapshot();
        var readChild = Fixture("observe");
        foreach (var name in Poisoned) readChild.Environment[name] = "fixture-override";
        foreach (var name in new[] { "GIT_TRACE", "git_trace_pack_access", "GIT_TRACE2_EVENT", "GIT_CURL_VERBOSE" })
            readChild.Environment[name] = "fixture-diagnostic-destination";
        readChild.WorkingDirectory = "fixture-selected-repository";
        var childBefore = readChild.Environment.ToDictionary(pair => pair.Key, pair => pair.Value);
        GitIsolation.ClearInheritedEnvironment(readChild, discardTracing: true);
        check(Poisoned.All(name => !readChild.Environment.Keys.Contains(name, StringComparer.OrdinalIgnoreCase))
            && !readChild.Environment.Keys.Any(name => name.StartsWith("GIT_TRACE", StringComparison.OrdinalIgnoreCase)
                || name.Equals("GIT_CURL_VERBOSE", StringComparison.OrdinalIgnoreCase)),
            "A selected Git child independently removes inherited repository/config redirects and tracing destinations.");
        check(childBefore.Where(pair => !Poisoned.Contains(pair.Key, StringComparer.OrdinalIgnoreCase)
                && !pair.Key.StartsWith("GIT_TRACE", StringComparison.OrdinalIgnoreCase)
                && !pair.Key.Equals("GIT_CURL_VERBOSE", StringComparison.OrdinalIgnoreCase))
                .All(pair => readChild.Environment.TryGetValue(pair.Key, out var value) && value == pair.Value)
            && readChild.WorkingDirectory == "fixture-selected-repository" && Same(parent, Snapshot()),
            "Child Git isolation preserves the selected repository, profile/authentication settings and launching environment.");
        var start = Fixture("clean");
        foreach (var name in Poisoned) start.Environment[name] = "fixture-override";
        foreach (var name in Retained)
            if (!start.Environment.TryGetValue(name, out var value) || value is null)
                start.Environment[name] = "fixture-retained";
        var configured = start.Environment.ToDictionary(p => p.Key, p => p.Value);
        using var result = JsonDocument.Parse(await Run(start));
        check(result.RootElement.GetProperty("removed").GetBoolean(),
            "Companion startup removes every inherited Git repository redirect and case-insensitive GIT_CONFIG override.");
        check(result.RootElement.GetProperty("preserved").GetBoolean(),
            "Companion startup retains profile/config locations, PATH, authentication and unrelated worker settings.");
        check(result.RootElement.GetProperty("stable").GetBoolean(),
            "Companion Git environment cleanup can run repeatedly without further changes.");
        check(result.RootElement.GetProperty("inherited").GetBoolean(),
            "Workers launched after companion startup inherit the cleaned environment.");
        check(Same(parent, Snapshot()) && Same(configured, start.Environment.ToDictionary(p => p.Key, p => p.Value)),
            "Companion cleanup leaves the launching process and its configured child environment unchanged.");
    }
}
