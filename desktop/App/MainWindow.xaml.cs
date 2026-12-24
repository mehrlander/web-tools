using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace WebTools.Desktop;

public partial class MainWindow : Window
{
    private enum DesktopTab { Web, Now, Companion }
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly UserSettings settings = UserSettings.Load();
    private readonly DispatcherTimer timer = new() { Interval = TimeSpan.FromSeconds(2) };
    private readonly DispatcherTimer loadingTimer = new() { Interval = TimeSpan.FromMilliseconds(100) };
    private readonly HttpClient companion = CompanionAccess.Client();
    private readonly ModelReader models = new();
    private LenovoSnapshot? snapshot;
    private bool refreshing, lenovoReady, closing, webNavigating, companionNavigating, companionConfigured, companionReady;
    private DesktopTab selectedTab;
    private Task<CoreWebView2Environment>? browserEnvironment;
    private Task? webInitialization, lenovoInitialization, companionInitialization;
    private DateTimeOffset refreshStarted, navigationStarted, companionNavigationStarted, restartAttempt;
    private int companionStartupRetries = 2;
    private double syncMilliseconds;
    private string? webError, lenovoError, companionError;
    private readonly string? diagnosticsPath;
    private readonly string? startupModel;
    private JsonElement? localModelDiagnostics;

    public MainWindow()
    {
        var args = Environment.GetCommandLineArgs();
        var rootAt = Array.IndexOf(args, "--root");
        if (rootAt >= 0 && rootAt + 1 < args.Length) {
            settings.RepositoriesRoot = Path.GetFullPath(args[rootAt + 1]); settings.Save();
        }
        var diagnosticAt = Array.IndexOf(args, "--diagnostics");
        if (diagnosticAt >= 0 && diagnosticAt + 1 < args.Length) diagnosticsPath = Path.GetFullPath(args[diagnosticAt + 1]);
        var modelAt = Array.IndexOf(args, "--model");
        if (modelAt >= 0 && modelAt + 1 < args.Length && ModelReader.ValidId(args[modelAt + 1])) startupModel = args[modelAt + 1];
        InitializeComponent();
        var availableWidth = Math.Max(320, SystemParameters.WorkArea.Width);
        var availableHeight = Math.Max(240, SystemParameters.WorkArea.Height);
        MinWidth = Math.Min(860, availableWidth);
        MinHeight = Math.Min(620, availableHeight);
        Width = Math.Clamp(settings.Width, MinWidth, availableWidth);
        Height = Math.Clamp(settings.Height, MinHeight, availableHeight);
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        if (settings.Maximized) WindowState = WindowState.Maximized;
        PreviewKeyDown += HandleKeys;
        timer.Tick += async (_, _) => await Refresh();
        loadingTimer.Tick += (_, _) => {
            var now = DateTimeOffset.UtcNow;
            var loading = refreshing && snapshot is null && selectedTab != DesktopTab.Companion && now - refreshStarted > TimeSpan.FromMilliseconds(700)
                || webNavigating && selectedTab == DesktopTab.Web && now - navigationStarted > TimeSpan.FromMilliseconds(700)
                || companionNavigating && selectedTab == DesktopTab.Companion && now - companionNavigationStarted > TimeSpan.FromMilliseconds(700);
            LoadingProgress.Visibility = loading ? Visibility.Visible : Visibility.Collapsed;
        };
    }

    private async void WindowLoaded(object sender, RoutedEventArgs e)
    {
        try { CompanionAccess.Start(); } catch { /* Each view can retry the local service. */ }
        browserEnvironment = CoreWebView2Environment.CreateAsync(userDataFolder: Path.Combine(UserSettings.DataDirectory, "browser"));
        _ = Refresh();
        timer.Start();
        loadingTimer.Start();
        var cliArgs = Environment.GetCommandLineArgs();
        if (cliArgs.Contains("--bridge") || cliArgs.Contains("--companion")) SelectTab(DesktopTab.Companion);
        else if (startupModel is not null || cliArgs.Contains("--lenovo") || cliArgs.Contains("--laptop")) SelectLenovo(true);
        await Task.WhenAll(EnsureLenovoAsync(), EnsureWebAsync());
    }

