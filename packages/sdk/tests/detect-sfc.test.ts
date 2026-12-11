// The scripts of a `.vue` and a `.svelte` file read in place: every character outside the component's own script blocks is
// blanked, so a use keeps the line and column of the file the developer wrote, and the `<webview>` tags of the template are
// uses of their own at the place of their `<`.
import { describe, expect, it } from 'vitest'
import { scanSource } from '../src/detect/scan.ts'
import { componentCode, isComponent } from '../src/detect/sfc.ts'

/** Line and column, from 1, of the first `needle` in `text`. */
function placeOf (text: string, needle: string): { line: number, column: number } {
  const before = text.slice(0, text.indexOf(needle)).split('\n')
  return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 }
}

/** The uses of a component as `module member line:column`. */
function usesOf (text: string, file: string): string[] {
  const code = componentCode(text, file)
  return [...scanSource(code.text, code.parseAs).uses, ...code.markup].map((use) => `${use.module} ${String(use.member)} ${String(use.line)}:${String(use.column)}`)
}

const at = (text: string, needle: string, offset = 0): string => {
  const { line, column } = placeOf(text, needle)
  return `${String(line)}:${String(column + offset)}`
}

describe('which files are components', () => {
  it('are .vue and .svelte files, and no other', () => {
    expect(['App.vue', 'src/App.svelte', 'Page.SVELTE'].map(isComponent)).toEqual([true, true, true])
    expect(['App.tsx', 'store.svelte.ts', 'vue.config.js', 'index.html'].map(isComponent)).toEqual([false, false, false, false])
  })
})

describe('a .vue file', () => {
  const VUE = [
    '<template>',
    '  <p v-if="a < b">{{ a<b }}</p>',
    '  <button @click="save(\'<script>\')">Save</button>',
    '  <!-- <script>import net from "node:net"</script> -->',
    '</template>',
    '',
    '<script lang="ts">',
    'export default { name: \'Notes\' }',
    '</script>',
    '',
    '<script setup lang="ts">',
    'import { ref } from \'vue\'',
    'import http from \'node:http\'',
    'const url = ref<string>(\'\')',
    'const server = http.createServer(() => undefined)',
    '  server.listen(8080)',
    '</script>',
    '',
    '<style scoped>',
    'p { color: red }',
    '</style>',
    ''
  ].join('\n')

  it('keeps the text of its script blocks where they are and blanks everything else, its line breaks kept', () => {
    const code = componentCode(VUE, 'src/App.vue')
    expect(code.text.length).toBe(VUE.length)
    expect(code.text.split('\n').length).toBe(VUE.split('\n').length)
    expect(code.text.split('\n')[7]).toBe('export default { name: \'Notes\' }')
    expect(code.text.split('\n')[12]).toBe('import http from \'node:http\'')
    expect(code.text).not.toContain('<template>')
    expect(code.text).not.toContain('color: red')
    expect(code.text).not.toContain('node:net')
  })

  it('is read as TypeScript when its scripts say lang="ts", so a type argument does not hide the call after it', () => {
    expect(componentCode(VUE, 'src/App.vue').parseAs).toBe('src/App.vue.ts')
    expect(usesOf(VUE, 'src/App.vue')).toEqual([
      `http null ${at(VUE, 'import http')}`,
      `http createServer ${at(VUE, 'createServer', 0)}`,
      `http Server.listen ${at(VUE, 'listen(8080)')}`
    ])
  })

  it('takes the language of each lang a script can say, and JavaScript where none is said', () => {
    const parsed = (open: string): string => componentCode(`${open}\nlet a = 1\n</script>\n`, 'A.vue').parseAs
    expect([parsed('<script>'), parsed('<script setup>'), parsed('<script lang="tsx">'), parsed('<script setup lang="jsx">'), parsed('<script lang=\'ts\'>')]).toEqual(['A.vue.js', 'A.vue.js', 'A.vue.tsx', 'A.vue.jsx', 'A.vue.ts'])
  })

  it('keeps two script blocks apart, so the first does not run on into the second', () => {
    const text = '<script>\nimport net from \'node:net\'\nconst host = \'irc.example.com\'\n</script>\n<script setup>\n(\'x\')\nnet.connect(6697, host)\n</script>\n'
    const code = componentCode(text, 'A.vue')
    expect(scanSource(code.text, code.parseAs).uses.find((use) => use.member === 'connect')).toMatchObject({ args: [6697, 'irc.example.com'], ...placeOf(text, 'connect(') })
  })

  it('has its <webview> tags as uses, at their <: a src written whole is the address, a bound one is none', () => {
    const text = [
      '<script setup>',
      'const url = \'https://example.com/\'',
      '</script>',
      '<template>',
      '  <div>',
      '    <webview src="https://app.example.com/start" />',
      '    <webview :src="url"></webview>',
      '  </div>',
      '</template>',
      ''
    ].join('\n')
    expect(componentCode(text, 'A.vue').markup).toEqual([
      { module: 'web', member: 'webview', args: ['https://app.example.com/start'], ...placeOf(text, '<webview src') },
      { module: 'web', member: 'webview', args: [null], ...placeOf(text, '<webview :src') }
    ])
  })

  it('reads a <template> of another language as text: no tag in it is markup', () => {
    const text = '<template lang="pug">\ndiv\n  <webview src="https://a.example.com"></webview>\n</template>\n<script setup>\n</script>\n<docs>\n<webview src="https://b.example.com"></webview>\n</docs>\n'
    expect(componentCode(text, 'A.vue').markup).toEqual([])
  })
})

