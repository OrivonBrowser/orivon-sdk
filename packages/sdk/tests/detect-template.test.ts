// The expressions of a `.vue` or `.svelte` template read as code where they stand: a call written only in the template is
// a use with the line and column of the file, a name means there what the component's script makes it mean, an expression
// that does not parse is left out while the rest of the file is read, and a template's own text and attribute strings are
// never code.
import { describe, expect, it } from 'vitest'
import { scanSource } from '../src/detect/scan.ts'
import { componentCode } from '../src/detect/sfc.ts'

/** Line and column, from 1, of `needle` in `text`, which holds it once. */
function placeOf (text: string, needle: string): string {
  const at = text.indexOf(needle)
  if (at === -1 || text.indexOf(needle, at + 1) !== -1) throw new Error(`${needle} is not once in the text`)
  const before = text.slice(0, at).split('\n')
  return `${String(before.length)}:${String((before.at(-1)?.length ?? 0) + 1)}`
}

/** The uses of a component, as `module member line:column`, with the arguments when `args`. */
function usesOf (text: string, file: string, args = false): string[] {
  const code = componentCode(text, file)
  const scanned = scanSource(code.text, code.parseAs, { template: code.template })
  return [...scanned.uses, ...code.markup].map((use) => `${use.module} ${String(use.member)} ${String(use.line)}:${String(use.column)}${args ? ` ${JSON.stringify(use.args)}` : ''}`)
}

/** The uses of members only: what a component's imports load is left out. */
const membersOf = (text: string, file: string, args = false): string[] => usesOf(text, file, args).filter((use) => !use.includes(' null '))

const VUE_SCRIPT = "<script setup lang=\"ts\">\nimport os from 'node:os'\nimport { app } from 'electron'\nconst notes: Record<string, string> = {}\n</script>\n"

/** A Vue component whose template holds `lines`, above its script. */
const vue = (lines: readonly string[]): string => `<template>\n  <main>\n${lines.map((line) => `    ${line}\n`).join('')}  </main>\n</template>\n\n${VUE_SCRIPT}`

const SVELTE_SCRIPT = "<script lang=\"ts\">\n  import os from 'node:os'\n  import { app } from 'electron'\n  let notes: Record<string, string> = $state({})\n</script>\n"

/** A Svelte component whose markup holds `lines`, below its script. */
const svelte = (lines: readonly string[]): string => `${SVELTE_SCRIPT}\n<main>\n${lines.map((line) => `  ${line}\n`).join('')}</main>\n`

/** For each syntax, a line with a call of Node's `os` and one with a call of Electron's `app`, each member named once in the file. */
const VUE_SYNTAX: readonly (readonly [string, string, string, string, string])[] = [
  ['{{ }}', '<p>{{ os.hostname() }}</p>', 'hostname', '<p>{{ app.getVersion() }}</p>', 'getVersion'],
  ['@', '<b @click="os.platform()">a</b>', 'platform', '<b @click.prevent="app.getName()">a</b>', 'getName'],
  ['v-on:', '<b v-on:click="os.homedir(); notes.a = \'1\'">a</b>', 'homedir', '<b v-on:click="() => app.getLocale()">a</b>', 'getLocale'],
  [':', '<b :title="os.uptime()">a</b>', 'uptime', '<b :class="{ ready: app.isReady(), wide: true }">a</b>', 'isReady'],
  ['v-bind:', '<b v-bind:title="os.arch()">a</b>', 'arch', '<b v-bind="{ title: app.getAppPath() }">a</b>', 'getAppPath'],
  ['v-if', '<b v-if="os.cpus().length > 1">a</b>', 'cpus', '<b v-if="app.isPackaged">a</b>', 'isPackaged'],
  ['v-else-if', '<b v-else-if="os.totalmem() < 1">a</b>', 'totalmem', '<b v-else-if="app.hasSingleInstanceLock()">a</b>', 'hasSingleInstanceLock'],
  ['v-show', '<b v-show="os.freemem()">a</b>', 'freemem', '<b v-show="app.isEmojiPanelSupported()">a</b>', 'isEmojiPanelSupported'],
  ['v-model', '<input v-model="notes[os.release()]">', 'release', '<input v-model.trim="notes[app.getPath(\'home\')]">', 'getPath'],
  ['v-html', '<b v-html="os.tmpdir()"></b>', 'tmpdir', '<b v-html="app.getSystemLocale()"></b>', 'getSystemLocale'],
  ['v-text', '<b v-text="os.type()"></b>', 'type', '<b v-text="app.getLocaleCountryCode()"></b>', 'getLocaleCountryCode'],
  ['v-for', '<b v-for="load in os.loadavg()" :key="load">{{ load }}</b>', 'loadavg', '<b v-for="(metric, index) of app.getAppMetrics()" :key="index">a</b>', 'getAppMetrics']
]

