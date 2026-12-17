// A plain variable the code declares empty (no value, `null`, `undefined` or `void 0`) and gives a server or a socket later:
// the scanner follows what the file assigns it with `=`, `||=` or `??=`, wherever in the file the assignment stands (a function,
// a callback, another function than the one that listens), in a script, a React component, a Vue component and a Svelte component
// alike, as it follows a variable that is assigned once. It follows nothing it cannot be sure of: a variable that also holds
// another value, a value a function returns, a write it does not read (`+=`, `++`, a destructuring, a `for` loop's target).
import { describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { scanSource } from '../src/detect/scan.ts'
import { componentCode, isComponent } from '../src/detect/sfc.ts'
import { projectOf } from './adapter-support.ts'
import { lineHolding } from './detect-cells-fixtures.ts'
import { siteFiles } from './detect-site-support.ts'

const MEMBERS = new Set(['Server.listen', 'Socket.connect', 'Socket.bind'])
const HEAD = "import http from 'node:http'\nimport net from 'node:net'\nimport dgram from 'node:dgram'"
const SERVER = 'http.createServer(() => undefined)'
const LISTEN = "server.listen(8080, '127.0.0.1')"

/** What the code of `file` opens, as `<module> <member> <args> <line>`: each listen of a server, connect of a socket and bind of a datagram socket. */
function opened (text: string, file: string): string[] {
  const code = isComponent(file) ? componentCode(text, file) : { text, parseAs: file, template: undefined }
  return scanSource(code.text, code.parseAs, { template: code.template }).uses
    .filter((use) => MEMBERS.has(use.member ?? ''))
    .map((use) => `${use.module} ${use.member ?? ''} ${JSON.stringify(use.args)} ${String(use.line)}`)
}

/** `lines` as the script of a file of each kind a framework reads, after `HEAD`. */
const WRAPPED: Readonly<Record<string, (lines: string) => string>> = {
  'src/main.js': (lines) => `${HEAD}\n${lines}\n`,
  'src/App.tsx': (lines) => `import { useEffect } from 'react'\n${HEAD}\n\nexport default function App () {\n${lines}\n  useEffect(() => undefined, [])\n  return null\n}\n`,
  'src/App.vue': (lines) => `<script setup lang="ts">\n${HEAD}\n${lines}\n</script>\n\n<template><p>x</p></template>\n`,
  'src/App.svelte': (lines) => `<script lang="ts">\n${HEAD}\n${lines}\n</script>\n\n<p>x</p>\n`
}

/** Each way the code gives an empty variable a server or a socket, with what each opens. */
const FORMS: readonly { name: string, lines: readonly string[], opens: readonly [needle: string, module: string, member: string, args: string][] }[] = [
  {
    name: 'a null a function fills',
    lines: ['let server = null', 'function start () {', `  server = ${SERVER}`, `  ${LISTEN}`, '}'],
    opens: [[LISTEN, 'http', 'Server.listen', '[8080,"127.0.0.1"]']]
  },
  {
    name: 'a variable declared with no value',
    lines: ['let server', 'function start () {', `  server = ${SERVER}`, `  ${LISTEN}`, '}'],
    opens: [[LISTEN, 'http', 'Server.listen', '[8080,"127.0.0.1"]']]
  },
  {
    name: 'an undefined',
    lines: ['let server = undefined', 'function start () {', `  server = ${SERVER}`, `  ${LISTEN}`, '}'],
    opens: [[LISTEN, 'http', 'Server.listen', '[8080,"127.0.0.1"]']]
  },
  {
    name: 'a var that void 0 empties',
    lines: ['var server = void 0', 'function start () {', `  server = ${SERVER}`, `  ${LISTEN}`, '}'],
    opens: [[LISTEN, 'http', 'Server.listen', '[8080,"127.0.0.1"]']]
  },
  {
    name: 'a variable filled in one function and opened in another',
    lines: ['let server = null', `function make () { server = ${SERVER} }`, `function open () { ${LISTEN} }`],
    opens: [[LISTEN, 'http', 'Server.listen', '[8080,"127.0.0.1"]']]
  },
  {
    name: 'a variable filled in a callback',
    lines: ['let server = null', 'setTimeout(() => {', `  server = ${SERVER}`, `  ${LISTEN}`, '}, 0)'],
    opens: [[LISTEN, 'http', 'Server.listen', '[8080,"127.0.0.1"]']]
  },
  {
    name: 'a variable filled with ||=',
    lines: ['let server = null', 'function start () {', `  server ||= ${SERVER}`, `  ${LISTEN}`, '}'],
    opens: [[LISTEN, 'http', 'Server.listen', '[8080,"127.0.0.1"]']]
  },
  {
    name: 'a variable filled with ??=',
    lines: ['let server = null', 'function start () {', `  server ??= ${SERVER}`, `  ${LISTEN}`, '}'],
    opens: [[LISTEN, 'http', 'Server.listen', '[8080,"127.0.0.1"]']]
  },
  {
    name: 'a variable given the same kind of server twice, and emptied between',
    lines: ['let server = null', 'function start () {', `  server = ${SERVER}`, `  ${LISTEN}`, '}', 'function stop () {', '  server = null', '}', `function again () { server = ${SERVER} }`],
    opens: [[LISTEN, 'http', 'Server.listen', '[8080,"127.0.0.1"]']]
  },
  {
    name: 'a variable given a name that holds the server',
    lines: [`const plain = ${SERVER}`, 'let server = null', 'function start () {', '  server = plain', `  ${LISTEN}`, '}'],
    opens: [[LISTEN, 'http', 'Server.listen', '[8080,"127.0.0.1"]']]
  },
  {
    name: 'a socket the code connects',
    lines: ['let socket = null', 'function start () {', '  socket = new net.Socket()', "  socket.connect(6667, 'irc.libera.chat')", '}'],
    opens: [["socket.connect(6667", 'net', 'Socket.connect', '[6667,"irc.libera.chat"]']]
  },
  {
    name: 'a datagram socket the code binds',
    lines: ['let socket = null', 'function start () {', "  socket = dgram.createSocket('udp4')", '  socket.bind(6881)', '}'],
    opens: [['socket.bind(6881)', 'dgram', 'Socket.bind', '[6881]']]
  }
]

describe('an empty variable given a server or a socket later', () => {
  for (const { name, lines, opens } of FORMS) {
    for (const [file, wrap] of Object.entries(WRAPPED)) {
      it(`${name}, in ${file}`, () => {
        const text = wrap(lines.map((line) => (file === 'src/main.js' ? line : `  ${line}`)).join('\n'))
        expect(opened(text, file)).toEqual(opens.map(([needle, module, member, args]) => `${module} ${member} ${args} ${String(lineHolding(text, needle))}`))
      })
    }
  }

  it('is a row of the Permissions block at the line of the listen, and the manifest declares the port', async () => {
    const main = `${HEAD}\nlet server = null\nfunction start () {\n  server = ${SERVER}\n  ${LISTEN}\n}\nstart()\n`
    const found = await detect(projectOf(siteFiles(main)))
    expect(found.rows.map((row) => `${row.permission} ${row.value ?? ''} ${row.file}:${String(row.line)}`)).toEqual(['net.tcp.listen.local 8080 main.js:7'])
    expect(found.capabilities).toEqual({ net: { tcp: { listen: { local: ['8080'] } } } })
    expect(found.warnings).toEqual([])
  })
})

describe('what is not followed', () => {
  const at = (...lines: readonly string[]): string[] => opened(WRAPPED['src/main.js']?.(lines.join('\n')) ?? '', 'src/main.js')

  it('is a variable that holds something else as well, because the reader cannot be sure what it holds', () => {
    expect(at('let server = null', `server = ${SERVER}`, "server = 'not a server'", LISTEN)).toEqual([])
    expect(at('let server = null', `server = ${SERVER}`, 'server = other', LISTEN)).toEqual([])
  })

  it('is a variable given two kinds of server', () => {
    expect(at('let server = null', `server = ${SERVER}`, 'server = net.createServer()', LISTEN)).toEqual([])
  })

  it('is a value that passes through a function', () => {
    expect(at(`function make () { return ${SERVER} }`, 'let server = null', 'server = make()', LISTEN)).toEqual([])
  })

  it('is a variable the code never gives a value in the file', () => {
    expect(at('let server = null', LISTEN)).toEqual([])
  })

  it('is a variable written some way the reader does not read: an operator that is no plain assignment, a destructuring, a for loop\'s target, a second var', () => {
    expect(at('let server = null', `server = ${SERVER}`, 'server += 1', LISTEN)).toEqual([])
    expect(at('let server = null', `server = ${SERVER}`, 'server++', LISTEN)).toEqual([])
    expect(at('let server = null', `server = ${SERVER}`, ';[server] = [other]', LISTEN)).toEqual([])
    expect(at('let server = null', `server = ${SERVER}`, ';({ server } = other)', LISTEN)).toEqual([])
    expect(at('let server = null', `server = ${SERVER}`, 'for (server of others) { break }', LISTEN)).toEqual([])
    expect(at('var server = null', `server = ${SERVER}`, 'var server = other', LISTEN)).toEqual([])
  })

  it('is a variable another function of the file shadows with a name of its own', () => {
    expect(at('let server = null', `function make () { let server = ${SERVER}; return server }`, `function open () { ${LISTEN} }`)).toEqual([])
  })

  it('leaves a variable that is given a server where it is declared as it was: followed, whatever it is given later', () => {
    const listen = lineHolding(WRAPPED['src/main.js']?.(`let server = ${SERVER}\nserver = other\n${LISTEN}`) ?? '', LISTEN)
    expect(at(`let server = ${SERVER}`, 'server = other', LISTEN)).toEqual([`http Server.listen [8080,"127.0.0.1"] ${String(listen)}`])
  })
})