    private async Task EnsureLenovoAsync()
    {
        if (closing || browserEnvironment is null || lenovoReady) return;
        if (lenovoInitialization is not null) { await lenovoInitialization; return; }
        if (browserEnvironment.IsFaulted) browserEnvironment = CoreWebView2Environment.CreateAsync(userDataFolder: Path.Combine(UserSettings.DataDirectory, "browser"));
        lenovoInitialization = InitializeLenovoAsync();
        try { await lenovoInitialization; } finally { lenovoInitialization = null; }
    }

    private async Task InitializeLenovoAsync()
    {
        try {
            lenovoError = null;
            var environment = await browserEnvironment!;
            if (closing) return;
            await LenovoView.EnsureCoreWebView2Async(environment);
            if (closing) return;
            var local = LenovoView.CoreWebView2;
            local.SetVirtualHostNameToFolderMapping("desktop.web-tools.local", Path.Combine(AppContext.BaseDirectory, "ui"), CoreWebView2HostResourceAccessKind.DenyCors);
            local.NavigationStarting += (_, a) => {
                if (NavigationPolicy.IsLocal(a.Uri)) return;
                a.Cancel = true;
                if (NavigationPolicy.IsExternalPage(a.Uri)) OpenExternal(a.Uri);
            };
            local.NewWindowRequested += (_, a) => {
                a.Handled = true;
                if (NavigationPolicy.IsExternalPage(a.Uri)) OpenExternal(a.Uri);
            };
            local.WebMessageReceived += LenovoMessage;
            local.NavigationCompleted += async (_, a) => {
                lenovoReady = a.IsSuccess;
                if (lenovoReady) await SendSnapshot();
                else lenovoError = "The desktop Now view could not open. Try again or choose Bridge.";
                UpdateSelectedView();
            };
            LenovoView.Source = new Uri(NavigationPolicy.LocalUrl + (startupModel is null ? "" : "#view=models&model=" + startupModel));
        } catch {
            lenovoError = "The desktop browser could not initialize. Check that Microsoft Edge WebView2 Runtime is installed.";
            UpdateSelectedView();
            WriteDiagnostics();
        }
    }

    private async Task EnsureWebAsync()
    {
        if (closing || browserEnvironment is null || WebView.CoreWebView2 is not null) return;
        if (webInitialization is not null) { await webInitialization; return; }
        if (browserEnvironment.IsFaulted) browserEnvironment = CoreWebView2Environment.CreateAsync(userDataFolder: Path.Combine(UserSettings.DataDirectory, "browser"));
        webInitialization = InitializeWebAsync();
        try { await webInitialization; } finally { webInitialization = null; }
    }

    private async Task InitializeWebAsync()
    {
        try {
            webError = null;
            var environment = await browserEnvironment!;
            if (closing) return;
            await WebView.EnsureCoreWebView2Async(environment);
            if (closing) return;
            var web = WebView.CoreWebView2;
            web.Settings.IsWebMessageEnabled = false;
            // Seed the existing Web Tools login from GitHub CLI. No token enters
            // the Lenovo view, settings, diagnostics, command arguments or logs.
            try {
                var token = await Commands.Text("gh", ["auth", "token", "--hostname", "github.com"], timeoutSeconds: 8);
                if (token.Length > 0) await web.AddScriptToExecuteOnDocumentCreatedAsync(
                    "if(window===window.top && location.origin==='https://mehrlander.github.io' && location.pathname.startsWith('/web-tools/')) {"
                    + "if(!localStorage.getItem('ghToken')) localStorage.setItem('ghToken'," + JsonSerializer.Serialize(token) + "); }");
            } catch { /* The existing Web Tools token screen remains available. */ }
            web.NavigationStarting += (_, a) => {
                if (NavigationPolicy.IsWebTools(a.Uri)) {
                    webNavigating = true; navigationStarted = DateTimeOffset.UtcNow;
                    webError = null; UpdateSelectedView();
                }
                else { a.Cancel = true; OpenExternal(a.Uri); }
            };
            web.NewWindowRequested += (_, a) => {
                a.Handled = true;
                if (NavigationPolicy.IsWebTools(a.Uri)) web.Navigate(a.Uri);
                else OpenExternal(a.Uri);
            };
            web.NavigationCompleted += (_, a) => {
                webNavigating = false;
                webError = a.IsSuccess ? null : "The hosted Web Tools page could not be reached (" + a.WebErrorStatus + "). Lenovo activity remains available.";
                UpdateSelectedView();
                WriteDiagnostics();
            };
            web.SourceChanged += (_, _) => {
                if (NavigationPolicy.IsWebTools(web.Source)) settings.WebUrl = web.Source;
            };
            WebView.Source = new Uri(NavigationPolicy.IsWebTools(settings.WebUrl) ? settings.WebUrl : NavigationPolicy.AppUrl);
        } catch {
            webError = "The desktop browser could not initialize. Check that Microsoft Edge WebView2 Runtime is installed. Now and Bridge can be selected separately.";
            UpdateSelectedView();
            WriteDiagnostics();
        }
    }

