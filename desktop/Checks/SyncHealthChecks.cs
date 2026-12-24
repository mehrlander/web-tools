using System.Text;
using System.Text.Json;
using WebTools.Desktop;

static class SyncHealthChecks
{
    private sealed class Source
    {
        public DateTimeOffset Now = DateTimeOffset.Parse("2026-11-21T12:00:00Z");
        public string Index = "index", Rollup = "rollup", Tree = "tree";
        public string Background = "base";
        public string? SessionJson, RollupJson, CompanionJson;
        public string? TurnSha;
        public HashSet<string> MissingBlobs = [];
        public string? OmittedBlob;
        public bool TruncateBatch, MalformedOptionalBatch;
        public bool Missing, Oversized, FailBackground;
        public int BackgroundSeconds, BackgroundFetches, MainSeconds, MainFetches, BlobReads, RequiredReads, OptionalReads;
        public TaskCompletionSource<bool>? SummaryRelease;
        public TaskCompletionSource<bool> SummaryStarted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public TaskCompletionSource<bool>? BackgroundRelease, ReadRelease;
        public TaskCompletionSource<bool> BackgroundStarted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public TaskCompletionSource<bool> ReadStarted = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public List<(string Command,int Timeout)> Calls = [];
        public readonly string Path = "sessions/topics/2026/11/2026-11-21-cloud-1.json";
        public readonly DateTimeOffset Published = DateTimeOffset.Parse("2026-11-21T11:59:00Z");
        public string TurnPath => $"sessions/activity/{Published:yyyy-MM-dd}/aabbccdd.json";
        public string Turn() => JsonSerializer.Serialize(new {
            schemaVersion=1,id="aabbccdd",provider="Claude",location="Cloud",agent="https://claude.ai/code/session_signal",
            updatedAt=Published,startedAt=Published,state="working",title="Cloud signal",lastTool="Read"
        });
        public string Companion(string id = "cloud-1", DateTimeOffset? at = null) => JsonSerializer.Serialize(new {
            short_id=id,source_ended=at??Published,turns=new[]{new{turn=0,headline="Saved checkpoint",summary="Recorded result"}}
        });
        public Task<byte[]> Run(string[] args, byte[]? input, int timeout)
        {
            Calls.Add((args[0],timeout));
            var optional=args[0]=="--no-lazy-fetch";
            if(optional)args=args[1..];
            if(args[0]=="fetch") {
                if(args[^1].Contains("/background:")) {
                    BackgroundFetches++;Now=Now.AddSeconds(BackgroundSeconds);
                    if(FailBackground)throw new CommandFailureException(CommandFailureKind.TimedOut,null,45000,45);
                    if(BackgroundRelease is not null) {
                        BackgroundStarted.TrySetResult(true);
                        return BackgroundRelease.Task.ContinueWith(_=>Array.Empty<byte>(),TaskScheduler.Default);
                    }
                }
                else { MainFetches++; Now=Now.AddSeconds(MainSeconds); }
                return Task.FromResult(Array.Empty<byte>());
            }
            string Value(string sha) => sha switch {
                "request" => JsonSerializer.Serialize(new {title="Fixture",createdAt=Published,run=new{method="lenovo-daemon"}}),
                "claim" => JsonSerializer.Serialize(new {claimedAt=Published,by="fixture"}),
                "reply" => JsonSerializer.Serialize(new {ok=true,closedAt=Published,data=new{settled=false,reply="Arriving reply"}}),
                "complete" => JsonSerializer.Serialize(new {ok=true,closedAt=Published,data=new{settled=true,reply="Complete reply"}}),
                "companion" => CompanionJson??Companion(),
                "turn" or "turn-new" => Turn(),
                _ when sha==Index => SessionJson??JsonSerializer.Serialize(new {generatedAt=Published,rows=new[]{new{id="cloud-1",agent="https://claude.ai/code/session_fixture",ended=Published,title="Fixture"}}}),
                _ when sha==Rollup => RollupJson??JsonSerializer.Serialize(new {sessions=new Dictionary<string,object>{["cloud-1"]=new{path=Path,source_ended=Published,summary="Saved checkpoint"}}}),
                _ => throw new IOException()
            };
            string output;
            if(args[0]=="rev-parse") {
                if(args[^1]=="refs/remotes/origin/background^{commit}"&&ReadRelease is not null) {
                    ReadStarted.TrySetResult(true);
                    return ReadRelease.Task.ContinueWith(_=>Encoding.UTF8.GetBytes(Background),TaskScheduler.Default);
                }
                output=args[^1] switch {
                "refs/remotes/origin/main:state/sessions.json"=>Index,
                "base:state/session-topics.json"=>Rollup,
                "base:sessions/topics"=>Tree,
                "refs/remotes/origin/background^{commit}"=>Background,
                _=>"base"
                };
            }
            else if(args[0]=="ls-tree") output=args.Contains("sessions/topics")
                ? Missing?"":$"100644 blob companion {(Oversized?2097153:Encoding.UTF8.GetByteCount(Value("companion")))}\t{Path}\n"
                : "100644 blob request\terrands/requests/job.json\n100644 blob request\terrands/requests/accepted.json\n100644 blob claim\terrands/claims/accepted.json\n100644 blob request\terrands/requests/arriving.json\n100644 blob reply\terrands/results/arriving.json\n100644 blob request\terrands/requests/complete.json\n100644 blob complete\terrands/results/complete.json\n"
                    +(TurnSha is null?"":$"100644 blob {TurnSha}\t{TurnPath}\n");
            else if(args is ["cat-file","blob",var sha]){
                BlobReads++;output=Value(sha);
                if(sha==Rollup&&SummaryRelease is not null) {
                    SummaryStarted.TrySetResult(true);
                    return SummaryRelease.Task.ContinueWith(_=>Encoding.UTF8.GetBytes(output),TaskScheduler.Default);
                }
            }
            else if(args is ["cat-file","--batch"]){
                BlobReads++;using var bytes=new MemoryStream();
                var batch=Encoding.ASCII.GetString(input!).Split('\n',StringSplitOptions.RemoveEmptyEntries);
                if(optional)OptionalReads++;else if(batch.Contains("request"))RequiredReads++;
                if(optional&&MalformedOptionalBatch)return Task.FromResult(Encoding.ASCII.GetBytes("incomplete"));
                foreach(var batchSha in batch) {
                    if(!optional&&batchSha==OmittedBlob)continue;
                    if(MissingBlobs.Contains(batchSha)) {
                        bytes.Write(Encoding.ASCII.GetBytes($"{batchSha} missing\n"));continue;
                    }
                    var body=Encoding.UTF8.GetBytes(Value(batchSha));
                    bytes.Write(Encoding.ASCII.GetBytes($"{batchSha} blob {body.Length}\n"));bytes.Write(body);bytes.WriteByte((byte)'\n');
                }
                var response=bytes.ToArray();
                return Task.FromResult(!optional&&TruncateBatch?response[..^1]:response);
            }else throw new IOException();
            return Task.FromResult(Encoding.UTF8.GetBytes(output));
        }
    }

