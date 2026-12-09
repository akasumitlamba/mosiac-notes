using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.VisualBasic.FileIO;

namespace MosaicNotes;

internal sealed class Workspace
{
    public string DirectoryPath { get; } = Environment.GetEnvironmentVariable("MOSAIC_DOTNET_DATA")
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Mosaic Notes .NET");
    public string NotesFolder => Path.Combine(DirectoryPath, "Notes");
    public string PathName => Path.Combine(DirectoryPath, "workspace.json");
    public JsonObject? Data { get; private set; }
    public bool Recovered { get; private set; }
    public string? LoadError { get; private set; }

    public Workspace()
    {
        foreach (var path in new[] { PathName, PathName + ".bak" })
        {
            if (!File.Exists(path)) continue;
            try
            {
                Data = ReadWorkspace(path);
                Recovered = path != PathName;
                return;
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException or InvalidDataException)
            {
                LoadError = error.Message;
            }
        }
    }

    public object Load(string? detached)
    {
        var data = Data?.DeepClone().AsObject();
        if (detached != null && data != null)
        {
            var note = Find(detached) ?? throw new InvalidDataException("This note is unavailable.");
            data["notes"] = new JsonArray(note.DeepClone());
            data["trash"] = new JsonArray();
            data["tasks"] = new JsonArray();
            data["active"] = detached;
            data["visible"] = new JsonArray(JsonValue.Create(detached));
            data["activeCanvas"] = note["canvasId"]?.DeepClone();
        }

        return new { data, path = PathName, notesFolder = NotesFolder, files = Paths(), recovered = Recovered,
            error = data == null ? LoadError : null };
    }

    public object Save(JsonObject incoming, JsonArray dirty, string? detached)
    {
        Validate(incoming);
        var changed = dirty.Select(node => node?.GetValue<string>()).ToHashSet();
        var result = detached == null ? incoming : Data?.DeepClone().AsObject()
            ?? throw new InvalidDataException("The workspace is unavailable.");

        foreach (var note in Notes(result))
        {
            var id = Id(note);
            if (detached != null && id != detached) continue;
            var previous = detached == null ? Find(id) : Notes(incoming).FirstOrDefault(item => Id(item) == id);
            if (previous != null && changed.Contains(id) == (detached != null))
            {
                foreach (var field in new[] { "title", "color", "doc", "updated", "hyperlinksEnabled" })
                    note[field] = previous[field]?.DeepClone();
                if (previous["quickAccess"] is { } star) note["quickAccess"] = star.DeepClone();
                else note.Remove("quickAccess");
            }
        }

        return Persist(result);
    }

    public object Delete(string id)
    {
        var data = Data?.DeepClone().AsObject() ?? throw new InvalidDataException("The workspace is unavailable.");
        var notes = data["notes"]!.AsArray();
        var note = notes.OfType<JsonObject>().FirstOrDefault(item => Id(item) == id)
            ?? throw new InvalidDataException("This note is unavailable.");
        var canvas = note["canvasId"]?.GetValue<string>();
        notes.Remove(note);
        JsonObject? replacement = null;
        if (!notes.OfType<JsonObject>().Any(item => item["canvasId"]?.GetValue<string>() == canvas))
        {
            replacement = new JsonObject
            {
                ["id"] = Guid.NewGuid().ToString(),
                ["title"] = "Untitled note",
                ["color"] = "#fff3cc",
                ["canvasId"] = canvas,
                ["updated"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                ["doc"] = JsonNode.Parse("""{"type":"doc","content":[{"type":"paragraph"}]}""")
            };
            notes.Add(replacement);
        }
        var visible = data["visible"]!.AsArray();
        for (var index = visible.Count - 1; index >= 0; index--)
            if (visible[index]?.GetValue<string>() == id) visible.RemoveAt(index);
        if (replacement != null) visible.Add(JsonValue.Create(Id(replacement)));
        if (data["active"]?.GetValue<string>() == id)
            data["active"] = Id(replacement ?? notes.OfType<JsonObject>().First());
        var path = NotePath(id);
        if (File.Exists(path))
            FileSystem.DeleteFile(path, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);
        Persist(data);
        return new { ok = true, id, replacement };
    }

    public object Import(string path)
    {
        var text = ReadText(path, 100);
        var extension = Path.GetExtension(path).ToLowerInvariant();
        var title = Path.GetFileNameWithoutExtension(path);
        if (extension != ".mosaic")
        {
            var companion = path + ".mosaic";
            if (extension is ".txt" or ".md" && File.Exists(companion))
            {
                var document = JsonNode.Parse(ReadText(companion, 100));
                using var source = File.OpenRead(path);
                var hash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(source));
                if (string.Equals(document?["sourceHash"]?.GetValue<string>(), hash, StringComparison.OrdinalIgnoreCase))
                    return new { title, note = ReadNote(document) };
            }
            return new { title, text = text.ReplaceLineEndings("\n"), html = extension is ".html" or ".htm" };
        }
        return new { title, note = ReadNote(JsonNode.Parse(text)) };
    }

