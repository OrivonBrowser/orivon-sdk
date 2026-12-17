// The sentences of the rows of Next.js, Nuxt, SvelteKit, Astro, React Router and Vite, and the history-routing sentence the other rows share,
// written out in full. Each fact in them was built and opened in Orivon, is what the framework's documentation says, or is a page the
// framework's dev server serves compared address for address with one that was opened in Orivon: a change to a sentence shows here as a
// changed sentence, and a sentence is edited only by building the case again, not by moving words. A row says two things apart: what
// makes the framework write a static site at all (`staticSite`, which `init` prints), what makes the site open under a path as well,
// with its cost (`underPath`, which the frameworks page holds), and what makes two builds of the same source print the same `Bundle`
// line (`repeatable`, which `init` prints, for the three rows whose builds do not repeat).
import { describe, expect, it } from 'vitest'
import { FRAMEWORKS } from '../src/frameworks.ts'

const MULTI_PAGE = 'each page is its own HTML file; the Orivon this SDK is synced to answers a folder of an installed site with its own index.html (/about/ answers about/index.html, and /about moves to /about/), which no release of Orivon does yet: a release answers an address with no file extension with the entry page, so until one has the rule reach the other pages by client-side navigation, or open the site by ipfs:// or a name, which serve a folder\'s index.html'
const HISTORY_ROUTING = 'history routing (/inbox/42) loads on a typed address and on a reload in Orivon, installed and through orivon-sdk preview, when the site\'s addresses are written from the root, and with relative addresses only for a route of one part (/about); under a gateway\'s /ipfs/<cid>/ no history router showed a route with either kind of address; hash routing (/#/inbox/42) keeps its route after the #, which no server is sent, so it needs no rule anywhere'

interface Expected {
  staticSite?: string
  repeatable?: string
  underPath: string
  routing: string
}

const ROWS: Record<string, Expected> = {
  next: {
    staticSite: 'set output: \'export\' in next.config.*, so next build writes a static site to out/ (the scaffold\'s cacheComponents and partialPrefetching must be removed: the build fails with them)',
    underPath: 'add assetPrefix: \'.\' for the production build only, as a function of the phase (the config to copy, for next.config.ts and for .mjs, and what it costs, are in section Opening under a path of docs/site-frameworks.md of the SDK), which writes the _next addresses of the built site as ./_next/..., so a page at the root of the site, or one that is a file beside _next/ (about.html), finds its files, and a page in a folder (about/index.html, which trailingSlash: true writes) is blank, because ./_next/ leads into its folder, so set trailingSlash: false, which withOrivon otherwise sets to true, and Next writes about.html beside _next/; addresses of public/ files written in components (/next.svg) and the icon stay root-absolute; with no assetPrefix every _next address is root-absolute, and the site works at the root of an origin (a name) and not under a path (a gateway\'s /ipfs/<cid>/)',
    repeatable: 'Next writes a random build id into every page, so each build prints another Bundle line: set generateBuildId in next.config.* to return the commit or a version you raise at each release, since an id that never changes also fixes Next\'s own cache paths for _next/static/<id>/ (the code, and what was measured, are in docs/site-repeatable-builds.md of the SDK)',
    routing: `${MULTI_PAGE}; withOrivon sets trailingSlash: true where the configuration sets none, which writes a route as about/index.html (trailingSlash: false writes about.html, which Orivon opens at /about.html alone); next/image needs images: { unoptimized: true } or an image loader of its own in a static export, and withOrivon sets the first where the configuration names neither`
  },
  nuxt: {
    staticSite: 'set experimental: { entryImportMap: false } in nuxt.config: the default page carries an inline import map, which Orivon refuses once the site holds a grant, so the parts of the site loaded later (a lazy component) fail there',
    underPath: 'NUXT_APP_BASE_URL=./ in the environment of the build writes the entry and the chunks as ./_nuxt/..., which makes the site work at the root of an origin (a name) and does not open it under a path (a gateway\'s /ipfs/<cid>/): the router replaces the address with /ipfs/<cid>/ipfs/<cid>/, so a later chunk and a reload answer 404, and /_payload.json stays root-absolute; with it the crawler of nuxt generate asks for /./about, which answers 404, so a second page is not built; app.baseURL: \'./\' in nuxt.config is turned into / and writes the same pages as no setting',
    repeatable: 'Nuxt writes a random build id and two times into the site, so each build prints another Bundle line: buildId in nuxt.config.* fixes the id, experimental: { appManifest: false } removes the build time of the app manifest by removing the manifest, which Nuxt\'s client reads, and no setting of Nuxt was found for prerenderedAt, the time Nuxt writes into every prerendered page (the code, a workaround of your own that was measured, and what was measured, are in docs/site-repeatable-builds.md of the SDK)',
    routing: `${MULTI_PAGE}; with ssr: false there is one index.html, and router.options.hashMode: true keeps the route after #; Nuxt's router sets the address to the route of the page it was given, so where the entry page answers for another address (a reload of /about in orivon-sdk preview, for a second page built as the file about.html) the visitor ends on the first page at /; the default build, which writes about/index.html, ends a reload at /about on the about page at /about/`
  },
  sveltekit: {
    staticSite: 'use @sveltejs/adapter-static, which builds a static site, with router: { type: \'hash\' } in the options sveltekit() takes in vite.config.ts (svelte.config.js before SvelteKit 3), and no export const prerender = true: the hash router turns prerendering off and SvelteKit stops the build for that line under it; only with the default router does the adapter ask for it, in src/routes/+layout.ts (+layout.js in a JavaScript project; create the file when the project has none), and stop the build with "all routes must be fully prerenderable" without it (the steps, file by file, are in section SvelteKit of docs/site-frameworks.md of the SDK)',
    underPath: 'leave paths.relative at its default, true, so prerendered pages refer to their files by relative addresses (a fallback page always uses absolute ones), which a route of two parts pays for (section Opening under a path of docs/site-frameworks.md of the SDK)',
    repeatable: 'SvelteKit writes the time of the build into the site, so each build prints another Bundle line: set version: { name: ... } in the options sveltekit() takes in vite.config.ts to the commit or to a version you raise at each release, never to a literal that does not change, since that also fixes the version the browser app compares to detect a new deployment (the code, and what was measured, are in docs/site-repeatable-builds.md of the SDK)',
    routing: `${MULTI_PAGE}; for a single-page app give adapter-static a fallback page, and router: { type: 'hash' } keeps the route after # (it turns server rendering and prerendering off, so export const prerender = true is an error with it); with the default router its prerendered pages refer to their files by relative addresses, so a route of two parts built as inbox/42.html shows its page when typed as /inbox/42.html, and typed as /inbox/42 it shows the home page's markup with no script run`
  },
  astro: {
    underPath: 'build: { assetsPrefix: \'.\' } in astro.config.*, which writes the _astro addresses as ./_astro/..., so a page at the root of the site, or one that is a file beside _astro/ (about.html, which build.format: \'file\' writes where the default, \'directory\', writes about/index.html), finds its files, and a page in a folder (about/index.html) is blank; base: \'./\' writes /./_astro/, which the browser reads as /_astro/, and addresses a page writes itself (/favicon.svg) stay root-absolute; with no setting the site works at the root of an origin (a name) and not under a path (a gateway\'s /ipfs/<cid>/)',
    routing: `${MULTI_PAGE}; build.format: 'file' writes about.html, and 'directory', the default, writes about/index.html`
  },
  'react-router': {
    staticSite: 'set ssr: false in react-router.config.ts, so react-router build writes a single-page app to build/client',
    underPath: 'set base: \'./\' in vite.config.ts (in the object defineConfig takes), so index.html refers to its files as ./assets/...; basename: \'./\' in react-router.config.ts makes the build fail',
    routing: `the build holds one index.html and the router uses the history API: ${HISTORY_ROUTING}`
  },
  vite: {
    underPath: 'set base: \'./\' in vite.config.* (in the object defineConfig takes), so the built pages find their files at relative addresses, which a route of two parts (/inbox/42) pays for: it is blank when typed or reloaded',
    routing: `Vite chooses no router: ${HISTORY_ROUTING}`
  }
}

