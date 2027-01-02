# Plugins of the SDK

For a developer who installs a package that adds to what `orivon-sdk` builds, or writes one.

## Using one

```bash
npm install orivon-sdk
npm install orivon-bare-wasm
```

`orivon-sdk` looks at the packages your `package.json` lists, in `dependencies`, `devDependencies` and `optionalDependencies`, and finds those that say they are a plugin. It prints one line that names them, `plugins: orivon-bare-wasm 0.1.0`, and `build`, `check` and `start` print each value a plugin adds to your manifest, as the permission it is: `orivon-bare-wasm adds fs (keep files in a private folder)`. With no plugin nothing changes.

`plugins` in `orivon.json` gives one its options, or leaves it out; a name that is no installed plugin is a warning:

```json
{ "plugins": { "orivon-greeting": { "greeting": "good day" }, "another-plugin": false } }
```

**A plugin is code your build runs**, with your rights, like any dependency. Read what you install.

## What a plugin can do

- Put a module of its own in place of an npm package's import, in the code of your pages and of the packages they load, and in an Electron app's main process, preload and processes. Never for code that runs on a server, and never where the import is written in the plugin's own package or in a file of its `scratch` folder, so its module can wrap the package it stands for.
- *Provisional:* stand in front of a Node module (`wraps`), such as `child_process`: the app's imports of it, and of `node:<name>`, load your module, whose own `import` of the name still loads the module behind, so you answer what you know and hand on the rest. `require()` gets your module's default export. The SDK's own bundler and `orivon-sdk/esbuild` do it; Vite, webpack and Next.js do not.
- *Provisional:* bring the pages of a project that names no site ([Pages](#pages)). The project then needs no page and no `orivon.json`, and asks for what the plugin adds.
- Add files to your site, under `orivon-plugins/<package>/`. Where one is a WebAssembly program, the `<meta>` policy of each page of your own that has one is widened by what lets the page start it.
- Add `crossOriginIsolated` and capabilities to the manifest. A list, such as `net.tcp.connect`, holds the entries `orivon.json` writes and the ones a plugin adds together; any other value you write in `orivon.json` wins. The commands print what each plugin adds; to keep a list to your own entries, leave the plugin out with `false`.

**Linux programs are not a plugin**: `orivon-sdk` does that itself, with a `linux` block in `orivon.json` ([Linux programs](site-linux.md)).

## A plugin that starts a project (*provisional*)

A folder that no framework is recognised in, that has no page of its own, may be a plugin's to start: today a folder that holds a `.jar`, a `pom.xml` or a Gradle build is `orivon-jvm-wasm`'s. `orivon-sdk init` says the command that installs that plugin (`--plugin <spec>` names it from somewhere else, such as a tarball). Run again once it is installed, `init` lets it ask its own questions, and writes its answer into `package.json` with the `start` and `build` scripts. A member `package.json` already has keeps its value. Where an install would run or follow something in the folder, `init` prints the command instead.

A plugin does this with `"orivon": { "init": "./init.js" }` in its `package.json`; the module's default export is an `InitPlugin` of `orivon-sdk/plugin`: `claims({ dir, files })` says whether the folder is its own, `flags` names the flags its questions take, and `init(app)` asks with `app.ask({ key, label, fallback, check })` (a flag named as the key answers it, and `--yes` takes the defaults) and answers `{ package, lines, findings }`.

## Writing one

A package is a plugin when its `package.json` names a module below it, whose default export is the plugin. This one is the whole of an example that a test of the SDK builds.

`package.json`:

```json
{ "name": "orivon-greeting", "version": "1.0.0", "type": "module", "orivon": { "plugin": "./plugin/index.js" } }
```

`plugin/index.js`:

```js
import { fileURLToPath } from 'node:url'

const file = (name) => fileURLToPath(new URL(name, import.meta.url))

/** @type {import('orivon-sdk/plugin').Plugin} */
export default {
  api: 1,
  setup (app) {
    const greeting = app.options.greeting ?? 'hello'
    return {
      imports: { greeting: file('greeting.js') },
      manifest: { capabilities: { net: { concurrentSockets: 128 } } },
      build: async () => ({ files: { 'words.txt': Buffer.from(String(greeting)) } })
    }
  }
}
```

`plugin/greeting.js`, what `import greet from 'greeting'` now loads:

```js
export default async function greet () {
  const answer = await fetch('/orivon-plugins/orivon-greeting/words.txt')
  return answer.text()
}
```

The types are `orivon-sdk/plugin`: `Plugin`, `PluginApp`, `PluginSetup`, `PluginBuild`, and `PLUGIN_API`, the number of the interface (now 1). Another number is refused by name.

### Pages

`orivon.pages` beside `orivon.plugin` names a folder below the package that holds an `index.html`. `build` and `start` make the site of it, as of any folder of pages, where the project has no site of its own: no `site`, `build`, `electron`, `server`, `terminal` or `linux` in `orivon.json`, no `framework` but `html`, no framework that `build` knows, and no `index.html` in its folder or in `site/`, `public/`, `www/` or `docs/`. The site goes to `dist/`, or where `out` says. The pages' scripts import the plugin's modules by relative paths, as the plugin's own imports are not replaced.

A plugin that runs the project itself, as `orivon-node-wasm` runs a Node.js project, adds `"runsProject": true`: a page or a framework of the project is then the program's, and the plugin's pages are the site, unless `orivon.json` has one of those keys, `framework` or `start`. That site goes to `dist-orivon/`, since such a program's own build often writes `dist/`.

Of two plugins with pages, one that runs the project comes first, then the order of `package.json`. `build` says which was taken; `false` for it under `plugins` gives the next.

```json
{ "orivon": { "plugin": "./plugin/index.js", "pages": "./plugin/pages", "runsProject": true } }
```

### `setup(app)`

Runs for every installed plugin when a command starts, again at each edit under `start`, and once more in a bundler of your own project that runs apart from the command. It may answer a promise. It is quick: what is slow goes in `build`. `check` runs it only for a site that `build` makes. The options and values handed to it are its own copies.

| `app` | What it holds |
|---|---|
| `dir`, `mode` | The folder of `orivon.json`; `start`, `build` or `check` |
| `options`, `env` | Your options in `orivon.json`, `{}` when none; the environment |
| `address`, `appPath` | Where the site serves your files (`/orivon-plugins/<package>/`); where the app's source tree is while it runs |
| `electron` | The parts an Electron app's `orivon.json` names; left out for any other site |
| `server`, `terminal` | The block of that name of `orivon.json`: [a server with its own pages](site-server.md), or [a program of the terminal](site-bare.md); left out for any other site |
| `scratch` | A folder of your own, `.orivon/plugins/<package>/`, kept between runs (`check` removes it again where it stayed empty). A module of `imports` may be one that `build` writes there |
| `limits` | The largest values a manifest may hold |
| `sources()` | The project's own JavaScript and TypeScript with what each file loads by a written name; read once, only if asked |

It answers any of:

| Key | What it says |
|---|---|
| `imports` | By the name code imports, the absolute file of the module that takes its place. `{ file, since }` holds only where the package installed for the importing file has that major version or later |
| `servers` | By the name `server.with` takes, the absolute file of the module that runs that server; answered only where `app.server` is there |
| `terminals` | The same for `terminal.with` and `app.terminal` |
| `wraps` | By the name of a Node module, the absolute file of the module that stands in front of it |
| `deferAddons` | Native add-on packages whose binding throws when it is called, not when it is required |
| `manifest` | `{ crossOriginIsolated: true, capabilities: {...} }` |
| `sources` | Files of the project an Electron app may name with `require.resolve` though the site does not hold them, written with `/` |
| `findings` | `{ level: 'problem' \| 'warning' \| 'hint', file, what }`; a problem stops the command |
| `build` | A function, run by `start` and `build` and never by `check` |

`build()` answers `files` (by path below your folder: bytes, or the absolute path of a file to copy), `findings`, and, for an Electron app, `early`: a program the page starts while it loads ([the type](../packages/sdk/src/plugins/types.ts)). Nothing of the site is written unless every plugin's build succeeds.

### A module that runs a server

The module of `servers` is bundled into the page, like one of `imports`. Its default export is `start(options)`: `options` holds `run`, `args`, `env` and `files`, each file a `path` below `/orivon/app/`, a `url` from the site's root and its `sha256`. It answers `onOutput((stream, text) => ...)`, `onExit((code, signal, reason) => ...)`, called once, and `stop()`. The types are `ServerStart` and `RunningServer` of `orivon-sdk/plugin`. Two plugins that answer one name are a problem. `terminals`: [site-bare.md](site-bare.md#for-who-writes-a-plugin).

### What the SDK checks

Each of these is a problem naming your package: the module does not load, has no `setup` or has another `api`; `setup` or `build` throws, throws later or leaves a promise rejected; two plugins replace one import; `wraps` names what is no Node module; an answer has the wrong shape (the line says what was wanted); a replaced name is one the shim answers itself (a Node built-in, `electron`, `better-sqlite3`) or is no package name; a file's path leaves your folder, holds a backslash, or names a file Windows cannot hold (`: * ? " < > |`, a trailing dot or space, a device name); a file of `sources` or a replaced import's module is not there after `build`. An unknown member of an answer is a warning. A `setup` or `build` that has not answered after a minute is named, and still waited for. Of two plugins giving `early`, the first (`package.json` order, by name in a list) wins; a hint names the other.

A site that holds an `orivon-plugins/` folder of its own, with a plugin installed, is refused: the folder is the plugins'.

## Where an import is replaced

`build` and `start` do it for plain pages and Electron apps; `check` replaces nothing. A project that builds with its own bundler gets the replaced imports from the line it already has ([`orivon()` or `withOrivon`](site-frameworks.md)), in `orivon-sdk` and by itself. The plugins' `build` does not run there, so their files come with `orivon-sdk build` and `start`.

| Bundler | Replaced import | `deferAddons` |
|---|---|---|
| The SDK's own, and `orivon-sdk/esbuild` | yes, with a shim whose plugin takes it; a `require()` gets the module's default export | yes |
| Vite, webpack, Next.js with webpack | yes; a `require()` gets what the bundler makes of the module | no |
| Next.js with Turbopack | by name for the whole app: `since` is read for the project's own copy, and a module that loads the package it stands for, or lies outside the project, is left out and said | no |

With a shim that takes no replaced imports, a bundle of the SDK's own stops and names the shim.

## What detection reads

The permissions and the functions that `build` and `start` report come from your source and the packages it loads. An import a plugin replaces is not followed, in the pages, the main process, the preload or a process, by the same rule as above (`since`, the plugin's own package, the exact name): the package is not in the site, and what the plugin's module needs is what its `manifest` says. So a plugin names every capability its module uses, the ones of a package its module still loads among them. Each value of a plugin's `manifest` that the site's manifest holds is printed once, also where detection found the same value.
