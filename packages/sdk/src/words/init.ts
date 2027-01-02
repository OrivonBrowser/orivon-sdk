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
export const initNextDesktop = (dir: string): string[] => [`Next, in ${dir}:`, '  npm install --ignore-scripts', '  orivon-sdk build', '  orivon-sdk check']
export const initNextLinux = (dir: string, manager: string): string[] => [`Next, in ${dir}:`, `  ${manager} start`]
export const initCannotWrite = (reason: string): string => `cannot write the project: ${reason}`
export const initAnswerLine = (key: string): string => `${key} must be one line of text`
export const initFlagUnknown = (flag: string, template: string, keys: readonly string[]): string => `--${flag} answers no question of the ${template} template, which asks ${list(keys.map((key) => `--${key}`), 'nothing')}`
export const templateUnreadable = (reason: string): string => `template.json cannot be read: ${reason}`
export const templateShape = 'template.json must hold name, kind (integration, site, desktop, plugin or linux), description, prompts, placeholders and vendor, and name must be the folder\'s'
export const templatePromptShape = 'each prompt in template.json needs a key, a label, a default and a hint, and a pattern when it has one'
export const templateUnknownPlaceholder = (path: string, key: string): string => `${path} holds {{${key}}}, which no prompt of template.json answers`
export const templateListedMissing = (path: string): string => `template.json lists ${path} among the placeholders, and no such file is in the template`
export const templateNotListed = (path: string): string => `${path} holds placeholders and template.json does not list it, so init would copy them unfilled`
export const templatePromptKeyRefused = (key: string): string => `the prompt key ${shown(key)} must be letters only, and not template or yes: it is the flag --${key} and the placeholder {{${key}}}`
export const templateDefaultRefused = (key: string, value: string): string => `the default of ${key}, ${shown(value)}, does not match its own pattern`

