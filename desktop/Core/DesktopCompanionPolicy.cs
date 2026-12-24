namespace WebTools.Desktop;

// The phone document receives only its own HTTP resources. Native updater and
// workspace endpoints remain outside the WebView's local credential boundary.
public static class DesktopCompanionPolicy
{
    public const string LocalUrl = "http://127.0.0.1:47831/";
    static readonly HashSet<string> Assets = new(StringComparer.Ordinal) {
        "/", "/phone.js", "/phone-ui.css", "/phone-usage.js", "/phone-usage.css",
        "/session-storage-model.js", "/session-storage.js", "/computer.js", "/devices.js",
        "/views.js", "/repositories.js", "/local-files.js", "/file-preview.js", "/scripts.js", "/sw.js",
        "/reading.js", "/now-shared.js", "/usage-view.js", "/recent-usage.js", "/phone-info.js",
        "/errands-view.js", "/icon.svg", "/apple-touch-icon.png", "/manifest.webmanifest",
        "/vendor/tailwind.js", "/vendor/marked.js", "/vendor/purify.js", "/vendor/assistant-mark.js",
        "/vendor/claude-mark.js", "/vendor/title-tip.js", "/vendor/panel-tip.js", "/vendor/swipe-deck.js",
        // Existing installations may also serve the data-only Models view.
        "/models.js", "/model-browser.js", "/model-viewer.js", "/vendor/three.module.js",
        "/vendor/three.core.js", "/vendor/three.LICENSE.txt"
    };
    static readonly HashSet<string> ReadApis = new(StringComparer.Ordinal) {
        "/api/v1/now", "/api/v1/errands", "/api/v1/usage-history", "/api/v1/computer",
        "/api/v1/devices", "/api/v1/repositories", "/api/v1/files", "/api/v1/files/content",
        "/api/v1/scripts", "/api/v1/script-runs", "/api/v1/models"
    };
    static readonly HashSet<string> MediaActions = new(StringComparer.Ordinal) {
        "previous", "play-pause", "next", "volume-down", "mute", "volume-up"
    };

    public static bool IsNavigation(string? address) => LocalPath(address) == "/";

    // The one-argument overload answers only whether the resource is in the
    // phone contract. Callers brokering requests also supply the HTTP method.
    public static bool MayAttachCredentials(string? address) => LocalPath(address) is { } path
        && (IsReadPath(path) || IsActionPath(path));

    public static bool MayAttachCredentials(string? address, string? method) => LocalPath(address) is { } path
        && (method is "GET" or "HEAD" ? IsReadPath(path) : method == "POST" && IsActionPath(path));

    // An external browser uses Tailscale owner authentication rather than the
    // native bearer. Preserve a phone bookmark or a file-content URL only.
    public static string? BrowserUrl(string? localAddress, string? phoneUrl)
    {
        var path = LocalPath(localAddress);
        if (!(path is "/" or "/api/v1/files/content" || path is not null && IsResultFilePath(path)) || PhoneRoot(phoneUrl) is not { } root
            || !Uri.TryCreate(localAddress, UriKind.Absolute, out var local)) return null;
        return root + local.PathAndQuery + local.Fragment;
    }

