using System.Diagnostics;

namespace WebTools.Desktop;

public static class GitIsolation
{
    private static readonly HashSet<string> Redirects = new(StringComparer.OrdinalIgnoreCase) {
        "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY",
        "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_CEILING_DIRECTORIES", "GIT_NAMESPACE",
        "GIT_PREFIX", "GIT_SUPER_PREFIX", "GIT_REPLACE_REF_BASE", "GIT_EXEC_PATH"
    };

    // A desktop companion is independent of the tool session that launched it.
    // Keep normal profile/config files and authentication, but discard inherited
    // repository and configuration overrides before any worker can inherit them.
    public static void ClearInheritedEnvironment()
    {
        foreach (var name in Environment.GetEnvironmentVariables().Keys.Cast<string>())
            if (IsOverride(name))
                Environment.SetEnvironmentVariable(name, null, EnvironmentVariableTarget.Process);
    }

    // Sanitize a particular child too, even if a caller adds overrides after
    // startup. Read-only Git children also discard tracing destinations so an
    // inherited diagnostic path cannot cause an otherwise observational write.
    public static void ClearInheritedEnvironment(ProcessStartInfo start, bool discardTracing = false)
    {
        foreach (var name in start.Environment.Keys.ToArray())
            if (IsOverride(name) || discardTracing && (name.StartsWith("GIT_TRACE", StringComparison.OrdinalIgnoreCase)
                || name.Equals("GIT_CURL_VERBOSE", StringComparison.OrdinalIgnoreCase)))
                start.Environment.Remove(name);
    }

    private static bool IsOverride(string name) => Redirects.Contains(name)
        || name.StartsWith("GIT_CONFIG", StringComparison.OrdinalIgnoreCase);
}
