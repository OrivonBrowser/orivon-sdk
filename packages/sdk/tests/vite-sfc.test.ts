// A Vue and a Svelte project on their own Vite and plugin, with the real shim: a component that imports `node:http` and a
// CommonJS package that requires `events`, through `build` and `start`. Each gets the shim's modules, one copy of each and no
// stand-in, where Vite alone leaves a stand-in. It runs where the environment names a shim that is built (`ORIVON_SHIM_ROOT`)
// and a `node_modules` that holds Vite, Vue, Svelte and their plugins (`ORIVON_SDK_FIXTURE_MODULES`), and is skipped elsewhere.
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { FIXTURE_MODULES_VARIABLE, builtShim, folderOf } from './adapter-support.ts'
import { run } from './bundle-support.ts'
import { start } from './dev-site-support.ts'

const shim = builtShim()
const PACKAGES = ['vite', 'vue', '@vitejs/plugin-vue', 'svelte', '@sveltejs/vite-plugin-svelte']
const named = process.env[FIXTURE_MODULES_VARIABLE]
const modules = named !== undefined && named !== '' && PACKAGES.every((name) => existsSync(join(named, name, 'package.json'))) ? realpathSync(named) : undefined
const missing = [shim === undefined ? 'no built shim: set ORIVON_SHIM_ROOT' : '', modules === undefined ? `no Vite, Vue and Svelte: set ${FIXTURE_MODULES_VARIABLE}` : ''].filter((why) => why !== '').join('; ')

const STAND_INS = ['__vite-browser-external', 'browser-external:', 'externalized for browser compatibility']
/** A sentence of the `events` module the shim carries: once in a build that holds one copy of it. */
const EVENTS_COPY = 'Possible EventEmitter memory leak detected'

interface Framework { plugin: string, config: string, main: string, file: string, component: string }

const FRAMEWORKS: Readonly<Record<'vue' | 'svelte', Framework>> = {
  vue: {
    plugin: '@vitejs/plugin-vue',
    config: "import { defineConfig } from 'vite'\nimport vue from '@vitejs/plugin-vue'\n\nexport default defineConfig({ plugins: [vue()] })\n",
    main: "import { createApp } from 'vue'\nimport App from './App.vue'\n\ncreateApp(App).mount('#app')\n",
    file: 'src/App.vue',
    component: [
      '<script setup lang="ts">',
      "import { onMounted, onUnmounted, ref } from 'vue'",
      "import http from 'node:http'",
      "import dep from 'cjs-dep'",
      '',
      "const url = ref('')",
      'const server = http.createServer((_request, response) => {',
      '  response.end(dep.kind)',
      '})',
      '',
      "onMounted(() => { server.listen(8080, '127.0.0.1', () => { url.value = 'http://127.0.0.1:8080' }) })",
      'onUnmounted(() => { server.close() })',
      '</script>',
      '',
      '<template>',
      '  <p>{{ url }}</p>',
      '</template>',
      ''
    ].join('\n')
  },
  svelte: {
    plugin: '@sveltejs/vite-plugin-svelte',
    config: "import { defineConfig } from 'vite'\nimport { svelte } from '@sveltejs/vite-plugin-svelte'\n\nexport default defineConfig({ plugins: [svelte()] })\n",
    main: "import { mount } from 'svelte'\nimport App from './App.svelte'\n\nmount(App, { target: document.getElementById('app')! })\n",
    file: 'src/App.svelte',
    component: [
      '<script lang="ts">',
      "  import { onMount } from 'svelte'",
      "  import http from 'node:http'",
      "  import dep from 'cjs-dep'",
      '',
      "  let url = $state('')",
      '',
      '  onMount(() => {',
      '    const server = http.createServer((_request, response) => {',
      '      response.end(dep.kind)',
      '    })',
      "    server.listen(8080, '127.0.0.1', () => { url = 'http://127.0.0.1:8080' })",
      '    return () => server.close()',
      '  })',
      '</script>',
      '',
      '<p>{url}</p>',
      ''
    ].join('\n')
  }
}

