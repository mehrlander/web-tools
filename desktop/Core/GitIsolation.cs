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
            if (Redirects.Contains(name) || name.StartsWith("GIT_CONFIG", StringComparison.OrdinalIgnoreCase))
                Environment.SetEnvironmentVariable(name, null, EnvironmentVariableTarget.Process);
    }
}