// `init` in a project that already has one: what it found, what it wrote, what makes the framework write a static site, the one sentence about addresses, and the framework's routing caveat.
export const initPackageUnreadable = (reason: string): string => `is not a package.json init can read: ${reason}`
export const initFileExists = 'already exists: init never overwrites a file, so move it or remove it first'
export const initSiteFlagUnknown = (flag: string): string => `--${flag} answers no question of init in this folder, which takes --framework and --lang for a new project, and asks --build, --output, --dev and --dev-url`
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
export const initWroteSite = (files: readonly string[]): string => `wrote ${files.join(' and ')}`
/** A script of the project's package.json that runs the command of the framework's row: its name, and the command it runs. */
export interface OwnScript {
  name: string
  runs: string
}
const initOwnScript = (script?: OwnScript): string => (script === undefined ? '' : ` (your package.json script ${shown(script.name)}, which runs ${script.runs})`)
export const initBuildLine = (command: string, output: string, script?: OwnScript): string => `build: ${command} writes ${output}${initOwnScript(script)}`
export const initDevLine = (command: string, url: string, script?: OwnScript): string => `start: ${command} serves ${url}${initOwnScript(script)}`
export const initDevServes = (port: number): string => `orivon-sdk start will serve the site for Orivon at http://127.0.0.1:${String(port)}`
export const initStaticLine = (clause: string): string => `For a static site: ${clause}.`
/** The one sentence about addresses that a row with a `build` gets: where Orivon serves a site, what an address from the root finds there, and the page that says how to open under a path as well. */
export const ADDRESSES_FROM_ROOT = 'Orivon, a name and a subdomain gateway serve a site at the root of an address, where addresses written from the root (/assets/app.js) find their files at every depth; to open the site under a path such as a gateway\'s /ipfs/<cid>/ as well, see section Opening under a path of docs/site-frameworks.md of the SDK'
export const initAddressesLine = (clause: string): string => `Addresses: ${clause}.`
export const initRoutingLine = (caveat: string): string => `Routing: ${caveat}.`
export const initRepeatableLine = (clause: string): string => `Repeatable builds: ${clause}.`
export const initUnconfirmed = (name: string): string => `What is said above of ${name} itself is not confirmed against the current documentation of ${name}: check it there before you rely on it.`
/** `lines` are the lines added, each as written: `dist/`, and the two that ignore .orivon/ but the visitor page's pictures. */
export const initIgnored = (lines: readonly string[]): string => `added ${lines.length === 1 ? lines[0] as string : `${lines.slice(0, -1).join(', ')} and ${lines.at(-1) as string}`} to .gitignore`
export const initVisitorCopied = (folder: string): string => `copied the visitor page's seven files into ${folder}/`
/** What init wrote for the visitor page: the keys of `gate` it added and the folder of the pictures it copied, where it copied any; `dry` names them only. */
export const initVisitorInvite = (keys: readonly string[], folder: string | undefined, dry: boolean): string => {
  const named = keys.map((key) => `gate.${key}`)
  const listed = named.length === 1 ? named[0] as string : `${named.slice(0, -1).join(', ')} and ${named.at(-1) as string}`
  return `Visitor page: ${dry ? 'would write' : 'wrote'} ${listed} into orivon.json${folder === undefined ? '' : `, the pictures into ${folder}/`}: what a browser that is not Orivon shows of the site, so change any of the four there`
}
export const initVisitorIgnore = (dry: boolean): string => `${dry ? 'would make' : 'made'} the .orivon/ line of .gitignore two, .orivon/* and !.orivon/visitor-page/, so that git keeps the visitor page's pictures and ignores the rest`
/** `site` is the folder of the pages and `tags` the two script tags as a page at its root takes them. */
export const initVisitorTags = (site: string, tags: string): string[] => [
  `add these two tags to the <head> of each page of ${site}/, ahead of its first script or style sheet, and the text of ${site}/orivon-gate/noscript.html first in its <body> (init edits no page):`,
  `  ${tags}`,
  'a page in a folder takes one ../ before orivon-gate for each folder; orivon-sdk check names each page that has none of it, and "gate": "off" in orivon.json says you want none'
]
export const initVisitorTaken = 'has other content than the visitor page, which init copies into a folder of this name in the site and never over a file of yours: rename this folder, then run init again'
/** A Next.js project that lacks `count` settings the SDK's build needs, in `files`: `build` and `start` name each. */
export const initNextMissing = (count: number, files: readonly string[]): string => `${counted(count, 'setting')} the SDK's Next.js build needs ${count === 1 ? 'is' : 'are'} still missing in ${files.join(' and ')}: orivon-sdk build and start stop and name each, with the line to add`
export const initNextSite = (built: boolean): string[] => ['Next:', `  orivon-sdk ${built ? 'build' : 'hash'}`, '  orivon-sdk check', '  orivon-sdk dev']