    public static async Task Run(Action<bool,string> check)
    {
        var directory=System.IO.Path.Combine(System.IO.Path.GetTempPath(),"web-tools-sync-health-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        try {
            var source=new Source();
            var bootstrap=new ErrandReader(directory,()=>source.Now,source.Run);await bootstrap.Bootstrap();
            var saved=bootstrap.Cached(default);
            check(saved.Revision is not null&&saved.SyncedAt is null&&!saved.Connected&&saved.Sync?.Errands.SucceededAt is null&&source.BackgroundFetches==0,
                "Background bootstrap publishes saved refs without claiming remote refresh success.");
            var reader=new ErrandReader(directory,()=>source.Now,source.Run);
            var snapshot=await reader.Read(default,force:true);
            check(reader.Health is{Errands.State:"ok",Sessions.State:"ok",Summaries.State:"ok"},"Synthetic Git validates three independent feed completions.");
            var reads=source.BlobReads;source.Now=source.Now.AddSeconds(1);await reader.Synchronize(force:true);
            check(source.BlobReads==reads&&reader.Health.Summaries.SucceededAt==source.Now,"Unchanged immutable index, rollup, companion tree and selection advance health without rereading blobs.");
            check(source.Calls.Where(c=>c.Command=="fetch").All(c=>c.Timeout==45)&&source.Calls.Where(c=>c.Command!="fetch").All(c=>c.Timeout==25),"Only remote fetches receive the longer deadline.");
            var reviewedCalls=source.Calls.Count;
            var unreviewed=reader.Cached(source.Published.AddSeconds(-1));var reviewed=reader.Cached(source.Published.AddSeconds(1));
            check(unreviewed.Errands.Where(j=>j.State is "reply" or "complete").All(j=>j.IsNew)
                &&unreviewed.Errands.Where(j=>j.State is "queued" or "claimed").All(j=>!j.IsNew)&&reviewed.Errands.All(j=>!j.IsNew)&&source.Calls.Count==reviewedCalls,
                "Cached review projection includes arriving and final results without Git or queued/accepted progress changes.");
            async Task CheckBlocked(bool fetch) {
                var before=reader.Cached(default);var success=reader.Health.Errands.SucceededAt;
                var release=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
                if(fetch)source.BackgroundRelease=release;else source.ReadRelease=release;
                var syncing=reader.Synchronize(force:true);
                try {
                    await (fetch?source.BackgroundStarted:source.ReadStarted).Task.WaitAsync(TimeSpan.FromSeconds(5));
                    source.Now=source.Now.AddSeconds(2);var calls=source.Calls.Count;
                    var local=await Task.Run(()=>reader.Cached(default)).WaitAsync(TimeSpan.FromSeconds(1));
                    var phone=PhoneActivity.Create(new(local,new("unknown","",null),[],[],[],"Fixture",default,new([],[]),0,reader.Cloud,[]),source.Now);
                    check(local.Revision==before.Revision&&local.Errands.Count==before.Errands.Count&&local.ObservedAt==before.ObservedAt
                        &&local.SyncedAt==before.SyncedAt&&local.Sync?.Errands.State=="refreshing"&&local.Sync.Errands.SucceededAt==success
                        &&source.Calls.Count==calls&&phone.ObservedAt==source.Now&&phone.Sources.RecordsSyncedAt==before.SyncedAt,
                        fetch?"A blocked fetch cannot hold a fresh local observation or invent new source success.":"A blocked Git read gate cannot hold the immutable local cache or change its source timestamps.");
                }finally{release.TrySetResult(true);await syncing;source.BackgroundRelease=null;source.ReadRelease=null;}
            }
            await CheckBlocked(true);await CheckBlocked(false);
            source.Now=source.Now.AddSeconds(30);source.FailBackground=true;source.BackgroundSeconds=45;await reader.Synchronize();
            var attempts=source.BackgroundFetches;var due=reader.Health.Errands.NextAttemptAt;
            await reader.Synchronize();
            check(source.BackgroundFetches==attempts&&reader.Health.Summaries.NextAttemptAt==due&&reader.Health.Sessions.State=="ok"
                &&reader.Health.Errands.ErrorCode=="timeout", "An overdue summary cannot bypass a background failure cooldown after a slow fetch.");
            source.Now=due!.Value;source.FailBackground=false;source.BackgroundSeconds=0;await reader.Synchronize();
            check(reader.Health.Errands.ErrorCode is null&&reader.Health.Summaries.ErrorCode is null,"Due automatic retries recover feed health.");
            async Task FailedSummary(string expected,string message){source.Tree+="x";await reader.Synchronize(force:true);check(reader.Health.Summaries.ErrorCode==expected&&reader.Cloud.Items.Single().Checkpoint?.Headline=="Saved checkpoint"&&reader.Health.Sessions.State=="ok",message);}
            source.Missing=true;await FailedSummary("read-failed","Missing intended companions preserve usable detail under a separate summary read failure.");
            source.Missing=false;source.Oversized=true;await FailedSummary("read-failed","Oversized intended companions cannot silently clear saved detail or report healthy enrichment.");
            source.Oversized=false;source.CompanionJson=source.Companion("wrong-id");await FailedSummary("invalid-data","A valid JSON companion with the wrong identifier retains the last matched detail.");
            source.CompanionJson=source.Companion(at:source.Published.AddSeconds(-1));await FailedSummary("invalid-data","A mismatched companion source timestamp is an invalid refresh.");
            source.CompanionJson=null;source.Tree+="x";await reader.Synchronize(force:true);
            check(reader.Health.Summaries is{State:"ok",ErrorCode:null},"A matching repaired companion recovers summary health.");
            source.RollupJson="{}";source.Rollup+="bad";await reader.Synchronize(force:true);
            check(reader.Health.Summaries.ErrorCode=="invalid-data"&&reader.Cloud.Items.Single().Checkpoint is not null,"A structurally invalid summary rollup preserves its last usable enrichment.");
            source.RollupJson=null;source.Rollup+="fixed";await reader.Synchronize(force:true);
            var updatedCapture=source.Published.AddSeconds(30);
            source.Index+="updated";source.Rollup+="updated";
            source.SessionJson=JsonSerializer.Serialize(new {generatedAt=updatedCapture,rows=new[]{new{id="cloud-1",agent="https://claude.ai/code/session_fixture",ended=updatedCapture,title="Updated history"}}});
            source.SummaryRelease=new(TaskCreationOptions.RunContinuationsAsynchronously);
            var paused=reader.Synchronize(force:true);
            await source.SummaryStarted.Task.WaitAsync(TimeSpan.FromSeconds(5));
            check(reader.Health.Sessions.State=="ok"&&reader.Cloud.CapturedAt==updatedCapture&&reader.Cloud.Items.Single().Title=="Updated history",
                "Session success publishes its matching capture and rows before slow independent summary work completes.");
            source.SummaryRelease.TrySetResult(true);await paused;source.SummaryRelease=null;
            source.Index+="bad";source.SessionJson="{broken";await reader.Synchronize(force:true);
            check(reader.Health.Sessions.ErrorCode=="invalid-data"&&reader.Cloud.CapturedAt==updatedCapture&&reader.Cloud.Items.Count==1,"A corrupt session index retains published capture time and usable saved sessions.");
            var queue=reader.Cached(default);
            check(queue.Connected&&queue.Notice is null&&queue.SyncNotices!.Count>0,
                "An unrelated history failure stays in structured feed notices without making the healthy dedicated queue incomplete.");
            await CheckFailureEpisodes(directory,check);
            await CheckOptionalActivity(directory,check);
            await CheckRefreshCadence(directory,check);
            var before=await reader.Read(default,synchronize:false);Directory.Delete(directory);
            var missing=await reader.Read(default,synchronize:false);
            check(missing.Errands.Count==before.Errands.Count&&missing.Revision==before.Revision&&missing.SyncedAt==before.SyncedAt&&missing.Sync?.Errands.ErrorCode=="repository-unavailable","A missing checkout retains cached queue identity and successful sync metadata.");
        }finally{if(Directory.Exists(directory))Directory.Delete(directory);}
    }

