using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace WebTools.Desktop;

public sealed record ModelSummary(string Id, string Name, string? Description, DateTimeOffset UpdatedAt);
public sealed record ModelCatalog(int SchemaVersion, DateTimeOffset ObservedAt, IReadOnlyList<ModelSummary> Models);
public sealed record ModelMetrics(long Bytes, int Vertices, int Faces, int Triangles);
public sealed record ModelDocument(int SchemaVersion, ModelSummary Model, JsonElement Scene, ModelMetrics Metrics);

/// <summary>Reads data-only model packages through the same verified handles as local files.</summary>
public sealed class ModelReader
{
    public const int MaximumSceneBytes = 8 * 1024 * 1024;
    public const int MaximumVertices = 100_000;
    public const int MaximumFaces = 100_000;
    public const int MaximumTriangles = 250_000;
    private const int MaximumManifestBytes = 16 * 1024;
    private static readonly Regex Identifier = new("^[a-z0-9][a-z0-9-]{0,63}$", RegexOptions.CultureInvariant);
    private static readonly Regex Color = new("^#[a-fA-F0-9]{6}$", RegexOptions.CultureInvariant);
    private static readonly Regex MetadataKey = new("^[A-Za-z][A-Za-z0-9_]{0,63}$", RegexOptions.CultureInvariant);
    private readonly FileContentReader files = new();
    private sealed record Manifest(ModelSummary Summary, string? Hash);

    public static bool ValidId(string? id) => id is not null && Identifier.IsMatch(id) && FileRoots.ValidPath(id, allowEmpty: false);

    public async Task<(int Status, ModelCatalog? Value)> List(CancellationToken stop)
    {
        stop.ThrowIfCancellationRequested();
        if (!FileRoots.TryGet("outputs", out var root)) return (400, null);
        var status = FileRoots.Resolve(root, "models", file: false, out var folder);
        if (status == 404) return (200, new(1, DateTimeOffset.UtcNow, []));
        if (status != 200) return (status, null);
        try {
            var summaries = new List<ModelSummary>();
            // Staging/backup directories start with a dot and are never model IDs.
            foreach (var directory in Directory.EnumerateDirectories(folder).Take(512)) {
                stop.ThrowIfCancellationRequested();
                var id = Path.GetFileName(directory);
                if (!ValidId(id)) continue;
                var read = await ReadJson($"models/{id}/manifest.json", MaximumManifestBytes, stop);
                using var document = read.Document;
                if (read.Status != 200 || document is null) continue;
                try { summaries.Add(ParseManifest(document.RootElement, id).Summary); }
                catch (InvalidDataException) { continue; }
            }
            return (200, new(1, DateTimeOffset.UtcNow,
                summaries.OrderByDescending(m => m.UpdatedAt).ThenBy(m => m.Id, StringComparer.Ordinal).Take(128).ToArray()));
        } catch (UnauthorizedAccessException) { return (403, null); }
        catch (DirectoryNotFoundException) { return (404, null); }
        catch (IOException) { return (503, null); }
    }

    public async Task<(int Status, ModelDocument? Value)> Read(string id, CancellationToken stop)
    {
        stop.ThrowIfCancellationRequested();
        if (!ValidId(id)) return (400, null);
        var readManifest = await ReadJson($"models/{id}/manifest.json", MaximumManifestBytes, stop);
        using var manifestDocument = readManifest.Document;
        if (readManifest.Status != 200 || manifestDocument is null) return (readManifest.Status, null);
        Manifest manifest;
        try { manifest = ParseManifest(manifestDocument.RootElement, id); }
        catch (InvalidDataException) { return (422, null); }
        var readScene = await ReadJson($"models/{id}/scene.json", MaximumSceneBytes, stop);
        using var sceneDocument = readScene.Document;
        if (readScene.Status != 200 || sceneDocument is null) return (readScene.Status, null);
        if (manifest.Hash is not null && !string.Equals(manifest.Hash,
            Convert.ToHexString(SHA256.HashData(readScene.Bytes!)), StringComparison.OrdinalIgnoreCase))
            return (409, null); // A package was replaced between the two verified reads.
        try {
            var scene = SanitizeScene(sceneDocument.RootElement, out var counts);
            return (200, new(1, manifest.Summary, scene,
                new(readScene.Bytes!.LongLength, counts.Vertices, counts.Faces, counts.Triangles)));
        } catch (InvalidDataException) { return (422, null); }
    }

    private async Task<(int Status, JsonDocument? Document, byte[]? Bytes)> ReadJson(string path, int limit, CancellationToken stop)
    {
        var opened = await files.Open("outputs", path, download: true, stop);
        if (opened.Value is null) return (opened.Status, null, null);
        await using var stream = opened.Value.Stream;
        try {
            if (stream.Length > limit) return (413, null, null);
            var bytes = new byte[checked((int)stream.Length)];
            await stream.ReadExactlyAsync(bytes, stop);
            var document = JsonDocument.Parse(bytes, new JsonDocumentOptions { MaxDepth = 24 });
            return (200, document, bytes);
        } catch (JsonException) { return (422, null, null); }
        catch (IOException) { return (503, null, null); }
    }

