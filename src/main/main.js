// Electron main process — the "backend" of the desktop app.
// Responsibilities right now (Step 1):
//   - Create the application window
//   - Let the renderer capture the screen via getDisplayMedia()
//
// In Electron, screen sources are discovered in the MAIN process (here) for
// security, then handed to the renderer. We wire that up with
// setDisplayMediaRequestHandler so the renderer can call
// navigator.mediaDevices.getDisplayMedia() like in a normal browser.

const { app, BrowserWindow, session, desktopCapturer } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'Remote Control (learning build)',
    webPreferences: {
      // preload is the secure bridge between main and renderer.
      preload: path.join(__dirname, 'preload.js'),
      // Keep these locked down — the renderer should not have raw Node access.
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // Uncomment to debug the renderer:
  // win.webContents.openDevTools();
}

app.whenReady().then(() => {
  // When the renderer asks to capture the screen, give it the primary screen.
  // (Later we can show a picker so the user chooses a screen or window.)
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    desktopCapturer.getSources({ types: ['screen'] }).then((sources) => {
      // sources[0] is the primary display. Grant it (no audio for now).
      callback({ video: sources[0], audio: false });
    });
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  // On macOS apps usually stay open; on Windows/Linux we quit.
  if (process.platform !== 'darwin') app.quit();
});
