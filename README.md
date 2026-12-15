# Mosaic Notes

<img src="renderer/assets/icon.png" alt="Mosaic Notes icon" width="96" height="96">

Local-first Windows desktop notebook and daily planner. Supports multiple canvases, rich-text notes, a task planner, flowcharts, and notes detached into separate windows.

Stack: .NET 10 Windows Forms host, Microsoft Edge WebView2 for the editor UI, and a Vite-bundled front end. The renderer is compiled at build time; Node.js is not required at runtime.

![Mosaic Notes canvas with four notes and the daily planner](docs/screenshots/canvas-planner.png)

[Browse the feature screenshots](docs/SCREENSHOTS.md)

## Requirements

- Windows 10 version 2004 (build 19041) or later
- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js](https://nodejs.org/) 20.19+ or 22.12+ (build-time only, for the renderer)
- [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)

## Build and run

From the repository root:

```powershell
dotnet run --project MosaicNotes.csproj
```

This restores NuGet packages (including WebView2), runs `npm ci` when needed and `npm run build` under `renderer/`, copies the built UI into the output directory, then starts the application.

Build without launching:

```powershell
dotnet build MosaicNotes.csproj
```

Publish a Release output folder:

```powershell
dotnet publish MosaicNotes.csproj -c Release -o .\publish
```

Closing the main window hides the application to the notification area. Restore it from the tray icon, or select **Quit** in the tray menu to exit.

Star a note in its header to add it to **Starred notes** on the Quick Access edge tab. Select a starred note to open it in an always-on-top window. Use **+ New** to create a starred note. Settings lets you hide Quick Access or start the app in the notification area when you sign in to Windows.

## Local data

Workspace state and managed notes are stored under:

```text
%LOCALAPPDATA%\Mosaic Notes .NET
```

Contents include `workspace.json` (and `workspace.json.bak`), a `Notes` directory of `.mosaic` files, WebView2 profile data, and optional recovery snapshots. Set `MOSAIC_DOTNET_DATA` to override this path.

From the File menu you can open `.mosaic` notes; import `.txt`, `.md`, or `.html`; export the active note; and back up or restore canvas JSON. Imports are stored as managed notes in the Notes directory. Deleting a note in the app does not modify original files that were opened from other folders.

## Repository layout

| Path | Role |
|------|------|
| `MosaicNotes.csproj` | .NET project; builds the renderer and copies it to `ui/` |
| `Program.cs` | Entry point, single-instance mutex, tray session |
| `EditorWindow.cs` | WinForms host and WebView2 window |
| `Commands.cs` | Desktop bridge commands (load/save, import/export, detach, print) |
| `QuickAccess.cs` | Desktop edge tab, starred notes, and Windows sign-in setting |
| `Workspace.cs` | Workspace persistence, note files, backup/restore |
| `bridge.js` | Bridge between the WebView UI and the C# host |
| `renderer/` | Front end (Vite, TipTap, Gridstack); `npm run build` writes `renderer/dist` |
| `renderer/assets/icon.png` | App icon (PNG); also used as the in-app brandmark |
| `renderer/assets/icon.ico` | Windows application icon referenced by the project |
| `LICENSE` | Project license (MIT) |
| `THIRD_PARTY_NOTICES.md` | Licenses for bundled dependencies |

## License

Licensed under the [MIT License](LICENSE). Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
