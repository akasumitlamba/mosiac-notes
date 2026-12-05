# Mosaic Notes

A local-first Windows desktop notebook and daily planner. Open multiple canvases, arrange rich-text notes, keep a day planner with tasks, draw flowcharts, and detach notes into independent windows.

Mosaic Notes is a .NET 10 Windows Forms app. Microsoft Edge WebView2 hosts the editor UI. Vite bundles that UI at build time, so the packaged desktop app does not need Node.js or a web server at runtime.

## Requirements

- Windows 10 version 2004 (build 19041) or newer
- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js](https://nodejs.org/) 20.19+ or 22.12+ (build only; used to compile the renderer)
- [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)

## Build and run

From the repository root:

```powershell
dotnet run --project MosaicNotes.csproj
```

That command restores NuGet packages (including WebView2), runs `npm ci` when needed and `npm run build` in `renderer/`, copies the built UI into the output folder, then starts the app.

To build without launching:

```powershell
dotnet build MosaicNotes.csproj
```

To publish a self-contained folder:

```powershell
dotnet publish MosaicNotes.csproj -c Release -o .\publish
```

Closing the main window hides Mosaic Notes to the notification area. Open it again from the tray icon, or choose **Quit** from the tray menu to exit fully.

## Local data

Workspace state and managed notes live under:

```text
%LOCALAPPDATA%\Mosaic Notes .NET
```

That folder holds `workspace.json` (plus a `.bak`), a `Notes` directory of `.mosaic` files, WebView2 profile data, and optional recovery snapshots. Override the location with the `MOSAIC_DOTNET_DATA` environment variable.

Use the File menu to open `.mosaic` notes, import `.txt` / `.md` / `.html`, export the active note, or back up and restore canvas JSON. Imported files become managed notes under the Notes folder. Original files opened from other folders are not overwritten when you delete a note from the app.

## Repository layout

| Path | Role |
|------|------|
| `MosaicNotes.csproj` | .NET project; builds the renderer before compile and copies it to `ui/` |
| `Program.cs` | App entry, single-instance mutex, tray session |
| `EditorWindow.cs` | WinForms host and WebView2 window |
| `Commands.cs` | Desktop bridge commands (load/save, import/export, detach, print, …) |
| `Workspace.cs` | Local workspace, note files, backup/restore helpers |
| `bridge.js` | Injected bridge between the WebView UI and C# |
| `renderer/` | Vite + TipTap + Gridstack front end (`npm run build` → `renderer/dist`) |
| `LICENSE` | MIT license for this project |
| `THIRD_PARTY_NOTICES.md` | Licenses for bundled open-source dependencies |

## License

Mosaic Notes is licensed under the [MIT License](LICENSE). Third-party library notices are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
