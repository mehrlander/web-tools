using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using WebTools.Desktop;

static class DesktopCompanionChecks
{
    public static void Run(Action<bool, string> check)
    {
        const string local = "http://127.0.0.1:47831/";
        const string phone = "https://lenovo.example.ts.net/";
        const string id = "11111111-2222-4333-8444-555555555555";
        check(DesktopCompanionPolicy.LocalUrl == local
            && DesktopCompanionPolicy.IsNavigation(local + "#view=usage&report=session-storage")
            && DesktopCompanionPolicy.IsNavigation(local + "?reload=1#view=files&path=web-tools%2Fmain"),
            "The Companion tab opens the existing root document and retains encoded phone bookmarks.");
        foreach (var path in new[] { "phone.js", "sw.js", "scripts.js", "vendor/tailwind.js", "vendor/swipe-deck.js",
            "models.js", "model-browser.js", "model-viewer.js", "vendor/three.module.js", "vendor/three.core.js", "vendor/three.LICENSE.txt" }) {
            check(DesktopCompanionPolicy.MayAttachCredentials(local + path, "GET")
                && !DesktopCompanionPolicy.IsNavigation(local + path)
                && !DesktopCompanionPolicy.MayAttachCredentials(local + path, "POST"),
                "Phone resource " + path + " receives read authentication without becoming an in-app document or mutation.");
        }
        foreach (var path in new[] { "now", "errands", "usage-history", "computer", "devices", "repositories",
            "files", "files/content?root=outputs&path=reports%2Fsession%20storage.json", "scripts", "scripts/" + id,
            "script-runs", "script-runs/" + id, "models", "models/house-model-1", "results/daemon-2026-12-11-ping-123456",
            "results/result-1/files/plan.json", "results/result-1/files/nested/report%20one.md",
            "results/result-1/files/nested/%C3%BCberblick.md?download=1",
            "results/result-1/files/report%20%281%29.md", "results/result-1/files/owner%27s%20report%21.md",
            "results/result-1/files/100%25%20complete.md", "results/result-1/files/hash%23tag.md",
            "results/result-1/files/nested/%252e%252e/other.json", "results/result-1/files/nested/%252f/report.md" }) {
            check(DesktopCompanionPolicy.MayAttachCredentials(local + "api/v1/" + path, "GET")
                && DesktopCompanionPolicy.MayAttachCredentials(local + "api/v1/" + path, "HEAD")
                && !DesktopCompanionPolicy.IsNavigation(local + "api/v1/" + path),
                "Phone API " + path + " remains authenticated while private JSON and file responses stay outside top-level navigation.");
        }
        foreach (var suffix in new[] { "../other.json", "/other.json", "nested//other.json", "nested/%2e%2e/other.json",
            "nested%2freport.md", "nested%5creport.md", "nested/.%2e/other.json", "nested/%2e./other.json", "C%3A/private.txt",
            "%00report.txt", ".git/config", "CON.txt", "report.md%20", "report%", "report%2", "report%GG",
            "report.md?download=0", "report.md?download=1&extra=1" }) {
            var address = local + "api/v1/results/result-1/files/" + suffix;
            check(!DesktopCompanionPolicy.MayAttachCredentials(address, "GET")
                && !DesktopCompanionPolicy.MayAttachCredentials(address, "HEAD")
                && DesktopCompanionPolicy.BrowserUrl(address, phone) is null,
                "Owned result navigation rejects an ambiguous, traversing or unsupported file path: " + suffix);
        }
        foreach (var suffix in new[] { "100%25%20complete.md", "hash%23tag.md", "nested/%252e%252e/other.json", "nested/%252f/report.md" }) {
            var address = local + "api/v1/results/result-1/files/" + suffix;
            check(DesktopCompanionPolicy.BrowserUrl(address, phone) == phone + "api/v1/results/result-1/files/" + suffix,
                "An escaped punctuation or literal percent name retains its single decoding boundary in the external browser: " + suffix);
        }
        var resultFile = local + "api/v1/results/result-1/files/nested/report%20one.md?download=1";
        check(DesktopCompanionPolicy.BrowserUrl(resultFile, phone)
                == phone + "api/v1/results/result-1/files/nested/report%20one.md?download=1"
            && !new[] { "POST", "PUT", "DELETE", "OPTIONS" }.Any(method => DesktopCompanionPolicy.MayAttachCredentials(resultFile, method))
            && !DesktopCompanionPolicy.IsNavigation(resultFile),
            "An owned output opens through the configured Tailscale identity without creating a document, local bearer URL or mutation route.");
        foreach (var path in new[] { "scripts", "scripts/" + id + "/runs", "script-runs/" + id + "/cancel",
            "repositories/all/fetch", "repositories/0123456789abcdef01234567/fetch", "sync/retry",
            "devices/stereo/previous", "devices/stereo/play-pause", "devices/stereo/next",
            "devices/stereo/volume-down", "devices/stereo/mute", "devices/stereo/volume-up" }) {
            check(DesktopCompanionPolicy.MayAttachCredentials(local + "api/v1/" + path, "POST")
                && !DesktopCompanionPolicy.MayAttachCredentials(local + "api/v1/" + path, "PUT")
                && !DesktopCompanionPolicy.MayAttachCredentials(local + "api/v1/" + path, "DELETE"),
                "Phone action " + path + " permits its existing POST contract without granting other methods.");
        }
        foreach (var address in new[] {
            "https://127.0.0.1:47831/", "http://127.0.0.1/", "http://127.0.0.1:47832/", "http://localhost:47831/",
            "http://127.1:47831/", "http://2130706433:47831/", "http://0177.0.0.1:47831/", "http://[::1]:47831/",
            "http://127.0.0.1.evil.test:47831/", "http://127.0.0.1:47831.evil.test/", "http://owner@127.0.0.1:47831/",
            "http://127.0.0.1:47831@evil.test/", "//127.0.0.1:47831/", "file:///phone.js", "data:text/html,hello",
            "https://lenovo.example.ts.net/", "https://mehrlander.github.io/web-tools/app/", "about:blank",
            local + "api/v1/../now", local + "./", local + "phone.js/../", local + "api%2fv1/now",
            local + "api/v1/%64esktop", local + "api/v1/%2e%2e/now", local + "api\\v1\\now",
            local + "\\evil.test/", local + "/api/v1/now", local + "phone.js\r\nAuthorization: bad"
        }) {
            check(!DesktopCompanionPolicy.MayAttachCredentials(address)
                && !DesktopCompanionPolicy.MayAttachCredentials(address, "GET")
                && !DesktopCompanionPolicy.MayAttachCredentials(address, "POST")
                && !DesktopCompanionPolicy.IsNavigation(address)
                && DesktopCompanionPolicy.BrowserUrl(address, phone) is null,
                "Companion rejects a foreign, ambiguous or normalized credential target: " + address.Replace("\r", "\\r").Replace("\n", "\\n"));
        }
        foreach (var path in new[] { "api/v1/desktop", "api/v1/desktop/", "api/v1/desktop/scripts/update",
            "api/v1/desktop/scripts/update/resume", "api/v1/workspace", "api/v1/workspace/protocol",
            "api/v1/workspace/probe?identity=%7B%7D", "api/v1/desktop-other", "api/v1/unknown", "unknown.js",
            "vendor/unknown.js", "api/v1/scripts/not-a-guid", "api/v1/scripts/" + id + "/unknown",
            "api/v1/repositories/not-a-key/fetch", "api/v1/devices/stereo/reboot", "api/v1/models/UPPERCASE" }) {
            check(!DesktopCompanionPolicy.MayAttachCredentials(local + path)
                && !DesktopCompanionPolicy.MayAttachCredentials(local + path, "GET")
                && !DesktopCompanionPolicy.MayAttachCredentials(local + path, "POST")
                && DesktopCompanionPolicy.BrowserUrl(local + path, phone) is null,
                "The phone WebView receives no credential for native-only, malformed or unknown resource " + path + ".");
        }
        check(!DesktopCompanionPolicy.MayAttachCredentials(null) && !DesktopCompanionPolicy.IsNavigation(null)
            && !DesktopCompanionPolicy.MayAttachCredentials(local, null)
            && !DesktopCompanionPolicy.MayAttachCredentials(local, "OPTIONS")
            && !DesktopCompanionPolicy.MayAttachCredentials(local + "api/v1/now", "POST"),
            "Missing addresses, unknown methods and writes to read-only resources fail closed.");
        check(DesktopCompanionPolicy.BrowserUrl(local + "#view=usage&report=session-storage", phone)
                == phone + "#view=usage&report=session-storage"
            && DesktopCompanionPolicy.BrowserUrl(local + "?reload=1#view=files&path=web-tools%2Fmain", phone)
                == phone + "?reload=1#view=files&path=web-tools%2Fmain",
            "Open in browser retains the selected phone view and encoded folder bookmark on the configured Tailscale host.");
        check(DesktopCompanionPolicy.BrowserUrl(local + "api/v1/files/content?root=outputs&path=reports%2Fguide.md&download=1", phone)
                == phone + "api/v1/files/content?root=outputs&path=reports%2Fguide.md&download=1",
            "A file-content external link uses the Tailscale endpoint without including a local bearer.");
        foreach (var address in new[] { "", "http://lenovo.example.ts.net/", "https://lenovo.example.ts.net:444/",
            "https://owner@lenovo.example.ts.net/", "https://lenovo.example.ts.net.evil.test/", "https://ts.net/",
            "https://lenovo.example.ts.net/path", "https://lenovo.example.ts.net/path/../", "https://lenovo.example.ts.net/?token=secret",
            "https://lenovo.example.ts.net/#view=now", "https://lenovo.example.ts.net\\", "https://127.0.0.1/" }) {
            check(DesktopCompanionPolicy.BrowserUrl(local + "#view=scripts", address) is null,
                "A missing or unsuitable private browser address cannot redirect Companion content: " + address);
        }
        check(DesktopCompanionPolicy.BrowserUrl(local, null) is null
            && DesktopCompanionPolicy.BrowserUrl(local, "https://lenovo.example.ts.net") == phone,
            "A configured Tailscale root accepts its optional trailing slash while an absent configuration stays unavailable.");
        CheckServedContract(check);
    }