    private static async Task CheckOptionalActivity(string directory, Action<bool,string> check)
    {
        var source=new Source { TurnSha="turn" };
        source.MissingBlobs.Add("turn");
        var reader=new ErrandReader(directory,()=>source.Now,source.Run);
        await reader.Read(default,force:true);
        var first=reader.Cached(default);
        check(first.Connected&&first.Errands.Count==4&&first.Revision==source.Background
            &&reader.Health.Errands is {State:"ok",ErrorCode:null}
            &&first.RecordNotice?.Contains("cloud activity") == true
            &&!first.SyncNotices!.Contains(first.RecordNotice)
            &&reader.Cloud.Items.All(s=>s.Id!="aabbccdd")
            &&source.OptionalReads==1&&source.Calls.Any(c=>c.Command=="--no-lazy-fetch"),
            "An unavailable optional hook object is omitted on first read with a separate record notice and healthy required queue, without lazy fetching.");
        var requiredReads=source.RequiredReads;var optionalReads=source.OptionalReads;
        source.Now=source.Now.AddSeconds(5);await reader.Synchronize();
        check(source.RequiredReads==requiredReads&&source.OptionalReads==optionalReads,
            "An unchanged queue neither reparses required blobs nor retries unavailable optional objects on every five-second refresh.");
        source.Now=source.Now.AddSeconds(25);source.MissingBlobs.Clear();await reader.Synchronize();
        var signal=reader.Cloud.Items.Single(s=>s.Id=="aabbccdd");
        check(source.RequiredReads==requiredReads&&source.OptionalReads==optionalReads+1
            &&reader.Cached(default).RecordNotice is null&&signal.UpdatedAt==source.Published&&signal.State=="working",
            "A locally repaired optional object is retried after its cooldown at the same immutable revision, without rereading required queue blobs.");
        source.Now=source.Now.AddMinutes(4);source.Background="changed";source.TurnSha="turn-new";
        source.MissingBlobs.Add("turn-new");await reader.Synchronize(force:true);
        signal=reader.Cloud.Items.Single(s=>s.Id=="aabbccdd");
        check(reader.Health.Errands.State=="ok"&&reader.Cached(default).RecordNotice is not null
            &&signal.State=="quiet"&&signal.UpdatedAt==source.Published,
            "A missing replacement retains only the earlier report for that path and its original age, never reviving old work as current execution.");
        source.MalformedOptionalBatch=true;source.Now=source.Now.AddSeconds(30);await reader.Synchronize();
        signal=reader.Cloud.Items.Single(s=>s.Id=="aabbccdd");
        check(reader.Health.Errands.State=="ok"&&reader.Cached(default).RecordNotice is not null
            &&signal.State=="quiet"&&signal.UpdatedAt==source.Published,
            "A malformed optional batch preserves aged reports and a separate notice without failing the required queue.");
        source.MalformedOptionalBatch=false;
        async Task RequiredFailure(string message) {
            var before=reader.Cached(default);var success=reader.Health.Errands.SucceededAt;
            source.Background+="x";source.Now=source.Now.AddSeconds(31);
            await reader.Synchronize(force:true);
            var after=reader.Cached(default);
            check(reader.Health.Errands.ErrorCode=="read-failed"&&!after.Connected
                &&after.Revision==before.Revision&&after.Errands.SequenceEqual(before.Errands)
                &&after.ObservedAt==before.ObservedAt&&after.SyncedAt==before.SyncedAt
                &&reader.Health.Errands.SucceededAt==success,message);
        }
        foreach(var sha in new[]{"request","claim","complete"}) {
            source.MissingBlobs.Add(sha);
            await RequiredFailure($"A missing required {sha} blob keeps the previous complete queue, revision and freshness rather than inventing queued work.");
            source.MissingBlobs.Remove(sha);
        }
        source.OmittedBlob="complete";
        await RequiredFailure("An omitted required result response fails closed and preserves the previous queue identity and freshness.");
        source.OmittedBlob=null;source.TruncateBatch=true;
        await RequiredFailure("A truncated required batch fails closed and preserves the previous queue identity and freshness.");
    }

