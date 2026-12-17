// What a component keeps in a cell: the object Vue's `ref` and `shallowRef` and React's `useRef` make to hold one value, at
// `.value` or at `.current`. The scanner follows the server or the socket a cell holds as it follows a plain variable, through
// what the file gives the cell and what it assigns to its property, and follows nothing it cannot be sure of.
import { describe, expect, it } from 'vitest'
import { detect } from '../src/detect/index.ts'
import { scanSource } from '../src/detect/scan.ts'
import { componentCode, isComponent } from '../src/detect/sfc.ts'
import { permissionsBlock } from '../src/detect/table.ts'
import { lineHolding, reactHeldInUseRef, vueHeldIn } from './detect-cells-fixtures.ts'
import { pageOf, projectOf, templateWith } from './docs-pages-support.ts'

/** What the code of `file` opens, as `<module> <member> <args> <line>`: each listen of a server and each connect of a socket. */
function opened (text: string, file: string): string[] {
  const code = isComponent(file) ? componentCode(text, file) : { text, parseAs: file, template: undefined }
  return scanSource(code.text, code.parseAs, { template: code.template }).uses
    .filter((use) => use.member === 'Server.listen' || use.member === 'Socket.connect')
    .map((use) => `${use.module} ${use.member ?? ''} ${JSON.stringify(use.args)} ${String(use.line)}`)
}

const SERVER = 'http.createServer(() => undefined)'
const LISTEN = "'127.0.0.1')"
const HEAD = "import { onMounted, onUnmounted, ref, shallowRef } from 'vue'\nimport http from 'node:http'"
const TEMPLATE = '<template>\n  <p v-if="url">Running at <a :href="url">{{ url }}</a></p>\n  <p v-else>Starting</p>\n</template>\n'

/** A component of Vue whose script is `lines` after the imports `head` and a `url` of its own, with a template that reads `url`, or one that reads nothing. */
function component (lines: readonly string[], head = HEAD, template: 'reads' | 'nothing' = 'reads', lang = ' lang="ts"'): string {
  return `<script setup${lang}>\n${head}\n\nconst url = ref('')\n${lines.join('\n')}\n</script>\n\n${template === 'reads' ? TEMPLATE : '<template><p>ready</p></template>\n'}`
}

/** The same lines as a composable, a module of its own with no template. */
const composable = (lines: readonly string[], head = HEAD): string => `${head}\n\nexport function useServer () {\n${lines.join('\n')}\n}\n`

