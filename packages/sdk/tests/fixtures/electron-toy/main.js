const { app, BrowserWindow, ipcMain } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

ipcMain.handle('keep-note', (event, text) => {
  const file = path.join(app.getPath('userData'), 'note.txt')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  return fs.readFileSync(file, 'utf8')
})

ipcMain.on('ping', (event, count) => event.reply('pong', count + 1))

app.whenReady().then(() => {
  const win = new BrowserWindow({ webPreferences: { preload: path.join(__dirname, 'preload.js') } })
  win.webContents.on('did-finish-load', () => win.webContents.send('from-main', 'hello from main'))
  win.loadFile('index.html')
})
