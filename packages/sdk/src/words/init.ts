// `init`: the questions, the refusals of an answer and of a template, and what is written.
import { PACKAGE_NAME_RULE, counted, list, shown } from './shared.ts'
import { NAMESPACE_EXAMPLE, namespaceCountry, namespaceReserved, namespaceUnroutable } from './integration.ts'

export const initNeedsTemplate = (known: readonly string[]): string => `init needs --template <name>; the templates are ${list(known, 'none')}`
export const initUnknownTemplate = (name: string, known: readonly string[]): string => `there is no template ${shown(name)}; the templates are ${list(known, 'none')}`
export const initTemplateBroken = (name: string, reason: string): string => `the template ${name} cannot be used: ${reason}`
/** The names a folder may hold and still be empty enough for `init`: what `git init` and a placeholder leave, none of which a template writes. */
export const INIT_FOLDER_KEEPS: readonly string[] = ['.git', '.gitattributes', '.gitkeep', '.keep']
export const initDirNotEmpty = `is not an empty folder: init writes into a folder that does not exist yet or holds nothing but ${INIT_FOLDER_KEEPS.join(', ')}`
export const initAnswer = (key: string, value: string, hint: string): string => `${key} ${shown(value)} is refused: it must be ${hint}`
export const initPackageRefused = (value: string): string => `package ${shown(value)} is not a package name an integration may take: ${PACKAGE_NAME_RULE}, not starting with "orivon." or with a number`
const NAMESPACE_OPEN = `use a label of your own, such as ${shown(NAMESPACE_EXAMPLE)}`
export const initNamespaceReserved = (value: string): string => `${namespaceReserved('namespace', value)}; ${NAMESPACE_OPEN}`
export const initNamespaceUnroutable = (value: string): string => `${namespaceUnroutable('namespace', value)}; ${NAMESPACE_OPEN}`
export const initNamespaceCountry = (value: string): string => `${namespaceCountry('namespace', value)}; ${NAMESPACE_OPEN}`
export const initPrompt = (label: string, fallback: string): string => `${label} [${fallback}]: `
export const initNoAnswer = (key: string): string => `no answer for ${key}: the input ended`
export const initWrote = (dir: string, template: string, files: number): string => `wrote ${dir} from the ${template} template · ${counted(files, 'file')}`
export const initNext = (dir: string): string[] => [`Next, in ${dir}:`, '  orivon-sdk check', '  orivon-sdk test', '  orivon-sdk dev']
export const initCannotWrite = (reason: string): string => `cannot write the project: ${reason}`
export const initAnswerLine = (key: string): string => `${key} must be one line of text`
export const initFlagUnknown = (flag: string, template: string, keys: readonly string[]): string => `--${flag} answers no question of the ${template} template, which asks ${list(keys.map((key) => `--${key}`), 'nothing')}`
export const templateUnreadable = (reason: string): string => `template.json cannot be read: ${reason}`
export const templateShape = 'template.json must hold name, kind (integration or site), description, prompts, placeholders and vendor, and name must be the folder\'s'
export const templatePromptShape = 'each prompt in template.json needs a key, a label, a default and a hint, and a pattern when it has one'
export const templateUnknownPlaceholder = (path: string, key: string): string => `${path} holds {{${key}}}, which no prompt of template.json answers`
export const templateListedMissing = (path: string): string => `template.json lists ${path} among the placeholders, and no such file is in the template`
export const templateNotListed = (path: string): string => `${path} holds placeholders and template.json does not list it, so init would copy them unfilled`
export const templatePromptKeyRefused = (key: string): string => `the prompt key ${shown(key)} must be letters only, and not template or yes: it is the flag --${key} and the placeholder {{${key}}}`
export const templateDefaultRefused = (key: string, value: string): string => `the default of ${key}, ${shown(value)}, does not match its own pattern`

