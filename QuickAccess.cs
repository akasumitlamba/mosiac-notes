using Microsoft.Win32;
using System.Text.Json.Nodes;

namespace MosaicNotes;

internal sealed partial class DesktopSession
{
    private readonly ContextMenuStrip quickMenu = new();
    private Form? quickTab;
    private bool mainReady;
    private bool pendingQuickNote;

    private void SetQuickAccess(bool enabled)
    {
        if (!enabled)
        {
            quickMenu.Close();
            quickTab?.Dispose();
            quickTab = null;
            return;
        }
        if (quickTab != null || quitting) return;

        var area = Screen.PrimaryScreen!.WorkingArea;
        const int width = 112;
        const int height = 73;
        quickTab = new QuickAccessTab
        {
            StartPosition = FormStartPosition.Manual,
            Bounds = new Rectangle(area.Right - width, area.Top + area.Height / 3, width, height),
            Text = "Mosaic Notes Quick Access"
        };
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 3 };
        foreach (var entry in new (string Label, Action Run)[]
        {
            ("Canvas", ShowMain),
            ("Starred notes", ShowQuickNotes),
            ("+ New", NewQuickNote)
        })
        {
            layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100f / 3));
            var button = new Button { Text = entry.Label, Dock = DockStyle.Fill, Margin = Padding.Empty };
            button.Click += (_, _) => entry.Run();
            layout.Controls.Add(button);
        }
        quickTab.Controls.Add(layout);
        quickTab.Show();
    }

    private void ShowQuickNotes()
    {
        quickMenu.Items.Clear();
        foreach (var note in StarredNotes())
        {
            var id = Workspace.Id(note);
            var title = note["title"]?.GetValue<string>() ?? "Untitled note";
            quickMenu.Items.Add(title.Replace("&", "&&"), null, (_, _) => OpenQuickNote(id));
        }
        if (quickMenu.Items.Count == 0)
            quickMenu.Items.Add(new ToolStripMenuItem("No starred notes yet") { Enabled = false });
        if (quickTab is { } tab) quickMenu.Show(new Point(tab.Left, tab.Top), ToolStripDropDownDirection.Left);
    }

    private IEnumerable<JsonObject> StarredNotes() =>
        (workspace.Data?["notes"] as JsonArray ?? new JsonArray()).OfType<JsonObject>()
            .Where(note => note["quickAccess"] is JsonValue value && value.TryGetValue<double>(out var time) && double.IsFinite(time))
            .OrderByDescending(note => note["quickAccess"]!.GetValue<double>());

    private void NewQuickNote()
    {
        pendingQuickNote = !mainReady;
        if (!mainReady)
        {
            ShowMain();
            return;
        }
        main.Send("action", "quick-new-note");
    }

    private void OpenQuickNote(string id)
    {
        if (StarredNotes().Any(note => Workspace.Id(note) == id)) Detach(main, id, null, pin: true);
    }

    private void ApplyPreferences(JsonObject preferences)
    {
        if (preferences["quickAccess"] is JsonValue quick && quick.TryGetValue<bool>(out var enabled))
            SetQuickAccess(enabled);
        if (preferences["startWithWindows"] is not JsonValue startup || !startup.TryGetValue<bool>(out var start))
            return;

        const string name = "MosaicNotesDotNet";
        using var run = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run");
        if (start) run.SetValue(name, $"\"{Application.ExecutablePath}\" --background", RegistryValueKind.String);
        else run.DeleteValue(name, throwOnMissingValue: false);
    }

    private sealed class QuickAccessTab : Form
    {
        public QuickAccessTab()
        {
            TopMost = true;
            ShowInTaskbar = false;
            FormBorderStyle = FormBorderStyle.None;
        }

        protected override bool ShowWithoutActivation => true;
    }
}
