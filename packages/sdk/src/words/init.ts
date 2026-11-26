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
export const templateShape = 'template.json must hold name, description, prompts, placeholders and vendor, and name must be the folder\'s'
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
export const initDevUrl = (url: string): string => `--dev-url ${shown(url)} must be the http:// address of the dev server on this computer, with its port, such as http://localhost:3000`
export const initSiteAtRoot = 'is at the root of this project, which cannot be the site folder (its package.json and node_modules would go into the bundle): move the site into a folder such as site/ and run init again'
export const initWroteSite = (files: readonly string[]): string => `wrote ${files.join(' and ')}`
export const initBuildLine = (command: string, output: string): string => `build: ${command} writes ${output}`
export const initDevLine = (command: string, url: string): string => `dev: ${command} serves ${url}`
export const initRelativeLine = (setting: string): string => `For relative asset addresses: ${setting}.`
export const initRoutingLine = (caveat: string): string => `Routing: ${caveat}.`
export const initUnconfirmed = (name: string): string => `The two lines above are not confirmed against the current documentation of ${name}: check them there before you rely on them.`
export const initIgnored = (out: string): string => `added ${out}/ to .gitignore`
export const initNextSite = (built: boolean): string[] => ['Next:', `  orivon-sdk ${built ? 'build' : 'hash'}`, '  orivon-sdk check', '  orivon-sdk dev']

// What each framework of the table needs, as clauses the two lines above end with. The facts are the frameworks' own documentation's; what a router does once a site is installed in Orivon is read from Orivon's loader.
const HASH_ROUTING = 'history routing (/about) works only once the site is installed in Orivon, and hash routing (/#/about) works however it is opened'
const MULTI_PAGE = 'each page is its own HTML file; once the site is installed in Orivon an address with no file extension is answered with the entry page, never with about/index.html, so reach the other pages by client-side navigation, or open the site by ipfs:// or a name, which serve a folder\'s index.html'
export const fwViteRelative = 'set base: \'./\' in vite.config.* (in the object defineConfig takes), so the built pages find their files at relative addresses'
export const fwViteRouting = `Vite chooses no router: ${HASH_ROUTING}`
export const fwCraRelative = 'add "homepage": "." to package.json, so every asset address in the build is relative to index.html'
export const fwCraRouting = `"homepage": "." is for an app with no router or a hash router, not one that uses the history API (${HASH_ROUTING}); Create React App is deprecated`
export const fwNextRelative = 'set output: \'export\' in next.config.*, so next build writes a static site to out/; Next.js documents no setting for relative asset addresses, and the export refers to its files from /_next/'
export const fwNextRouting = `${MULTI_PAGE}; trailingSlash: true writes about/index.html, and next/image needs a custom image loader in a static export`
export const fwNuxtRelative = 'build with NUXT_APP_BASE_URL=./ set in the environment (NUXT_APP_BASE_URL=./ npm run generate, as the Nuxt documentation writes it), because a relative app.baseURL is not accepted in nuxt.config'
export const fwNuxtRouting = `${MULTI_PAGE}; with ssr: false there is one index.html, and router.options.hashMode: true keeps the route after #`
export const fwSveltekitRelative = 'use @sveltejs/adapter-static in svelte.config.js (in the sveltekit() options of vite.config.js from SvelteKit 3) and leave paths.relative at its default, true, so prerendered pages refer to their files by relative addresses (a fallback page always uses absolute ones)'
export const fwSveltekitRouting = `${MULTI_PAGE}; for a single-page app give adapter-static a fallback page, and router: { type: 'hash' } keeps the route after # (it turns prerendering off)`
export const fwAstroRelative = 'Astro documents no setting for relative asset addresses; build: { assetsPrefix: \'.\' } in astro.config.* writes ./_astro/... on the pages at the root of the site and is wrong on a page in a folder (about/index.html), and base: \'./\' writes /./_astro/, which is not relative'
export const fwAstroRouting = `${MULTI_PAGE}; build.format: 'file' writes about.html and 'directory', the default, about/index.html`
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
