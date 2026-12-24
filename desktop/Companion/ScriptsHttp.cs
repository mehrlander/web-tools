using System.Text.Json;
using System.Text.Json.Serialization;

namespace WebTools.Desktop;

// Script submission has its own bounded JSON contract. Existing device, fetch
// and sync mutations continue to prohibit request bodies.
public static class ScriptsHttp
{
    public const int MaximumBodyBytes = 512 * 1024;
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) {
        MaxDepth = 8, UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
    };

    public static bool IsAction(PathString path, out bool jsonBody)
    {
        jsonBody = path == "/api/v1/scripts" || path == "/api/v1/desktop/scripts/update"
            || path == "/api/v1/desktop/scripts/update/resume";
        if (jsonBody) return true;
        var parts = (path.Value ?? "").Split('/');
        if (parts.Length != 6 || parts[1] != "api" || parts[2] != "v1"
            || !Guid.TryParseExact(parts[4], "D", out _)) return false;
        jsonBody = parts[3] == "scripts" && parts[5] == "runs";
        return jsonBody || parts[3] == "script-runs" && parts[5] == "cancel";
    }

    public static void Map(WebApplication app, ScriptRunner runner)
    {
        app.MapGet("/api/v1/scripts", (HttpContext c) => Read(c, runner.Catalog));
        app.MapGet("/api/v1/scripts/{id}", (HttpContext c, string id) => Read(c, () => runner.ReadScript(id)));
        app.MapPost("/api/v1/scripts", async (HttpContext c) => {
            var body = await Body<SaveScriptRequest>(c);
            return body.Value is { } value ? Reply(runner.Save(value)) : body.Error!;
        });
        app.MapPost("/api/v1/scripts/{id}/runs", async (HttpContext c, string id) => {
            var body = await Body<StartScriptRequest>(c);
            return body.Value is { } value ? Reply(runner.Start(id, value)) : body.Error!;
        });
        app.MapGet("/api/v1/script-runs", (HttpContext c) => Read(c, runner.History));
        app.MapGet("/api/v1/script-runs/{id}", (HttpContext c, string id) => Read(c, () => runner.ReadRun(id)));
        app.MapPost("/api/v1/script-runs/{id}/cancel", (string id) => Reply(runner.Cancel(id)));
        // Program's /desktop boundary requires the local bearer, even when
        // Tailscale supplies the owner identity. An update lease atomically
        // closes admission only after the queue and owned process are idle.
        app.MapPost("/api/v1/desktop/scripts/update", async (HttpContext c) => {
            var body = await Body<ScriptUpdateRequest>(c);
            return body.Value is { } value ? Reply(runner.PauseForUpdate(value)) : body.Error!;
        });
        app.MapPost("/api/v1/desktop/scripts/update/resume", async (HttpContext c) => {
            var body = await Body<ScriptUpdateResumeRequest>(c);
            return body.Value is { } value ? Reply(runner.ResumeForUpdate(value)) : body.Error!;
        });
    }

    static IResult Read(HttpContext context, Func<ScriptReply> read) => context.Request.QueryString.HasValue
        ? Results.BadRequest(new { message = "Script routes do not accept query parameters." }) : Reply(read());

    static IResult Reply(ScriptReply reply) => Results.Json(reply.Value, Json, statusCode: reply.Status);

    static async Task<(T? Value, IResult? Error)> Body<T>(HttpContext context) where T : class
    {
        var request = context.Request;
        var contentType = request.ContentType?.Split(';', StringSplitOptions.TrimEntries);
        if (contentType is null || !contentType[0].Equals("application/json", StringComparison.OrdinalIgnoreCase)
            || contentType.Skip(1).Any(p => !p.Equals("charset=utf-8", StringComparison.OrdinalIgnoreCase)))
            return (null, Results.Json(new { message = "Use UTF-8 application/json." }, statusCode: 415));
        if (request.ContentLength > MaximumBodyBytes) return TooLarge<T>();
        try {
            using var data = new MemoryStream();
            var buffer = new byte[8192];
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted);
            deadline.CancelAfter(TimeSpan.FromSeconds(15));
            while (true) {
                var read = await request.Body.ReadAsync(buffer, deadline.Token);
                if (read == 0) break;
                if (data.Length + read > MaximumBodyBytes) return TooLarge<T>();
                data.Write(buffer, 0, read);
            }
            using var document = JsonDocument.Parse(data.ToArray(), new JsonDocumentOptions { MaxDepth = 8 });
            if (document.RootElement.ValueKind != JsonValueKind.Object) throw new JsonException();
            var properties = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var property in document.RootElement.EnumerateObject())
                if (!properties.Add(property.Name)) throw new JsonException();
            return (document.RootElement.Deserialize<T>(Json) ?? throw new JsonException(), null);
        } catch (JsonException) {
            return (null, Results.BadRequest(new { message = "Invalid script request." }));
        } catch (OperationCanceledException) {
            return (null, Results.Json(new { message = "Script submission timed out. Check history before submitting again." }, statusCode: 408));
        } catch (IOException) {
            return (null, Results.BadRequest(new { message = "Script submission could not be read. Check history before submitting again." }));
        }
    }

    static (T?, IResult) TooLarge<T>() where T : class => (null,
        Results.Json(new { message = "Script request is too large." }, statusCode: 413));
}
