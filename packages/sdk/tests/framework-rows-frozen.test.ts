// The two lines `init` prints for Next.js, Nuxt, SvelteKit and Astro, written out in full. Each fact in them was built and opened in Orivon,
// is what the framework's documentation says, or is a page the framework's dev server serves compared address for address with one
// that was opened in Orivon: a change to a sentence shows here as a changed sentence, and a sentence is edited only by building the
// case again, not by moving words.
import { describe, expect, it } from 'vitest'
import { FRAMEWORKS } from '../src/frameworks.ts'

const MULTI_PAGE = 'each page is its own HTML file; once the site is installed in Orivon an address with no file extension is answered with the entry page, never with about/index.html, so reach the other pages by client-side navigation, or open the site by ipfs:// or a name, which serve a folder\'s index.html'

const ROWS = {
  next: {
    relative: 'set output: \'export\' in next.config.*, so next build writes a static site to out/ (the scaffold\'s cacheComponents and partialPrefetching must be removed: the build fails with them), and set assetPrefix: \'.\' for the production build only, as a function of the phase (export default (phase: string): NextConfig => ({ output: \'export\', assetPrefix: phase === PHASE_PRODUCTION_BUILD ? \'.\' : undefined }), without the types in a .mjs or .js file and with them in a next.config.ts, whose build fails the type check on an untyped phase, and with PHASE_PRODUCTION_BUILD imported from \'next/constants\' (required in a next.config.js; in a next.config.mjs the name is \'next/constants.js\', and the one without the extension is not found)), which writes the _next addresses of the built site as ./_next/..., so a page at the root of the site, or one that is a file beside _next/ (about.html), finds its files, and leaves next dev serving the addresses it serves with no assetPrefix (assetPrefix: \'.\' in every phase leaves the page next dev serves unhydrated, and so does process.env.NODE_ENV === \'production\' in a shell that exports NODE_ENV=production); addresses of public/ files written in components (/next.svg) and the icon stay root-absolute; with no assetPrefix every _next address is root-absolute, and the site works at the root of an origin (a name) and not under a path (a gateway\'s /ipfs/<cid>/)',
    routing: `${MULTI_PAGE}; with assetPrefix: '.' a page in a folder (about/index.html, which trailingSlash: true writes) is blank, because ./_next/ leads into its folder, so leave trailingSlash at its default, false, and Next writes about.html beside _next/; next/image needs a custom image loader in a static export`
  },
  nuxt: {
    relative: 'build with NUXT_APP_BASE_URL=./ set in the environment (NUXT_APP_BASE_URL=./ npm run generate), which writes the entry and the chunks as ./_nuxt/... and makes the site work at the root of an origin (a name); under a path (a gateway\'s /ipfs/<cid>/) the router replaces the address with /ipfs/<cid>/ipfs/<cid>/, so a later chunk and a reload answer 404 and the site does not work there, and /_payload.json stays root-absolute; app.baseURL: \'./\' in nuxt.config is turned into / and writes the same pages as no setting',
    routing: `${MULTI_PAGE}; with ssr: false there is one index.html, and router.options.hashMode: true keeps the route after #; the default page carries an inline import map, which Orivon refuses once the site holds a grant, so the parts of the site loaded later (a lazy component) fail there: experimental: { entryImportMap: false } in nuxt.config removes it`
  },
  sveltekit: {
    relative: 'use @sveltejs/adapter-static, which builds a static site, in this order: npm install -D @sveltejs/adapter-static; in vite.config.ts (vite.config.js in a JavaScript project, svelte.config.js before SvelteKit 3) change import adapter from \'@sveltejs/adapter-auto\' to import adapter from \'@sveltejs/adapter-static\'; put export const prerender = true in src/routes/+layout.ts (+layout.js in a JavaScript project; create the file when the project has none), without which the adapter stops the build with "all routes must be fully prerenderable"; and leave paths.relative at its default, true, so prerendered pages refer to their files by relative addresses (a fallback page always uses absolute ones)',
    routing: `${MULTI_PAGE}; for a single-page app give adapter-static a fallback page, and router: { type: 'hash' } keeps the route after # (it turns prerendering off)`
  },
  astro: {
    relative: 'build: { assetsPrefix: \'.\' } in astro.config.*, which writes the _astro addresses as ./_astro/..., so a page at the root of the site, or one that is a file beside _astro/ (about.html), finds its files, and a page in a folder (about/index.html) is blank; base: \'./\' writes /./_astro/, which the browser reads as /_astro/, and addresses a page writes itself (/favicon.svg) stay root-absolute; with no setting the site works at the root of an origin (a name) and not under a path (a gateway\'s /ipfs/<cid>/)',
    routing: `${MULTI_PAGE}; build.format: 'file' writes about.html, which works with assetsPrefix: '.', and 'directory', the default, writes about/index.html, which does not`
  }
} as const

describe('the rows of Next.js, Nuxt, SvelteKit and Astro', () => {
  it.each(Object.entries(ROWS))('says for %s what was built and opened', (id, expected) => {
    const row = FRAMEWORKS.find((one) => one.id === id)
    expect(row?.relative).toBe(expected.relative)
    expect(row?.routing).toBe(expected.routing)
    expect(row?.confirmed).toBe(true)
  })
})
