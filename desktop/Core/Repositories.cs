namespace WebTools.Desktop;

public record RepositoryComparison(string? Branch, string State, int? Ahead, int? Behind);
public record RepositoryLocalEntry(string Key, string Path, string Kind, string GitState,
    long? Bytes, int? Files, DateTimeOffset? ModifiedAt, bool Partial, string? Role);
public record RepositoryFileInventory(string Key, string Name, DateTimeOffset ObservedAt, string State,
    List<RepositoryLocalEntry> Entries, bool Partial, string? Notice);
public record RepositoryLocalFiles(int SchemaVersion, string MachineName, DateTimeOffset ObservedAt,
    List<RepositoryFileInventory> Checkouts);
public record RepositoryBranchStatus(string State, string? Url, int? Number, string? Title,
    DateTimeOffset? CheckedAt, string? PullRequestState = null);
public record RepositoryCheckout(string Key, string Name, string Branch, string? Upstream,
    int? Changed, int? Untracked, int? Conflicts, RepositoryComparison Tracked, RepositoryComparison Main,
    RepositoryFileInventory? LocalFiles = null, RepositoryBranchStatus? BranchStatus = null,
    string? Path = null, string? DisplayName = null);
public record RepositoryMainSync(string State, string? Reason, string? Folder,
    DateTimeOffset CheckedAt, DateTimeOffset? UpdatedAt);
public record RepositoryGroup(string Key, string Name, string? Url, DateTimeOffset? CheckedAt,
    DateTimeOffset? AttemptedAt, string? Notice, List<RepositoryCheckout> Checkouts, RepositoryMainSync? MainSync = null);
public record RepositorySyncJob(string Key, string Mode, DateTimeOffset QueuedAt,
    DateTimeOffset? StartedAt = null, DateTimeOffset? FinishedAt = null, string? Outcome = null);
public record RepositorySyncProgress(RepositorySyncJob? Active, List<RepositorySyncJob> Queued,
    List<RepositorySyncJob> AwaitingObservation, RepositorySyncJob? LastCompleted,
    bool Scanning = false, DateTimeOffset? ScanStartedAt = null);
public record RepositorySnapshot(int SchemaVersion, string MachineName, DateTimeOffset ObservedAt,
    List<RepositoryGroup> Repositories, List<string> Refreshing, string? Notice = null, RepositorySyncProgress? Sync = null);
public record FolderEntry(string Name, string Kind, string? GitState, long? Bytes,
    DateTimeOffset ModifiedAt, string? Role);
public record FolderSnapshot(int SchemaVersion, string RootName, string Path, DateTimeOffset ObservedAt,
    string State, List<FolderEntry> Entries, bool Partial, string? Notice);
