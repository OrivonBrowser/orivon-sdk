// The main process of the desktop app: Electron starts from this file, which package.json names as "main". In Orivon the same
// file runs in the page, before the page's own code, and the window it opens is the tab: orivon.json names it in "electron".
const { app, BrowserWindow, shell } = require('electron')
const path = require('node:path')
const remote = require('@electron/remote/main')

// On the desktop the page reaches what Electron keeps for this process, dialog and clipboard among it, through
// @electron/remote. In Orivon the page has them itself, and these two calls do nothing.
remote.initialize()

// While you edit, ELECTRON_RENDERER_URL names the address of Vite's dev server; without it the window loads the built page.
const served = process.env.ELECTRON_RENDERER_URL

// Whether an address is another site's. Such an address opens in the person's browser, never in this window.
function isOutside (url) {
  return /^https?:/.test(url) && !(served && url.startsWith(served))
}

function createWindow () {
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    webPreferences: {
      // The components import Node's modules and electron as they are written, so the page is given Node (nodeIntegration)
      // in the world its own code runs in (no contextIsolation). Whatever runs in this page can then do what the app can:
      // load only your own page in this window, and show anything else in an <iframe sandbox> or a <webview>.
      nodeIntegration: true,
      contextIsolation: false
    }
  })
  remote.enable(win.webContents)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isOutside(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!isOutside(url)) return
    event.preventDefault()
    shell.openExternal(url)
  })
  if (served) win.loadURL(served)
  else win.loadFile(path.join(__dirname, 'dist', 'index.html'))
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
