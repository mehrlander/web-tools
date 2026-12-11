using System.Diagnostics;
using System.Text;
using WebTools.Desktop;

if (!OperatingSystem.IsWindows()) { Console.WriteLine("Native PowerShell checks require Windows."); return; }
if (args is ["--crash-fixture", var fixtureDirectory]) {
    var fixturePath = Path.Combine(fixtureDirectory, "crash-fixture.ps1");
    await File.WriteAllTextAsync(fixturePath,
        "[Console]::Out.WriteLine('ROOT:' + $PID + ':' + [Diagnostics.Process]::GetCurrentProcess().StartTime.ToUniversalTime().ToFileTimeUtc())\n" +
        "$child = Start-Process -FilePath $PSHOME\\powershell.exe -ArgumentList '-NoLogo -NoProfile -NonInteractive -Command \"Start-Sleep -Seconds 60\"' -PassThru -WindowStyle Hidden\n" +
        "[Console]::Out.WriteLine('CHILD:' + $child.Id + ':' + $child.StartTime.ToUniversalTime().ToFileTimeUtc())\nStart-Sleep -Seconds 60",
        new UTF8Encoding(true));
    var fixtureResult = await new ScriptProcess().Run(new(fixturePath, fixtureDirectory, 60),
        (error, text) => (error ? Console.Error : Console.Out).Write(text), CancellationToken.None);
    if (fixtureResult.Error != null) Console.Error.WriteLine(fixtureResult.Error);
    Environment.ExitCode = fixtureResult.ExitCode ?? 1;
    return;
}
var runner = new ScriptProcess();
if (!runner.Available) throw new Exception(runner.UnavailableReason);
var root = Path.Combine(AppContext.BaseDirectory, "fixtures-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
var checks = 0;
void Require(bool pass, string label, string? detail = null) { if (!pass) throw new Exception(label + ": " + detail); checks++; Console.WriteLine("PASS " + label); }
async Task<(ScriptProcessResult Result, string Output, string Error)> Run(string text, int timeout = 20,
    CancellationToken stop = default, Action<bool, string>? observe = null)
{
    var path = Path.Combine(root, Guid.NewGuid().ToString("N") + ".ps1");
    await File.WriteAllTextAsync(path, text, new UTF8Encoding(true));
    var stdout = new StringBuilder(); var stderr = new StringBuilder();
    var result = await runner.Run(new(path, root, timeout), (error, content) => {
        (error ? stderr : stdout).Append(content); observe?.Invoke(error, content);
    }, stop);
    return (result, stdout.ToString(), stderr.ToString());
}
bool Exited(int pid)
{
    try { using var process = Process.GetProcessById(pid); return process.HasExited; }
    catch (ArgumentException) { return true; }
}
try {
    var unicode = await Run("param([string]$Greeting = '你好 café')\nWrite-Output $Greeting\n[Console]::Error.WriteLine('diagnostic')");
    Require(unicode.Result is { ExitCode: 0, Error: null } && unicode.Output.Contains("你好 café")
        && unicode.Error.Contains("diagnostic") && !unicode.Error.Contains("CLIXML"),
        "Unicode stdout, independent stderr and leading param block", unicode.Result + "; stdout=" + unicode.Output + "; stderr=" + unicode.Error);
    var failure = await Run("Write-Error 'deliberate harmless failure'");
    Require(failure.Result.ExitCode == 1 && failure.Error.Contains("deliberate harmless failure"), "PowerShell error exits nonzero");
    var explicitExit = await Run("exit 7");
    Require(explicitExit.Result.ExitCode == 7, "Explicit script exit code", explicitExit.Result + "; " + explicitExit.Error);
    var exitStillActive = await Run("exit 259");
    Require(exitStillActive.Result.ExitCode == 259, "A real exit code 259 is distinguished from a still-running process");
    var flooded = await Run("for ($i=0; $i -lt 3000; $i++) { [Console]::Out.WriteLine(('o' * 120)); [Console]::Error.WriteLine(('e' * 120)) }");
    Require(flooded.Result is { ExitCode: 0, Error: null } && flooded.Output.Length > 300000
        && flooded.Error.Length > 300000, "Both pipes drain beyond service display limits");
    var multiByte = await Run("[Console]::Out.Write(('你好 café' * 10000))");
    Require(multiByte.Result.ExitCode == 0 && multiByte.Output == string.Concat(Enumerable.Repeat("你好 café", 10000)),
        "UTF8 decoder preserves multibyte characters across pipe chunks");
    var changedPath = Path.Combine(root, "changed.ps1");
    await File.WriteAllTextAsync(changedPath, "Write-Output 'unreviewed'", new UTF8Encoding(true));
    var unreviewedRan = false;
    var changed = await runner.Run(new(changedPath, root, 5, new string('0', 64)), (_, _) => unreviewedRan = true, CancellationToken.None);
    Require(changed.Error?.Contains("reviewed code") == true && !unreviewedRan, "Snapshot hash mismatch never launches code");
    var environmentName = "WEBTOOLS_CHECK_AGENT_SECRET_" + Guid.NewGuid().ToString("N");
    var gitName = "GIT_CONFIG_VALUE_" + Guid.NewGuid().ToString("N");
    Environment.SetEnvironmentVariable(environmentName, "transient-sentinel");
    Environment.SetEnvironmentVariable(gitName, "transient-sentinel");
    try {
        var environment = await Run("if ([Environment]::GetEnvironmentVariable('" + environmentName + "') -or [Environment]::GetEnvironmentVariable('" + gitName + "')) { throw 'Inherited agent-only environment' }; Write-Output $env:USERPROFILE");
        Require(environment.Result is { ExitCode: 0, Error: null } && environment.Output.Contains(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)),
            "Normal user environment without transient agent or Git variables");
    } finally { Environment.SetEnvironmentVariable(environmentName, null); Environment.SetEnvironmentVariable(gitName, null); }
    var timed = await Run("Start-Sleep -Seconds 60", timeout: 1);
    Require(timed.Result is { TimedOut: true, Cancelled: false }, "Timeout stops the owned run");

    // Only the child PIDs returned by these exact test runs are inspected. The
    // checks never enumerate or terminate unrelated processes.
    using var cancel = new CancellationTokenSource();
    var childObserved = new TaskCompletionSource<int>(TaskCreationOptions.RunContinuationsAsynchronously);
    var observed = new StringBuilder();
    var grandchildMarker = Path.Combine(root, "grandchild.pid");
    var childSource = "$grandchild = Start-Process -FilePath $PSHOME\\powershell.exe -ArgumentList '-NoLogo -NoProfile -NonInteractive -Command \"Start-Sleep -Seconds 60\"' -PassThru -WindowStyle Hidden\n" +
        "[IO.File]::WriteAllText('" + grandchildMarker.Replace("'", "''") + "', [string]$grandchild.Id)\nStart-Sleep -Seconds 60";
    var childEncoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(childSource));
    var descendantScript = "[Console]::Out.WriteLine('ROOT:' + $PID)\n" +
        "$child = Start-Process -FilePath $PSHOME\\powershell.exe -ArgumentList '-NoLogo -NoProfile -NonInteractive -EncodedCommand " + childEncoded + "' -PassThru -WindowStyle Hidden\n" +
        "[Console]::Out.WriteLine('CHILD:' + $child.Id)\nStart-Sleep -Seconds 60";
    var pending = Run(descendantScript, stop: cancel.Token, observe: (error, content) => {
        if (error) return;
        observed.Append(content);
        var match = System.Text.RegularExpressions.Regex.Match(observed.ToString(), @"CHILD:(\d+)[\r\n]");
        if (match.Success) childObserved.TrySetResult(int.Parse(match.Groups[1].Value));
    });
    int child;
    try { child = await childObserved.Task.WaitAsync(TimeSpan.FromSeconds(15)); }
    catch { cancel.Cancel(); await pending; throw; }
    var childStartup = Stopwatch.StartNew();
    while (!File.Exists(grandchildMarker) && childStartup.Elapsed < TimeSpan.FromSeconds(12)) await Task.Delay(25);
    if (!File.Exists(grandchildMarker)) { cancel.Cancel(); await pending; throw new Exception("Owned grandchild did not start"); }
    var grandchild = int.Parse(await File.ReadAllTextAsync(grandchildMarker));
    Require(!Exited(child), "Owned child exists before cancellation");
    Require(!Exited(grandchild), "Owned grandchild exists before cancellation");
    cancel.Cancel();
    var cancelled = await pending;
    var parent = System.Text.RegularExpressions.Regex.Match(cancelled.Output, @"ROOT:(\d+)");
    Require(cancelled.Result is { Cancelled: true, TimedOut: false } && Exited(child) && Exited(grandchild)
        && parent.Success && Exited(int.Parse(parent.Groups[1].Value)), "Cancellation stops root, child and grandchild");

    // A short-lived root may leave a child behind. Success must wait for the
    // whole Job rather than the root's exit code.
    var descendantOnly = await Run("$child = Start-Process -FilePath $PSHOME\\powershell.exe -ArgumentList '-NoLogo -NoProfile -NonInteractive -Command \"Start-Sleep -Seconds 60\"' -PassThru -WindowStyle Hidden\nWrite-Output ('CHILD:' + $child.Id)", timeout: 10);
    var remaining = System.Text.RegularExpressions.Regex.Match(descendantOnly.Output, @"CHILD:(\d+)");
    Require(descendantOnly.Result.TimedOut && remaining.Success && Exited(int.Parse(remaining.Groups[1].Value)),
        "Exited root does not report success while owned descendants remain", descendantOnly.Result + "; " + descendantOnly.Output + "; " + descendantOnly.Error);
    var startHost = new ProcessStartInfo(Path.Combine(AppContext.BaseDirectory, "ScriptProcessChecks.exe")) {
        UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true
    };
    startHost.ArgumentList.Add("--crash-fixture"); startHost.ArgumentList.Add(root);
    using (var fixtureHost = Process.Start(startHost) ?? throw new Exception("The isolated fixture host did not start")) {
        var diagnostics = fixtureHost.StandardError.ReadToEndAsync();
        using var fixtureDeadline = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        Process? fixtureRoot = null, fixtureChild = null;
        try {
            while (fixtureRoot == null || fixtureChild == null) {
                var line = await fixtureHost.StandardOutput.ReadLineAsync(fixtureDeadline.Token);
                if (line == null) throw new Exception("Fixture exited before ownership markers: " + await diagnostics);
                var marker = System.Text.RegularExpressions.Regex.Match(line, @"^(ROOT|CHILD):(\d+):(\d+)$");
                if (!marker.Success) continue;
                var owned = Process.GetProcessById(int.Parse(marker.Groups[2].Value));
                if (owned.StartTime.ToUniversalTime().ToFileTimeUtc() != long.Parse(marker.Groups[3].Value)) {
                    owned.Dispose(); throw new Exception("An isolated fixture process identity changed");
                }
                if (marker.Groups[1].Value == "ROOT") fixtureRoot = owned; else fixtureChild = owned;
            }
            Require(!fixtureRoot.HasExited && !fixtureChild.HasExited, "Crash fixture pins root and child handles with matching creation times");
            // Deliberately kill only the exact host this check started. A tree
            // kill would conceal a broken KILL_ON_JOB_CLOSE guarantee.
            fixtureHost.Kill(entireProcessTree: false);
            await fixtureHost.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(10));
            await Task.WhenAll(fixtureRoot.WaitForExitAsync(), fixtureChild.WaitForExitAsync()).WaitAsync(TimeSpan.FromSeconds(10));
            Require(fixtureRoot.HasExited && fixtureChild.HasExited, "Abrupt host death closes the owned Job and terminates its process family");
        } finally {
            if (!fixtureHost.HasExited) { fixtureHost.Kill(entireProcessTree: false); await fixtureHost.WaitForExitAsync(); }
            fixtureRoot?.Dispose(); fixtureChild?.Dispose();
            await diagnostics;
        }
    }
    Require(!Directory.EnumerateFiles(root, "runner-*.ps1").Any(), "Command bootstrap leaves no executable wrapper files");
    Console.WriteLine($"Script process checks passed: {checks}.");
} finally {
    // The only fixture files are direct children of this exact new temp folder.
    foreach (var file in Directory.EnumerateFiles(root)) File.Delete(file);
    for (var attempt = 0; ; attempt++) {
        try { Directory.Delete(root); break; }
        catch (IOException) when (attempt < 40) { await Task.Delay(50); }
    }
}