    static string? LocalPath(string? address)
    {
        if (address is null || !address.StartsWith(LocalUrl, StringComparison.Ordinal)
            || address.Any(char.IsControl) || !Uri.TryCreate(address, UriKind.Absolute, out var uri)
            || uri.Scheme != "http" || uri.Host != "127.0.0.1" || uri.Port != 47831
            || uri.UserInfo.Length != 0) return null;
        // Inspect the original path before System.Uri can remove dot segments
        // or normalize backslashes and escaped characters into another route.
        var end = address.IndexOfAny(['?', '#'], LocalUrl.Length - 1);
        var raw = address[(LocalUrl.Length - 1)..(end < 0 ? address.Length : end)];
        if (IsResultFilePath(raw))
            return raw == uri.AbsolutePath && uri.Query is "" or "?download=1" ? raw : null;
        if (raw.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('/' or '-' or '_' or '.'))
            || raw.Contains("//", StringComparison.Ordinal)
            || raw.Split('/').Any(segment => segment is "." or "..")
            || raw != uri.AbsolutePath) return null;
        return raw;
    }

    static bool IsReadPath(string path)
    {
        if (Assets.Contains(path) || ReadApis.Contains(path)) return true;
        if (IsResultFilePath(path)) return true;
        var parts = path.Split('/');
        if (parts.Length != 5 || parts[1] != "api" || parts[2] != "v1") return false;
        return parts[3] switch {
            "results" => Activity.ValidId(parts[4]),
            "scripts" or "script-runs" => Guid.TryParseExact(parts[4], "D", out _),
            "models" => parts[4].Length is > 0 and <= 64 && char.IsAsciiLetterOrDigit(parts[4][0])
                && parts[4].All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '-'),
            _ => false
        };
    }

    static bool IsResultFilePath(string path)
    {
        var parts = path.Split('/');
        if (parts.Length < 7 || parts[0] != "" || parts[1] != "api" || parts[2] != "v1"
            || parts[3] != "results" || !Activity.ValidId(parts[4]) || parts[5] != "files") return false;
        var relative = string.Join('/', parts.Skip(6));
        // Match ASP.NET's single decoding step. A literal percent remains part
        // of the exact catalog name; output reads never decode that name again.
        if (relative.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('/' or '-' or '_' or '.' or '%'))
            || relative.Contains("%2f", StringComparison.OrdinalIgnoreCase) || relative.Contains("%5c", StringComparison.OrdinalIgnoreCase)) return false;
        for (var index = 0; index < relative.Length; index++) {
            if (relative[index] != '%') continue;
            if (index + 2 >= relative.Length || !char.IsAsciiHexDigit(relative[index + 1]) || !char.IsAsciiHexDigit(relative[index + 2])) return false;
            index += 2;
        }
        var decoded = Uri.UnescapeDataString(relative);
        return ErrandOutputReader.ValidPath(decoded);
    }

    static bool IsActionPath(string path)
    {
        if (path is "/api/v1/scripts" or "/api/v1/sync/retry") return true;
        var parts = path.Split('/');
        if (parts.Length != 6 || parts[1] != "api" || parts[2] != "v1") return false;
        return parts[3] switch {
            "scripts" => Guid.TryParseExact(parts[4], "D", out _) && parts[5] == "runs",
            "script-runs" => Guid.TryParseExact(parts[4], "D", out _) && parts[5] == "cancel",
            "repositories" => (parts[4] == "all" || parts[4].Length == 24
                && parts[4].All(c => c is >= '0' and <= '9' or >= 'a' and <= 'f')) && parts[5] == "fetch",
            "devices" => parts[4] == "stereo" && MediaActions.Contains(parts[5]),
            _ => false
        };
    }

    static string? PhoneRoot(string? address)
    {
        if (address is null || address.Any(c => char.IsControl(c) || char.IsWhiteSpace(c) || c == '\\')
            || !Uri.TryCreate(address, UriKind.Absolute, out var uri) || uri.Scheme != "https"
            || !uri.IsDefaultPort || uri.UserInfo.Length != 0 || uri.AbsolutePath != "/"
            || uri.Query.Length != 0 || uri.Fragment.Length != 0
            || Uri.CheckHostName(uri.Host) != UriHostNameType.Dns || uri.Host.Length <= ".ts.net".Length
            || !uri.Host.EndsWith(".ts.net", StringComparison.OrdinalIgnoreCase)) return null;
        var pathAt = address.IndexOf('/', address.IndexOf("://", StringComparison.Ordinal) + 3);
        return pathAt >= 0 && address[pathAt..] != "/" ? null : uri.GetLeftPart(UriPartial.Authority);
    }
}