describe('a .svelte file', () => {
  const SVELTE = [
    '<svelte:head>',
    '  <script src="https://cdn.example.com/x.js"></script>',
    '  <script>import fs from \'node:fs\'</script>',
    '</svelte:head>',
    '',
    '{#if a<b}',
    '  <button onclick={() => count > 1 && save("</script>")}>Save</button>',
    '{/if}',
    '',
    '<script module lang="ts">',
    '  export const PORT: number = 8080',
    '</script>',
    '',
    '<script lang="ts">',
    '  import http from \'node:http\'',
    '  let count = $state<number>(0)',
    '  http.createServer(() => undefined).listen(PORT)',
    '</script>',
    '',
    '<style>',
    '  button { color: red }',
    '</style>',
    ''
  ].join('\n')

  it('keeps its own two scripts and the expressions of its markup where they are, and not a script of <svelte:head> or a style', () => {
    const code = componentCode(SVELTE, 'src/App.svelte')
    expect(code.text.length).toBe(SVELTE.length)
    expect(code.text.split('\n')[10]).toBe('  export const PORT: number = 8080')
    expect(code.text.split('\n')[14]).toBe('  import http from \'node:http\'')
    expect(code.text.split('\n')[6]?.indexOf('() => count > 1 && save("</script>")')).toBe(SVELTE.split('\n')[6]?.indexOf('() => count'))
    expect(code.text).not.toContain('node:fs')
    expect(code.text).not.toContain('<button')
    expect(code.text).not.toContain('color: red')
    expect(code.parseAs).toBe('src/App.svelte.ts')
  })

  it('gives each use the line and column of the file, below markup that holds < and > in its expressions', () => {
    expect(usesOf(SVELTE, 'src/App.svelte')).toEqual([
      `http null ${at(SVELTE, 'import http')}`,
      `http createServer ${at(SVELTE, 'createServer')}`,
      `http Server.listen ${at(SVELTE, 'listen(PORT)')}`
    ])
    const code = componentCode(SVELTE, 'src/App.svelte')
    expect(scanSource(code.text, code.parseAs).uses.find((use) => use.member === 'Server.listen')?.args).toEqual([8080])
  })

  it('keeps a script below markup that leaves an element open, which no end tag of its own closes', () => {
    const text = '<ul>\n  <li>One\n  <li>Two\n</ul>\n<p>Notes\n\n<script>\n  import http from \'node:http\'\n</script>\n'
    expect(usesOf(text, 'A.svelte')).toEqual([`http null ${at(text, 'import http')}`])
  })

  it('takes lang="ts", lang="typescript" and type="text/typescript" as TypeScript', () => {
    const parsed = (open: string): string => componentCode(`${open}\nlet a = 1\n</script>\n`, 'A.svelte').parseAs
    expect([parsed('<script>'), parsed('<script lang="ts">'), parsed('<script lang="typescript">'), parsed('<script type="text/typescript">'), parsed('<script context="module">')]).toEqual(['A.svelte.js', 'A.svelte.ts', 'A.svelte.ts', 'A.svelte.ts', 'A.svelte.js'])
  })

  it('has its <webview> tags as uses: an address written whole, the text before a part an expression fills, none for an expression alone', () => {
    const text = [
      '<script>',
      '  let { path, url } = $props()',
      '</script>',
      '',
      '<webview src="https://app.example.com/"></webview>',
      '<div>',
      '  <webview src="https://docs.example.com/{path}" />',
      '  <webview src={url} />',
      '  <!-- <webview src="https://old.example.com/"> -->',
      '</div>',
      ''
    ].join('\n')
    expect(componentCode(text, 'A.svelte').markup).toEqual([
      { module: 'web', member: 'webview', args: ['https://app.example.com/'], ...placeOf(text, '<webview src="https://app') },
      { module: 'web', member: 'webview', args: [null], ...placeOf(text, '<webview src="https://docs'), notes: [{ head: 'https://docs.example.com/', built: true }] },
      { module: 'web', member: 'webview', args: [null], ...placeOf(text, '<webview src={url}') }
    ])
  })
})