    private static Manifest ParseManifest(JsonElement value, string id)
    {
        Object(value, 12);
        Require(Integer(value, "schemaVersion") == 1 && Text(value, "id", 64) == id);
        Require(Text(value, "scene", 32) == "scene.json");
        var name = Text(value, "name", 120);
        var description = OptionalText(value, "description", 512);
        var stamp = Text(value, "updatedAt", 64);
        Require(Regex.IsMatch(stamp, "^\\d{4}-\\d{2}-\\d{2}T", RegexOptions.CultureInvariant)
            && DateTimeOffset.TryParse(stamp, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out _));
        var updated = DateTimeOffset.Parse(stamp, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind);
        var hash = OptionalText(value, "sceneSha256", 64);
        Require(hash is null || Regex.IsMatch(hash, "^[a-fA-F0-9]{64}$", RegexOptions.CultureInvariant));
        return new(new(id, name, description, updated.ToUniversalTime()), hash);
    }

    public static JsonElement SanitizeScene(JsonElement value, out (int Vertices, int Faces, int Triangles) counts)
    {
        Object(value, 48);
        Require(Integer(value, "schema_version") == 1 && Text(value, "units", 12) == "feet");
        var inputVertices = Array(value, "vertices", MaximumVertices, 3);
        var vertices = inputVertices.EnumerateArray().Select(v => Vector(v, 3)).ToArray();
        var inputFaces = Array(value, "faces", MaximumFaces, 1);
        var faces = new List<Dictionary<string, object?>>();
        var faceIds = new HashSet<string>(StringComparer.Ordinal);
        var triangles = 0;
        foreach (var face in inputFaces.EnumerateArray()) {
            Object(face, 12);
            var indices = Indices(Array(face, "indices", 64, 3), vertices.Length);
            Require(indices.Distinct().Count() >= 3);
            triangles = checked(triangles + indices.Length - 2);
            Require(triangles <= MaximumTriangles);
            var color = Text(face, "color", 7);
            Require(Color.IsMatch(color));
            var id = OptionalText(face, "id", 96) ?? "face-" + faces.Count.ToString(CultureInfo.InvariantCulture);
            Require(faceIds.Add(id));
            var clean = new Dictionary<string, object?> { ["indices"] = indices, ["color"] = color, ["id"] = id };
            CopyText(face, clean, "group", 64); CopyText(face, clean, "label", 256); CopyText(face, clean, "confidence", 64);
            faces.Add(clean);
        }
        var output = new Dictionary<string, object?> {
            ["schema_version"] = 1, ["units"] = "feet", ["vertices"] = vertices, ["faces"] = faces
        };
        foreach (var key in new[] { "revision", "status", "coordinate_system" }) CopyText(value, output, key, 512);
        if (value.TryGetProperty("parameters", out var parameters)) {
            Object(parameters, 64);
            var clean = new Dictionary<string, double>();
            foreach (var property in parameters.EnumerateObject()) {
                Require(MetadataKey.IsMatch(property.Name)); clean[property.Name] = Number(property.Value);
            }
            output["parameters"] = clean;
        }
        if (value.TryGetProperty("edges", out _)) {
            var edges = new List<Dictionary<string, object?>>();
            foreach (var edge in Array(value, "edges", 250_000).EnumerateArray()) {
                Object(edge, 8); var clean = new Dictionary<string, object?> {
                    ["indices"] = Indices(Array(edge, "indices", 2, 2), vertices.Length)
                };
                CopyText(edge, clean, "group", 64); CopyText(edge, clean, "label", 256); edges.Add(clean);
            }
            output["edges"] = edges;
        }
        if (value.TryGetProperty("dimensions", out _)) {
            var dimensions = new List<Dictionary<string, object?>>();
            foreach (var dimension in Array(value, "dimensions", 64).EnumerateArray()) {
                Object(dimension, 12); var clean = new Dictionary<string, object?> { ["label"] = Text(dimension, "label", 120) };
                if (dimension.TryGetProperty("value_ft", out var number)) clean["value_ft"] = Number(number);
                foreach (var (key, limit) in new[] { ("value_text", 80), ("status", 64), ("basis", 512) }) CopyText(dimension, clean, key, limit);
                Require(clean.ContainsKey("value_ft") || clean.ContainsKey("value_text")); dimensions.Add(clean);
            }
            output["dimensions"] = dimensions;
        }
        if (value.TryGetProperty("limitations", out _))
            output["limitations"] = Array(value, "limitations", 32).EnumerateArray().Select(v => String(v, 1024)).ToArray();
        if (value.TryGetProperty("presets", out _)) {
            var presets = new List<Dictionary<string, object?>>(); var ids = new HashSet<string>(StringComparer.Ordinal);
            foreach (var preset in Array(value, "presets", 16).EnumerateArray()) {
                Object(preset, 12); var id = Text(preset, "id", 64); Require(ValidId(id) && id is not ("overview" or "plan") && ids.Add(id));
                var position = Vector(Property(preset, "position"), 3); var target = Vector(Property(preset, "target"), 3);
                Require(position.Zip(target).Any(pair => Math.Abs(pair.First - pair.Second) > 1e-6));
                var clean = new Dictionary<string, object?> { ["id"] = id, ["label"] = Text(preset, "label", 120),
                    ["position"] = position, ["target"] = target };
                if (preset.TryGetProperty("fov", out var fov)) { var angle = Number(fov); Require(angle is >= 15 and <= 100); clean["fov"] = angle; }
                foreach (var key in new[] { "cutaway", "furniture", "ceiling", "adjacent" }) {
                    if (!preset.TryGetProperty(key, out var flag)) continue;
                    Require(flag.ValueKind is JsonValueKind.True or JsonValueKind.False); clean[key] = flag.GetBoolean();
                }
                presets.Add(clean);
            }
            output["presets"] = presets;
        }
        if (value.TryGetProperty("cameras", out _)) {
            var cameras = new List<Dictionary<string, object?>>();
            foreach (var camera in Array(value, "cameras", 16).EnumerateArray()) {
                Object(camera, 32); var clean = new Dictionary<string, object?> {
                    ["id"] = Text(camera, "id", 64), ["K"] = Matrix(Property(camera, "K")),
                    ["R"] = Matrix(Property(camera, "R")), ["t"] = Vector(Property(camera, "t"), 3)
                };
                CopyText(camera, clean, "label", 120);
                foreach (var key in new[] { "image_width", "image_height" }) {
                    var dimension = Integer(camera, key); Require(dimension is >= 1 and <= 16384); clean[key] = dimension;
                }
                cameras.Add(clean);
            }
            output["cameras"] = cameras;
        }
        counts = (vertices.Length, faces.Count, triangles);
        return JsonSerializer.SerializeToElement(output);
    }