    private static async Task CheckRefreshCadence(string directory, Action<bool,string> check)
    {
        var source = new Source();
        var reader = new ErrandReader(directory, () => source.Now, source.Run);
        await reader.Read(default, force:true);
        var completed = source.Now;
        var saved = reader.Cached(default);
        var calls = source.Calls.Count;
        foreach (var elapsed in new[] { 2.0, 5.0, 15.0, 29.999 }) {
            source.Now = completed.AddSeconds(elapsed);
            await reader.Synchronize();
            var local = reader.Cached(default);
            var phone = PhoneActivity.Create(new(local,new("unknown","",null),[],[],[],"Fixture",default,new([],[]),0,reader.Cloud,[]),source.Now);
            check(source.Calls.Count == calls && source.BackgroundFetches == 1 && source.MainFetches == 1
                && phone.ObservedAt == source.Now && phone.Sources.RecordsSyncedAt == saved.SyncedAt,
                "Fresh local observations do not repeat remote reads before thirty seconds: " + elapsed + " seconds.");
        }
        source.Now = completed.AddSeconds(30);
        await reader.Synchronize();
        check(source.BackgroundFetches == 2 && source.MainFetches == 2
            && reader.Health.Errands.NextAttemptAt == source.Now.AddSeconds(30)
            && reader.Health.Sessions.NextAttemptAt == source.Now.AddSeconds(30),
            "The successful errands and session feeds refresh when their thirty-second deadlines arrive.");

        source.Now = source.Now.AddSeconds(1);
        check(reader.RequestRetry().Status == 202 && reader.RequestRetry().Status == 409,
            "A deliberate manual refresh queues one early network pass and coalesces repeated taps.");
        await reader.Synchronize();
        var afterManual = source.Calls.Count;
        await reader.Synchronize();
        check(source.BackgroundFetches == 3 && source.MainFetches == 3 && source.Calls.Count == afterManual
            && reader.RequestRetry().Status == 429 && reader.Health.Errands.NextAttemptAt == source.Now.AddSeconds(30),
            "A manual refresh completes once, resumes the normal cadence and retains its existing cooldown.");

        // A slow main read offsets the summary deadline from the queue. After
        // the next background fetch, an overdue summary must not force another
        // fetch before the new successful queue deadline.
        var skewed = new Source { BackgroundSeconds = 5, MainSeconds = 1 };
        var offsetReader = new ErrandReader(directory, () => skewed.Now, skewed.Run);
        await offsetReader.Read(default, force:true);
        skewed.Now = offsetReader.Health.Errands.NextAttemptAt!.Value;
        await offsetReader.Synchronize();
        var backgroundFetches = skewed.BackgroundFetches;
        var nextBackground = offsetReader.Health.Errands.NextAttemptAt;
        await offsetReader.Synchronize();
        check(skewed.BackgroundFetches == backgroundFetches && offsetReader.Health.Summaries.NextAttemptAt == nextBackground,
            "An overdue healthy summary waits for the next background deadline instead of forcing an early fetch.");
        skewed.Now = nextBackground!.Value;
        await offsetReader.Synchronize();
        check(skewed.BackgroundFetches == backgroundFetches + 1 && offsetReader.Health.Summaries.State == "ok"
            && offsetReader.Health.Summaries.SucceededAt == skewed.Now,
            "Deferred summaries refresh from the next successfully fetched background revision.");
    }

