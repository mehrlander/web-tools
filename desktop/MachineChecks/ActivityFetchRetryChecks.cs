using System.Text.Json;
using WebTools.Desktop;

static class ActivityFetchRetryChecks
{
    static JsonElement Result(string text)
    {
        using var document = JsonDocument.Parse(text);
        return document.RootElement.Clone();
    }
    static readonly JsonElement Ready = Result("""{"protocol":1,"state":"ready"}""");
    static readonly JsonElement Busy = Result("""{"protocol":1,"state":"blocked","reason":"updater-busy"}""");

    static async Task<Exception?> Failure(Func<Task> action)
    {
        try { await action(); return null; }
        catch (Exception error) { return error; }
    }

    public static async Task Run(Action<bool, string> check)
    {
        var clock = new RetryClock();
        var attempts = 0;
        var waits = new List<TimeSpan>();
        Task Delay(TimeSpan wait, CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            waits.Add(wait);
            clock.Advance(wait);
            token.ThrowIfCancellationRequested();
            return Task.CompletedTask;
        }
        Task Fetch(Func<CancellationToken, Task<JsonElement>> transport, CancellationToken stop = default) =>
            WorkspaceWriter.FetchActivityWithRetry(transport, stop, TimeSpan.FromSeconds(8), TimeSpan.FromSeconds(60), clock, Delay);

        await Fetch(_ => { attempts++; return Task.FromResult(Ready); });
        check(attempts == 1 && waits.Count == 0 && clock.ActiveTimers == 0,
            "An immediately admitted activity fetch runs once and leaves no retry timer.");

        clock = new RetryClock(); attempts = 0; waits.Clear();
        await Fetch(_ => { attempts++; return Task.FromResult(attempts < 3 ? Busy : Ready); });
        check(attempts == 3 && waits.Count == 2 && clock.ActiveTimers == 0,
            "Transient store contention retries guarded attempts and stops after the first ready result.");
        check(waits.All(wait => wait >= TimeSpan.FromMilliseconds(250) && wait <= TimeSpan.FromSeconds(1)),
            "Store acquisition retries use bounded quarter-second to one-second jitter.");

        clock = new RetryClock(); attempts = 0; waits.Clear();
        var attemptTimes = new List<TimeSpan>();
        var persistent = await Failure(() => Fetch(_ => {
            attempts++; attemptTimes.Add(clock.Elapsed); return Task.FromResult(Busy);
        }));
        check(persistent is SyncFetchException { Code: "local-busy" } && attempts > 1,
            "Persistent store contention remains a local-busy outcome after bounded retries.");
        check(clock.Elapsed == TimeSpan.FromSeconds(8) && attemptTimes.All(at => at < TimeSpan.FromSeconds(8)),
            "A persistent busy result stops acquisition at eight seconds without starting a late attempt.");
        check(waits.All(wait => wait > TimeSpan.Zero && wait <= TimeSpan.FromSeconds(1))
            && waits.Take(waits.Count - 1).All(wait => wait >= TimeSpan.FromMilliseconds(250)),
            "The final acquisition delay clips to its remaining deadline without extending the retry window.");

        foreach (var (reason, code) in new[] {
            ("workspace-maintenance", "local-maintenance"), ("identity-changed", "local-access-blocked"),
            ("workspace-layout-unavailable", "local-access-blocked"), ("invalid-source", "local-access-blocked"),
            ("fetch-failed", "fetch-failed"), ("private detail must stay private", "local-access-blocked")
        }) {
            clock = new RetryClock(); attempts = 0; waits.Clear();
            var response = Result(JsonSerializer.Serialize(new { protocol = 1, state = "blocked", reason }));
            var failure = await Failure(() => Fetch(_ => { attempts++; return Task.FromResult(response); }));
            check(failure is SyncFetchException blocked && blocked.Code == code && attempts == 1 && waits.Count == 0
                && !failure.Message.Contains("private detail", StringComparison.Ordinal),
                "The activity guard does not retry or expose " + reason + ".");
        }

        foreach (var text in new[] { "[]", "null", "\"unavailable\"", "{}",
            """{"protocol":2,"state":"blocked","reason":"updater-busy"}""",
            """{"protocol":"1","state":"blocked","reason":"updater-busy"}""",
            """{"protocol":1,"state":4,"reason":"updater-busy"}""",
            """{"protocol":1,"state":"observed","reason":"updater-busy"}""",
            """{"protocol":1,"state":"unrecognized","reason":"updater-busy"}""",
            """{"state":"blocked","reason":"updater-busy"}""" }) {
            clock = new RetryClock(); attempts = 0; waits.Clear();
            var response = Result(text);
            var failure = await Failure(() => Fetch(_ => { attempts++; return Task.FromResult(response); }));
            check(failure is IOException and not SyncFetchException && attempts == 1 && waits.Count == 0,
                "Malformed activity guard metadata fails without a contention retry: " + text);
        }
        clock = new RetryClock(); attempts = 0; waits.Clear();
        var malformedReason = await Failure(() => Fetch(_ => {
            attempts++;
            return Task.FromResult(Result("""{"protocol":1,"state":"blocked","reason":{"private":"detail"}}"""));
        }));
        check(malformedReason is SyncFetchException { Code: "local-access-blocked" } && attempts == 1 && waits.Count == 0,
            "A malformed blocked reason remains a fixed access failure rather than a busy retry.");

        foreach (var transportError in new Exception[] { new IOException("fixture transport failure"),
            new JsonException("fixture malformed output"), new SyncFetchException("local-busy") }) {
            clock = new RetryClock(); attempts = 0; waits.Clear();
            var failure = await Failure(() => Fetch(_ => { attempts++; return Task.FromException<JsonElement>(transportError); }));
            check(ReferenceEquals(failure, transportError) && attempts == 1 && waits.Count == 0,
                "A transport exception never becomes an explicit blocked-result retry: " + transportError.GetType().Name);
        }

        using (var cancelled = new CancellationTokenSource()) {
            clock = new RetryClock(); attempts = 0; waits.Clear();
            cancelled.Cancel();
            var failure = await Failure(() => Fetch(_ => { attempts++; return Task.FromResult(Ready); }, cancelled.Token));
            check(failure is OperationCanceledException && attempts == 0 && clock.ActiveTimers == 0,
                "Caller cancellation before a refresh prevents every guard process attempt.");
        }
        using (var cancelled = new CancellationTokenSource()) {
            clock = new RetryClock(); attempts = 0;
            var failure = await Failure(() => WorkspaceWriter.FetchActivityWithRetry(
                _ => { attempts++; return Task.FromResult(Busy); }, cancelled.Token,
                TimeSpan.FromSeconds(8), TimeSpan.FromSeconds(60), clock,
                (_, token) => { cancelled.Cancel(); return Task.Delay(Timeout.InfiniteTimeSpan, token); }));
            check(failure is OperationCanceledException && attempts == 1 && clock.ActiveTimers == 0,
                "Caller cancellation during the acquisition delay stops retries immediately.");
        }
        using (var cancelled = new CancellationTokenSource()) {
            clock = new RetryClock(); attempts = 0; waits.Clear();
            var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var pending = Failure(() => Fetch(async token => {
                attempts++; entered.SetResult();
                await Task.Delay(Timeout.InfiniteTimeSpan, token);
                return Ready;
            }, cancelled.Token));
            await entered.Task;
            cancelled.Cancel();
            check(await pending is OperationCanceledException && attempts == 1 && clock.ActiveTimers == 0,
                "Caller cancellation reaches an in-flight guard attempt through the shared budget token.");
        }

        clock = new RetryClock(); attempts = 0; waits.Clear();
        var tokens = new List<CancellationToken>();
        var deadline = await Failure(() => Fetch(token => {
            attempts++; tokens.Add(token);
            // The first blocked attempt and retry delay consume part of the
            // budget. A later fetch cannot receive a fresh sixty seconds.
            clock.Advance(TimeSpan.FromSeconds(attempts == 1 ? 5 : 55));
            return Task.FromResult(attempts == 1 ? Busy : Ready);
        }));
        check(deadline is OperationCanceledException && attempts == 2 && tokens.All(token => token.IsCancellationRequested),
            "The single sixty-second budget includes the first busy attempt, retry delay and later fetch.");
        check(tokens[0] == tokens[1] && clock.ActiveTimers == 0,
            "All attempts share the same cancellation deadline instead of multiplying per-attempt limits.");

        clock = new RetryClock(); attempts = 0; waits.Clear();
        await Fetch(_ => { attempts++; clock.Advance(TimeSpan.FromSeconds(45)); return Task.FromResult(Ready); });
        check(attempts == 1 && waits.Count == 0 && clock.ActiveTimers == 0,
            "An admitted fetch may finish within the full request budget after the short acquisition window.");
    }