/** Each way a component holds a server in a cell: what it gives the cell, what the mount hook puts there, how it is read back. Every one listens on 8080 at its own line. */
const VUE_FORMS: Readonly<Record<string, readonly string[]>> = {
  'a shallowRef given the server': [
    `const server = shallowRef(${SERVER})`,
    'onMounted(() => {',
    `  server.value.listen(8080, ${LISTEN}`,
    '})',
    'onUnmounted(() => {',
    '  server.value.close()',
    '})'
  ],
  'a ref given the server': [
    `const server = ref(${SERVER})`,
    'onMounted(() => {',
    `  server.value.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a shallowRef given a name that holds the server': [
    `const plain = ${SERVER}`,
    'const server = shallowRef(plain)',
    'onMounted(() => {',
    `  server.value.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a shallowRef the mount hook fills': [
    'const server = shallowRef(null)',
    'onMounted(() => {',
    `  server.value = ${SERVER}`,
    `  server.value.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a ref the mount hook fills, and empties when the component goes': [
    'const server = ref()',
    'onMounted(() => {',
    `  server.value = ${SERVER}`,
    `  server.value.listen(8080, ${LISTEN}`,
    '})',
    'onUnmounted(() => {',
    '  server.value.close()',
    '  server.value = null',
    '})'
  ],
  'a ref given an object that holds the server': [
    `const state = ref({ server: ${SERVER} })`,
    'onMounted(() => {',
    `  state.value.server.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a name the cell is read into': [
    `const server = shallowRef(${SERVER})`,
    'onMounted(() => {',
    '  const open = server.value',
    `  open.listen(8080, ${LISTEN}`,
    '})'
  ],
  'a cell the function that opens it makes': [
    'function open () {',
    `  const server = shallowRef(${SERVER})`,
    `  server.value.listen(8080, ${LISTEN}`,
    '}',
    'onMounted(open)'
  ]
}

const listensAt = (text: string): string[] => [`http Server.listen [8080,"127.0.0.1"] ${String(lineHolding(text, '.listen('))}`]

describe('a server held in a Vue ref or shallowRef', () => {
  for (const [name, lines] of Object.entries(VUE_FORMS)) {
    it(`${name} is listened on where the component calls listen, in a component whose template reads names, in one whose template reads none, and in a module`, () => {
      for (const text of [component(lines), component(lines, HEAD, 'nothing'), component(lines, HEAD, 'reads', '')]) expect(opened(text, 'src/App.vue'), text).toEqual(listensAt(text))
      const module = composable(lines)
      expect(opened(module, 'src/useServer.ts'), module).toEqual(listensAt(module))
    })
  }

  it('is read through the name the code imports the cell by: an alias, a namespace, a default import, a require, or the name Nuxt imports where the file declares none', () => {
    const body = (call: string): string[] => [`const server = ${call}(${SERVER})`, 'onMounted(() => {', `  server.value.listen(8080, ${LISTEN}`, '})']
    const forms: readonly (readonly [string, string, string])[] = [
      ['an alias', "import { shallowRef as cell } from 'vue'\nimport http from 'node:http'", 'cell'],
      ['a namespace', "import * as Vue from 'vue'\nimport http from 'node:http'", 'Vue.shallowRef'],
      ['a default import', "import Vue from 'vue'\nimport http from 'node:http'", 'Vue.ref'],
      ['a require of the module', "const Vue = require('vue')\nconst http = require('node:http')", 'Vue.shallowRef'],
      ['a require of the name', "const { ref } = require('vue')\nconst http = require('node:http')", 'ref'],
      ['no import, as Nuxt writes it', "import http from 'node:http'", 'shallowRef']
    ]
    for (const [name, head, call] of forms) {
      const text = component(body(call), head)
      expect(opened(text, 'src/App.vue'), name).toEqual(listensAt(text))
    }
  })

  it('holds a socket as it holds a server: its connect is the use', () => {
    const lines = ['const socket = shallowRef(new net.Socket())', 'onMounted(() => {', "  socket.value.connect(6667, 'irc.libera.chat')", '})']
    for (const text of [component(lines, "import { onMounted, ref, shallowRef } from 'vue'\nimport net from 'node:net'"), composable(lines, "import { onMounted, shallowRef } from 'vue'\nimport net from 'node:net'")]) {
      expect(opened(text, text.startsWith('<script') ? 'src/App.vue' : 'src/socket.ts'), text).toEqual([`net Socket.connect [6667,"irc.libera.chat"] ${String(lineHolding(text, '.connect('))}`])
    }
  })
})

/** Each way a component holds a server in a `useRef`. */
const REACT_FORMS: Readonly<Record<string, readonly string[]>> = {
  'a useRef the effect fills': [
    'const server = useRef(null)',
    'useEffect(() => {',
    `  server.current = ${SERVER}`,
    `  server.current.listen(8080, ${LISTEN}`,
    '  return () => { server.current.close() }',
    '}, [])'
  ],
  'a useRef given the server': [
    `const server = useRef(${SERVER})`,
    'useEffect(() => {',
    `  server.current.listen(8080, ${LISTEN}`,
    '}, [])'
  ]
}

const reactFile = (lines: readonly string[], head = "import { useEffect, useRef } from 'react'\nimport http from 'node:http'"): string =>
  `${head}\n\nexport default function App () {\n${lines.map((line) => `  ${line}`).join('\n')}\n  return null\n}\n`

describe('a server held in a React useRef', () => {
  for (const [name, lines] of Object.entries(REACT_FORMS)) {
    it(`${name} is listened on where the component calls listen`, () => {
      const text = reactFile(lines)
      expect(opened(text, 'src/App.tsx'), text).toEqual(listensAt(text))
    })
  }

  it('is read through the name the code imports useRef by: an alias, React itself, a namespace, a require', () => {
    const lines = REACT_FORMS['a useRef given the server'] ?? []
    const forms: readonly (readonly [string, string, readonly string[]])[] = [
      ['an alias', "import { useEffect, useRef as keep } from 'react'\nimport http from 'node:http'", lines.map((line) => line.replace('useRef(', 'keep('))],
      ['React itself', "import React, { useEffect } from 'react'\nimport http from 'node:http'", lines.map((line) => line.replace('useRef(', 'React.useRef('))],
      ['a namespace', "import * as React from 'react'\nimport http from 'node:http'", lines.map((line) => line.replace('useRef(', 'React.useRef(').replace('useEffect(', 'React.useEffect('))],
      ['a require', "const { useEffect, useRef } = require('react')\nconst http = require('node:http')", lines]
    ]
    for (const [name, head, written] of forms) {
      const text = reactFile(written, head)
      expect(opened(text, 'src/App.jsx'), name).toEqual(listensAt(text))
    }
  })
})

describe('what is not followed', () => {
  const at = (text: string, file = 'src/App.vue'): string[] => opened(text, file)
  const reads = (lines: readonly string[], head = HEAD): string => component(lines, head)

  it('is a cell of a function the file declares itself, or of a module other than Vue and React', () => {
    expect(at(reads([`const ref = (value) => ({ value })`, `const server = ref(${SERVER})`, `server.value.listen(8080, ${LISTEN}`], "import http from 'node:http'"))).toEqual([])
    expect(at(reads([`const server = ref(${SERVER})`, `server.value.listen(8080, ${LISTEN}`], "import { ref } from './cells.ts'\nimport http from 'node:http'"))).toEqual([])
    expect(at(reactFile([`const server = useRef(${SERVER})`, `server.current.listen(8080, ${LISTEN}`], "import { useRef } from 'preact-like'\nimport http from 'node:http'"), 'src/App.tsx')).toEqual([])
  })

  it('is a type imported by that name, which the build erases', () => {
    expect(at(reads([`const server = ref(${SERVER})`, `server.value.listen(8080, ${LISTEN}`], "import type { ref } from 'vue'\nimport http from 'node:http'"))).toEqual([])
  })

  it('is a value `reactive` wraps, whose proxy the Frameworks page tells the code to keep a server out of', () => {
    expect(at(reads([`const state = reactive({ server: ${SERVER} })`, `state.server.listen(8080, ${LISTEN}`], "import { reactive } from 'vue'\nimport http from 'node:http'"))).toEqual([])
  })

  it('is a value that passes through a function: one that makes the server, one the cell is passed to, one that reads the cell', () => {
    expect(at(reads([`function make () { return ${SERVER} }`, 'const server = shallowRef(make())', `server.value.listen(8080, ${LISTEN}`]))).toEqual([])
    expect(at(reads([`function open (held) { held.value.listen(8080, ${LISTEN} }`, `open(shallowRef(${SERVER}))`]))).toEqual([])
    expect(at(reads([`const server = shallowRef(${SERVER})`, `unref(server).listen(8080, ${LISTEN}`, `toRaw(server.value).listen(8081, ${LISTEN}`]))).toEqual([])
  })

  it('is a cell that holds something else as well, or one the code gives another cell, because the reader cannot be sure what it holds', () => {
    expect(at(reads([`const server = ref(${SERVER})`, "server.value = 'not a server'", `server.value.listen(8080, ${LISTEN}`]))).toEqual([])
    const text = composable(['let server = shallowRef(null)', `server.value = ${SERVER}`, 'server = shallowRef(null)', `server.value.listen(8080, ${LISTEN}`])
    expect(at(text, 'src/useServer.ts')).toEqual([])
  })

  it('is a cell read by its name in a template, which Vue unwraps there; a plain variable read there is', () => {
    const button = '<template><button @click="server.listen(9000, \'127.0.0.1\')">Open</button></template>'
    const made = (server: string): string => component([`const server = ${server}`], HEAD, 'nothing').replace('<template><p>ready</p></template>', button)
    expect(at(made(SERVER))).toEqual([`http Server.listen [9000,"127.0.0.1"] ${String(lineHolding(made(SERVER), '.listen('))}`])
    expect(at(made(`shallowRef(${SERVER})`))).toEqual([])
  })
})

const page = await pageOf('web3sites')

describe('the first example of the Web3sites page with its server in a cell', () => {
  const example = (framework: string, lang: string | null): string =>
    page.fences.find((fence) => fence.variant?.example === 'FirstApp' && fence.variant.framework === framework && fence.variant.lang === lang)?.body ?? ''

  /** The Permissions block `start` prints for `text` written to `file` of the template of `framework`. */
  async function blockOf (framework: string, language: string | null, file: string, text: string): Promise<string[]> {
    const found = await detect(projectOf(templateWith(framework, language, file, text)))
    expect(found.warnings, 'nothing is left for the person to declare').toEqual([])
    return permissionsBlock(found.rows)
  }

  const held: readonly (readonly [string, string | null, string, string, (text: string) => string])[] = [
    ['vue', 'ts', 'src/App.vue', 'a shallowRef', (text) => vueHeldIn(text, 'shallowRef')],
    ['vue', 'ts', 'src/App.vue', 'a ref', (text) => vueHeldIn(text, 'ref')],
    ['vue', 'js', 'src/App.vue', 'a shallowRef', (text) => vueHeldIn(text, 'shallowRef')],
    ['vue', 'js', 'src/App.vue', 'a ref', (text) => vueHeldIn(text, 'ref')],
    ['react', null, 'src/App.tsx', 'a useRef', reactHeldInUseRef]
  ]
  for (const [framework, lang, file, holder, hold] of held) {
    it(`${framework}${lang === null ? '' : ` in ${lang}`} with the server in ${holder}: the Permissions block names the line of the listen, as with a plain variable`, async () => {
      const plain = example(framework, lang)
      const text = hold(plain)
      const language = lang === 'js' ? 'js' : null
      const wanted = (await blockOf(framework, language, file, plain)).map((line) => line.replace(/:\d+$/, `:${String(lineHolding(text, '.listen('))}`))
      expect(wanted).toHaveLength(2)
      expect(wanted[1]).toMatch(/^ {2}net\.tcp\.listen\.local 8080 +accept connections on this device +\S+:\d+$/)
      expect(await blockOf(framework, language, file, text)).toEqual(wanted)
    })
  }
})
