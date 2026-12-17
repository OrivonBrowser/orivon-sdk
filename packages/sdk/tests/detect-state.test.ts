// What a Svelte 5 component keeps in `$state` and `$state.raw`: the variable is the cell, so the scanner follows the server or
// the socket the variable is given and each value the file assigns to it, as it follows a plain variable, in a `.svelte`
// component and in a `.svelte.ts` or `.svelte.js` module, which are the files Svelte reads runes in, and follows nothing it
// cannot be sure of.
import { describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { permissionsBlock } from '../src/detect/table.ts'
import { lineHolding, opened, reactHeldInUseRef, svelteHeldInState } from './detect-cells-fixtures.ts'
import { pageOf, projectOf, templateWith } from './docs-pages-support.ts'

const SERVER = 'http.createServer(() => undefined)'
const LISTEN = "'127.0.0.1')"
const HEAD = "import { onMount } from 'svelte'\nimport http from 'node:http'"
const MARKUP = '{#if url}\n  <p>Running at <a href={url}>{url}</a></p>\n{:else}\n  <p>Starting</p>\n{/if}\n'

/** A Svelte component whose script is `lines` after the imports `head` and a `url` of its own, with markup that reads `url`. */
function component (lines: readonly string[], head = HEAD, lang = ' lang="ts"', markup = MARKUP): string {
  return `<script${lang}>\n${head}\n\nlet url = $state('')\n${lines.join('\n')}\n</script>\n\n${markup}`
}

/** The same lines in a module of Svelte's own, a `.svelte.ts` or `.svelte.js` file that has no markup. */
const stateModule = (lines: readonly string[], head = HEAD): string => `${head}\n\nexport function useServer () {\n${lines.join('\n')}\n}\n`

/** Each way a component keeps a server in `$state`: what it gives the variable, what the mount hook assigns it, how it is read back. Every one listens on 8080 at its own line. */
const FORMS: Readonly<Record<string, readonly string[]>> = {
  'a $state the mount hook fills': [
    'let server = $state(null)',
    'onMount(() => {',
    `  server = ${SERVER}`,
    `  server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a $state with no value that the mount hook fills': [
    'let server = $state()',
    'onMount(() => {',
    `  server = ${SERVER}`,
    `  server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a $state given the server': [
    `let server = $state(${SERVER})`,
    'onMount(() => {',
    `  server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a const $state given the server': [
    `const server = $state(${SERVER})`,
    'onMount(() => {',
    `  server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a $state given a name that holds the server': [
    `const plain = ${SERVER}`,
    'let server = $state(plain)',
    'onMount(() => {',
    `  server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a $state.raw the mount hook fills': [
    'let server = $state.raw(null)',
    'onMount(() => {',
    `  server = ${SERVER}`,
    `  server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a $state.raw given the server': [
    `let server = $state.raw(${SERVER})`,
    'onMount(() => {',
    `  server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a $state filled when the component mounts, emptied when it goes': [
    'let server = $state(null)',
    'onMount(() => {',
    `  server = ${SERVER}`,
    `  server.listen(8080, ${LISTEN}`,
    '  return () => {',
    '    server.close()',
    '    server = null',
    '  }',
    '})'
  ],
  'a $state filled by a function the component calls': [
    'let server = $state(null)',
    'function open () {',
    `  server = ${SERVER}`,
    `  server.listen(8080, ${LISTEN}`,
    '}',
    'onMount(open)'
  ],
  'a $state filled where it is empty': [
    'let server = $state(null)',
    'onMount(() => {',
    `  server ??= ${SERVER}`,
    `  server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a $state given an object that holds the server': [
    `let state = $state({ server: ${SERVER} })`,
    'onMount(() => {',
    `  state.server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a $state given an object that the mount hook puts the server in': [
    'let state = $state({ server: null })',
    'onMount(() => {',
    `  state.server = ${SERVER}`,
    `  state.server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a name the state is read into': [
    'let server = $state(null)',
    'onMount(() => {',
    `  server = ${SERVER}`,
    '  const open = server',
    `  open.listen(8080, ${LISTEN}`,
    '})'
  ]
}

const listensAt = (text: string): string[] => [`http Server.listen [8080,"127.0.0.1"] ${String(lineHolding(text, '.listen('))}`]

describe('a server held in a Svelte $state', () => {
  for (const [name, lines] of Object.entries(FORMS)) {
    it(`${name} is listened on where the code calls listen, in a component in TypeScript and in JavaScript, and in a .svelte.ts and a .svelte.js module`, () => {
      for (const text of [component(lines), component(lines, HEAD, '')]) expect(opened(text, 'src/App.svelte'), text).toEqual(listensAt(text))
      const module = stateModule(lines)
      for (const file of ['src/server.svelte.ts', 'src/server.svelte.js']) expect(opened(module, file), `${file}\n${module}`).toEqual(listensAt(module))
    })
  }

  it('holds a socket as it holds a server: its connect is the use', () => {
    const lines = ['let socket = $state(null)', 'onMount(() => {', '  socket = new net.Socket()', "  socket.connect(6667, 'irc.libera.chat')", '})']
    const head = "import { onMount } from 'svelte'\nimport net from 'node:net'"
    for (const [text, file] of [[component(lines, head), 'src/App.svelte'], [stateModule(lines, head), 'src/chat.svelte.ts']] as const) {
      expect(opened(text, file), text).toEqual([`net Socket.connect [6667,"irc.libera.chat"] ${String(lineHolding(text, '.connect('))}`])
    }
  })

  it('is read in the markup too: a handler that fills the state and opens what it holds, and one that opens what the script put there', () => {
    const fills = component(['let server = $state(null)'], HEAD, ' lang="ts"', `<button onclick={() => {\n  server = ${SERVER}\n  server.listen(9000, ${LISTEN}\n}}>Open</button>\n`)
    expect(opened(fills, 'src/App.svelte'), fills).toEqual([`http Server.listen [9000,"127.0.0.1"] ${String(lineHolding(fills, '.listen('))}`])
    const opens = component([`let server = $state(${SERVER})`], HEAD, ' lang="ts"', `<button onclick={() => server.listen(9000, ${LISTEN}}>Open</button>\n`)
    expect(opened(opens, 'src/App.svelte'), opens).toEqual([`http Server.listen [9000,"127.0.0.1"] ${String(lineHolding(opens, '.listen('))}`])
  })

  it('is read through the name the code imports Node by: an alias, a namespace, a require', () => {
    const body = (call: string): string[] => ['let server = $state(null)', 'onMount(() => {', `  server = ${call}`, `  server.listen(8080, ${LISTEN}`, '})']
    const forms: readonly (readonly [string, string, string])[] = [
      ['an alias', "import { onMount } from 'svelte'\nimport { createServer as make } from 'node:http'", 'make(() => undefined)'],
      ['a namespace', "import { onMount } from 'svelte'\nimport * as node from 'node:http'", 'node.createServer(() => undefined)'],
      ['a require', "import { onMount } from 'svelte'\nconst http = require('node:http')", SERVER]
    ]
    for (const [name, head, call] of forms) {
      const text = component(body(call), head)
      expect(opened(text, 'src/App.svelte'), name).toEqual(listensAt(text))
    }
  })
})

describe('a server held in a field a class keeps in $state', () => {
  const head = "import net from 'node:net'"
  const field = (declaration: string, set: string): string => [
    head,
    '',
    'export class Chat {',
    `  ${declaration}`,
    '  open () {',
    `    ${set}`,
    "    this.socket.connect(6667, 'irc.libera.chat')",
    '  }',
    '}',
    ''
  ].join('\n')

  for (const [name, declaration, set] of [
    ['a $state field the method fills', 'socket = $state(null)', 'this.socket = new net.Socket()'],
    ['a $state.raw field the method fills', 'socket = $state.raw(null)', 'this.socket = new net.Socket()'],
    ['a $state field given the socket', 'socket = $state(new net.Socket())', ''],
    ['a field the constructor makes $state', 'socket\n  constructor () { this.socket = $state(null) }', 'this.socket = new net.Socket()']
  ] as const) {
    it(`${name} is connected where the method calls connect, in a .svelte.ts and a .svelte.js module`, () => {
      const text = field(declaration, set)
      for (const file of ['src/chat.svelte.ts', 'src/chat.svelte.js']) expect(opened(text, file), `${file}\n${text}`).toEqual([`net Socket.connect [6667,"irc.libera.chat"] ${String(lineHolding(text, '.connect('))}`])
    })
  }
})

describe('what is not followed', () => {
  const at = (text: string, file = 'src/App.svelte'): string[] => opened(text, file)
  const filled = (...extra: readonly string[]): string[] => ['let server = $state(null)', 'onMount(() => {', ...extra, `  server.listen(8080, ${LISTEN}`, '})']

  it('is a $state in a file Svelte reads no runes in: a plain module, a component of Vue', () => {
    const lines = filled(`  server = ${SERVER}`)
    expect(at(stateModule(lines), 'src/server.ts')).toEqual([])
    expect(at(stateModule(lines), 'src/server.js')).toEqual([])
    expect(at(stateModule(lines), 'src/server.svelte')).toEqual([])
    expect(at(`<script setup lang="ts">\n${HEAD}\n${lines.join('\n')}\n</script>\n<template><p>x</p></template>\n`, 'src/App.vue')).toEqual([])
  })

  it('is a $state the file declares itself', () => {
    expect(at(component(['const $state = (value) => value', ...filled(`  server = ${SERVER}`)]))).toEqual([])
  })

  it('is a variable that holds something else as well, because the reader cannot be sure what it holds', () => {
    expect(at(component(filled(`  server = ${SERVER}`, "  server = 'not a server'")))).toEqual([])
    expect(at(component(filled(`  server = ${SERVER}`, '  server = other')))).toEqual([])
  })

  it('is a value that passes through a function, or a copy of the state', () => {
    expect(at(component([`function make () { return ${SERVER} }`, ...filled('  server = make()')]))).toEqual([])
    expect(at(component(['let server = $state(null)', 'onMount(() => {', `  const copy = $state.snapshot(${SERVER})`, `  copy.listen(8080, ${LISTEN}`, '})']))).toEqual([])
  })

  it('is a variable that is written some way the reader does not read: an operator that is no plain assignment, a destructuring', () => {
    expect(at(component(filled(`  server = ${SERVER}`, '  server += 1')))).toEqual([])
    expect(at(component(['let server = $state(null)', 'onMount(() => {', '  ;[server] = [other]', `  server.listen(8080, ${LISTEN}`, '})']))).toEqual([])
  })
})

const web3sites = await pageOf('web3sites')

describe('the first example of the Web3sites page with its server in a $state', () => {
  const example = (framework: string, lang: string | null): string =>
    web3sites.fences.find((fence) => fence.variant?.example === 'FirstApp' && fence.variant.framework === framework && fence.variant.lang === lang)?.body ?? ''

  /** The Permissions block `start` prints for `text` written to `file` of the template of `framework`. */
  async function blockOf (framework: string, language: string | null, file: string, text: string): Promise<string[]> {
    const found = await detect(projectOf(templateWith(framework, language, file, text)))
    expect(found.warnings, 'nothing is left for the person to declare').toEqual([])
    return permissionsBlock(found.rows)
  }

  /** The lines of a block without the file and line each ends with. */
  const bare = (block: readonly string[]): string[] => block.map((line) => line.replace(/\s+\S+:\d+$/, ''))

  for (const lang of ['ts', 'js'] as const) {
    for (const holder of ['$state', '$state.raw'] as const) {
      it(`Svelte in ${lang} with the server in a ${holder}: the Permissions block names the line of the listen, as with a plain variable, and says what the React example's block says`, async () => {
        const plain = example('svelte', lang)
        const text = svelteHeldInState(plain, lang, holder)
        const language = lang === 'js' ? 'js' : null
        const wanted = (await blockOf('svelte', language, 'src/App.svelte', plain)).map((line) => line.replace(/:\d+$/, `:${String(lineHolding(text, '.listen('))}`))
        expect(wanted).toHaveLength(2)
        expect(wanted[1]).toMatch(/^ {2}net\.tcp\.listen\.local 8080 +accept connections on this device +\S+:\d+$/)
        const held = await blockOf('svelte', language, 'src/App.svelte', text)
        expect(held).toEqual(wanted)
        const react = await blockOf('react', null, 'src/App.tsx', reactHeldInUseRef(example('react', null)))
        expect(bare(held)).toEqual(bare(react))
      })
    }
  }
})
