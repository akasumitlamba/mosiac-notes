# Mosaic Notes for .NET

A local-first Windows desktop notebook and daily planner. Open multiple canvases, arrange rich-text notes, draw flowcharts, and detach notes into independent windows.

Mosaic Notes is a .NET 10 Windows Forms application. It uses Microsoft Edge WebView2 to display the editor and canvas. Vite bundles the interface at build time, so the desktop app runs without Node.js or a web server.

## Run from source

Install the .NET 10 SDK, Node.js 22.12 or newer, and the Microsoft Edge WebView2 Runtime on Windows. From the repository root, run:

```powershell
dotnet run --project MosaicNotes.csproj
```

The project restores the WebView2 package and builds the renderer. Open Mosaic Notes again from the notification area after closing the main window. Use **Quit** from the tray menu to exit.

## Local data

Mosaic Notes stores its workspace and managed notes under `%LOCALAPPDATA%\Mosaic Notes .NET`. Use the File menu to open `.mosaic` notes, import text and HTML, or restore a workspace backup. Imported files become managed notes. Use **Export** to save a copy to another location.