    private async Task EnsureCompanionAsync()
    {
        if (closing || companionConfigured) return;
        if (companionInitialization is not null) { await companionInitialization; return; }
        companionInitialization = InitializeCompanionAsync();
        try { await companionInitialization; } finally { companionInitialization = null; }
    }

    private async Task InitializeCompanionAsync()
    {
        companionNavigating = true;
        companionNavigationStarted = DateTimeOffset.UtcNow;
        companionError = null;
        UpdateSelectedView();
        try {
            // Keep the phone's storage separate from the hosted app and its
            // GitHub login. Reuse an initialized view when preparation is retried.
            if (CompanionView.CoreWebView2 is null) {
                var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: Path.Combine(UserSettings.DataDirectory, "browser-companion"));
                if (closing) return;
                await CompanionView.EnsureCoreWebView2Async(environment);
            }
            if (closing) return;
            var phone = CompanionView.CoreWebView2 ?? throw new InvalidOperationException("Companion browser is not initialized.");
            phone.Settings.IsWebMessageEnabled = false;
            // A persisted phone service worker can handle the first navigation
            // before the native request broker is associated with that worker.
            // Use direct network requests in this view, preserving saved browser
            // data and the phone's own offline behavior at its Tailscale origin.
            await phone.CallDevToolsProtocolMethodAsync("Network.enable", "{}");
            await phone.CallDevToolsProtocolMethodAsync("Network.setBypassServiceWorker", "{\"bypass\":true}");
            if (closing) return;
            phone.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
            phone.WebResourceRequested += (_, a) => {
                if (a.Request.Headers.Contains("Authorization")) a.Request.Headers.RemoveHeader("Authorization");
                if (!DesktopCompanionPolicy.MayAttachCredentials(a.Request.Uri, a.Request.Method)) return;
                var access = CompanionAccess.Load();
                if (access.LocalToken.Length >= 32) a.Request.Headers.SetHeader("Authorization", "Bearer " + access.LocalToken);
            };
            phone.NavigationStarting += (_, a) => {
                if (!DesktopCompanionPolicy.IsNavigation(a.Uri)) {
                    a.Cancel = true;
                    OpenCompanionLink(a.Uri);
                    return;
                }
                companionNavigating = true;
                companionNavigationStarted = DateTimeOffset.UtcNow;
                companionReady = false;
                companionError = null;
                UpdateSelectedView();
            };
            phone.FrameNavigationStarting += (_, a) => a.Cancel = true;
            phone.NewWindowRequested += (_, a) => {
                a.Handled = true;
                if (DesktopCompanionPolicy.IsNavigation(a.Uri)) phone.Navigate(a.Uri);
                else OpenCompanionLink(a.Uri);
            };
            phone.NavigationCompleted += async (_, a) => {
                if (closing || a.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
                companionReady = a.IsSuccess && a.HttpStatusCode is >= 200 and < 400;
                if (!companionReady && a.HttpStatusCode == 0 && companionStartupRetries > 0
                    && a.WebErrorStatus is CoreWebView2WebErrorStatus.CannotConnect or CoreWebView2WebErrorStatus.ConnectionReset
                        or CoreWebView2WebErrorStatus.ServerUnreachable or CoreWebView2WebErrorStatus.Timeout) {
                    companionStartupRetries--;
                    await Task.Delay(750);
                    if (!closing) phone.Reload();
                    return;
                }
                companionNavigating = false;
                companionError = companionReady ? null : a.HttpStatusCode == 403
                    ? "Local Bridge denied access. Try again to reload this computer's access settings."
                    : "Local Bridge could not be reached. The background service may still be starting. Try again; a Tailscale connection is not required on this computer.";
                UpdateSelectedView();
                WriteDiagnostics();
            };
            phone.SourceChanged += (_, _) => { UpdateBrowserButton(); WriteDiagnostics(); };
            companionConfigured = true;
            phone.Navigate(DesktopCompanionPolicy.LocalUrl);
        } catch {
            companionNavigating = false;
            companionError = "The local Bridge interface could not initialize. Try again, or reopen Web Tools Studio.";
            UpdateSelectedView();
            WriteDiagnostics();
        }
    }

