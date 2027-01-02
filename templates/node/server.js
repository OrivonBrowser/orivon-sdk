// An ordinary Node.js server: `node server.js` runs it on your computer, and the built site runs the same file in the tab.
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const port = Number(process.env.PORT || 3000)

const server = http.createServer((request, response) => {
  response.setHeader('content-type', 'text/html; charset=utf-8')
  response.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')))
})

server.listen(port, () => console.log(`listening on http://localhost:${port}`))
