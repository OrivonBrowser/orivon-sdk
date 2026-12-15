// The dev server of the toy app's page, for the specs of `start` with `electron.start`: the files of the folder it runs in, on
// 127.0.0.1 at a port the system picks, each page with a tag that says it served it, a route answered with the first page, the address
// said once it listens, and its pid kept in `dev-server.pid`. No dependency.
const { readFile, writeFileSync } = require('node:fs')
const { createServer } = require('node:http')
const { extname, join, normalize, sep } = require('node:path')

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' }
const root = process.cwd()
writeFileSync(join(root, 'dev-server.pid'), String(process.pid))

const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url || '/').split('?')[0])
  const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path))
  if (!file.startsWith(root + sep)) {
    res.writeHead(403).end()
    return
  }
  const answer = (error, bytes, type) => {
    if (error) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('not found')
      return
    }
    const page = type === '.html'
    res.writeHead(200, { 'content-type': TYPES[type] || 'application/octet-stream', 'cache-control': 'no-store' })
    res.end(page ? bytes.toString('utf8').replace('<head>', '<head>\n  <meta name="generator" content="toy dev server">') : bytes)
  }
  readFile(file, (error, bytes) => {
    // A path with no file whose last part has no dot (a route of the page's router) is answered with the first page, as the dev
    // server of a single-page app answers it.
    if (error && !/\.[^/]*$/.test(path)) readFile(join(root, 'index.html'), (again, first) => { answer(again, first, '.html') })
    else answer(error, bytes, extname(file))
  })
})

server.listen(0, '127.0.0.1', () => {
  // The port is printed in bold, as a dev server writes it to a terminal.
  console.log(`toy dev server ready: http://127.0.0.1:\u001b[1m${server.address().port}\u001b[22m/`)
})