    private async Task Refresh(bool force = false)
    {
        if (refreshing || closing) return;
        refreshing = true;
        refreshStarted = DateTimeOffset.UtcNow;
        try {
            var collected = await companion.GetFromJsonAsync<CollectedActivity>("/api/v1/desktop", Json);
            if (closing || collected is null) return;
            snapshot = collected.Snapshot;
            syncMilliseconds = collected.SyncMilliseconds;
            var stale = DateTimeOffset.UtcNow - collected.ObservedAt > TimeSpan.FromSeconds(15);
            var jobs = snapshot.Activity.Errands;
            var claimed = jobs.Count(j => j.State == "claimed");
            var queued = jobs.Count(j => j.State == "queued" && (string.IsNullOrEmpty(j.Provider) || j.Provider == "Gemini"));
            var arriving = jobs.Count(j => j.State == "reply");
            var newResults = jobs.Count(j => j.IsNew);
            var attention = jobs.Count(j => j.State == "failed" && j.IsNew);
            var parts = new List<string> { "Now" };
            var cutoff = DateTimeOffset.UtcNow.AddDays(-1);
            var localWorking = snapshot.Sessions.Items.Count(s => s.State == "working" && s.UpdatedAt > cutoff);
            var cloud = snapshot.Cloud.Items.Count(s => s.State == "working" && s.UpdatedAt > cutoff);
            var working = localWorking + cloud;
            if (working > 0) parts.Add($"{working} working ({localWorking} local, {cloud} cloud)");
            if (claimed > 0) parts.Add($"{claimed} claimed");
            if (queued > 0) parts.Add($"{queued} waiting for Gemini");
            if (arriving > 0) parts.Add($"{arriving} replies arriving");
            if (newResults > 0) parts.Add($"{newResults} new result{(newResults == 1 ? "" : "s")}");
            if (attention > 0) parts.Add($"{attention} to review");
            if (parts.Count == 1) parts.Add(snapshot.Daemon.State == "detected" ? "Gemini queue clear" : "No current local work");
            ActivityText.Text = string.Join("   ·   ", parts);
            ActivityText.ToolTip = ActivityText.Text;
            var health = snapshot.Activity.Sync;
            var feeds = health is null ? Array.Empty<FeedHealth>() : new[] { health.Errands, health.Sessions, health.Summaries };
            var saved = !snapshot.Activity.Connected || feeds.Any(f => f.ErrorCode is not null || f.SucceededAt is null || DateTimeOffset.UtcNow - f.SucceededAt.Value > TimeSpan.FromMinutes(2));
            ActivityDot.Fill = new SolidColorBrush((Color)ColorConverter.ConvertFromString(
                saved || stale || attention > 0 ? "#BD8540" : working > 0 || claimed > 0 || arriving > 0 ? "#4C8069" : "#809489"));
            var lastScan = collected.ObservedAt.ToLocalTime().ToString("h:mm:ss tt");
            SyncText.Text = (stale ? $"Local scan paused · {lastScan}" : "Local scan live")
                + (saved ? " · Saved records" : " · Records synced");
            static string Last(FeedHealth? feed) => feed?.SucceededAt?.ToLocalTime().ToString("MMM d, h:mm:ss tt") ?? "No successful refresh";
            SyncText.ToolTip = $"Local activity every 2 seconds; errands every {ErrandReader.RefreshIntervalSeconds} seconds.\n"
                + $"Cloud records every {ErrandReader.RefreshIntervalSeconds} seconds. Local scan: {snapshot.ScanMilliseconds:F0} ms · Last record sync: {syncMilliseconds:F0} ms\n"
                + $"Local scan at {lastScan}\nErrands: {Last(health?.Errands)}\nSession history: {Last(health?.Sessions)}\nSummaries: {Last(health?.Summaries)}";
            await SendSnapshot();
            if (diagnosticsPath is not null && lenovoReady && LenovoView.CoreWebView2 is { } local) {
                try {
                    using var modelState = JsonDocument.Parse(await local.ExecuteScriptAsync("window.NowNativeModels?.getDiagnostics() ?? null"));
                    localModelDiagnostics = modelState.RootElement.Clone();
                } catch { localModelDiagnostics = null; }
            }
            WriteDiagnostics();
        } catch (Exception ex) {
            SyncText.Text = "Local scan unavailable";
            SyncText.ToolTip = "Studio will retry automatically.";
            ActivityText.Text = "Now · Activity could not be checked";
            ActivityText.ToolTip = ex.Message;
            if (DateTimeOffset.UtcNow - restartAttempt > TimeSpan.FromSeconds(10)) {
                restartAttempt = DateTimeOffset.UtcNow;
                try { CompanionAccess.Start(); } catch { }
            }
        } finally {
            refreshing = false;
        }
    }

