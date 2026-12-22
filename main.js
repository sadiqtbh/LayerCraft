// LayerCraft — Electron main process.
// Developer: Yeasin Arafat Sadiq — https://www.sadiqtbh.dev
// 100% offline: no telemetry, no accounts, no network requests, no AI models.
const { app, BrowserWindow, dialog, shell } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: 'LayerCraft — by Yeasin Arafat Sadiq',
    backgroundColor: '#10131c',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(www\.)?(sadiqtbh\.dev|layercraft\.pics)/.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Exports and project saves go through a real save dialog.
  win.webContents.session.on('will-download', (event, item) => {
    const filename = item.getFilename();
    const chosen = dialog.showSaveDialogSync(win, { defaultPath: filename });
    if (!chosen) { event.preventDefault(); return; }
    item.setSavePath(chosen);
  });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
