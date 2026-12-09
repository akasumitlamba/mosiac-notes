(() => {
  if (location.origin !== 'https://mosaic-notes.local' || location.pathname !== '/index.html' || self !== top) return;
  const channel = chrome.webview;
  const pending = new Map();
  const events = new Map();
  let sequence = 0;

  channel.addEventListener('message', ({data}) => {
    if (data.name) {
      for (const callback of events.get(data.name) ?? []) callback(data.data);
      return;
    }
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if (data.error) request.reject(new Error(data.error));
    else request.resolve(data.result);
  });

  const invoke = command => (...args) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, {resolve, reject});
    try { channel.postMessage({id, command, args}); }
    catch (error) { pending.delete(id); reject(error); }
  });
  const subscribe = name => callback => {
    if (!events.has(name)) events.set(name, []);
    events.get(name).push(callback);
  };

  window.desktop = Object.freeze({
    ...Object.fromEntries([
      'load', 'ready', 'deleteNote', 'revealNote', 'notesFolder', 'importNote', 'exportNote',
      'backup', 'restore', 'checkpoint', 'print', 'windowChrome', 'windowTheme', 'chartEditing',
      'pinNote', 'detachNote', 'attachNote', 'windowControl', 'fullscreen', 'openLink', 'save', 'flushComplete',
      'openQuickNote', 'appPreferences', 'openStartupSettings'
    ].map(command => [command, invoke(command)])),
    onFlush: subscribe('flush'),
    onOpenFiles: subscribe('open-files'),
    onFileError: subscribe('file-error'),
    onNoteDeleted: subscribe('note-deleted'),
    onNoteUpdate: subscribe('note-update'),
    onAction: subscribe('action')
  });
})();
