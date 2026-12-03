using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MosaicNotes;

internal sealed class EditorWindow : Form
{
    private readonly DesktopSession session;
    private readonly WebView2 web = new() { Dock = DockStyle.Fill };
    private readonly double visualScale;
    private bool wasMaximized;
    private bool rendererReady;
    private TaskCompletionSource<bool>? flushCompletion;
    internal bool AllowClose;
    public string? NoteId { get; }

    public EditorWindow(DesktopSession session, string? noteId = null, JsonObject? dimensions = null)
    {
        this.session = session;
        NoteId = noteId;
        visualScale = Math.Clamp(dimensions?["visualScale"]?.GetValue<double>() ?? 1, .25, 2);
        var area = Screen.PrimaryScreen!.WorkingArea;
        Text = "Mosaic Notes .NET";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = noteId == null ? new Size(640, 360) : new Size(280, 200);
        Width = Math.Clamp(dimensions?["width"]?.GetValue<int>() ?? 1200, MinimumSize.Width, Math.Max(MinimumSize.Width, area.Width));
        Height = Math.Clamp(dimensions?["height"]?.GetValue<int>() ?? 800, MinimumSize.Height, Math.Max(MinimumSize.Height, area.Height));
        Controls.Add(web);
        Shown += Initialize;
        FormClosing += HandleClose;
    }

    private async void HandleClose(object? sender, FormClosingEventArgs args)
    {
        if (NoteId == null || AllowClose || args.CloseReason == CloseReason.WindowsShutDown) return;
        args.Cancel = true;
        if (flushCompletion != null || !await Flush(false)) return;
        AllowClose = true;
        BeginInvoke(() => Close());
    }

    internal async Task<bool> Flush(bool quitting)
    {
        if (!rendererReady || IsDisposed) return true;
        if (flushCompletion != null)
        {
            try { return await flushCompletion.Task.WaitAsync(TimeSpan.FromSeconds(10)); }
            catch (TimeoutException) { return false; }
        }
        flushCompletion = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        try
        {
            Send("flush", quitting);
            return await flushCompletion.Task.WaitAsync(TimeSpan.FromSeconds(10));
        }
        catch (TimeoutException) { return false; }
        finally { flushCompletion = null; }
    }

    internal void CompleteFlush(bool saved) => flushCompletion?.TrySetResult(saved);

    private async void Initialize(object? sender, EventArgs args)
    {
        try
        {
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: session.ProfilePath);
            await web.EnsureCoreWebView2Async(environment);
            var core = web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.SetVirtualHostNameToFolderMapping("mosaic-notes.local", Path.Combine(AppContext.BaseDirectory, "ui"),
                CoreWebView2HostResourceAccessKind.DenyCors);
            core.NavigationStarting += (_, navigation) => navigation.Cancel = !Trusted(navigation.Uri);
            core.FrameNavigationStarting += (_, navigation) => navigation.Cancel = true;
            core.NewWindowRequested += (_, request) => request.Handled = true;
            core.PermissionRequested += (_, request) =>
                request.State = Trusted(request.Uri) && request.PermissionKind == CoreWebView2PermissionKind.ClipboardRead
                    ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            core.WebMessageReceived += Receive;
            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "bridge.js")));
            var query = NoteId == null ? "" : FormattableString.Invariant($"?detached={Uri.EscapeDataString(NoteId)}&visualScale={visualScale}");
            core.Navigate(DesktopSession.AppUrl + query);
        }
        catch (Exception error)
        {
            MessageBox.Show(this, error.Message, "Mosaic Notes could not start", MessageBoxButtons.OK, MessageBoxIcon.Error);
            if (NoteId == null) Application.ExitThread();
            else Close();
        }
    }

    private static bool Trusted(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) &&
        uri.GetLeftPart(UriPartial.Path) == DesktopSession.AppUrl;

    private async void Receive(object? sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        if (!Trusted(args.Source)) return;
        int id = 0;
        try
        {
            var request = JsonNode.Parse(args.WebMessageAsJson)!.AsObject();
            id = request["id"]!.GetValue<int>();
            var command = request["command"]!.GetValue<string>();
            if (command == "ready") rendererReady = true;
            var result = await session.Dispatch(this, command, request["args"]!.AsArray());
            Post(new { id, result });
        }
        catch (Exception error) { Post(new { id, error = error.Message }); }
    }

    private void Post(object message)
    {
        if (!IsDisposed && web.CoreWebView2 is { } core && Trusted(core.Source))
            core.PostWebMessageAsJson(JsonSerializer.Serialize(message));
    }

    internal void Send(string name, object data) => Post(new { name, data });

    internal void ToggleMaximized() => WindowState =
        WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;

    internal void SetNoteFocus(bool enabled)
    {
        if (enabled) wasMaximized = WindowState == FormWindowState.Maximized;
        WindowState = enabled || wasMaximized ? FormWindowState.Maximized : FormWindowState.Normal;
    }

    internal void ApplyTheme(bool dark)
    {
        var enabled = dark ? 1 : 0;
        DwmSetWindowAttribute(Handle, 20, ref enabled, sizeof(int));
    }

    internal async Task<object> PrintNote(JsonObject payload)
    {
        var title = payload["note"]?["title"]?.GetValue<string>() ?? "Note";
        var pdf = payload["mode"]?.GetValue<string>() == "pdf";
        using var file = DesktopSession.SaveDialog(title, "pdf");
        if (pdf && file.ShowDialog(this) != DialogResult.OK) return new { canceled = true };

        using var printWindow = new Form { ShowInTaskbar = false, Opacity = 0, Width = 800, Height = 600 };
        using var printWeb = new WebView2 { Dock = DockStyle.Fill };
        printWindow.Controls.Add(printWeb);
        printWindow.Show(this);
        await printWeb.EnsureCoreWebView2Async(web.CoreWebView2.Environment);
        var core = printWeb.CoreWebView2;
        core.Settings.IsScriptEnabled = false;
        core.Settings.AreHostObjectsAllowed = false;
        core.NewWindowRequested += (_, navigation) => navigation.Handled = true;
        core.NavigationStarting += (_, navigation) => navigation.Cancel = navigation.Uri != "about:blank";
        core.FrameNavigationStarting += (_, navigation) => navigation.Cancel = true;
        var ready = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        core.NavigationCompleted += (_, navigation) => ready.TrySetResult(navigation.IsSuccess);
        var policy = """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">""";
        core.NavigateToString("<!doctype html><meta charset=utf-8>" + policy +
            "<style>body{font:16px/1.55 Segoe UI,sans-serif;margin:36px}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #aaa;padding:6px}</style>" +
            "<h1>" + System.Net.WebUtility.HtmlEncode(title) + "</h1>" + payload["html"]?.GetValue<string>());
        if (!await ready.Task.WaitAsync(TimeSpan.FromSeconds(15))) return new { ok = false, error = "Could not load the note." };
        if (pdf) return new { ok = await core.PrintToPdfAsync(file.FileName) };
        core.ShowPrintUI(CoreWebView2PrintDialogKind.System);
        return new { ok = true };
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}
