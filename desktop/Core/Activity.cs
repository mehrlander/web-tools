using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace WebTools.Desktop;

public record Errand(string Id, string Title, string Note, string State,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, string? Host,
    string? Message, string? Reply, bool HasOutput, bool IsNew, bool HasLocalOutput = false)
{
    public string Provider { get; init; } = "Gemini";
    public string Venue { get; init; } = "";
    public DateTimeOffset? ClaimedAt { get; init; }
    [JsonIgnore] public string ReplySourceKind { get; init; } = "reply";
    public string Location => Venue switch {
        "lenovo" => "Lenovo", "anthropic-cloud" => "Cloud",
        "" when Provider == "Gemini" => "Lenovo", _ => ""
    };
    public bool IsOpen => State is "queued" or "claimed" or "reply";
}

public record ActivitySnapshot(DateTimeOffset ObservedAt, DateTimeOffset? SyncedAt,
    string? Revision, bool Connected, string? Notice, List<Errand> Errands)
{
    public SyncHealth? Sync { get; init; }
    public List<string>? SyncNotices { get; init; }
    public string? RecordNotice { get; init; }
}

public record FeedHealth(string State = "unknown", DateTimeOffset? AttemptedAt = null,
    DateTimeOffset? SucceededAt = null, string? ErrorCode = null,
    DateTimeOffset? NextAttemptAt = null, double? DurationMilliseconds = null,
    DateTimeOffset? FirstFailedAt = null, int ConsecutiveFailures = 0);
public record SyncHealth(FeedHealth Errands, FeedHealth Sessions, FeedHealth Summaries);

public sealed class SyncFetchException : IOException
{
    public string Code { get; }

    public SyncFetchException(string code) : base("Activity refresh unavailable.")
    {
        Code = code is "local-busy" or "local-maintenance" or "local-access-blocked" or "fetch-failed"
            ? code : "local-access-blocked";
    }
}

public record ApplicationSignal(string Name, string State, string Detail, int Processes);
public record WorkerActivity(string Kind, string Headline, DateTimeOffset At, string? ItemId = null);
public record DaemonSignal(string State, string Detail, DateTimeOffset? LastLogAt, WorkerActivity? Activity = null,
    List<WorkerActivity>? Reports = null);
public record Place(string Id, string Name, string Detail);
public record RecentFile(string Id, string Name, DateTimeOffset ModifiedAt, long Bytes);
public record LocalSession(string Id, string Provider, string Title, string State,
    DateTimeOffset UpdatedAt, string Workspace, string Detail = "", string Location = "Lenovo",
    SessionCheckpoint? Checkpoint = null, SessionTurn? Turn = null, LocalWork? Work = null, string? SourceUrl = null,
    List<LocalSession>? Members = null, int MemberCount = 1, string? ActivityId = null);
public record WorkSegment(string Id, string Headline, string Summary, DateTimeOffset At,
    DateTimeOffset GeneratedAt, List<string> Evidence);
public record LocalWork(DateTimeOffset Through, int Agents, List<WorkSegment> Segments, List<string>? Members = null);
public record SessionTurn(string Prompt, string Response, DateTimeOffset StartedAt, DateTimeOffset UpdatedAt, string LastTool);
public record WorkLink(string Label, string Url);
public record CheckpointTurn(int Turn, string Headline, string Summary, int Files, int Pushes, int Agents);
public record TopicSpan(int Start, int End);
public record SessionTopic(string Topic, string? Kind, string? Area, bool Minor, int First, int Last, int Turns,
    List<TopicSpan> Spans, string? Status, string? WaitsOn, string Waiting, string Basis, string Evidence);
public record SessionCheckpoint(string Summary, string Headline, DateTimeOffset At,
    DateTimeOffset? AnalyzedAt, List<CheckpointTurn> Turns, List<WorkLink> Links, List<SessionTopic>? Topics = null, bool TopicsPartial = false);
public record SessionSnapshot(List<LocalSession> Items, List<string> Notices);
public record CloudSnapshot(List<LocalSession> Items, DateTimeOffset? CapturedAt, string? Notice,
    Dictionary<string, string>? SessionUrls = null, Dictionary<string, string>? CapturedRecords = null)
{
    // A bounded published-record catalog helps recover a live thread's parent.
    // The catalog is never serialized into a desktop or phone response.
    [System.Text.Json.Serialization.JsonIgnore]
    public List<LocalSession>? Catalog { get; init; }
}
public record ActivityEvent(string Id, string Provider, string Title, string State,
    DateTimeOffset At, string Detail, string Location, string SessionId);
public record ActivityChange(string Key, string Id, string Provider, string Title, string State,
    DateTimeOffset At, string Detail, string Location, string? Url, string? SessionUrl = null);
public record LenovoSnapshot(ActivitySnapshot Activity, DaemonSignal Daemon,
    List<ApplicationSignal> Applications, List<Place> Places, List<RecentFile> Downloads,
    string MachineName, DateTimeOffset SeenThrough, SessionSnapshot Sessions, double ScanMilliseconds,
    CloudSnapshot Cloud, List<ActivityEvent> Events, List<ActivityChange>? Changes = null,
    List<ProviderUsage>? Usage = null, string? GeminiInstanceId = null);

public static class Activity
{
    public static string Text(JsonElement node, string name, string fallback = "") =>
        node.ValueKind == JsonValueKind.Object && node.TryGetProperty(name, out var value)
            && value.ValueKind == JsonValueKind.String ? value.GetString() ?? fallback : fallback;