    private Task SendSnapshot()
    {
        if (lenovoReady && snapshot is not null && !closing)
            LenovoView.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "snapshot", data = snapshot }, Json));
        SendLocalVisibility();
        return Task.CompletedTask;
    }

    private void SendLocalVisibility()
    {
        if (lenovoReady && !closing) LenovoView.CoreWebView2.PostWebMessageAsJson(
            JsonSerializer.Serialize(new { type = "host-visibility", active = selectedTab == DesktopTab.Now }, Json));
    }

    private void ModelReply(string requestId, int status, object? data)
    {
        if (lenovoReady && !closing) LenovoView.CoreWebView2.PostWebMessageAsJson(
            JsonSerializer.Serialize(new { type = "model-result", requestId, status, data }, Json));
    }

    private async void LenovoMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!NavigationPolicy.IsLocal(e.Source) || closing) return;
        try {
            using var document = JsonDocument.Parse(e.WebMessageAsJson);
            var message = document.RootElement;
            var action = Activity.Text(message, "action");
            var id = Activity.Text(message, "id");
            var requestId = Activity.Text(message, "requestId");
            switch (action) {
                case "ready": await SendSnapshot(); break;
                case "refresh": await Refresh(force: true); break;
                case "seen": settings.SeenThrough = DateTimeOffset.UtcNow; settings.Save(); await Refresh(); break;
                case "work-link":
                    var parts = id.Split(':');
                    if (parts.Length == 2 && int.TryParse(parts[1], out var linkIndex)) {
                        var links = snapshot?.Cloud.Items.Find(s => s.Id == parts[0])?.Checkpoint?.Links;
                        if (links is not null && linkIndex >= 0 && linkIndex < links.Count) OpenExternal(links[linkIndex].Url);
                    }
                    break;
                case "change-link":
                    var change = snapshot?.Changes?.Find(c => c.Key == id);
                    if (change?.Url is { } changeUrl && NavigationPolicy.IsWebTools(changeUrl)) {
                        settings.WebUrl = changeUrl; WebView.CoreWebView2?.Navigate(changeUrl); SelectLenovo(false);
                    }
                    break;
                case "web": SelectLenovo(false); break;
                case "models-list":
                    if (requestId.Length is > 0 and <= 64 && requestId.All(c => char.IsAsciiLetterOrDigit(c) || c is '_' or '-')) {
                        var result = await models.List(CancellationToken.None);
                        ModelReply(requestId, result.Status, result.Value);
                    }
                    break;
                case "models-read":
                    if (requestId.Length is > 0 and <= 64 && requestId.All(c => char.IsAsciiLetterOrDigit(c) || c is '_' or '-')) {
                        var result = await models.Read(id, CancellationToken.None);
                        ModelReply(requestId, result.Status, result.Value);
                    }
                    break;
                case "files":
                    var filesUrl = NavigationPolicy.FilesUrl(CompanionAccess.Load().PhoneUrl);
                    if (filesUrl is null) throw new InvalidOperationException("Private Files is unavailable. Configure the private phone address first.");
                    OpenExternal(filesUrl); break;
                case "activity":
                    settings.WebUrl = NavigationPolicy.AppUrl + "?view=sessions";
                    WebView.CoreWebView2?.Navigate(settings.WebUrl); SelectLenovo(false); break;
                case "cloud-session":
                    if (snapshot?.Cloud.Items.Any(s => s.Id == id) == true) {
                        settings.WebUrl = NavigationPolicy.AppUrl + "?view=sessions&session=" + Uri.EscapeDataString(id);
                        WebView.CoreWebView2?.Navigate(settings.WebUrl); SelectLenovo(false);
                    }
                    break;
                case "session-folder":
                    var session = snapshot?.Sessions.Items.Find(s => s.Id == id);
                    if (session is not null && session.Workspace.Length > 0) OpenFolder(session.Workspace);
                    break;
                case "errand":
                    var job = snapshot?.Activity.Errands.Find(j => j.Id == id);
                    if (job is not null) {
                        settings.WebUrl = NavigationPolicy.ErrandUrl(id, job.State is "reply" or "complete" or "failed" or "declined");
                        WebView.CoreWebView2?.Navigate(settings.WebUrl); SelectLenovo(false);
                    }
                    break;
                case "output":
                    if (Activity.ValidId(id) && snapshot?.Activity.Errands.Any(j => j.Id == id) == true)
                        OpenFolder(LenovoSignals.Outbox(id));
                    break;
                case "place":
                    if (LenovoSignals.PlacePaths(settings.RepositoriesRoot).TryGetValue(id, out var path)) OpenFolder(path);
                    break;
            }
        } catch (Exception ex) { MessageBox.Show(this, ex.Message, "Web Tools Studio", MessageBoxButton.OK, MessageBoxImage.Information); }
    }

    private void SelectLenovo(bool selected) => SelectTab(selected ? DesktopTab.Now : DesktopTab.Web);

    private void SelectTab(DesktopTab tab)
    {
        selectedTab = tab;
        SendLocalVisibility();
        UpdateSelectedView();
        if (tab == DesktopTab.Companion) _ = EnsureCompanionAsync();
        WriteDiagnostics();
    }

    private void UpdateSelectedView()
    {
        if (closing) return;
        var error = selectedTab switch {
            DesktopTab.Now => lenovoError,
            DesktopTab.Companion => companionError,
            _ => webError
        };
        WebView.Visibility = selectedTab == DesktopTab.Web && error is null ? Visibility.Visible : Visibility.Hidden;
        LenovoView.Visibility = selectedTab == DesktopTab.Now && error is null ? Visibility.Visible : Visibility.Hidden;
        CompanionView.Visibility = selectedTab == DesktopTab.Companion && error is null ? Visibility.Visible : Visibility.Hidden;
        WebTab.Background = selectedTab == DesktopTab.Web ? Brushes.White : Brushes.Transparent;
        LenovoTab.Background = selectedTab == DesktopTab.Now ? Brushes.White : Brushes.Transparent;
        CompanionTab.Background = selectedTab == DesktopTab.Companion ? Brushes.White : Brushes.Transparent;
        ErrorTitle.Text = selectedTab switch {
            DesktopTab.Now => "Desktop Now could not open",
            DesktopTab.Companion => "Bridge could not open",
            _ => "Web Tools could not open"
        };
        ErrorText.Text = error;
        ErrorPanel.Visibility = error is not null ? Visibility.Visible : Visibility.Collapsed;
        UpdateBrowserButton();
    }

    private void UpdateBrowserButton()
    {
        var phoneSelected = selectedTab == DesktopTab.Companion;
        BrowserButton.IsEnabled = !phoneSelected || DesktopCompanionPolicy.BrowserUrl(
            CompanionView.Source?.AbsoluteUri ?? DesktopCompanionPolicy.LocalUrl, CompanionAccess.Load().PhoneUrl) is not null;
        var description = phoneSelected ? BrowserButton.IsEnabled ? "Open this view at the private Tailscale address"
            : "Set up the private Tailscale address to open Bridge in a browser"
            : "Open Web Tools in browser";
        BrowserButton.ToolTip = description;
        AutomationProperties.SetName(BrowserButton, description);
    }

    private void ShowWeb(object sender, RoutedEventArgs e) => SelectLenovo(false);
    private void ShowLenovo(object sender, RoutedEventArgs e) => SelectLenovo(true);
    private void ShowCompanion(object sender, RoutedEventArgs e) => SelectTab(DesktopTab.Companion);
    private void OpenBrowser(object sender, RoutedEventArgs e)
    {
        if (selectedTab == DesktopTab.Companion) {
            if (DesktopCompanionPolicy.BrowserUrl(CompanionView.Source?.AbsoluteUri ?? DesktopCompanionPolicy.LocalUrl,
                CompanionAccess.Load().PhoneUrl) is { } url) OpenExternal(url);
        } else OpenExternal(WebView.Source?.AbsoluteUri ?? NavigationPolicy.AppUrl);
    }

    private void OpenCompanionLink(string address)
    {
        if (DesktopCompanionPolicy.BrowserUrl(address, CompanionAccess.Load().PhoneUrl) is { } phoneUrl) {
            OpenExternal(phoneUrl);
            return;
        }
        // A browser opened outside this view has no native bearer. Never send
        // a raw loopback API address into that browser or out to another app.
        if (Uri.TryCreate(address, UriKind.Absolute, out var uri) && !uri.IsLoopback) OpenExternal(address);
    }

    private async void RetrySelected(object sender, RoutedEventArgs e)
    {
        switch (selectedTab) {
            case DesktopTab.Companion:
                companionError = null;
                companionStartupRetries = 2;
                UpdateSelectedView();
                try { CompanionAccess.Start(); } catch { }
                if (companionConfigured) CompanionView.Reload();
                else await EnsureCompanionAsync();
                break;
            case DesktopTab.Now:
                lenovoError = null;
                UpdateSelectedView();
                if (LenovoView.CoreWebView2 is not null) LenovoView.Reload();
                else await EnsureLenovoAsync();
                break;
            default:
                webError = null;
                UpdateSelectedView();
                if (WebView.CoreWebView2 is not null) WebView.Reload();
                else await EnsureWebAsync();
                break;
        }
    }

    private void OpenSettings(object sender, RoutedEventArgs e)
    {
        var dialog = new OpenFolderDialog { Title = "Choose the folder containing your repository checkouts", InitialDirectory = settings.RepositoriesRoot };
        if (dialog.ShowDialog(this) != true) return;
        settings.RepositoriesRoot = dialog.FolderName;
        settings.Save();
        _ = Refresh(force: true);
    }

    private void HandleKeys(object sender, KeyEventArgs e)
    {
        if (Keyboard.Modifiers == ModifierKeys.Alt && selectedTab != DesktopTab.Now) {
            var key = e.Key == Key.System ? e.SystemKey : e.Key;
            var view = selectedTab == DesktopTab.Companion ? CompanionView : WebView;
            if (key == Key.Left && view.CanGoBack) { view.GoBack(); e.Handled = true; }
            if (key == Key.Right && view.CanGoForward) { view.GoForward(); e.Handled = true; }
        }
        if (Keyboard.Modifiers != ModifierKeys.Control) return;
        if (e.Key == Key.D1) { SelectLenovo(false); e.Handled = true; }
        if (e.Key == Key.D2) { SelectLenovo(true); e.Handled = true; }
        if (e.Key == Key.D3) { SelectTab(DesktopTab.Companion); e.Handled = true; }
    }

    private static void OpenFolder(string path) {
        if (Directory.Exists(path)) Process.Start(new ProcessStartInfo("explorer.exe") { UseShellExecute = false, ArgumentList = { path } });
    }
    private static void OpenExternal(string address) {
        if (NavigationPolicy.ExternalTarget(address) is { } target)
            Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
    }

    private void WriteDiagnostics()
    {
        if (diagnosticsPath is null) return;
        try {
            Directory.CreateDirectory(Path.GetDirectoryName(diagnosticsPath)!);
            File.WriteAllText(diagnosticsPath, JsonSerializer.Serialize(new {
                tab = selectedTab == DesktopTab.Companion ? "companion" : selectedTab == DesktopTab.Now ? "lenovo" : "web",
                webUrl = WebView.Source?.AbsoluteUri, companionUrl = CompanionView.Source?.AbsoluteUri,
                webError, lenovoError, companionError, lenovoReady, companionReady,
                localModel = localModelDiagnostics, activity = snapshot, observedAt = DateTimeOffset.UtcNow
            }, Json));
        } catch { }
    }

    private void WindowClosing(object? sender, CancelEventArgs e)
    {
        closing = true;
        timer.Stop();
        loadingTimer.Stop();
        var bounds = RestoreBounds;
        settings.Width = bounds.Width;
        settings.Height = bounds.Height;
        settings.Maximized = WindowState == WindowState.Maximized;
        try { settings.Save(); } catch { }
        WebView.Dispose(); LenovoView.Dispose(); CompanionView.Dispose(); companion.Dispose();
    }
}