// `init` in a project that already has one: what it found, what it wrote, and the one setting and the one caveat of the framework it took the project for.
export const initNothingHere = (known: readonly string[]): string => `init needs --template <name> and a folder, or a folder that holds a package.json to add Orivon to, and this one holds none; the templates are ${list(known, 'none')}`
export const initPackageUnreadable = (reason: string): string => `is not a package.json init can read: ${reason}`
export const initFileExists = 'already exists: init never overwrites a file, so move it or remove it first'
export const initSiteFlagUnknown = (flag: string): string => `--${flag} answers no question of init in a project, which asks --build, --output, --dev and --dev-url`
export const initDetected = (name: string, by: string): string => `detected ${name} (${by})`
export const initByDependency = (name: string): string => `dependency ${shown(name)}`
export const initByFile = (file: string): string => `file ${file}`
export const initNoFramework = 'no framework recognised in this project: the answers given say how it builds'
export const initNeedsAnswers = (flags: readonly string[]): string => `no framework was recognised in this project, so init needs ${flags.join(' and ')}: the command that builds the site and the folder it writes (--dev and --dev-url, together, say how it is served while you edit it)`
export const initAskBuild = 'Build command'
export const initAskOutput = 'Folder the build writes'
export const initAskDev = 'Command that serves it while you edit (empty for none)'
export const initAskDevUrl = 'Address it answers at'
export const initDevPair = 'init needs --dev and --dev-url together: the command that serves the site while you edit it, and the address it answers at'
export const initSiteAtRoot = 'is at the root of this project, which cannot be the site folder (its package.json and node_modules would go into the bundle): move the site into a folder such as site/ and run init again'
export const initWroteSite = (files: readonly string[]): string => `wrote ${files.join(' and ')}`
/** A script of the project's package.json that runs the command of the framework's row: its name, and the command it runs. */
export interface OwnScript {
  name: string
  runs: string
}
const initOwnScript = (script?: OwnScript): string => (script === undefined ? '' : ` (your package.json script ${shown(script.name)}, which runs ${script.runs})`)
export const initBuildLine = (command: string, output: string, script?: OwnScript): string => `build: ${command} writes ${output}${initOwnScript(script)}`
export const initDevLine = (command: string, url: string, script?: OwnScript): string => `dev: ${command} serves ${url}${initOwnScript(script)}`
export const initDevServes = (port: number): string => `orivon-sdk dev will serve the site for Orivon at http://127.0.0.1:${String(port)}`
export const initRelativeLine = (setting: string): string => `For relative asset addresses: ${setting}.`
export const initRoutingLine = (caveat: string): string => `Routing: ${caveat}.`
export const initUnconfirmed = (name: string): string => `The two lines above are not confirmed against the current documentation of ${name}: check them there before you rely on them.`
export const initIgnored = (out: string): string => `added ${out}/ to .gitignore`
export const initVisitorCopied = (folder: string): string => `copied the visitor page's five files into ${folder}/`
/** `site` is the folder of the pages and `tags` the two script tags as a page at its root takes them. */
export const initVisitorTags = (site: string, tags: string): string[] => [
  `add these two tags to the <head> of each page of ${site}/, ahead of its first script or style sheet, and the text of ${site}/orivon-gate/noscript.html first in its <body> (init edits no page):`,
  `  ${tags}`,
  'a page in a folder takes one ../ before orivon-gate for each folder; orivon-sdk check names each page that has none of it, and "gate": "off" in orivon-sdk.json says you want none'
]
export const initVisitorTaken = 'has other content than the visitor page, which init copies into a folder of this name in the site and never over a file of yours: rename this folder, then run init again'
export const initNextSite = (built: boolean): string[] => ['Next:', `  orivon-sdk ${built ? 'build' : 'hash'}`, '  orivon-sdk check', '  orivon-sdk dev']

