using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32;

namespace WebTools.Desktop;

public sealed record ScriptProcessRequest(string ScriptPath, string WorkingDirectory, int TimeoutSeconds, string? SnapshotSha256 = null);
public sealed record ScriptProcessResult(int? ExitCode, bool TimedOut = false, bool Cancelled = false, string? Error = null);

public interface IScriptProcess
{
    bool Available { get; }
    string? UnavailableReason { get; }
    Task<ScriptProcessResult> Run(ScriptProcessRequest request, Action<bool, string> output, CancellationToken cancellationToken);
}

// A run belongs to this exact Job handle, never to a PID discovered later. The
// process starts suspended and cannot execute until assignment succeeds. Closing
// the Job on a host crash also terminates descendants, without process searches.
public sealed class ScriptProcess : IScriptProcess
{
    private static readonly string Engine = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),
        "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    public bool Available => UnavailableReason == null;
    public string? UnavailableReason {
        get {
            if (!OperatingSystem.IsWindows() || !File.Exists(Engine))
                return "Windows PowerShell is unavailable on this computer.";
            try {
                foreach (var hive in new[] { RegistryHive.LocalMachine, RegistryHive.CurrentUser }) {
                    using var root = RegistryKey.OpenBaseKey(hive, Environment.Is64BitOperatingSystem ? RegistryView.Registry64 : RegistryView.Default);
                    using var policy = root.OpenSubKey(@"SOFTWARE\Policies\Microsoft\Windows\PowerShell");
                    if (policy == null) continue;
                    var enabled = policy.GetValue("EnableScripts");
                    var value = policy.GetValue("ExecutionPolicy") as string;
                    if (enabled is int number && number == 0 || value != null && value is not ("Unrestricted" or "Bypass"))
                        return "A managed Windows PowerShell policy restricts command execution on this computer.";
                    if (enabled != null && value == null)
                        return "The managed Windows PowerShell policy could not be verified.";
                }
                return null;
            } catch (Exception error) when (error is IOException or UnauthorizedAccessException or System.Security.SecurityException) {
                return "Windows PowerShell policy could not be checked on this computer.";
            }
        }
    }

    // Reviewed editor input runs as command input, like pasting into a terminal.
    // The constant bootstrap contains no user source or credentials. The source
    // is read from the immutable, bounded snapshot rather than a command line.
    // Managed execution policy and language-mode restrictions fail closed.
    private const string Bootstrap = """
        $ProgressPreference = 'SilentlyContinue'
        if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') {
            [Console]::Error.WriteLine('The PowerShell language mode restricts command execution on this computer.')
            exit 126
        }
        foreach ($scope in @('MachinePolicy', 'UserPolicy')) {
            $policy = Get-ExecutionPolicy -Scope $scope
            if ($policy -notin @('Undefined', 'Unrestricted', 'Bypass')) {
                [Console]::Error.WriteLine('A managed Windows PowerShell policy restricts command execution on this computer.')
                exit 126
            }
        }
        $utf8 = New-Object System.Text.UTF8Encoding($false)
        [Console]::OutputEncoding = $utf8
        $OutputEncoding = $utf8
        $ErrorActionPreference = 'Stop'
        $global:LASTEXITCODE = 0
        try {
            $snapshot = $env:WEBTOOLS_SCRIPT_SNAPSHOT
            Remove-Item Env:WEBTOOLS_SCRIPT_SNAPSHOT
            if ((Get-Item -LiteralPath $snapshot).Length -gt 262144) { throw 'The script snapshot exceeds the execution limit.' }
            $strictUtf8 = New-Object System.Text.UTF8Encoding($false, $true)
            $source = $strictUtf8.GetString([System.IO.File]::ReadAllBytes($snapshot)).TrimStart([char]0xFEFF)
            $reviewed = [ScriptBlock]::Create($source)
            & $reviewed
            if (-not $?) { exit 1 }
            exit $global:LASTEXITCODE
        } catch {
            [Console]::Error.WriteLine($_.ToString())
            exit 1
        }
        """;

    public Task<ScriptProcessResult> Run(ScriptProcessRequest request, Action<bool, string> output,
        CancellationToken cancellationToken) => Task.Run(() => Execute(request, output, cancellationToken));

    private ScriptProcessResult Execute(ScriptProcessRequest request, Action<bool, string> output,
        CancellationToken cancellationToken)
    {
        if (cancellationToken.IsCancellationRequested) return new(null, Cancelled: true);
        if (!Available) return new(null, Error: UnavailableReason);
        if (request.TimeoutSeconds is < 1 or > 3600)
            return new(null, Error: "The script timeout must be between 1 and 3600 seconds.");
        var handles = new HashSet<nint>();
        nint attributes = 0, inherited = 0, environment = 0, job = 0;
        ProcessInfo process = default;
        var assigned = false;
        var attributesInitialized = false;
        FileStream? scriptLock = null;
        PipeReader? standardOutput = null, standardError = null;
        nint Own(nint handle)
        {
            if (handle == 0 || handle == -1) throw NativeFailure();
            handles.Add(handle);
            return handle;
        }
        void Release(nint handle)
        {
            if (handles.Remove(handle)) Native.CloseHandle(handle);
        }
        try {
            var script = Path.GetFullPath(request.ScriptPath);
            var directory = Path.GetFullPath(request.WorkingDirectory);
            if (!Path.IsPathFullyQualified(request.ScriptPath) || !Path.IsPathFullyQualified(request.WorkingDirectory)
                || !script.EndsWith(".ps1", StringComparison.OrdinalIgnoreCase) || !Directory.Exists(directory))
                return new(null, Error: "The script path or working folder is unavailable.");
            // The service stages the reviewed snapshot. Denying write/delete
            // sharing preserves those exact bytes for the entire process family.
            if ((File.GetAttributes(script) & FileAttributes.ReparsePoint) != 0)
                return new(null, Error: "A script snapshot cannot be a symbolic link.");
            scriptLock = new FileStream(script, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (scriptLock.Length > 262144) return new(null, Error: "The script snapshot exceeds the execution limit.");
            if (request.SnapshotSha256 != null && !Convert.ToHexString(SHA256.HashData(scriptLock))
                .Equals(request.SnapshotSha256, StringComparison.OrdinalIgnoreCase))
                return new(null, Error: "The script snapshot no longer matches the reviewed code.");
            job = Own(Native.CreateJobObjectW(0, null));
            var limits = new ExtendedLimits { Basic = new BasicLimits { LimitFlags = 0x2000 } }; // KILL_ON_JOB_CLOSE, no breakaway.
            Check(Native.SetInformationJobObject(job, 9, ref limits, (uint)Marshal.SizeOf<ExtendedLimits>()));
            var security = new SecurityAttributes { Length = Marshal.SizeOf<SecurityAttributes>(), InheritHandle = 1 };
            var stdin = Own(Native.CreateFileW("NUL", 0x80000000, 3, ref security, 3, 0x80, 0));
            (nint reader, nint writer) Pipe()
            {
                Check(Native.CreatePipe(out var reader, out var writer, ref security, 65536));
                Own(reader); Own(writer);
                Check(Native.SetHandleInformation(reader, 1, 0)); // Parent endpoints never inherit.
                uint mode = 1; // PIPE_NOWAIT. Polling also bounds shutdown drainage.
                Check(Native.SetNamedPipeHandleState(reader, ref mode, 0, 0));
                return (reader, writer);
            }
            var stdout = Pipe();
            var stderr = Pipe();
            standardOutput = new(stdout.reader, false, output);
            standardError = new(stderr.reader, true, output);
            nuint attributeBytes = 0;
            Native.InitializeProcThreadAttributeList(0, 1, 0, ref attributeBytes);
            if (attributeBytes == 0) throw NativeFailure();
            attributes = Marshal.AllocHGlobal(checked((int)attributeBytes));
            Check(Native.InitializeProcThreadAttributeList(attributes, 1, 0, ref attributeBytes));
            attributesInitialized = true;
            inherited = Marshal.AllocHGlobal(3 * IntPtr.Size);
            Marshal.WriteIntPtr(inherited, 0, stdin);
            Marshal.WriteIntPtr(inherited, IntPtr.Size, stdout.writer);
            Marshal.WriteIntPtr(inherited, 2 * IntPtr.Size, stderr.writer);
            Check(Native.UpdateProcThreadAttribute(attributes, 0, 0x20002, inherited, (nuint)(3 * IntPtr.Size), 0, 0));
            var startup = new StartupInfoEx {
                Startup = new StartupInfo { Size = (uint)Marshal.SizeOf<StartupInfoEx>(), Flags = 0x101,
                    StandardInput = stdin, StandardOutput = stdout.writer, StandardError = stderr.writer },
                Attributes = attributes
            };
            environment = UserEnvironment(script);
            var encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(Bootstrap));
            var command = new StringBuilder(string.Join(" ", new[] { Engine, "-NoLogo", "-NoProfile", "-NonInteractive",
                "-OutputFormat", "Text", "-EncodedCommand", encoded }.Select(QuoteArgument)));
            Check(Native.CreateProcessW(Engine, command, 0, 0, true, 0x08080404, environment, directory, ref startup, out process));
            Own(process.Process); Own(process.Thread);
            Check(Native.AssignProcessToJobObject(job, process.Process));
            assigned = true;
            // Cancellation during file/environment/process preparation must not
            // resume an already-cancelled script. The finally block kills the
            // still-suspended owned process without executing user code.
            if (cancellationToken.IsCancellationRequested) return new(null, Cancelled: true);
            if (Native.ResumeThread(process.Thread) == uint.MaxValue) throw NativeFailure();
            Release(process.Thread);
            Release(stdin); Release(stdout.writer); Release(stderr.writer);
            var clock = Stopwatch.StartNew();
            var timedOut = false;
            var cancelled = false;
            while (true) {
                standardOutput.Read();
                standardError.Read();
                var status = Native.WaitForSingleObject(process.Process, 0);
                if (status == uint.MaxValue) throw NativeFailure();
                // Waiting for the root alone would leave background descendants
                // running after the UI claimed success.
                if (status == 0 && ActiveProcesses(job) == 0 && standardOutput.End && standardError.End) break;
                cancelled = cancellationToken.IsCancellationRequested;
                timedOut = clock.Elapsed.TotalSeconds >= request.TimeoutSeconds;
                if (cancelled || timedOut) break;
                Thread.Sleep(10);
            }
            if (cancelled || timedOut) {
                Check(Native.TerminateJobObject(job, 1));
                Drain(job, process.Process, standardOutput, standardError);
            }
            Check(Native.GetExitCodeProcess(process.Process, out var exitCode));
            var finished = Native.WaitForSingleObject(process.Process, 0);
            if (finished == uint.MaxValue) throw NativeFailure();
            // STILL_ACTIVE (259) can also be a real user-specified exit code.
            // The retained process handle's signal, not that number, tells us.
            return new(finished == 0 ? unchecked((int)exitCode) : null, TimedOut: timedOut, Cancelled: cancelled);
        } catch (Exception error) when (error is IOException or UnauthorizedAccessException or Win32Exception or ArgumentException
            or NotSupportedException or InvalidOperationException) {
            return new(null, Cancelled: cancellationToken.IsCancellationRequested,
                Error: error switch {
                    Win32Exception native => "PowerShell process control failed (Windows error " + native.NativeErrorCode
                        + "): " + new Win32Exception(native.NativeErrorCode).Message,
                    UnauthorizedAccessException => "Access to the script snapshot or working folder was denied.",
                    IOException => "The script snapshot or working folder could not be read. Check local storage before starting a new run.",
                    ArgumentException => "The script path or working folder was invalid.",
                    NotSupportedException => "The script path or working folder is not supported.",
                    _ => "PowerShell process control could not complete this run."
                });
        } finally {
            if (process.Process != 0) {
                if (assigned) {
                    Native.TerminateJobObject(job, 1);
                    // Keep the owned Job alive while termination completes. The
                    // final handle close still enforces termination on failures.
                    try { Drain(job, process.Process, standardOutput, standardError); } catch { }
                } else Native.TerminateProcess(process.Process, 1); // Still suspended on assignment failure.
                Native.WaitForSingleObject(process.Process, 1000);
            }
            if (attributes != 0) {
                if (attributesInitialized) Native.DeleteProcThreadAttributeList(attributes);
                Marshal.FreeHGlobal(attributes);
            }
            if (inherited != 0) Marshal.FreeHGlobal(inherited);
            if (environment != 0) Marshal.FreeHGlobal(environment);
            foreach (var handle in handles) Native.CloseHandle(handle);
            scriptLock?.Dispose();
        }
    }

    private static void Drain(nint job, nint process, PipeReader? stdout, PipeReader? stderr)
    {
        var clock = Stopwatch.StartNew();
        while (clock.ElapsedMilliseconds < 2000) {
            stdout?.Read(); stderr?.Read();
            if (ActiveProcesses(job) == 0 && Native.WaitForSingleObject(process, 0) == 0
                && (stdout?.End ?? true) && (stderr?.End ?? true)) return;
            Thread.Sleep(5);
        }
    }

    private static uint ActiveProcesses(nint job)
    {
        Check(Native.QueryInformationJobObject(job, 1, out var accounting, (uint)Marshal.SizeOf<Accounting>(), 0));
        return accounting.ActiveProcesses;
    }

    // Build a normal signed-in Windows user's environment without inheriting
    // transient agent tokens, task-specific paths or injected Git settings.
    private static nint UserEnvironment(string snapshot)
    {
        Check(Native.OpenProcessToken(Native.GetCurrentProcess(), 0xA, out var token)); // TOKEN_QUERY | TOKEN_DUPLICATE.
        nint block = 0;
        try {
            Check(Native.CreateEnvironmentBlock(out block, token, false));
            var values = new SortedDictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (var position = block; ; ) {
                var entry = Marshal.PtrToStringUni(position)!;
                if (entry.Length == 0) break;
                position += (entry.Length + 1) * 2;
                var separator = entry.IndexOf('=', entry.StartsWith('=') ? 1 : 0);
                if (separator <= 0) continue;
                var key = entry[..separator];
                if (!key.StartsWith("GIT_", StringComparison.OrdinalIgnoreCase)) values[key] = entry[(separator + 1)..];
            }
            values["WEBTOOLS_SCRIPT_SNAPSHOT"] = snapshot;
            return Marshal.StringToHGlobalUni(string.Join('\0', values.Select(pair => pair.Key + "=" + pair.Value)) + "\0\0");
        } finally {
            if (block != 0) Native.DestroyEnvironmentBlock(block);
            Native.CloseHandle(token);
        }
    }

    private static string QuoteArgument(string value)
    {
        var quoted = new StringBuilder("\"");
        var slashes = 0;
        foreach (var letter in value) {
            if (letter == '\\') { slashes++; continue; }
            if (letter == '"') { quoted.Append('\\', slashes * 2 + 1).Append('"'); slashes = 0; continue; }
            quoted.Append('\\', slashes).Append(letter); slashes = 0;
        }
        return quoted.Append('\\', slashes * 2).Append('"').ToString();
    }

    private static Win32Exception NativeFailure() => new(Marshal.GetLastWin32Error());
    private static void Check(bool succeeded) { if (!succeeded) throw NativeFailure(); }

    private sealed class PipeReader(nint handle, bool error, Action<bool, string> output)
    {
        private readonly byte[] bytes = new byte[16384];
        private readonly char[] characters = new char[Encoding.UTF8.GetMaxCharCount(16384)];
        private readonly Decoder decoder = Encoding.UTF8.GetDecoder();
        public bool End { get; private set; }
        public void Read()
        {
            if (End) return;
            // Fairness between streams also lets deadlines run under output flood.
            for (var chunk = 0; chunk < 4; chunk++) {
                if (!Native.ReadFile(handle, bytes, (uint)bytes.Length, out var count, 0)) {
                    var code = Marshal.GetLastWin32Error();
                    if (code == 232) return; // ERROR_NO_DATA: nonblocking, writer remains open.
                    if (code != 109) throw new Win32Exception(code); // ERROR_BROKEN_PIPE: every writer closed.
                    count = 0;
                }
                var flush = count == 0;
                var length = decoder.GetChars(bytes, 0, (int)count, characters, 0, flush);
                if (length > 0) output(error, new string(characters, 0, length));
                if (flush) { End = true; return; }
            }
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct SecurityAttributes { public int Length; public nint Descriptor; public int InheritHandle; }
    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessInfo { public nint Process, Thread; public uint ProcessId, ThreadId; }
    [StructLayout(LayoutKind.Sequential)]
    private struct StartupInfo
    {
        public uint Size; public nint Reserved, Desktop, Title;
        public uint X, Y, Width, Height, XChars, YChars, Fill, Flags;
        public ushort ShowWindow, ReservedSize; public nint ReservedBytes, StandardInput, StandardOutput, StandardError;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct StartupInfoEx { public StartupInfo Startup; public nint Attributes; }
    [StructLayout(LayoutKind.Sequential)]
    private struct BasicLimits
    {
        public long ProcessTime, JobTime; public uint LimitFlags; public nuint MinimumWorkingSet, MaximumWorkingSet;
        public uint ActiveProcessLimit; public nuint Affinity; public uint Priority, Scheduling;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct IoCounters { public ulong Reads, Writes, Others, ReadBytes, WriteBytes, OtherBytes; }
    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedLimits
    {
        public BasicLimits Basic; public IoCounters Io;
        public nuint ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct Accounting
    {
        public long User, Kernel, PeriodUser, PeriodKernel;
        public uint PageFaults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
    }

    private static class Native
    {
        [DllImport("kernel32", SetLastError = true)] public static extern bool CloseHandle(nint handle);
        [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern nint CreateJobObjectW(nint attributes, string? name);
        [DllImport("kernel32", SetLastError = true)] public static extern bool SetInformationJobObject(nint job, int kind, ref ExtendedLimits limits, uint bytes);
        [DllImport("kernel32", SetLastError = true)] public static extern bool QueryInformationJobObject(nint job, int kind, out Accounting accounting, uint bytes, nint returned);
        [DllImport("kernel32", SetLastError = true)] public static extern bool TerminateJobObject(nint job, uint code);
        [DllImport("kernel32", SetLastError = true)] public static extern bool AssignProcessToJobObject(nint job, nint process);
        [DllImport("kernel32", SetLastError = true)] public static extern bool CreatePipe(out nint read, out nint write, ref SecurityAttributes attributes, uint size);
        [DllImport("kernel32", SetLastError = true)] public static extern bool SetHandleInformation(nint handle, uint mask, uint flags);
        [DllImport("kernel32", SetLastError = true)] public static extern bool SetNamedPipeHandleState(nint pipe, ref uint mode, nint maximum, nint timeout);
        [DllImport("kernel32", SetLastError = true)] public static extern bool ReadFile(nint file, byte[] buffer, uint bytes, out uint read, nint overlapped);
        [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern nint CreateFileW(string path, uint access, uint sharing, ref SecurityAttributes attributes, uint disposition, uint flags, nint template);
        [DllImport("kernel32", SetLastError = true)] public static extern bool InitializeProcThreadAttributeList(nint attributes, uint count, uint flags, ref nuint bytes);
        [DllImport("kernel32", SetLastError = true)] public static extern bool UpdateProcThreadAttribute(nint attributes, uint flags, nuint kind, nint value, nuint bytes, nint previous, nint returned);
        [DllImport("kernel32")] public static extern void DeleteProcThreadAttributeList(nint attributes);
        [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool CreateProcessW(string application, StringBuilder command, nint processAttributes, nint threadAttributes, bool inherit, uint flags, nint environment, string directory, ref StartupInfoEx startup, out ProcessInfo process);
        [DllImport("kernel32", SetLastError = true)] public static extern uint ResumeThread(nint thread);
        [DllImport("kernel32", SetLastError = true)] public static extern uint WaitForSingleObject(nint handle, uint milliseconds);
        [DllImport("kernel32", SetLastError = true)] public static extern bool GetExitCodeProcess(nint process, out uint code);
        [DllImport("kernel32", SetLastError = true)] public static extern bool TerminateProcess(nint process, uint code);
        [DllImport("kernel32")] public static extern nint GetCurrentProcess();
        [DllImport("advapi32", SetLastError = true)] public static extern bool OpenProcessToken(nint process, uint access, out nint token);
        [DllImport("userenv", SetLastError = true)] public static extern bool CreateEnvironmentBlock(out nint environment, nint token, bool inherit);
        [DllImport("userenv", SetLastError = true)] public static extern bool DestroyEnvironmentBlock(nint environment);
    }
}