    public static JsonElement Child(JsonElement node, string name) =>
        node.ValueKind == JsonValueKind.Object && node.TryGetProperty(name, out var value)
            ? value : default;

    public static bool IsFalse(JsonElement node, string name) => Child(node, name).ValueKind == JsonValueKind.False;

    public static DateTimeOffset Date(JsonElement node, string name, DateTimeOffset fallback = default) =>
        DateTimeOffset.TryParse(Text(node, name), CultureInfo.InvariantCulture,
            DateTimeStyles.AssumeUniversal, out var date) ? date : fallback;

    public static bool ValidId(string id) => id.Length is > 0 and <= 96
        && char.IsAsciiLetterOrDigit(id[0])
        && id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '.')
        && !id.Contains("..", StringComparison.Ordinal);

    public static Errand? Join(string id, JsonElement request, JsonElement claim,
        JsonElement result, bool hasOutput, DateTimeOffset seenThrough)
    {
        if (!ValidId(id) || request.ValueKind != JsonValueKind.Object) return null;
        var run = Child(request, "run");
        var provider = Text(run, "method") switch {
            "lenovo-daemon" => "Gemini", "codex-errand" => "Codex", "claude-errand" => "Claude", _ => null
        };
        if (provider is null) return null;
        var created = Date(request, "createdAt");
        var data = Child(result, "data");
        var closed = Date(result, "closedAt", Date(result, "fulfilledAt", created));
        var updated = Date(data, "updatedAt", closed);
        var hasResult = result.ValueKind == JsonValueKind.Object;
        var hasClaim = claim.ValueKind == JsonValueKind.Object;
        var state = hasResult
            ? IsFalse(result, "ok") ? "failed" : IsFalse(result, "answered") ? "declined"
                : IsFalse(data, "settled") ? "reply" : "complete"
            : hasClaim ? "claimed" : "queued";
        if (state == "declined") updated = Date(result, "closedAt", Date(result, "fulfilledAt", updated));
        if (!hasResult) updated = hasClaim ? Date(claim, "claimedAt", created) : created;
        return new(id, Text(request, "title", id), Text(request, "note"), state,
            created, updated, hasClaim ? Text(claim, "by") : Text(result, "by"),
            Text(result, "message"), Nonblank(Text(data, "reply"), Text(data, "report")), hasOutput,
            hasResult && updated > seenThrough) {
                Provider = provider, Venue = Text(run, "venue"),
                ReplySourceKind = string.IsNullOrWhiteSpace(Text(data, "reply")) && !string.IsNullOrWhiteSpace(Text(data, "report")) ? "report" : "reply",
                ClaimedAt = hasClaim ? Date(claim, "claimedAt", created) : null
            };
    }

    public static string Nonblank(string? preferred, string? fallback) =>
        !string.IsNullOrWhiteSpace(preferred) ? preferred : fallback ?? "";
}

public static class NavigationPolicy
{
    public const string AppUrl = "https://mehrlander.github.io/web-tools/app/";
    public const string LocalUrl = "https://desktop.web-tools.local/index.html";

    public static bool IsUsagePage(string? address) => address is
        "https://chatgpt.com/settings/usage" or "https://claude.ai/settings/usage" or "https://antigravity.google.com/";

    public static bool IsExternalPage(string? address) => IsWebTools(address) || IsUsagePage(address) || address is
        "https://chatgpt.com/" or "https://claude.ai/code" || SessionLinks.Safe(address) is not null;

    public static string? ExternalTarget(string? address) => Uri.TryCreate(address,UriKind.Absolute,out var uri)
        && (uri.Scheme is "https" or "http" || SessionLinks.Safe(address) is not null) ? uri.AbsoluteUri : null;

    public static bool IsWebTools(string? address) => Uri.TryCreate(address, UriKind.Absolute, out var uri)
        && uri.Scheme == "https" && uri.IsDefaultPort && uri.UserInfo.Length == 0
        && uri.Host == "mehrlander.github.io" && uri.AbsolutePath.StartsWith("/web-tools/", StringComparison.Ordinal);

    public static bool IsLocal(string? address) => Uri.TryCreate(address, UriKind.Absolute, out var uri)
        && uri.GetLeftPart(UriPartial.Path) == LocalUrl && uri.Query.Length == 0;

    public static string? FilesUrl(string? phoneUrl) => PhoneRoot(phoneUrl) is { } root ? root + "/#view=files" : null;

    public static string? NowUrl(string? phoneUrl) => PhoneRoot(phoneUrl) is { } root ? root + "/#view=now" : null;

    private static string? PhoneRoot(string? phoneUrl) => Uri.TryCreate(phoneUrl, UriKind.Absolute, out var uri)
        && uri.Scheme == "https" && uri.IsDefaultPort && uri.UserInfo.Length == 0
        && Uri.CheckHostName(uri.Host) == UriHostNameType.Dns && uri.Host.Length > ".ts.net".Length
        && uri.Host.EndsWith(".ts.net", StringComparison.OrdinalIgnoreCase)
        && uri.AbsolutePath == "/" && uri.Query.Length == 0 && uri.Fragment.Length == 0
        ? uri.GetLeftPart(UriPartial.Authority) : null;

    public static string ErrandUrl(string id, bool hasResult = false) => Activity.ValidId(id)
        ? hasResult
            ? AppUrl + "?repo=mehrlander/web-tools-private&ref=background&view=files&file="
                + Uri.EscapeDataString("errands/results/" + id + ".json")
            : AppUrl + "?view=stage&errand=" + Uri.EscapeDataString(id)
        : throw new ArgumentException("Invalid errand id.");
}
