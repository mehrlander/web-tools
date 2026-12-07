using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using WebTools.Desktop;

static class ModelReaderChecks
{
    public static async Task Probe(string id)
    {
        var reader = new ModelReader(); var catalog = await reader.List(default); var model = await reader.Read(id, default);
        if (catalog.Status != 200 || !catalog.Value!.Models.Any(m => m.Id == id) || model.Status != 200)
            throw new InvalidOperationException($"Model probe failed: catalog {catalog.Status}, scene {model.Status}.");
        Console.WriteLine(JsonSerializer.Serialize(new { status = "passed", model = model.Value!.Model, metrics = model.Value.Metrics,
            presets = model.Value.Scene.TryGetProperty("presets", out var presets) ? presets.GetArrayLength() : 0 }));
    }

    public static async Task RunIsolated(Action<bool, string> check)
    {
        var start = new ProcessStartInfo("dotnet") { UseShellExecute = false, RedirectStandardOutput = true,
            RedirectStandardError = true, CreateNoWindow = true };
        start.ArgumentList.Add(Assembly.GetExecutingAssembly().Location);
        start.ArgumentList.Add("--models-only");
        using var child = Process.Start(start) ?? throw new InvalidOperationException("Model checks could not start.");
        var output = child.StandardOutput.ReadToEndAsync(); var error = child.StandardError.ReadToEndAsync();
        try { await child.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(60)); }
        catch { child.Kill(entireProcessTree: true); throw; }
        var summary = await output; var detail = await error;
        check(child.ExitCode == 0, "Isolated model package checks failed: " + detail + summary);
        Console.Write(summary);
    }

    public static async Task Run()
    {
        var fixture = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "web-tools-models-" + Guid.NewGuid().ToString("N")));
        Environment.SetEnvironmentVariable("WEBTOOLS_COMPANION_DATA", fixture);
        var count = 0;
        void Check(bool value, string message) { if (!value) throw new InvalidOperationException(message); count++; }
        var reader = new ModelReader();
        var models = Path.Combine(fixture, "outputs", "models");
        var valid = JsonNode.Parse("""
            {"schema_version":1,"units":"feet","vertices":[[0,0,0],[2,0,0],[2,-4,0],[0,-4,0],[1,-2,2]],
             "faces":[{"id":"floor","indices":[0,1,2,3],"color":"#aabbcc","group":"floor"},{"id":"wall","indices":[0,1,4],"color":"#112233"}],
             "parameters":{"width":2,"length":4},"dimensions":[{"label":"Width","value_ft":2,"status":"estimated"}],
             "presets":[{"id":"end","label":"Other end","position":[1,-1,2],"target":[1,-4,1],"fov":48,"furniture":false}],
             "cameras":[{"id":"test","K":[[1,0,0],[0,1,0],[0,0,1]],"R":[[1,0,0],[0,1,0],[0,0,1]],"t":[0,0,1],"image_width":100,"image_height":100,"image_url":"https://foreign.example/photo.jpg"}],
             "html":"<script>not runnable</script>","resources":["https://foreign.example/asset"]}
            """)!;
        async Task Write(string id, JsonNode scene, Action<JsonObject>? modify = null)
        {
            var folder = Path.Combine(models, id); Directory.CreateDirectory(folder);
            var bytes = Encoding.UTF8.GetBytes(scene.ToJsonString());
            var manifest = new JsonObject { ["schemaVersion"] = 1, ["id"] = id, ["name"] = "Fixture model",
                ["updatedAt"] = "2026-12-07T12:00:00Z", ["scene"] = "scene.json",
                ["sceneSha256"] = Convert.ToHexString(SHA256.HashData(bytes)) };
            modify?.Invoke(manifest);
            await File.WriteAllBytesAsync(Path.Combine(folder, "scene.json"), bytes);
            await File.WriteAllTextAsync(Path.Combine(folder, "manifest.json"), manifest.ToJsonString());
        }
        try {
            Check((await reader.List(default)).Value?.Models.Count == 0, "A missing model directory is an empty catalog.");
            await Write("room", valid);
            var catalog = await reader.List(default);
            Check(catalog.Status == 200 && catalog.Value?.Models.Single().Id == "room", "Only validated model manifests enter the catalog.");
            var read = await reader.Read("room", default);
            Check(read.Status == 200 && read.Value?.Metrics is { Vertices: 5, Faces: 2, Triangles: 3 }, "A valid scene is read through verified file handles and counted.");
            var clean = read.Value!.Scene.GetRawText();
            Check(!clean.Contains("https:", StringComparison.Ordinal) && !clean.Contains("script", StringComparison.Ordinal)
                && !clean.Contains("resources", StringComparison.Ordinal), "Scene responses strip photos, URLs, executable content and unknown resources.");
            Check(read.Value.Scene.GetProperty("presets")[0].GetProperty("furniture").GetBoolean() == false,
                "Data-only camera presets retain explicit false display options.");
            await Write("newer", valid, m => m["updatedAt"] = "2026-12-08T12:00:00Z");
            Check((await reader.List(default)).Value?.Models.First().Id == "newer", "The catalog orders model updates before limiting its returned entries.");
            Check(!JsonSerializer.Serialize(catalog.Value).Contains(fixture, StringComparison.Ordinal)
                && !JsonSerializer.Serialize(read.Value).Contains(fixture, StringComparison.Ordinal), "Model responses never reveal the local package path.");
            foreach (var id in new[] { "", "../room", "Room", "a/b", "room\\scene", new string('a', 65), "con" })
                Check((await reader.Read(id, default)).Status == 400, "Malformed and Windows-device model IDs are rejected.");
            Check((await reader.Read("absent", default)).Status == 404, "An absent model remains absent.");
            await Write("bad-manifest", valid, m => m["scene"] = "../scene.json");
            Check((await reader.Read("bad-manifest", default)).Status == 422, "A manifest cannot select another file.");
            Check((await reader.List(default)).Value?.Models.Count == 2, "Invalid manifests do not enter the catalog.");
            foreach (var fov in new[] { 15.0, 100.0 }) {
                var scene = valid.DeepClone(); scene["presets"]![0]!["fov"] = fov; await Write("preset-check", scene);
                Check((await reader.Read("preset-check", default)).Status == 200, "Both renderer-compatible field-of-view boundaries are accepted.");
            }
            foreach (var fov in new[] { 14.999, 100.001 }) {
                var scene = valid.DeepClone(); scene["presets"]![0]!["fov"] = fov; await Write("preset-check", scene);
                Check((await reader.Read("preset-check", default)).Status == 422, "Field-of-view values outside the renderer range are rejected.");
            }
            foreach (var id in new[] { "overview", "plan" }) {
                var scene = valid.DeepClone(); scene["presets"]![0]!["id"] = id; await Write("preset-check", scene);
                Check((await reader.Read("preset-check", default)).Status == 422, "Built-in renderer view names cannot be supplied as presets.");
            }
            var invalid = valid.DeepClone(); invalid["faces"]![0]!["indices"]![1] = 500;
            await Write("bad-index", invalid);
            Check((await reader.Read("bad-index", default)).Status == 422, "Out-of-range indices cannot reach a renderer.");
            invalid = valid.DeepClone(); invalid["faces"]![0]!["color"] = "url(https://foreign.example)";
            await Write("bad-color", invalid);
            Check((await reader.Read("bad-color", default)).Status == 422, "Face colors remain hexadecimal values.");
            await Write("nonfinite", valid);
            var nonfinite = valid.ToJsonString().Replace("\"vertices\":[[0,0,0]", "\"vertices\":[[1e999,0,0]", StringComparison.Ordinal);
            await File.WriteAllTextAsync(Path.Combine(models, "nonfinite", "scene.json"), nonfinite);
            var noHash = JsonNode.Parse(await File.ReadAllTextAsync(Path.Combine(models, "nonfinite", "manifest.json")))!.AsObject(); noHash.Remove("sceneSha256");
            await File.WriteAllTextAsync(Path.Combine(models, "nonfinite", "manifest.json"), noHash.ToJsonString());
            Check((await reader.Read("nonfinite", default)).Status == 422, "Nonfinite coordinates are rejected even when JSON numeric syntax is valid.");
            await Write("mixed", valid, m => m["sceneSha256"] = new string('0', 64));
            Check((await reader.Read("mixed", default)).Status == 409, "A source/manifest replacement race is detected by its hash.");
            await Write("oversized", valid);
            await using (var large = File.OpenWrite(Path.Combine(models, "oversized", "scene.json"))) large.SetLength(ModelReader.MaximumSceneBytes + 1L);
            Check((await reader.Read("oversized", default)).Status == 413, "Oversized scenes are rejected before allocating their content.");
            using (var tooMany = JsonDocument.Parse(JsonSerializer.Serialize(new { schema_version = 1, units = "feet",
                vertices = Enumerable.Repeat(new[] { 0, 0, 0 }, ModelReader.MaximumVertices + 1),
                faces = new[] { new { indices = new[] { 0, 1, 2 }, color = "#112233" } } }))) {
                var rejected = false; try { ModelReader.SanitizeScene(tooMany.RootElement, out _); } catch (InvalidDataException) { rejected = true; }
                Check(rejected, "The vertex budget is enforced independently of file length.");
            }
            using (var tooMany = JsonDocument.Parse(JsonSerializer.Serialize(new { schema_version = 1, units = "feet",
                vertices = new[] { new[] { 0, 0, 0 }, new[] { 1, 0, 0 }, new[] { 0, 1, 0 } },
                faces = Enumerable.Repeat(new { indices = Enumerable.Range(0, 64).Select(i => i % 3), color = "#112233" }, 4033) }))) {
                var rejected = false; try { ModelReader.SanitizeScene(tooMany.RootElement, out _); } catch (InvalidDataException) { rejected = true; }
                Check(rejected, "The triangle budget counts polygon triangulation rather than face count alone.");
            }
            var foreign = Path.Combine(fixture, "foreign"); Directory.CreateDirectory(foreign);
            var link = Path.Combine(models, "linked");
            try {
                try { Directory.CreateSymbolicLink(link, foreign); }
                catch (Exception e) when (e is UnauthorizedAccessException or IOException) {
                    // Directory junctions do not require Windows symlink privilege.
                    var start = new ProcessStartInfo("node") { UseShellExecute = false, CreateNoWindow = true,
                        RedirectStandardError = true, RedirectStandardOutput = true };
                    foreach (var argument in new[] { "--input-type=module", "-e", "import {symlink} from 'node:fs/promises'; await symlink(process.argv[1],process.argv[2],'junction');", foreign, link }) start.ArgumentList.Add(argument);
                    using var create = Process.Start(start) ?? throw new IOException("Junction helper unavailable.");
                    await create.WaitForExitAsync(); if (create.ExitCode != 0) throw new IOException("Junction creation unavailable.");
                }
                Check((await reader.Read("linked", default)).Status == 403, "Model package junctions and symlinks are denied.");
                Check(!(await reader.List(default)).Value!.Models.Any(m => m.Id == "linked"), "A linked package cannot enter the catalog.");
                Directory.Delete(link);
            } catch (Exception e) when (e is UnauthorizedAccessException or IOException) {
                Console.WriteLine("Model junction creation is unavailable in this test environment.");
            }
            using var canceled = new CancellationTokenSource(); canceled.Cancel();
            var stopped = false; try { await reader.Read("room", canceled.Token); } catch (OperationCanceledException) { stopped = true; }
            Check(stopped, "Explicit cancellation stops model reads.");
            Console.WriteLine($"{count} isolated model data and package-boundary checks passed.");
        } finally {
            if (!FileRoots.Contains(Path.GetFullPath(Path.GetTempPath()), fixture)) throw new InvalidOperationException("Model fixture escaped the temporary directory.");
            if (Directory.Exists(fixture)) Directory.Delete(fixture, recursive: true);
        }
    }
}