describe('the rows of Next.js, Nuxt, SvelteKit, Astro, React Router and Vite', () => {
  it.each(Object.entries(ROWS))('says for %s what was built and opened', (id, expected) => {
    const row = FRAMEWORKS.find((one) => one.id === id)
    expect(row?.staticSite).toBe(expected.staticSite)
    expect(row?.repeatable).toBe(expected.repeatable)
    expect(row?.underPath).toBe(expected.underPath)
    expect(row?.routing).toBe(expected.routing)
    expect(row?.confirmed).toBe(true)
  })

  it('has a static-site sentence for the four frameworks that need something to write one, and for no other row', () => {
    expect(FRAMEWORKS.filter((row) => row.staticSite !== undefined).map((row) => row.id)).toEqual(['next', 'nuxt', 'sveltekit', 'react-router'])
  })

  it('has a sentence on what makes its builds repeat for Next.js, Nuxt and SvelteKit, whose builds were seen to print another Bundle line each time, and for no other row', () => {
    expect(FRAMEWORKS.filter((row) => row.repeatable !== undefined).map((row) => row.id)).toEqual(['next', 'nuxt', 'sveltekit'])
    for (const row of FRAMEWORKS.filter((one) => one.repeatable !== undefined)) expect(row.repeatable, row.id).toContain('docs/site-repeatable-builds.md of the SDK')
  })

  it('has no command of a row that makes addresses relative: a flag or a variable that does so is a setting for opening under a path, never what init writes', () => {
    for (const row of FRAMEWORKS) {
      expect(row.build?.command ?? '', row.id).not.toMatch(/public-url|base-href|BASE_URL|--base/)
      expect(row.dev?.command ?? '', row.id).not.toMatch(/public-url|base-href|BASE_URL|--base/)
    }
  })

  it('says the history-routing sentence the same way in every row that chooses no router or uses the history API', () => {
    for (const id of ['vite', 'react-router', 'parcel', 'cra', 'angular']) expect(FRAMEWORKS.find((row) => row.id === id)?.routing, id).toContain(HISTORY_ROUTING)
  })
})
