// What `check` and `build` say of the build of each framework `init` knows: the strings its scripts and pages hold, copied small from a build of
// a project nobody had edited (the versions are in each row). A developer reads every line as theirs, so a line about what the framework wrote
// itself, and cannot change, is a line that teaches them to ignore the rest.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { LIBRARY_ADDRESSES } from '../src/framework-addresses.ts'
import { hint, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import { reachRules } from '../src/rules/reach.ts'
import * as words from '../src/words.ts'
import { CONFIG, REAL, TABLE, memorySite } from './support.ts'

const MANIFEST = { orivonApiVersion: 0, id: 'com.example.site', name: 'Site', version: '1.0.0', entry: 'index.html' }

function reach (files: Record<string, string>): Finding[] {
  return reachRules({ manifest: { ...MANIFEST }, site: memorySite(files), config: CONFIG, target: REAL, entries: TABLE, definedHere: new Set<string>() })
}

/** What the script of a build holds that names an address: each shape as the build wrote it, joined as a bundle joins them. */
const SCRIPTS: Record<string, { build: string, shapes: string[] }> = {
  'Vite React': {
    build: 'vite 8.4.0, react 19.3.1',
    shapes: [
      'function r(e){var t=`https://react.dev/errors/`+e;if(1<arguments.length){t+=`?args[]=`+encodeURIComponent(arguments[1])}',
      '(0,h.jsxs)(`a`,{href:`https://vite.dev/`,target:`_blank`,children:[]}),(0,h.jsxs)(`a`,{href:`https://react.dev/`,target:`_blank`})',
      '(0,h.jsxs)(`a`,{href:`https://github.com/vitejs/vite`,target:`_blank`}),(0,h.jsxs)(`a`,{href:`https://chat.vite.dev/`,target:`_blank`})',
      '(0,h.jsxs)(`a`,{href:`https://x.com/vite_js`,target:`_blank`}),(0,h.jsxs)(`a`,{href:`https://bsky.app/profile/vite.dev`,target:`_blank`})'
    ]
  },
  'Vite Vue': {
    build: 'vite 8.4.0, vue 3.5.46',
    shapes: [
      'let t=n.parent,i=n.proxy,o=`https://vuejs.org/error-reference/#runtime-${r}`;for(;t;){}',
      'To={href:`https://vite.dev/`,target:`_blank`},Do={href:`https://vuejs.org/`,target:`_blank`}',
      'X(`a`,{href:`https://github.com/vitejs/vite`,target:`_blank`}),X(`a`,{href:`https://chat.vite.dev/`,target:`_blank`})',
      'X(`a`,{href:`https://x.com/vite_js`,target:`_blank`}),X(`a`,{href:`https://bsky.app/profile/vite.dev`,target:`_blank`})'
    ]
  },
  SvelteKit: {
    build: 'kit 3.4.1, svelte 5.59.2',
    shapes: [
      'function i(e){throw Error(`https://svelte.dev/e/kit/invalid_export`)}function a(e){throw Error(`https://svelte.dev/e/kit/invalid_export_location`)}',
      'function le(){console.warn(`https://svelte.dev/e/derived_inert`)}function Fe(e){throw Error(`https://svelte.dev/e/effect_orphan`)}',
      '.split(`\\n`).some(e=>e.startsWith(`https://svelte.dev/e/`)))throw',
      '<h1>Welcome to SvelteKit</h1> <p>Visit <a href="https://svelte.dev/docs/kit">svelte.dev/docs/kit</a> to read the documentation</p>'
    ]
  },
  'Next.js': {
    build: 'next 16.4.6, react 19.3.0',
    shapes: [
      'function u(e){var t="https://react.dev/errors/"+e;if(1<arguments.length){t+="?args[]="+encodeURIComponent(arguments[1])}',
      '"Dr. Denis Pushkarev (zloirock.ru)",license:"https://github.com/zloirock/core-js/blob/v3.38.1/LICENSE",source:"https://github.com/zloirock/core-js"}',
      'throw Error(`Image is missing the "loader" prop.\\nRead more: https://nextjs.org/docs/messages/next-image-missing-loader`)',
      'z="You cannot use the internal \'/_next\' route. https://nextjs.org/docs/messages/public-next-folder-conflict",ee="pa"',
      // The page's own data, which a build writes inside an inline script and `build` moves into a file.
      'self.__next_f.push([1,"0:[[\\"$\\",\\"a\\",null,{\\"href\\":\\"https://vercel.com/templates?framework=next.js\\\\u0026utm_source=create-next-app\\",\\"className\\":\\"x\\"}]]\\n"])',
      'self.__next_f.push([1,"[\\"$\\",\\"a\\",null,{\\"className\\":\\"E0kJGG_secondary\\",\\"href\\":\\"https://nextjs.org/docs?utm_source=create-next-app\\",\\"target\\":\\"_blank\\"}]"])'
    ]
  },
  Nuxt: {
    build: 'nuxt 4.7.0, vue 3.5.46',
    shapes: [
      'function c(e){return`https://nuxt.com/docs/4.x/errors/${e.replace(`NUXT_`,``).toLowerCase()}`}var l=[e=>e]',
      'var De=`https://a.invalid`,Oe=`http://b.invalid`,ke=`${De}/probe/`,Ae=`${Oe}/probe/`',
      'let r=t.parent,a=t.proxy,s=`https://vuejs.org/error-reference/#runtime-${n}`;for(;r;){}',
      '<a href="https://nuxt.com?utm_source=nuxt-welcome" target="_blank" class="x">NuxtWelcome</a> in <a href="https://nuxt.com/docs/4.x/directory-structure/app" target="_blank">app/</a>',
      '<li data-v-73a34daf><a href="https://go.nuxt.com/github" target="_blank">GitHub</a></li><li data-v-73a34daf><a href="https://go.nuxt.com/discord" target="_blank">Discord</a></li>'
    ]
  },
  Angular: {
    build: '@angular/core 22.3.0',
    shapes: [
      'var zs="https://angular.dev/best-practices/security#preventing-cross-site-scripting-xss",v=class{}',
      '=()=>({title:"Explore the Docs",link:"https://angular.dev"}),qw=()=>({title:"Learn with Tutorials",link:"https://angular.dev/tutorials"})',
      '[1,"social-links"],["href","https://github.com/angular/angular","aria-label","Github","target","_blank","rel","noopener"]',
      '["href","https://x.com/angular","aria-label","X","target","_blank"],["href","https://www.youtube.com/channel/UCbn1OgGei-DV7aSRo_HaAiw","aria-label","YouTube"]'
    ]
  }
}

describe('the scripts of the builds of the frameworks', () => {
  it.each(Object.entries(SCRIPTS))('%s names no server to declare, and still names one the site fetches from', (_name, { shapes }) => {
    const text = shapes.join(';')
    expect(reach({ 'assets/app.js': text })).toEqual([])
    expect(reach({ 'assets/app.js': `${text};fetch("https://api.acme.dev/x")` })).toEqual([hint('assets/app.js', words.reachScriptHosts(['api.acme.dev'], 0))])
  })

  it('Astro writes no address in its scripts, and its own page has none either', () => {
    expect(reach({ 'index.html': '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1>Astro</h1><script type="module">document.documentElement.setAttribute(`data-marker`,`rendered:astro`);</script></body></html>' })).toEqual([])
  })

  it('holds, for each address the list names, a shape of every build it names, as that build wrote it', () => {
    for (const { host, path, builds } of LIBRARY_ADDRESSES) {
      expect(builds.length, host).toBeGreaterThan(0)
      for (const build of builds) {
        const row = Object.entries(SCRIPTS).find(([name]) => build.startsWith(`${name} `))
        expect(row, `${host}: ${build}`).toBeDefined()
        expect(row?.[1].shapes.some((shape) => shape.includes(`https://${host}${path}`)), `${host}${path}: ${build}`).toBe(true)
      }
    }
  })
})

describe('the script a SvelteKit page holds', () => {
  const bootstrap = '{ __sveltekit_ariiex = { base: new URL(".", location).pathname.slice(0, -1) }; const element = document.currentScript.parentElement; import("./_app/immutable/entry/start.BLBovQF8.js").then(async (kit) => { kit.init(__sveltekit_ariiex) }) }'

  it('is moved into a file with nothing said of document.currentScript, which keeps working there', () => {
    const fitted = fitPage(`<!doctype html><html><head><link rel="icon" href="data:,"></head><body><div style="display: contents"><h1>x</h1>\n<script>${bootstrap}</script></div></body></html>`, 'index.html')
    expect(fitted.files).toHaveLength(1)
    expect(fitted.findings).toEqual([])
  })
})

describe('the pages of the builds of the frameworks', () => {
  const icon = '/favicon.ico?favicon.117ezoe8m31dk.ico'
  const next = (...more: string[]): string => `<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><link rel="icon" href="${icon}" type="image/x-icon" sizes="16x16"/></head><body>${more.join('')}</body></html>`

  it('say the icon Next writes into every page once, and what only the entry page holds as it did', () => {
    const files = {
      'index.html': next('<img alt="Next.js logo" src="/next.svg"/><img src="/vercel.svg"/><img src="/globe.svg"/>'),
      'about.html': next(),
      '404.html': next(),
      '_not-found.html': next(),
      'next.svg': '', 'vercel.svg': '', 'globe.svg': '', 'favicon.ico': ''
    }
    expect(reach(files)).toEqual([
      warning('404.html', words.reachRootShared(1, icon, ['404.html', '_not-found.html', 'about.html'], 4)),
      warning('index.html', words.reachRootAddresses(3, '/next.svg', 1))
    ])
  })

  it('keep for Nuxt and Astro the one warning of the one page that holds an address', () => {
    const payload = '/_payload.json?_b=cadea4c8-237c-467a-be5c-70cc4edb66c5'
    const nuxt = { 'index.html': `<!DOCTYPE html><html><head><link rel="preload" as="fetch" fetchpriority="low" crossorigin="anonymous" href="${payload}"></head><body></body></html>`, '200.html': '<!DOCTYPE html><html><head></head><body></body></html>', '404.html': '<!DOCTYPE html><html><head></head><body></body></html>', '_payload.json': '[]' }
    expect(reach(nuxt)).toEqual([warning('index.html', words.reachRootAddresses(1, payload, 1))])
    const astro = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="icon" href="/favicon.ico"></head><body></body></html>'
    expect(reach({ 'index.html': astro, 'about.html': '<!DOCTYPE html><html><head></head><body></body></html>', 'favicon.svg': '', 'favicon.ico': '' })).toEqual([warning('index.html', words.reachRootAddresses(2, '/favicon.svg', 1))])
  })
})