    private static JsonObject ReadNote(JsonNode? document)
    {
        if (document?["format"]?.GetValue<string>() != "mosaic-note" ||
            document["version"]?.GetValue<int>() != 1 || document["note"] is not JsonObject note ||
            note["doc"] is not JsonObject)
            throw new InvalidDataException("This is not a supported Mosaic note.");
        return note;
    }

    public void Checkpoint(JsonObject data)
    {
        Validate(data);
        AtomicWrite(Path.Combine(DirectoryPath, "Recovery", $"before-restore-{DateTime.UtcNow:yyyyMMdd-HHmmss-fff}.json"), data.ToJsonString());
    }

    public JsonObject? Find(string id) => Data == null ? null : Notes(Data).FirstOrDefault(note => Id(note) == id);
    public static string Id(JsonObject note) => note["id"]!.GetValue<string>();
    public static IEnumerable<JsonObject> Notes(JsonObject data) =>
        data["notes"]!.AsArray().OfType<JsonObject>().Concat(data["trash"]!.AsArray().OfType<JsonObject>());

    public string NotePath(string id)
    {
        if (id.Length is < 1 or > 100 || id.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not '-' and not '_'))
            throw new InvalidDataException("Invalid note identifier.");
        if (id is "." or "..") throw new InvalidDataException("Invalid note identifier.");
        return Path.Combine(NotesFolder, id + ".mosaic");
    }

    private Dictionary<string, string> Paths() => Data == null ? [] :
        Notes(Data).ToDictionary(Id, note => NotePath(Id(note)));

    private object Persist(JsonObject data)
    {
        Directory.CreateDirectory(NotesFolder);
        if (Data != null && !Recovered) AtomicWrite(PathName + ".bak", Data.ToJsonString());
        AtomicWrite(PathName, data.ToJsonString());
        Data = data;
        Recovered = false;
        LoadError = null;
        var errors = new List<string>();
        foreach (var note in Notes(data))
        {
            try
            {
                var path = NotePath(Id(note));
                var portable = new JsonObject { ["format"] = "mosaic-note", ["version"] = 1 };
                var content = new JsonObject();
                foreach (var field in new[] { "id", "title", "color", "doc", "updated", "hyperlinksEnabled" })
                    content[field] = note[field]?.DeepClone();
                portable["note"] = content;
                var encoded = portable.ToJsonString();
                if (!File.Exists(path) || File.ReadAllText(path) != encoded) AtomicWrite(path, encoded);
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                errors.Add(error.Message);
            }
        }
        return new { ok = errors.Count == 0, workspaceSaved = true, files = Paths(), notes = Notes(data).ToArray(),
            error = string.Join(" · ", errors) };
    }

    public static JsonObject ReadWorkspace(string path)
    {
        var data = JsonNode.Parse(ReadText(path, 200)) as JsonObject ?? throw new InvalidDataException("Invalid workspace.");
        Validate(data);
        return data;
    }

    public static void Validate(JsonObject data)
    {
        foreach (var field in new[] { "notes", "trash", "canvases", "tasks", "visible" })
            if (data[field] is not JsonArray) throw new InvalidDataException($"Invalid workspace field: {field}.");
        var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in data["notes"]!.AsArray().Concat(data["trash"]!.AsArray()))
        {
            if (item is not JsonObject note || note["id"] is not JsonValue value || !value.TryGetValue<string>(out var id) ||
                id.Length is < 1 or > 100 || id.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not '-' and not '_') ||
                !ids.Add(id) || note["doc"] is not JsonObject)
                throw new InvalidDataException("Invalid or duplicate note.");
            if (note.ContainsKey("quickAccess") &&
                (note["quickAccess"] is not JsonValue star || !star.TryGetValue<double>(out var time) || !double.IsFinite(time)))
                throw new InvalidDataException("Invalid Quick Access timestamp.");
        }
    }

    private static string ReadText(string path, int limitMb)
    {
        using var stream = File.OpenRead(path);
        if (stream.Length > limitMb * 1024L * 1024) throw new InvalidDataException("The file is too large.");
        using var reader = new StreamReader(stream, new System.Text.UTF8Encoding(false, true), detectEncodingFromByteOrderMarks: true);
        return reader.ReadToEnd();
    }

    private static void AtomicWrite(string path, string content)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temporary = path + ".tmp";
        File.WriteAllText(temporary, content);
        File.Move(temporary, path, overwrite: true);
    }
}