    private static void Require(bool condition) { if (!condition) throw new InvalidDataException("Invalid model data."); }
    private static void Object(JsonElement value, int maximum)
    {
        Require(value.ValueKind == JsonValueKind.Object);
        var names = new HashSet<string>(StringComparer.Ordinal);
        foreach (var property in value.EnumerateObject()) Require(names.Count < maximum && names.Add(property.Name));
    }
    private static JsonElement Property(JsonElement value, string key)
    { Require(value.TryGetProperty(key, out var found)); return found; }
    private static JsonElement Array(JsonElement value, string key, int maximum, int minimum = 0)
    { var found = Property(value, key); Require(found.ValueKind == JsonValueKind.Array && found.GetArrayLength() >= minimum && found.GetArrayLength() <= maximum); return found; }
    private static double Number(JsonElement value)
    { Require(value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out _)); var number = value.GetDouble(); Require(double.IsFinite(number) && Math.Abs(number) <= 1_000_000); return number; }
    private static int Integer(JsonElement value, string key)
    { var found = Property(value, key); Require(found.ValueKind == JsonValueKind.Number && found.TryGetInt32(out _)); return found.GetInt32(); }
    private static string String(JsonElement value, int maximum)
    { Require(value.ValueKind == JsonValueKind.String); var text = value.GetString()!; Require(!string.IsNullOrWhiteSpace(text) && text.Length <= maximum && !text.Any(char.IsControl)); return text; }
    private static string Text(JsonElement value, string key, int maximum) => String(Property(value, key), maximum);
    private static string? OptionalText(JsonElement value, string key, int maximum) => value.TryGetProperty(key, out var found) && found.ValueKind != JsonValueKind.Null ? String(found, maximum) : null;
    private static void CopyText(JsonElement value, Dictionary<string, object?> output, string key, int maximum)
    { var text = OptionalText(value, key, maximum); if (text is not null) output[key] = text; }
    private static double[] Vector(JsonElement value, int count)
    { Require(value.ValueKind == JsonValueKind.Array && value.GetArrayLength() == count); return value.EnumerateArray().Select(Number).ToArray(); }
    private static double[][] Matrix(JsonElement value)
    { Require(value.ValueKind == JsonValueKind.Array && value.GetArrayLength() == 3); return value.EnumerateArray().Select(v => Vector(v, 3)).ToArray(); }
    private static int[] Indices(JsonElement value, int vertices)
    {
        var indices = new List<int>();
        foreach (var item in value.EnumerateArray()) {
            Require(item.ValueKind == JsonValueKind.Number && item.TryGetInt32(out _)); var index = item.GetInt32(); Require(index >= 0 && index < vertices); indices.Add(index);
        }
        return indices.ToArray();
    }
}