// `init` in a folder that holds no project yet: the two questions, the template it writes, what it adds to package.json, and the install.
export const INIT_FRAMEWORKS: readonly string[] = ['react', 'next', 'vue', 'svelte']
export const INIT_LANGS: readonly string[] = ['ts', 'js']
export const initAskFramework = 'Framework (react, next, vue or svelte)'
export const initAskLang = 'Language (ts for TypeScript, js for JavaScript)'
export const initChoiceUnknown = (flag: string, value: string, choices: readonly string[]): string => `--${flag} ${shown(value)} is not one init knows: it takes ${list(choices, 'nothing')}`
/** Said of a framework whose template this version does not hold yet. */
export const initFrameworkNotYet = (name: string): string => `the ${name} template is not in this version of orivon-sdk yet: --framework react writes a React project`
export const initScaffoldNeedsChoice = 'this folder holds no project, so init writes a new one, and nobody is at a terminal to choose it: pass --framework react and --lang ts or js, or --yes for React and TypeScript'
export const initChoiceNotNew = (flag: string, found: string): string => `--${flag} chooses the template of a new project, and this folder already holds one (${found}): run init without it`
/** What `initChoiceNotNew` names for a project with a build of its own that no row of the table knows. */
export const initOwnBuild = 'a build script of its own'
export const initScaffolding = (framework: string, lang: string): string => `no project in this folder: writing a new Web3site in ${framework} and ${lang}`
export const initScaffoldClash = 'is already here: init writes a new project only where none of its files is, so it has written nothing; move this one, or run init in an empty folder'
const joined = (items: readonly string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`)
export const initWroteProject = (files: readonly string[]): string => `wrote ${joined(files)}`
export const initPackageAdded = (keys: readonly string[]): string => `added to package.json: ${keys.join(', ')}`
export const initPackageKept = (keys: readonly string[]): string => `kept in package.json, where the template has another value: ${keys.join(', ')}`
const did = (dry: boolean, done: string, would: string): string => (dry ? `would ${would}` : done)
/** The name `init` gives a project whose package.json has none: its folder's name as npm takes it, or `web3site` where none can be made from it (`fromFolder` false). */
export const initNamed = (name: string, fromFolder: boolean, dry: boolean): string =>
  `${did(dry, 'named', 'name')} the project ${name} in package.json${fromFolder ? ', after this folder' : ': no name npm takes can be made from this folder\'s name, so write one of your own there'}`
export const initInstalling = (command: string): string => `installing: ${command}`
/** `run` is what starts orivon-sdk in the project: `npx`, or `pnpm exec` where pnpm installs it. */
export const initInstallFailed = (command: string, reason: string, run: string): string => `${command} did not finish (${reason}): run it yourself, then ${run} orivon-sdk start`
export const initNextNew = (page: string, run: string): string[] => ['Next:', `  put your page in ${page}`, `  ${run} orivon-sdk start`]

// `init --desktop`: the desktop app beside the Web3site. What it adds, what it keeps of the developer's, what `--dry-run` names, and what it does not take.
export const initDesktopHere = 'init --desktop works in the folder it runs in: it takes no folder and no --template'
export const initDesktopFlag = (flag: string): string => `--${flag} is no flag of init --desktop, which takes --framework and --lang for a new project, --yes and --dry-run`
export const initDryRunAlone = '--dry-run goes with --desktop: init --desktop --dry-run names what it would write, and writes nothing'
export const initDesktopNoNext = 'init --desktop writes no desktop app for Next.js in this version of orivon-sdk: it takes a React, Vue or Svelte project that Vite builds (--framework react, vue or svelte)'
export const initDesktopNotVite = (found: string): string => `init --desktop adds a desktop app to a React, Vue or Svelte project that Vite builds, and this one shows ${found}`
export const initDesktopOwnCommands = 'names a build or a start command of its own, and init --desktop adds a desktop app to a project orivon-sdk builds through Vite: take the command out first'
export const initDesktopUnreadable = (reason: string): string => `is not an orivon.json init can read: ${reason}`
export const initDesktopNoPackage = 'is missing: init --desktop adds the desktop app\'s scripts and packages to it'
export const initDesktopNoConfig = 'is missing, and so is vite.config.mts, .js and .mjs: the desktop build settings are laid over the configuration of Vite the project has'
export const initDesktopNoShell = (framework: string): string => `this version of orivon-sdk holds no desktop shell for ${framework}`
export const initDesktopIsElectron = 'names a main and depends on electron, so this project is an Electron app already: orivon-sdk init, without --desktop, makes it a Web3site'
export const initDesktopNotYet = 'is not here yet, so --dry-run has nothing to lay the desktop app over: run orivon-sdk init first, or init --desktop without --dry-run, which does both'
export const initDesktopAlready = 'orivon.json already has an electron block, so this project is a desktop app already: init --desktop has nothing to add'
/** What `initChoiceNotNew` names for a folder that holds a Web3site. */
export const initDesktopWeb3site = 'a Web3site'
export const initDesktopDryNew = (framework: string, lang: string): string => `--dry-run: nothing is written. Without it, init --desktop writes a new Web3site in ${framework} and ${lang} here, and its desktop app:`
export const initDesktopAdding = (framework: string, dry: boolean): string => (dry ? `--dry-run: nothing is written. Without it, init --desktop adds the desktop app to this ${framework} project:` : `adding the desktop app to this ${framework} project`)
export const initDesktopWrote = (files: readonly string[], dry: boolean): string => `${did(dry, 'wrote', 'write')} ${joined(files)}`
export const initDesktopFilesKept = (files: readonly string[], dry: boolean): string => `${did(dry, 'kept', 'keep')} ${joined(files)}, already here: init never overwrites a file`
export const initDesktopPackage = (keys: readonly string[], dry: boolean): string => `${did(dry, 'added', 'add')} to package.json: ${keys.join(', ')}`
export const initDesktopPackageKept = (keys: readonly string[], dry: boolean): string => `${did(dry, 'kept', 'keep')} in package.json, where the desktop app has another value: ${keys.join(', ')}`
export const initDesktopMainKept = (own: string, shell: string): string => `package.json names ${shown(own)} as its main, which is the file Electron starts: name ${shell} there to start the desktop app from the file init wrote`
/** The `electron` block init adds to orivon.json: the main file, the built page, the command that builds it, and the one that serves it while the developer edits. */
export const initDesktopBlock = (block: { main: string, page: string, build: string, start: string }, dry: boolean): string => `${did(dry, 'added', 'add')} to orivon.json: electron (${block.main} runs first, in the page; ${block.build} writes the page, ${block.page}; ${block.start} serves it while you edit)`
export const initDesktopIgnored = (folders: readonly string[], dry: boolean): string => `${did(dry, 'added', 'add')} ${folders.map((folder) => `${folder}/`).join(' and ')} to .gitignore`
export const initDesktopInstall = (command: string): string => `would run ${command}`
/** What to run next: `install` is the command that installs the two packages, left out once init ran it. */
export const initDesktopNext = (install: string | undefined, manager: string): string[] => [
  ...(install === undefined ? ['For the desktop app:'] : ['Next:', `  ${install}`]),
  `  ${manager} run desktop:build`,
  `  ${manager} run desktop`
]

// What each framework of the table needs, as clauses `init` and the frameworks page are made of: what makes it write a static site at all (`Static`, which
// `init` prints), what makes the site open under a path as well, with its cost (`Path`, which the frameworks page holds), its routing, and, for the three
// whose two builds of one source print another `Bundle` line (`Repeatable`, which `init` prints), what makes the line the same. The facts are the
// frameworks' own documentation's; what a router does once a site is installed in Orivon is read from Orivon's loader, and what makes a build repeat was measured.
const HASH_ROUTING = 'history routing (/inbox/42) loads on a typed address and on a reload in Orivon, installed and through orivon-sdk preview, when the site\'s addresses are written from the root, and with relative addresses only for a route of one part (/about); under a gateway\'s /ipfs/<cid>/ no history router showed a route with either kind of address; hash routing (/#/inbox/42) keeps its route after the #, which no server is sent, so it needs no rule anywhere'
export const MULTI_PAGE = 'each page is its own HTML file; the Orivon this SDK is synced to answers a folder of an installed site with its own index.html (/about/ answers about/index.html, and /about moves to /about/), which no release of Orivon does yet: a release answers an address with no file extension with the entry page, so until one has the rule reach the other pages by client-side navigation, or open the site by ipfs:// or a name, which serve a folder\'s index.html'
export const fwVitePath = 'set base: \'./\' in vite.config.* (in the object defineConfig takes), so the built pages find their files at relative addresses, which a route of two parts (/inbox/42) pays for: it is blank when typed or reloaded'
export const fwViteRouting = `Vite chooses no router: ${HASH_ROUTING}`
export const fwCraPath = 'add "homepage": "." to package.json, so every asset address in the build is relative to index.html'
export const fwCraRouting = `"homepage": "." is for an app with no router or a hash router, not one that uses the history API (${HASH_ROUTING}); Create React App is deprecated`
export const fwNextStatic = 'set output: \'export\' in next.config.*, so next build writes a static site to out/ (the scaffold\'s cacheComponents and partialPrefetching must be removed: the build fails with them)'
export const fwNextPath = 'add assetPrefix: \'.\' for the production build only, as a function of the phase (the config to copy, for next.config.ts and for .mjs, and what it costs, are in section Opening under a path of docs/site-frameworks.md of the SDK), which writes the _next addresses of the built site as ./_next/..., so a page at the root of the site, or one that is a file beside _next/ (about.html), finds its files, and a page in a folder (about/index.html, which trailingSlash: true writes) is blank, because ./_next/ leads into its folder, so set trailingSlash: false, which withOrivon otherwise sets to true, and Next writes about.html beside _next/; addresses of public/ files written in components (/next.svg) and the icon stay root-absolute; with no assetPrefix every _next address is root-absolute, and the site works at the root of an origin (a name) and not under a path (a gateway\'s /ipfs/<cid>/)'
export const fwNextRepeatable = 'Next writes a random build id into every page, so each build prints another Bundle line: set generateBuildId in next.config.* to return the commit or a version you raise at each release, since an id that never changes also fixes Next\'s own cache paths for _next/static/<id>/ (the code, and what was measured, are in docs/site-repeatable-builds.md of the SDK)'
export const fwNextRouting = `${MULTI_PAGE}; withOrivon sets trailingSlash: true where the configuration sets none, which writes a route as about/index.html (trailingSlash: false writes about.html, which Orivon opens at /about.html alone); next/image needs images: { unoptimized: true } or an image loader of its own in a static export, and withOrivon sets the first where the configuration names neither`
export const fwNuxtStatic = 'set experimental: { entryImportMap: false } in nuxt.config: the default page carries an inline import map, which Orivon refuses once the site holds a grant, so the parts of the site loaded later (a lazy component) fail there'
export const fwNuxtPath = 'NUXT_APP_BASE_URL=./ in the environment of the build writes the entry and the chunks as ./_nuxt/..., which makes the site work at the root of an origin (a name) and does not open it under a path (a gateway\'s /ipfs/<cid>/): the router replaces the address with /ipfs/<cid>/ipfs/<cid>/, so a later chunk and a reload answer 404, and /_payload.json stays root-absolute; with it the crawler of nuxt generate asks for /./about, which answers 404, so a second page is not built; app.baseURL: \'./\' in nuxt.config is turned into / and writes the same pages as no setting'
export const fwNuxtRepeatable = 'Nuxt writes a random build id and two times into the site, so each build prints another Bundle line: buildId in nuxt.config.* fixes the id, experimental: { appManifest: false } removes the build time of the app manifest by removing the manifest, which Nuxt\'s client reads, and no setting of Nuxt was found for prerenderedAt, the time Nuxt writes into every prerendered page (the code, a workaround of your own that was measured, and what was measured, are in docs/site-repeatable-builds.md of the SDK)'
export const fwNuxtRouting = `${MULTI_PAGE}; with ssr: false there is one index.html, and router.options.hashMode: true keeps the route after #; Nuxt's router sets the address to the route of the page it was given, so where the entry page answers for another address (a reload of /about in orivon-sdk preview, for a second page built as the file about.html) the visitor ends on the first page at /; the default build, which writes about/index.html, ends a reload at /about on the about page at /about/`
export const fwSveltekitStatic = 'use @sveltejs/adapter-static, which builds a static site, with router: { type: \'hash\' } in the options sveltekit() takes in vite.config.ts (svelte.config.js before SvelteKit 3), and no export const prerender = true: the hash router turns prerendering off and SvelteKit stops the build for that line under it; only with the default router does the adapter ask for it, in src/routes/+layout.ts (+layout.js in a JavaScript project; create the file when the project has none), and stop the build with "all routes must be fully prerenderable" without it (the steps, file by file, are in section SvelteKit of docs/site-frameworks.md of the SDK)'
export const fwSveltekitPath = 'leave paths.relative at its default, true, so prerendered pages refer to their files by relative addresses (a fallback page always uses absolute ones), which a route of two parts pays for (section Opening under a path of docs/site-frameworks.md of the SDK)'
export const fwSveltekitRepeatable = 'SvelteKit writes the time of the build into the site, so each build prints another Bundle line: set version: { name: ... } in the options sveltekit() takes in vite.config.ts to the commit or to a version you raise at each release, never to a literal that does not change, since that also fixes the version the browser app compares to detect a new deployment (the code, and what was measured, are in docs/site-repeatable-builds.md of the SDK)'
export const fwSveltekitRouting = `${MULTI_PAGE}; for a single-page app give adapter-static a fallback page, and router: { type: 'hash' } keeps the route after # (it turns server rendering and prerendering off, so export const prerender = true is an error with it); with the default router its prerendered pages refer to their files by relative addresses, so a route of two parts built as inbox/42.html shows its page when typed as /inbox/42.html, and typed as /inbox/42 it shows the home page's markup with no script run`
export const fwAstroPath = 'build: { assetsPrefix: \'.\' } in astro.config.*, which writes the _astro addresses as ./_astro/..., so a page at the root of the site, or one that is a file beside _astro/ (about.html, which build.format: \'file\' writes where the default, \'directory\', writes about/index.html), finds its files, and a page in a folder (about/index.html) is blank; base: \'./\' writes /./_astro/, which the browser reads as /_astro/, and addresses a page writes itself (/favicon.svg) stay root-absolute; with no setting the site works at the root of an origin (a name) and not under a path (a gateway\'s /ipfs/<cid>/)'
export const fwAstroRouting = `${MULTI_PAGE}; build.format: 'file' writes about.html, and 'directory', the default, writes about/index.html`
export const fwAngularPath = 'set <base href="./"> in src/index.html, which the Angular documentation prefers to a build flag for the base address (ng build --base-href ./ is the flag form)'
export const fwAngularRouting = `the router uses the history API unless provideRouter(...) in src/app/app.config.ts gets withHashLocation(): ${HASH_ROUTING}`
export const fwReactRouterStatic = 'set ssr: false in react-router.config.ts, so react-router build writes a single-page app to build/client'
export const fwReactRouterPath = 'set base: \'./\' in vite.config.ts (in the object defineConfig takes), so index.html refers to its files as ./assets/...; basename: \'./\' in react-router.config.ts makes the build fail'
export const fwReactRouterRouting = `the build holds one index.html and the router uses the history API: ${HASH_ROUTING}`
export const fwGatsbyPath = 'Gatsby documents pathPrefix for a site served from a sub-path (gatsby build --prefix-paths applies it) and no setting for relative asset addresses'
export const fwGatsbyRouting = MULTI_PAGE
export const fwParcelPath = 'pass --public-url ./ in the build command, so the built pages refer to their files by relative addresses'
export const fwParcelRouting = `Parcel chooses no router: ${HASH_ROUTING}`
export const fwPlainPath = 'write every link and file address without a leading slash (style.css, about/index.html), so the pages work wherever the site is opened'
export const fwPlainRouting = 'each page is its own HTML file, linked by relative addresses; a folder serves its own index.html when the site is opened by ipfs:// or a name and in the Orivon this SDK is synced to, which no release of Orivon does yet: a release answers an address with no file extension with the entry page'

// `init` in a folder that is a plugin's to start (`init-plugin.ts`).
export const initSuggested = (what: string, plugin: string): string => `this folder holds ${what}: ${plugin} puts it in a site`
/** `command` installs the plugin; `init` runs none itself. */
export const initPluginInstall = (command: string): string[] => ['Install it, then run init again:', `  ${command}`, '  npx orivon-sdk init']
export const initPluginNoInit = (why: string): string => `is installed and cannot start a project here${why === '' ? '' : `: ${why}`}`
export const initPluginFailed = (why: string): string => `could not start the project: ${why}`
export const initPluginFlag = (flag: string, plugin: string, flags: readonly string[]): string => `--${flag} answers no question of ${plugin}, which takes ${list(flags.map((one) => `--${one}`), 'none')}`
export const initNextPlugin = (run: string): string[] => ['Next:', `  ${run} orivon-sdk start`, `  ${run} orivon-sdk build`, `  ${run} orivon-sdk check`]
/** `builds`: the project has a `build` script of its own, which makes what the plugin takes before the site. */
export const initNextPluginProject = (dir: string, builds: boolean): string[] => [`Next, in ${dir}:`, '  npm install', ...(builds ? ['  npm start', '  npm run build, then orivon-sdk check'] : ['  npx orivon-sdk start', '  npx orivon-sdk build', '  npx orivon-sdk check'])]

/** A question of `init` on a pipe nothing has been written to. */
export const waitingForAnswer = (question: string): string => `${question}(waiting for an answer on standard input; --yes takes the defaults) `
