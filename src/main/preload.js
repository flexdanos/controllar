// Preload script — the secure bridge between the main process (Node.js) and
// the renderer (the web page). With contextIsolation on, the renderer cannot
// touch Node directly. Anything we want to expose, we expose explicitly here
// via contextBridge. Right now Step 1 needs nothing, but this file is where
// IPC calls (e.g. inject mouse input) will be safely exposed in later steps.

const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('app', {
  version: '0.1.0',
});