    static void CheckServedContract(Action<bool, string> check, [CallerFilePath] string sourcePath = "")
    {
        var companion = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(sourcePath)!, "..", "Companion"));
        var program = File.ReadAllText(Path.Combine(companion, "Program.cs"));
        var assetsAt = program.IndexOf("var assets =", StringComparison.Ordinal);
        var mapAssetsAt = program.IndexOf("foreach (var (route, asset) in assets)", StringComparison.Ordinal);
        check(assetsAt >= 0 && mapAssetsAt > assetsAt,
            "The production companion declares its explicit assets before mapping the resource routes.");
        var assets = Regex.Matches(program[assetsAt..mapAssetsAt], "\\[\\s*\"(?<route>/[^\"]*)\"\\s*\\]")
            .Select(match => match.Groups["route"].Value).Distinct().ToArray();
        check(assets.Length > 0, "Source parity discovers the production asset inventory rather than comparing a second fixture list.");
        foreach (var asset in assets)
            check(DesktopCompanionPolicy.MayAttachCredentials(DesktopCompanionPolicy.LocalUrl + asset[1..], "GET"),
                "The authenticated desktop broker serves production phone asset " + asset + ".");

        // Check mapping declarations in the main server and route helpers,
        // including ModelsHttp when a runtime branch supplies that extension.
        var declarations = 0;
        foreach (var file in Directory.EnumerateFiles(companion, "*.cs")) {
            var source = File.ReadAllText(file);
            var routes = Regex.Matches(source,
                "\\bapp\\.Map(?<map>Get|Post|Methods)\\(\\s*\"(?<route>/[^\"]*)\"(?<methods>\\s*,\\s*\\[[^\\]]+\\])?");
            foreach (Match mapping in routes) {
                declarations++;
                var route = mapping.Groups["route"].Value;
                var template = Regex.Replace(route, "\\{(?<name>[^}]+)\\}", match => match.Groups["name"].Value switch {
                    "id" when route.StartsWith("/api/v1/scripts/", StringComparison.Ordinal)
                        || route.StartsWith("/api/v1/script-runs/", StringComparison.Ordinal) => "11111111-2222-4333-8444-555555555555",
                    "id" => "fixture-1",
                    "key" => "0123456789abcdef01234567",
                    "action" => "play-pause",
                    "**path" => "nested/report%20one.md",
                    _ => throw new Exception("Add a valid source-parity route parameter for " + route)
                });
                var methods = mapping.Groups["map"].Value switch {
                    "Get" => new[] { "GET" }, "Post" => new[] { "POST" },
                    _ => Regex.Matches(mapping.Groups["methods"].Value, "\"(?<method>[^\"]+)\"")
                        .Select(match => match.Groups["method"].Value).ToArray()
                };
                check(methods.Length > 0, "Production route " + route + " declares methods understood by the source-parity check.");
                var nativeOnly = route == "/api/v1/desktop" || route.StartsWith("/api/v1/desktop/", StringComparison.Ordinal)
                    || route == "/api/v1/workspace" || route.StartsWith("/api/v1/workspace/", StringComparison.Ordinal);
                foreach (var method in methods)
                    check(DesktopCompanionPolicy.MayAttachCredentials(DesktopCompanionPolicy.LocalUrl + template[1..], method) != nativeOnly,
                        "The production " + method + " " + route + " declaration "
                        + (nativeOnly ? "retains its native-only boundary." : "is available to the authenticated phone document."));
            }
        }
        check(declarations > 0, "Source parity discovers production API declarations in the companion route sources.");
    }
}
