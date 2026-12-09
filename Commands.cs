using System.Diagnostics;
using System.Text.Json.Nodes;

namespace MosaicNotes;

internal sealed partial class DesktopSession
{
    internal async Task<object?> Dispatch(EditorWindow owner, string command, JsonArray args)
    {
        JsonNode? Value(int index = 0) => index < args.Count ? args[index] : null;
        string String() => Value()?.GetValue<string>() ?? "";
        bool Flag() => Value()?.GetValue<bool>() ?? false;

        switch (command)
        {
            case "load": return workspace.Load(owner.NoteId);
            case "save": return Save(owner, args);
            case "flushComplete":
                owner.CompleteFlush(Flag());
                break;
            case "ready":
                if (owner == main)
                {
                    mainReady = true;
                    foreach (var file in startupFiles)
                    {
                        try { owner.Send("open-files", new[] { workspace.Import(file) }); }
                        catch (Exception error) { owner.Send("file-error", error.Message); }
                    }
                    if (pendingQuickNote) NewQuickNote();
                }
                else if (owner.TopMost)
                    owner.Send("action", "pinned-on");
                break;
            case "openQuickNote":
                OpenQuickNote(String());
                break;
            case "appPreferences":
                if (owner != main) break;
                ApplyPreferences(Value()!.AsObject());
                break;
            case "openStartupSettings":
                Launch("ms-settings:startupapps");
                break;
            case "deleteNote": return Delete(owner, String());
            case "revealNote":
                if (workspace.Find(String()) != null)
                {
                    var explorer = new ProcessStartInfo("explorer.exe");
                    explorer.ArgumentList.Add("/select," + workspace.NotePath(String()));
                    Process.Start(explorer);
                }
                break;
            case "notesFolder":
                Directory.CreateDirectory(workspace.NotesFolder);
                Launch(workspace.NotesFolder);
                break;
            case "importNote":
                using (var dialog = new OpenFileDialog { Filter = "Notes|*.txt;*.md;*.html;*.htm;*.mosaic", Multiselect = true })
                    return dialog.ShowDialog(owner) == DialogResult.OK ? dialog.FileNames.Select(workspace.Import).ToArray() : null;
            case "exportNote":
                var payload = Value()!.AsObject();
                var format = payload["format"]!.GetValue<string>();
                var contentKey = format switch
                {
                    "txt" => "text", "html" => "html", "mosaic" => "serialized",
                    _ => throw new InvalidDataException("Unsupported export format.")
                };
                return SaveAs(owner, payload["title"]?.GetValue<string>() ?? "Note", format, payload[contentKey]!.GetValue<string>());
            case "backup":
                Workspace.Validate(Value()!.AsObject());
                return SaveAs(owner, $"Mosaic-Canvases-{DateTime.Today:yyyy-MM-dd}", "json", Value()!.ToJsonString());
            case "restore":
                using (var dialog = new OpenFileDialog { Filter = "Mosaic backup|*.json" })
                    return dialog.ShowDialog(owner) == DialogResult.OK ? Workspace.ReadWorkspace(dialog.FileName) : null;
            case "checkpoint":
                workspace.Checkpoint(Value()!.AsObject());
                break;
            case "print": return await owner.PrintNote(Value()!.AsObject());
            case "windowChrome":
                owner.Text = (Value()?["title"]?.GetValue<string>() ?? "Note") + " — Mosaic Notes .NET";
                break;
            case "windowTheme":
                owner.ApplyTheme(String() == "dark");
                break;
            case "chartEditing": return new { ok = true };
            case "pinNote":
                return owner.NoteId != null && (owner.TopMost = Flag());
            case "detachNote":
                Detach(owner, String(), Value(1) as JsonObject);
                break;
            case "attachNote":
                if (owner.NoteId != String()) throw new InvalidOperationException("Invalid note owner.");
                ShowMain();
                main.Send("action", "activate-note:" + owner.NoteId);
                owner.BeginInvoke(() => owner.Close());
                break;
            case "windowControl":
                switch (String())
                {
                    case "quit": owner.BeginInvoke(Quit); break;
                    case "close": owner.BeginInvoke(() => owner.Close()); break;
                    case "minimize": owner.WindowState = FormWindowState.Minimized; break;
                    case "maximize": owner.ToggleMaximized(); break;
                }
                break;
            case "fullscreen":
                owner.SetNoteFocus(Flag());
                break;
            case "openLink":
                if (!Uri.TryCreate(String(), UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https" or "mailto"))
                    throw new InvalidDataException("Unsupported link.");
                Launch(uri.AbsoluteUri);
                break;
            default: throw new InvalidOperationException("Unknown desktop command.");
        }
        return null;
    }

    private static bool SaveAs(Form owner, string title, string extension, string content)
    {
        using var dialog = SaveDialog(title, extension);
        if (dialog.ShowDialog(owner) != DialogResult.OK) return false;
        File.WriteAllText(dialog.FileName, content);
        return true;
    }

    internal static SaveFileDialog SaveDialog(string title, string extension)
    {
        foreach (var invalid in Path.GetInvalidFileNameChars()) title = title.Replace(invalid, '_');
        return new SaveFileDialog { FileName = title.Trim().TrimEnd('.') + "." + extension,
            DefaultExt = extension, Filter = $"*.{extension}|*.{extension}" };
    }
}
