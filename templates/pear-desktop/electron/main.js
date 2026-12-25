// The main process of a Pear desktop app: one window, and the Bare worker the page asks it to start. The worker holds the
// Hyperswarm node; this process only passes messages between it and the page, framed as the worker frames them.
const path = require('node:path')
const { app, BrowserWindow, ipcMain } = require('electron')
const FramedStream = require('framed-stream')
const PearRuntime = require('pear-runtime')

// The `upgrade` link of package.json, written again here: requiring package.json would put all of it in the page's bundle.
const UPGRADE = 'pear://no7osjqcurao58ppdwrmjywdj45fkh1p4c5r7yxm79q6qawxo1eo'

let window = null
let worker = null
let framed = null

function tell (event) {
  if (window !== null && !window.isDestroyed()) window.webContents.send('worker:event', event)
}

/**
 * Starts the worker once; false when one runs already. `topic` and `bootstrap` reach it as the two arguments it reads. After them go
 * `--no-updates` and the app's upgrade link, as Pear's own apps pass them, for a worker that starts `PearRuntime` itself.
 */
function startWorker (_event, options) {
  if (worker !== null) return false
  const topic = typeof options?.topic === 'string' ? options.topic : ''
  const bootstrap = typeof options?.bootstrap === 'string' ? options.bootstrap : ''
  worker = PearRuntime.run(require.resolve('../workers/main.js'), [topic, bootstrap, '--no-updates', UPGRADE])
  framed = new FramedStream(worker)
  framed.on('data', (data) => {
    try {
      tell(JSON.parse(data.toString()))
    } catch {
      tell({ type: 'error', text: 'the worker sent a frame that is no message' })
    }
  })
  worker.on('exit', (code) => {
    tell({ type: 'exit', code })
    worker = null
    framed = null
  })
  worker.on('error', (error) => tell({ type: 'error', text: error.message }))
  return true
}

function send (_event, text) {
  if (framed === null || typeof text !== 'string') return false
  framed.write(Buffer.from(JSON.stringify({ type: 'send', text })))
  return true
}

function open () {
  window = new BrowserWindow({
    width: 640,
    height: 520,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  window.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'))
}

ipcMain.handle('worker:start', startWorker)
ipcMain.handle('worker:send', send)

app.whenReady().then(open)
app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => { if (worker !== null) worker.destroy() })