const SVELTE_SYNTAX: readonly (readonly [string, string, string, string, string])[] = [
  ['{expr}', '<p>{os.hostname()}</p>', 'hostname', '<p>{app.getVersion()}</p>', 'getVersion'],
  ['attribute {...}', '<b title={os.platform()}>a</b>', 'platform', '<b class={{ ready: app.getName(), wide: true }}>a</b>', 'getName'],
  ['{...} in a quoted attribute', '<b title="on {os.homedir()}">a</b>', 'homedir', '<b title="in {app.getLocale()}">a</b>', 'getLocale'],
  ['{#if}', '{#if os.uptime() > 1}<b>a</b>{/if}', 'uptime', '{#if app.isReady()}<b>a</b>{/if}', 'isReady'],
  ['{:else if}', '{#if notes.a}<b>a</b>{:else if os.arch()}<b>b</b>{/if}', 'arch', '{#if notes.b}<b>a</b>{:else if app.isPackaged}<b>b</b>{/if}', 'isPackaged'],
  ['{#each}', '{#each os.cpus() as cpu, index (index)}<b>{cpu.model}</b>{/each}', 'cpus', '{#each app.getAppMetrics() as metric}<b>{metric.pid}</b>{/each}', 'getAppMetrics'],
  ['{#await}', '{#await os.totalmem()}<b>a</b>{:then total}<b>{total}</b>{/await}', 'totalmem', '{#await app.whenReady() then}<b>a</b>{/await}', 'whenReady'],
  ['{@html}', '{@html os.tmpdir()}', 'tmpdir', '{@html app.getSystemLocale()}', 'getSystemLocale'],
  ['{@render}', '{@render row(os.release())}', 'release', '{@render row(app.getPath(\'home\'))}', 'getPath'],
  ['bind:', '<input bind:value={notes[os.type()]}>', 'type', '<input bind:value={notes[app.getLocaleCountryCode()]}>', 'getLocaleCountryCode'],
  ['use:', '<b use:tip={os.userInfo()}>a</b>', 'userInfo', '<b use:tip={app.getGPUFeatureStatus()}>a</b>', 'getGPUFeatureStatus'],
  ['on:', '<b on:click={() => os.loadavg()}>a</b>', 'loadavg', '<b on:click={() => app.focus()}>a</b>', 'focus']
]