// What each framework of the table needs, as clauses the two lines above end with. The facts are the frameworks' own documentation's; what a router does once a site is installed in Orivon is read from Orivon's loader.
const HASH_ROUTING = 'history routing (/about) works only once the site is installed in Orivon, and hash routing (/#/about) works however it is opened'
export const MULTI_PAGE = 'each page is its own HTML file; once the site is installed in Orivon an address with no file extension is answered with the entry page, never with about/index.html, so reach the other pages by client-side navigation, or open the site by ipfs:// or a name, which serve a folder\'s index.html'
export const fwViteRelative = 'set base: \'./\' in vite.config.* (in the object defineConfig takes), so the built pages find their files at relative addresses'
export const fwViteRouting = `Vite chooses no router: ${HASH_ROUTING}`
export const fwCraRelative = 'add "homepage": "." to package.json, so every asset address in the build is relative to index.html'
export const fwCraRouting = `"homepage": "." is for an app with no router or a hash router, not one that uses the history API (${HASH_ROUTING}); Create React App is deprecated`
export const fwNextRelative = 'set output: \'export\' in next.config.*, so next build writes a static site to out/ (the scaffold\'s cacheComponents and partialPrefetching must be removed: the build fails with them), and set assetPrefix: \'.\' for the production build only, as a function of the phase (export default (phase: string): NextConfig => ({ output: \'export\', assetPrefix: phase === PHASE_PRODUCTION_BUILD ? \'.\' : undefined }), without the types in a .mjs or .js file and with them in a next.config.ts, whose build fails the type check on an untyped phase, and with PHASE_PRODUCTION_BUILD imported from \'next/constants\' (required in a next.config.js; in a next.config.mjs the name is \'next/constants.js\', and the one without the extension is not found)), which writes the _next addresses of the built site as ./_next/..., so a page at the root of the site, or one that is a file beside _next/ (about.html), finds its files, and leaves next dev serving the addresses it serves with no assetPrefix (assetPrefix: \'.\' in every phase leaves the page next dev serves unhydrated, and so does process.env.NODE_ENV === \'production\' in a shell that exports NODE_ENV=production); addresses of public/ files written in components (/next.svg) and the icon stay root-absolute; with no assetPrefix every _next address is root-absolute, and the site works at the root of an origin (a name) and not under a path (a gateway\'s /ipfs/<cid>/)'
export const fwNextRouting = `${MULTI_PAGE}; with assetPrefix: '.' a page in a folder (about/index.html, which trailingSlash: true writes) is blank, because ./_next/ leads into its folder, so leave trailingSlash at its default, false, and Next writes about.html beside _next/; next/image needs a custom image loader in a static export`
export const fwNuxtRelative = 'build with NUXT_APP_BASE_URL=./ set in the environment (NUXT_APP_BASE_URL=./ npm run generate), which writes the entry and the chunks as ./_nuxt/... and makes the site work at the root of an origin (a name); under a path (a gateway\'s /ipfs/<cid>/) the router replaces the address with /ipfs/<cid>/ipfs/<cid>/, so a later chunk and a reload answer 404 and the site does not work there, and /_payload.json stays root-absolute; app.baseURL: \'./\' in nuxt.config is turned into / and writes the same pages as no setting'
export const fwNuxtRouting = `${MULTI_PAGE}; with ssr: false there is one index.html, and router.options.hashMode: true keeps the route after #; the default page carries an inline import map, which Orivon refuses once the site holds a grant, so the parts of the site loaded later (a lazy component) fail there: experimental: { entryImportMap: false } in nuxt.config removes it`
export const fwSveltekitRelative = 'use @sveltejs/adapter-static, which builds a static site, in this order: npm install -D @sveltejs/adapter-static; in vite.config.ts (vite.config.js in a JavaScript project, svelte.config.js before SvelteKit 3) change import adapter from \'@sveltejs/adapter-auto\' to import adapter from \'@sveltejs/adapter-static\'; put export const prerender = true in src/routes/+layout.ts (+layout.js in a JavaScript project; create the file when the project has none), without which the adapter stops the build with "all routes must be fully prerenderable"; and leave paths.relative at its default, true, so prerendered pages refer to their files by relative addresses (a fallback page always uses absolute ones)'
export const fwSveltekitRouting = `${MULTI_PAGE}; for a single-page app give adapter-static a fallback page, and router: { type: 'hash' } keeps the route after # (it turns prerendering off)`
export const fwAstroRelative = 'build: { assetsPrefix: \'.\' } in astro.config.*, which writes the _astro addresses as ./_astro/..., so a page at the root of the site, or one that is a file beside _astro/ (about.html), finds its files, and a page in a folder (about/index.html) is blank; base: \'./\' writes /./_astro/, which the browser reads as /_astro/, and addresses a page writes itself (/favicon.svg) stay root-absolute; with no setting the site works at the root of an origin (a name) and not under a path (a gateway\'s /ipfs/<cid>/)'
export const fwAstroRouting = `${MULTI_PAGE}; build.format: 'file' writes about.html, which works with assetsPrefix: '.', and 'directory', the default, writes about/index.html, which does not`
export const fwAngularRelative = 'set <base href="./"> in src/index.html, which the Angular documentation prefers to a build flag for the base address (ng build --base-href ./ is the flag form)'
export const fwAngularRouting = `the router uses the history API unless provideRouter(...) in src/app/app.config.ts gets withHashLocation(): ${HASH_ROUTING}`
export const fwReactRouterRelative = 'set ssr: false in react-router.config.ts, so react-router build writes a single-page app to build/client, and base: \'./\' in vite.config.ts (in the object defineConfig takes), so index.html refers to its files as ./assets/...; basename: \'./\' in react-router.config.ts makes the build fail'
export const fwReactRouterRouting = `the build holds one index.html and the router uses the history API: ${HASH_ROUTING}`
export const fwGatsbyRelative = 'Gatsby documents pathPrefix for a site served from a sub-path (gatsby build --prefix-paths applies it) and no setting for relative asset addresses'
export const fwGatsbyRouting = MULTI_PAGE
export const fwParcelRelative = 'the build command above passes --public-url ./, so the built pages refer to their files by relative addresses'
export const fwParcelRouting = `Parcel chooses no router: ${HASH_ROUTING}`
export const fwPlainRelative = 'write every link and file address without a leading slash (style.css, about/index.html), so the pages work wherever the site is opened'
export const fwPlainRouting = 'each page is its own HTML file, linked by relative addresses; opened by ipfs:// or a name, a folder serves its index.html, and once the site is installed in Orivon an address with no file extension is answered with the entry page'
