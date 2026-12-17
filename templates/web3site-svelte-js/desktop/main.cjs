// The main process of the desktop app: Electron starts from this file, which package.json names as "main". In Orivon the same
// file runs in the page, before the page's own code, and the window it opens is the tab: orivon.json names it in "electron".
const { app, BrowserWindow, net, protocol, shell } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const remote = require('@electron/remote/main')

// On the desktop the page reaches what Electron keeps for this process, dialog and clipboard among it, through
// @electron/remote. In Orivon the page has them itself, and these two calls do nothing.
remote.initialize()

// A relative path, as in writeFile('note.txt', text), resolves in the folder of the app's own that app.getPath('userData') names, and
// not in the folder the app was started from. It is changed once the app is ready and before the window opens, so the page's process
// starts there; a folder that is not there leaves the app where it was started. In Orivon a relative path is in the site's private
// folder already, and a tab has no process.chdir.
function workInOwnFolder () {
  if (typeof process.chdir !== 'function') return
  try {
    process.chdir(app.getPath('userData'))
  } catch {
    // The folder is not there: the app stays in the folder it was started from.
  }
}

// The built page is served from dist/ by a scheme of the app's own. A page loaded from a file cannot run the module script Vite
// writes, and turning webSecurity off to let it would open the window to every file. A standard, secure scheme gives the page an
// origin and a secure page's powers. In Orivon the site is served as it is: these two calls do nothing there.
const SCHEME = 'app'
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
])
const built = path.join(__dirname, 'dist')

// What the scheme answers: the file of dist/ at the address's path, and 404 for a path that leaves dist/ or names no file there.
function serve (request) {
  const missing = () => new Response('Not found', { status: 404 })
  try {
    const { pathname } = new URL(request.url)
    const file = path.join(built, decodeURIComponent(pathname === '/' ? '/index.html' : pathname))
    const inside = path.relative(built, file)
    if (inside === '' || inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) return missing()
    return net.fetch(pathToFileURL(file).toString()).catch(missing)
  } catch {
    return missing()
  }
}

// While you edit, ELECTRON_RENDERER_URL names the address of Vite's dev server; without it the window loads the built page.
const served = process.env.ELECTRON_RENDERER_URL

// Whether an address is another site's. Such an address opens in the person's browser, never in this window; the app's own
// scheme is this window's.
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
  win.loadURL(served ?? `${SCHEME}://dist/index.html`)
}

app.whenReady().then(() => {
  workInOwnFolder()
  protocol.handle(SCHEME, serve)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