    // Deterministic elapsed time and deadline callbacks, without sleeping or
    // starting real helper processes during guard-result transport checks.
    sealed class RetryClock : TimeProvider
    {
        readonly List<RetryTimer> timers = [];
        long timestamp;
        public TimeSpan Elapsed => TimeSpan.FromTicks(timestamp);
        public int ActiveTimers => timers.Count(timer => timer.Active);
        public override long TimestampFrequency => TimeSpan.TicksPerSecond;
        public override long GetTimestamp() => timestamp;
        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
        {
            var timer = new RetryTimer(this, callback, state);
            timers.Add(timer);
            timer.Change(dueTime, period);
            return timer;
        }
        public void Advance(TimeSpan elapsed)
        {
            var target = checked(timestamp + elapsed.Ticks);
            while (true) {
                var next = timers.Where(timer => timer.Active && timer.Due <= target).MinBy(timer => timer.Due);
                if (next is null) { timestamp = target; return; }
                timestamp = next.Due;
                next.Fire();
            }
        }
        sealed class RetryTimer(RetryClock clock, TimerCallback callback, object? state) : ITimer
        {
            bool disposed;
            TimeSpan repeat;
            public bool Active { get; private set; }
            public long Due { get; private set; }
            public bool Change(TimeSpan dueTime, TimeSpan period)
            {
                if (disposed) return false;
                repeat = period;
                Active = dueTime != Timeout.InfiniteTimeSpan;
                Due = Active ? checked(clock.timestamp + dueTime.Ticks) : long.MaxValue;
                return true;
            }
            public void Fire()
            {
                Active = repeat > TimeSpan.Zero;
                if (Active) Due = checked(Due + repeat.Ticks);
                callback(state);
            }
            public void Dispose() { disposed = true; Active = false; }
            public ValueTask DisposeAsync() { Dispose(); return ValueTask.CompletedTask; }
        }
    }
}
