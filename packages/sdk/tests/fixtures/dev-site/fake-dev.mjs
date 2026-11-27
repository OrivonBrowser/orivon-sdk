// A dev server for the specs of `orivon-sdk dev`, started by the command under test as a project's `dev.command` would be.
// Flags: --port N, --host 127.0.0.1|::1, --record FILE (what it was started with, its pid and its parent's, as JSON, written before it listens),
// --witness PORT (a connection it holds open to the spec, so the spec learns from the socket closing that this process is
// gone), --child (starts a child of its own that holds one too), --no-listen (never listens), --exit-code N (ends at once),
// --stubborn (ignores SIGTERM). GET /__exit/N ends it with code N, GET /__kill/SIGNAME ends it with that signal. Everything it listens on is on loopback.
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const has = (name) => args.includes(name)

if (has('--exit-code')) process.exit(Number(value('--exit-code')))
if (has('--stubborn')) process.on('SIGTERM', () => undefined)

const witness = value('--witness')
if (witness !== undefined) connect({ host: '127.0.0.1', port: Number(witness) }).on('error', () => undefined)

if (has('--child')) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--no-listen', '--witness', witness, ...(has('--stubborn') ? ['--stubborn'] : [])], { stdio: 'ignore' })
  child.on('error', () => undefined)
}

/** Whether standard input ends at once, as it does when it is closed: waits for that, and says no after half a second. */
function inputEnds () {
  return new Promise((done) => {
    process.stdin.once('end', () => { done(true) })
    process.stdin.resume()
    setTimeout(() => { done(false) }, 500)
  })
}

if (has('--record')) {
  const stdinEnded = await inputEnds()
  writeFileSync(value('--record'), JSON.stringify({ pid: process.pid, ppid: process.ppid, cwd: process.cwd(), path: process.env.PATH, stdinEnded }))
}

const PAGE = '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>Dev</title>\n</head>\n<body>\n<div id="app"></div>\n<script>document.getElementById("app").textContent = "from the dev server"</script>\n</body>\n</html>\n'

if (has('--no-listen')) {
  setInterval(() => undefined, 60000)
} else {
  const server = createServer((req, res) => {
    const ending = /^\/__exit\/(\d+)$/.exec(req.url ?? '')
    if (ending !== null) {
      res.end('ending', () => { process.exit(Number(ending[1])) })
      return
    }
    const killing = /^\/__kill\/(SIG[A-Z]+)$/.exec(req.url ?? '')
    if (killing !== null) {
      res.end('killing', () => { process.kill(process.pid, killing[1]) })
      return
    }
    if ((req.url ?? '/').split('?')[0] === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(PAGE)
      return
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('not found')
  })
  server.listen(Number(value('--port')), value('--host') ?? '127.0.0.1', () => {
    process.stdout.write(`fake dev server listening on ${value('--port')}\n`)
    process.stderr.write('fake dev server error line\n')
  })
}