describe('a call written in a Vue template', () => {
  for (const [syntax, node, nodeMember, electron, electronMember] of VUE_SYNTAX) {
    it(`in ${syntax} is a use at its line and column, of Node and of Electron`, () => {
      const text = vue([node, electron])
      expect(membersOf(text, 'App.vue')).toEqual([
        `os ${nodeMember} ${placeOf(text, `${nodeMember}(`)}`,
        `electron app.${electronMember} ${placeOf(text, electronMember)}`
      ])
    })
  }

  it('keeps the file as long as it was and each expression where it stands, and the script\'s uses where they were', () => {
    const text = vue(VUE_SYNTAX.flatMap(([, node, , electron]) => [node, electron]))
    const code = componentCode(text, 'App.vue')
    expect(code.text.length).toBe(text.length)
    expect(code.text.split('\n').length).toBe(text.split('\n').length)
    expect(code.text).toContain('os.hostname()')
    expect(code.text).not.toContain('<b')
    expect(usesOf(text, 'App.vue').filter((use) => use.includes(' null '))).toEqual([`os null ${placeOf(text, 'import os')}`, `electron null ${placeOf(text, 'import { app }')}`])
    expect(membersOf(text, 'App.vue')).toHaveLength(VUE_SYNTAX.length * 2)
  })

  it('across lines, at the line the call is written on', () => {
    const text = vue(['<button', '  @click="', '    notes.a = \'1\';', '    os.hostname()', '  "', '>a</button>'])
    expect(membersOf(text, 'App.vue')).toEqual([`os hostname ${placeOf(text, 'hostname')}`])
  })
})

describe('a call written in a Svelte template', () => {
  for (const [syntax, node, nodeMember, electron, electronMember] of SVELTE_SYNTAX) {
    it(`in ${syntax} is a use at its line and column, of Node and of Electron`, () => {
      const text = svelte([node, electron])
      expect(membersOf(text, 'App.svelte')).toEqual([
        `os ${nodeMember} ${placeOf(text, `${nodeMember}(`)}`,
        `electron app.${electronMember} ${placeOf(text, electronMember)}`
      ])
    })
  }

  it('in {#key}, {@const}, {@attach}, a spread and two expressions side by side', () => {
    const text = svelte([
      '{#key os.hostname()}<b>a</b>{/key}',
      '{#each [1] as one}{@const host = os.platform()}<b>{host}{one}</b>{/each}',
      '<b {@attach app.getName()} {...app.getLocale()}>a</b>',
      '<p>{os.arch()}{app.getVersion()}</p>'
    ])
    expect(membersOf(text, 'App.svelte')).toEqual([
      `os hostname ${placeOf(text, 'hostname')}`,
      `os platform ${placeOf(text, 'platform')}`,
      `electron app.getName ${placeOf(text, 'getName')}`,
      `electron app.getLocale ${placeOf(text, 'getLocale')}`,
      `os arch ${placeOf(text, 'arch')}`,
      `electron app.getVersion ${placeOf(text, 'getVersion')}`
    ])
  })
})

describe('a name in a template', () => {
  it('means in a Vue template what <script setup> makes it: an import renamed, a constant bound to a member', () => {
    const text = [
      '<script setup>',
      "import { writeFile as save } from 'node:fs/promises'",
      "import { clipboard } from 'electron'",
      "import os from 'node:os'",
      'const host = os.hostname',
      "let note = ''",
      '</script>',
      '<template>',
      '  <button @click="save(\'note.txt\', note)">Save</button>',
      '  <button @click="clipboard.writeText(note)">Copy</button>',
      '  <p>{{ host() }}</p>',
      '</template>',
      ''
    ].join('\n')
    expect(membersOf(text, 'App.vue', true)).toEqual([
      `os hostname ${placeOf(text, 'hostname')} []`,
      `fs/promises writeFile ${placeOf(text, 'save(\'')} ["note.txt",null]`,
      `electron clipboard.writeText ${placeOf(text, 'writeText')} [null]`,
      `os hostname ${placeOf(text, 'host()')} []`
    ])
  })

  it('in a Vue template beside a <script> and a <script setup> is what either declares', () => {
    const text = "<script>\nimport os from 'node:os'\nexport default { name: 'Notes' }\n</script>\n<script setup>\nimport { app } from 'electron'\n</script>\n<template>\n  <p>{{ os.hostname() }} {{ app.getName() }}</p>\n</template>\n"
    expect(membersOf(text, 'App.vue')).toEqual([`os hostname ${placeOf(text, 'hostname')}`, `electron app.getName ${placeOf(text, 'getName')}`])
  })

  it('in a Vue template without <script setup> is what setup() returns by that name, and never an import it does not return', () => {
    const text = [
      '<script>',
      "import { defineComponent } from 'vue'",
      "import fs from 'node:fs'",
      "import { clipboard } from 'electron'",
      'export default defineComponent({',
      '  setup () {',
      "    const os = require('node:os')",
      '    return { os, host: os.hostname, clipboard }',
      '  }',
      '})',
      '</script>',
      '<template>',
      '  <p>{{ os.platform() }} {{ host() }} {{ fs.readFileSync(\'a\') }}</p>',
      '  <button @click="clipboard.writeText(\'a\')">Copy</button>',
      '</template>',
      ''
    ].join('\n')
    expect(membersOf(text, 'App.vue')).toEqual([
      `os hostname ${placeOf(text, 'hostname')}`,
      `electron clipboard ${placeOf(text, 'clipboard }\n')}`,
      `os platform ${placeOf(text, 'platform')}`,
      `os hostname ${placeOf(text, 'host()')}`,
      `electron clipboard.writeText ${placeOf(text, 'writeText')}`
    ])
  })

  it('is a page global in a Svelte template, and never one in a Vue template, which reads only its component\'s names', () => {
    const inVue = '<script setup>\nconst url = \'https://example.com/\'\n</script>\n<template>\n  <b @click="fetch(url)">a</b>\n  <b>{{ navigator.clipboard.readText() }}</b>\n</template>\n'
    const inSvelte = '<script>\n  const url = \'https://example.com/\'\n</script>\n\n{#await fetch(url)}<b>a</b>{/await}\n'
    expect(usesOf(inVue, 'App.vue')).toEqual([])
    expect(usesOf(inSvelte, 'App.svelte', true)).toEqual([`web fetch ${placeOf(inSvelte, 'fetch')} ["https://example.com/"]`])
  })

  it('declared by a function of the expression itself is the function\'s own', () => {
    const text = vue(['<b @click="(os) => os.hostname()">a</b>', '<b @click="(event) => os.platform(event)">b</b>'])
    expect(membersOf(text, 'App.vue')).toEqual([`os platform ${placeOf(text, 'platform')}`])
  })
})

describe('an expression the parser cannot read', () => {
  it('is left out, and the expressions beside it and the script are still read', () => {
    const text = vue(['<p>{{ os.hostname( }}</p>', '<p>{{ os.platform() }}</p>', '<b @click="app.getName(]">a</b>', '<b @click="app.getLocale()">a</b>'])
    expect(membersOf(text, 'App.vue')).toEqual([`os platform ${placeOf(text, 'platform')}`, `electron app.getLocale ${placeOf(text, 'getLocale')}`])
    const loose = svelte(['<p>{os.hostname(}</p>', '<p>{os.platform()}</p>', '<b onclick={() => {app.getName()}>a</b>'])
    expect(membersOf(loose, 'App.svelte')).toEqual([`os platform ${placeOf(loose, 'platform')}`])
  })

  it('never reaches out of its own place, though it would parse there', () => {
    const text = vue(['<b @click="a)}; import net from \'node:net\'; net.connect(1, \'x\'); {(b">a</b>', '<b :title="0); os.hostname(); (0">b</b>'])
    expect(usesOf(text, 'App.vue')).toEqual([`os null ${placeOf(text, 'import os')}`, `electron null ${placeOf(text, 'import { app }')}`])
  })

  it('never throws, and leaves the script read: an expression, a tag or a block not closed', () => {
    for (const end of ['<p>{{ os.hostname()', '<b @click="os.hostname()', '<b @click=', '<p v-if']) {
      const text = `${VUE_SCRIPT}<template>\n  ${end}`
      expect(usesOf(text, 'App.vue')).toEqual([`os null ${placeOf(text, 'import os')}`, `electron null ${placeOf(text, 'import { app }')}`])
    }
    for (const end of ['{os.hostname()', '<b onclick={() => os.hostname()', '{#if os.hostname()', '{#each os.cpus() as']) {
      const text = `${SVELTE_SCRIPT}\n${end}`
      expect(usesOf(text, 'App.svelte')).toEqual([`os null ${placeOf(text, 'import os')}`, `electron null ${placeOf(text, 'import { app }')}`])
    }
  })
})

describe('what a template writes that is not code', () => {
  it('is its text and the strings of its attributes, in Vue and in Svelte', () => {
    const lines = ['<a title="fetch(\'https://example.com/\')" href="os.hostname()">os.platform() {app.getName()}</a>', '<b data-on="app.quit()" class="{{ os.arch() }}">a</b>']
    expect(membersOf(vue(lines), 'App.vue')).toEqual([])
    const svelteLines = ['<a title="fetch(\'https://example.com/\')" href="os.hostname()">os.platform()</a>', '<b data-on="app.quit()">a</b>']
    expect(membersOf(svelte(svelteLines), 'App.svelte')).toEqual([])
  })

  it('is what a Vue element with v-pre holds, and a comment, a style and a template of another language', () => {
    const text = vue(['<p v-pre :title="os.hostname()">{{ os.platform() }}<b @click="app.getName()">a</b></p>', '<!-- {{ os.arch() }} -->', '<p>{{ os.uptime() }}</p>'])
    expect(membersOf(text, 'App.vue')).toEqual([`os uptime ${placeOf(text, 'uptime')}`])
    const pug = `<template lang="pug">\np {{ os.hostname() }}\n</template>\n${VUE_SCRIPT}<style>\n.a { content: "{{ os.arch() }}" }\n</style>\n`
    expect(membersOf(pug, 'App.vue')).toEqual([])
  })
})