    private static async Task CheckFailureEpisodes(string directory, Action<bool,string> check)
    {
        var source = new Source();
        string? failure = null;
        TaskCompletionSource<bool>? release = null;
        var started = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        async Task Fetch(string branch)
        {
            if (branch != "background") return;
            if (release is not null) {
                started.TrySetResult(true);
                await release.Task;
            }
            if (failure is not null) throw new SyncFetchException(failure);
        }
        var reader = new ErrandReader(directory, () => source.Now, source.Run, Fetch);
        await reader.Read(default,force:true);
        var saved = reader.Cached(default);
        source.Now = source.Now.AddSeconds(5);
        failure = "local-busy";
        await reader.Synchronize(force:true);
        var first = source.Now;
        check(reader.Health.Errands.NextAttemptAt == first.AddSeconds(5),
            "A local lock conflict retries on the next collector cycle.");
        check(reader.Health.Errands is { ErrorCode:"local-busy",ConsecutiveFailures:1 }
            && reader.Health.Errands.FirstFailedAt == first
            && reader.Health.Summaries.ErrorCode == "local-busy"
            && reader.Health.Summaries.FirstFailedAt == first
            && reader.Health.Sessions is { State:"ok",FirstFailedAt:null,ConsecutiveFailures:0 },
            "A guarded local hold starts one failure episode and propagates only to its dependent summary feed.");
        var held = reader.Cached(default);
        check(!held.Connected && held.Revision == saved.Revision && held.Errands.Count == saved.Errands.Count
            && held.SyncedAt == saved.SyncedAt
            && held.SyncNotices!.All(note => !note.Contains("GitHub",StringComparison.Ordinal)),
            "A local writer hold preserves saved queue data and freshness without claiming a GitHub outage.");
        source.Now = source.Now.AddSeconds(30);
        check(reader.RequestRetry().Status == 202
            && reader.Health.Errands is { State:"refreshing",ConsecutiveFailures:1 }
            && reader.Health.Errands.FirstFailedAt == first,
            "A manual refresh request retains its existing failed episode while queuing work.");
        failure = "local-maintenance";
        release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        var retry = reader.Synchronize();
        try {
            await started.Task.WaitAsync(TimeSpan.FromSeconds(5));
            check(reader.Health.Errands is { State:"refreshing",ErrorCode:"local-busy",ConsecutiveFailures:1 }
                && reader.Health.Errands.FirstFailedAt == first,
                "Beginning a retry retains the previous failed episode rather than restarting its warning grace.");
        } finally {
            source.Now = source.Now.AddSeconds(2);
            release.TrySetResult(true);
            await retry;
            release = null;
        }
        check(reader.Health.Errands is { ErrorCode:"local-maintenance",ConsecutiveFailures:2 }
            && reader.Health.Errands.FirstFailedAt == first
            && reader.Health.Summaries.ConsecutiveFailures == 2
            && reader.Health.Summaries.FirstFailedAt == first,
            "Repeated failed retries preserve episode start even when the local hold reason changes.");
        failure = null;
        source.Now = source.Now.AddSeconds(30);
        await reader.Synchronize();
        check(reader.Health.Errands is { State:"ok",ErrorCode:null,FirstFailedAt:null,ConsecutiveFailures:0 }
            && reader.Health.Summaries is { State:"ok",ErrorCode:null,FirstFailedAt:null,ConsecutiveFailures:0 },
            "A successful automatic retry clears the failed episode for both the queue and dependent summaries.");
        source.Now = source.Now.AddSeconds(5);
        failure = "fetch-failed";
        await reader.Synchronize(force:true);
        check(reader.Health.Errands is { ErrorCode:"fetch-failed",ConsecutiveFailures:1 }
            && reader.Health.Errands.FirstFailedAt == source.Now
            && reader.Health.Errands.FirstFailedAt != first
            && reader.Cached(default).SyncNotices!.Any(note => note.Contains("GitHub",StringComparison.Ordinal)),
            "A later real download failure starts a new episode and remains distinct from local contention.");
    }
}
