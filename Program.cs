using System.Diagnostics;
using System.Text.Json.Nodes;

namespace MosaicNotes;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        var workspace = new Workspace();
        using var mutex = new Mutex(true, "MosaicNotes.DotNet." + Convert.ToHexString(
            System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(workspace.DirectoryPath))), out var first);
        if (!first)
        {
            MessageBox.Show("Mosaic Notes .NET is already running in the notification area.");
            return;
        }
        Application.Run(new DesktopSession(workspace, args));
    }
}

internal sealed partial class DesktopSession : ApplicationContext
{
    internal const string AppUrl = "https://mosaic-notes.local/index.html";
    private readonly Workspace workspace;
    private readonly string[] startupFiles;
    private readonly Dictionary<string, EditorWindow> detached = [];
    private readonly NotifyIcon tray;
    private readonly EditorWindow main;
    private bool quitting;

    public DesktopSession(Workspace workspace, string[] args)
    {
        this.workspace = workspace;
        startupFiles = args.Where(path => File.Exists(path) && new[] { ".txt", ".md", ".html", ".htm", ".mosaic" }
            .Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase)).ToArray();
        main = new EditorWindow(this);
        MainForm = main;
        main.FormClosing += (_, eventArgs) =>
        {
            if (quitting || eventArgs.CloseReason == CloseReason.WindowsShutDown) return;
            eventArgs.Cancel = true;
            main.Hide();
        };
        var menu = new ContextMenuStrip();
        menu.Items.Add("Open Mosaic Notes", null, (_, _) => ShowMain());
        menu.Items.Add("Quit", null, (_, _) => Quit());
        tray = new NotifyIcon { Icon = main.Icon, Text = "Mosaic Notes .NET", ContextMenuStrip = menu, Visible = true };
        tray.DoubleClick += (_, _) => ShowMain();
        SetQuickAccess(workspace.Data?["settings"]?["quickAccess"]?.GetValue<bool>() != false);
        if (!args.Contains("--background") || startupFiles.Length > 0) main.Show();
    }

    public string ProfilePath => Path.Combine(workspace.DirectoryPath, "WebView2");

    private void ShowMain()
    {
        main.Show();
        if (main.WindowState == FormWindowState.Minimized) main.WindowState = FormWindowState.Normal;
        main.Activate();
    }

    private async void Quit()
    {
        if (quitting) return;
        quitting = true;
        var windows = detached.Values.Append(main).ToArray();
        if (!(await Task.WhenAll(windows.Select(window => window.Flush(true)))).All(saved => saved))
        {
            quitting = false;
            return;
        }
        foreach (var window in windows) window.AllowClose = true;
        foreach (var child in detached.Values.ToArray()) child.Close();
        quickTab?.Dispose();
        quickMenu.Dispose();
        tray.Dispose();
        main.Close();
    }

    private object Save(EditorWindow window, JsonArray args)
    {
        var result = workspace.Save(args[0]!.AsObject(), args[1]!.AsArray(), window.NoteId);
        if (window == main) SetQuickAccess(workspace.Data?["settings"]?["quickAccess"]?.GetValue<bool>() != false);
        window.BeginInvoke(() => BroadcastNotes(window));
        return result;
    }

    private void BroadcastNotes(EditorWindow sender)
    {
        foreach (var window in detached.Values.Where(window => window != sender).ToArray())
        {
            var note = workspace.Find(window.NoteId!);
            if (note != null) window.Send("note-update", note);
            else
            {
                window.AllowClose = true;
                window.Close();
            }
        }
        if (sender.NoteId != null && workspace.Find(sender.NoteId) is { } updated)
            main.Send("note-update", updated);
    }

    private void Detach(EditorWindow owner, string id, JsonObject? dimensions, bool pin = false)
    {
        if (owner.NoteId != null || workspace.Find(id) == null) throw new InvalidOperationException("This note is unavailable.");
        if (!detached.TryGetValue(id, out var child))
        {
            child = new EditorWindow(this, id, dimensions);
            detached.Add(id, child);
            child.FormClosed += (_, _) => detached.Remove(id);
            child.Show();
        }
        if (pin)
        {
            child.TopMost = true;
            child.Send("action", "pinned-on");
        }
        if (child.WindowState == FormWindowState.Minimized) child.WindowState = FormWindowState.Normal;
        child.Activate();
    }

    private object Delete(EditorWindow owner, string id)
    {
        if (owner.NoteId != null && id != owner.NoteId) throw new InvalidOperationException("Invalid note owner.");
        var deletion = workspace.Delete(id);
        foreach (var window in detached.Values.Append(main).Where(window => window != owner).ToArray())
            window.Send("note-deleted", deletion);
        if (detached.TryGetValue(id, out var deleted))
        {
            deleted.AllowClose = true;
            owner.BeginInvoke(() => deleted.Close());
        }
        return deletion;
    }

    private static void Launch(string target) => Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
}