function projectOf (framework: 'vue' | 'svelte'): string {
  const made = FRAMEWORKS[framework]
  const root = folderOf({
    'index.html': '<!doctype html>\n<html><head><title>t</title></head><body><div id="app"></div><script type="module" src="/src/main.ts"></script></body></html>\n',
    'src/main.ts': made.main,
    [made.file]: made.component,
    'vite.config.ts': made.config,
    'orivon.json': JSON.stringify({ framework }),
    'package.json': JSON.stringify({ name: `acme-${framework}`, version: '1.0.0', type: 'module', dependencies: { 'cjs-dep': '1.0.0' } }),
    'node_modules/cjs-dep/package.json': '{ "name": "cjs-dep", "version": "1.0.0", "main": "index.js" }',
    'node_modules/cjs-dep/index.js': "const events = require('events')\nmodule.exports = { kind: typeof events.EventEmitter }\n"
  })
  for (const name of ['vite', framework, made.plugin]) {
    mkdirSync(dirname(join(root, 'node_modules', name)), { recursive: true })
    symlinkSync(join(modules as string, name), join(root, 'node_modules', name), 'junction')
  }
  return root
}

const scripts = (folder: string): string => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js')).map((name) => readFileSync(join(folder, name), 'utf8')).join('\n')
const count = (text: string, part: string): number => text.split(part).length - 1

describe.skipIf(missing !== '')(`a Vue and a Svelte project on Vite with the real shim (${missing === '' ? 'found' : missing})`, () => {
  const env = { PATH: dirname(process.execPath), ORIVON_SHIM_ROOT: shim as string }

  describe.each(['vue', 'svelte'] as const)('%s', (framework) => {
    it('builds with one copy of the shim\'s events for the component and the package, no stand-in and no require(, where Vite alone leaves a stand-in', async () => {
      const root = projectOf(framework)
      const vite = await import(pathToFileURL(join(root, 'node_modules/vite/dist/node/index.js')).href) as { build (config: object): Promise<unknown> }
      await vite.build({ root, logLevel: 'silent', build: { outDir: join(root, 'plain') } })
      const plain = scripts(join(root, 'plain'))
      expect(STAND_INS.some((standIn) => plain.includes(standIn))).toBe(true)
      expect(count(plain, EVENTS_COPY)).toBe(0)

      const built = await run(root, env, 'build')
      expect(built.err).toEqual([])
      expect(built.code).toBe(0)
      const code = scripts(join(root, 'dist'))
      for (const standIn of STAND_INS) expect(code, standIn).not.toContain(standIn)
      expect(code).not.toMatch(/\brequire\(["'](?:node:)?(?:events|http)["']\)/)
      expect(count(code, EVENTS_COPY)).toBe(1)
    }, 120_000)

    it('starts: the component asks for the shim\'s http, and the package Vite bundles ahead of time for the same events the page has, holding no copy', async () => {
      const root = projectOf(framework)
      const started = await start(root, [], { quietMs: 50 }, { env })
      expect(await started.line((line) => line.startsWith('Web3site ready'))).toBe(`Web3site ready: open http://127.0.0.1:${String(started.port)} in Orivon`)
      const at = `http://127.0.0.1:${String(started.port)}`
      const component = await (await fetch(`${at}/${FRAMEWORKS[framework].file}`)).text()
      expect(component).toContain('dist/node/http.js')
      for (const standIn of STAND_INS) expect(component, standIn).not.toContain(standIn)
      const bundled = /["'](\/node_modules\/\.vite\/deps\/cjs-dep\.js[^"']*)["']/.exec(component)?.[1]
      expect(bundled).toBeDefined()
      const dep = await (await fetch(`${at}${bundled as string}`)).text()
      expect(dep).toContain('dist/node/events.js')
      expect(dep).not.toContain(EVENTS_COPY)
      for (const standIn of STAND_INS) expect(dep, standIn).not.toContain(standIn)
      expect(await started.stop()).toBe(0)
    }, 120_000)
  })
})
