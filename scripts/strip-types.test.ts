import { describe, expect, it } from 'vitest'
import { javascriptName, stripComponentTypes, stripTypes } from './strip-types.ts'

describe('stripTypes', () => {
  it('takes out annotations, assertions and the non-null mark, and leaves every line, comment and space of the code', () => {
    const source = [
      "import { useState } from 'react'",
      '',
      '// The count starts at zero',
      'export function Counter (start: number = 0): JSX.Element {',
      '  const [count, setCount] = useState<number>(start)',
      "  const root = document.getElementById('root')!",
      '  const label = String(count) as string',
      "  const options = { size: 2 } satisfies Record<string, number>",
      '  return <button onClick={() => setCount(count + 1)}>{label}</button>',
      '}',
      ''
    ].join('\n')
    expect(stripTypes(source, 'Counter.tsx')).toBe([
      "import { useState } from 'react'",
      '',
      '// The count starts at zero',
      'export function Counter (start = 0) {',
      '  const [count, setCount] = useState(start)',
      "  const root = document.getElementById('root')",
      '  const label = String(count)',
      '  const options = { size: 2 }',
      '  return <button onClick={() => setCount(count + 1)}>{label}</button>',
      '}',
      ''
    ].join('\n'))
  })

  it('takes out declarations of types whole, with the comment right above them, and type-only imports and specifiers', () => {
    const source = [
      '// The header stays',
      '',
      "import type { Plugin } from 'vite'",
      "import { type UserConfig, defineConfig } from 'vite'",
      "import { type A } from './a.ts'",
      '',
      '/** What a row holds */',
      'interface Row {',
      '  id: string',
      '}',
      'type Rows = Row[]',
      "export type { Row } from './row.ts'",
      'declare const injected: string',
      '',
      'export default defineConfig({})',
      ''
    ].join('\n')
    expect(stripTypes(source, 'vite.config.ts')).toBe([
      '// The header stays',
      '',
      "import { defineConfig } from 'vite'",
      '',
      'export default defineConfig({})',
      ''
    ].join('\n'))
  })

  it('takes out generics, optional marks, this parameters, implements and overloads', () => {
    const source = [
      'function first<T> (this: Window, items: T[], fallback?: T): T | undefined',
      'function first<T> (this: Window, items: T[], fallback?: T) {',
      '  return items[0] ?? fallback',
      '}',
      'class Store extends Map<string, number> implements Iterable<[string, number]> {',
      '  size2!: number',
      '}',
      'const pick = <T,>(value: T): T => value',
      ''
    ].join('\n')
    expect(stripTypes(source, 'a.tsx')).toBe([
      'function first (items, fallback) {',
      '  return items[0] ?? fallback',
      '}',
      'class Store extends Map {',
      '  size2',
      '}',
      'const pick = (value) => value',
      ''
    ].join('\n'))
  })

  it('names the .js or .jsx file a relative import of a TypeScript file finds in the twin, and leaves a package as it is', () => {
    const source = "import App from './App.tsx'\nimport { a } from '../lib/a.ts'\nexport * from './b.mts'\nconst later = import('./c.tsx')\nimport x from 'pkg/file.ts'\n"
    expect(stripTypes(source, 'main.tsx')).toBe("import App from './App.jsx'\nimport { a } from '../lib/a.js'\nexport * from './b.mjs'\nconst later = import('./c.jsx')\nimport x from 'pkg/file.ts'\n")
  })

  it('refuses what has no JavaScript form, by name and line', () => {
    expect(() => stripTypes('const a = 1\nenum Color { Red }\n', 'a.ts')).toThrow('a.ts:2: an enum has no JavaScript form')
    expect(() => stripTypes('namespace N { export const a = 1 }\n', 'a.ts')).toThrow('a namespace')
    expect(() => stripTypes('class A { constructor (private a: number) {} }\n', 'a.ts')).toThrow('a parameter property')
    expect(() => stripTypes('class A { private a = 1 }\n', 'a.ts')).toThrow('the modifier private')
    expect(() => stripTypes('const a = <number>b\n', 'a.ts')).toThrow('a type assertion')
  })

  it('leaves JavaScript as it is', () => {
    const source = "import { readFile } from 'node:fs/promises'\n\nexport async function load () {\n  return readFile('a.txt', 'utf8')\n}\n"
    expect(stripTypes(source, 'a.ts')).toBe(source)
  })
})

describe('stripComponentTypes', () => {
  it('takes the types out of each TypeScript script block of a Vue component and its lang, and leaves the template and every line', () => {
    const source = [
      '<script setup lang="ts">',
      "import { onMounted, shallowRef } from 'vue'",
      "import { router } from './router.ts'",
      '',
      'interface Row { id: string }',
      'const rows = shallowRef<Row[]>([])',
      "onMounted(() => { rows.value = [{ id: 'a' }] as Row[] })",
      '</script>',
      '',
      '<template>',
      '  <p v-for="row in rows" :key="row.id">{{ row.id }}</p>',
      '</template>',
      ''
    ].join('\n')
    expect(stripComponentTypes(source, 'src/App.vue')).toBe([
      '<script setup>',
      "import { onMounted, shallowRef } from 'vue'",
      "import { router } from './router.js'",
      '',
      'const rows = shallowRef([])',
      "onMounted(() => { rows.value = [{ id: 'a' }] })",
      '</script>',
      '',
      '<template>',
      '  <p v-for="row in rows" :key="row.id">{{ row.id }}</p>',
      '</template>',
      ''
    ].join('\n'))
  })

  it('does the same in a Svelte component, whose script is indented, and leaves a script block in JavaScript and the markup alone', () => {
    const source = "<script lang='ts' module>\n  export const name: string = 'a'\n</script>\n\n<script>\n  let count = $state(0)\n</script>\n\n<button onclick={() => count++}>{count}</button>\n"
    expect(stripComponentTypes(source, 'src/App.svelte')).toBe("<script module>\n  export const name = 'a'\n</script>\n\n<script>\n  let count = $state(0)\n</script>\n\n<button onclick={() => count++}>{count}</button>\n")
  })

  it('refuses what has no JavaScript form at the line of the component it stands on', () => {
    expect(() => stripComponentTypes('<template><p /></template>\n\n<script setup lang="ts">\nenum Color { Red }\n</script>\n', 'src/App.vue')).toThrow('src/App.vue:4: an enum has no JavaScript form')
  })
})

describe('javascriptName', () => {
  it('gives each TypeScript extension its JavaScript one, and leaves any other name', () => {
    expect(['src/main.tsx', 'vite.config.ts', 'a.mts', 'a.cts', 'index.html', 'a.d.ts.md'].map(javascriptName)).toEqual(['src/main.jsx', 'vite.config.js', 'a.mjs', 'a.cjs', 'index.html', 'a.d.ts.md'])
  })
})
