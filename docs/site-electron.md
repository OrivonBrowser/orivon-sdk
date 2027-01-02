# An Electron app as a Web3site

For a developer whose project is an Electron app, with a main process, who wants to know what `build` and `start` make of it.

An `electron` block in `orivon.json` makes the project an Electron app, whatever else its folder shows. The SDK bundles the main process and the preload from source, and holds the scripts of each page until the main process has run, as Electron does:

```json
{
  "electron": {
    "main": "src/main/index.js",
    "preload": "src/preload/index.js",
    "page": "dist/index.html",
    "build": "npm run build:renderer"
  }
}
```

| Key | What it names |
|---|---|
| `main` | The main process, as source |
| `preload` | The preload script, as source; left out by an app that has none |
| `page` | The built page, or a list of pages: the first is the tab, and the others run hidden beside it |
| `build` | The command that builds the pages, when the app has one |
| `start` | The command that serves the page alone, without opening Electron, when the app has one. It goes in this block: a top-level `start` is a problem |
| `processes` | Each file the app starts as a process of its own, or loads by path while it runs |
| `files` | More it reads by path: [what is packed](site-electron-files.md) |

Paths start at the folder that holds `orivon.json`, which may be one package of a repository.

## What `build` writes

```
> npm run build:renderer
Bundled the main process and the preload: 1 page starts once the main process has run
Copied .orivon/raw to dist-orivon: 9 files
```

- **`electron.build` runs first**, in the project's folder, with `node_modules/.bin` on its `PATH`. A command that fails stops the build with its exit code named.
- **The site is the folder of the first page.** For `dist/index.html` that is `dist/`: every file of it is copied, `index.html` is the manifest's `entry`, and every other page of the list must be in that folder too. The folder itself is only read. An app with no build of its own, whose page is at the project's root, has that root as its site, without `node_modules`, `package.json`, `orivon.json` and the folders the SDK writes. Either site leaves out the code of the app's desktop side, which reaches the tab as bundles: what `main`, `preload` and `processes` name, the project's files they import and the `main` of `package.json`, but a file a page names, imports or writes. A file of `files` stays a file of the site.
- **What the app asks of Orivon** is read from the main process, the preload, each process and the scripts of each page: a row of the Permissions block for each permission ([site-start.md](site-start.md)) and a key of the manifest's `capabilities`.
- **The main process, the preload and each process** are bundled from source into `orivon-electron/` of the site, each under the hash of its bytes: `main.<hash>.js`, `preload.<hash>.js`, `process-0.<hash>.js`. An app that lists a process also gets `process-runtime.<hash>.js`, the shim's script that a process starts from. `require('electron')` and a Node built-in (`fs`, `node:path`) are not inside a bundle: each asks the one runtime of the page, `runtime.<hash>.js`, so the main process, the preload and the page share one `electron`. A part is a classic script, or an ES module when its code awaits outside every function, imports a `.wasm` file or holds the SQLite engine.
- **The files of `electron.files`** are packed into `orivon-electron/` too: the files in the order of their paths, their bytes in parts of at most 32 MiB (`files-0.<hash>.bin`, ...) and an index (`files.<hash>.json`), which the configuration names with its stamp. At the app's first start, and after a build that changes one of them, the boot writes each file under the app's folder at its path from the folder of `orivon.json`: a file `migrations/001.sql` that the main process reads as `path.join(__dirname, 'migrations', '001.sql')` is where it looks. The build says what it packed in one line, `electron.files: 62 files, 1.2 MiB in 1 part, written under the app's folder at its first start`, and warns past 800 files, which the first start writes at about 80 a second before the main process runs.
- **A process** runs in a Worker of the page. A classic one leaves its exports where the Worker reads them, and an `import()` of a path the build cannot read, such as one `main` hands a process in its environment, becomes a call of the Worker's `require`, which finds every file of `processes` by its path. When one process needs an ES module, every process is one, since a process built as a module loads only files built as modules.
- **A script of a page** that imports a Node module or `electron`, or calls `require()`, is bundled beside its file over the same runtime. A page whose own scripts call `require()` is given a `require` as a window with Node integration has.
- **The boot script**, `boot.<hash>.js`, is the shim's boot followed by one call that hands it the configuration: where each bundle is, the pages, the app's path and the identity below.
- **The out folder is `dist-orivon/`**, beside the desktop build in `dist/`, unless `out` names another. From there on the build is a site's: the pages are fitted, the visitor page placed, the manifest written, the folder hashed ([the commands of a site](cli-site.md)).

## What a page looks like

A page of the list keeps every script where it was, of a type no browser runs, with a link ahead of it that fetches its file while the page waits:

```html
<script src="orivon-electron/boot.8aa825a0.js"></script>
<link rel="preload" as="script" href="classic.js">
<script type="orivon/held" data-orivon-type="classic" src="classic.js"></script>
<link rel="modulepreload" href="module.js">
<script type="orivon/held" data-orivon-type="module" src="module.js"></script>
```

The boot script stands in the head ahead of every other code of the page, behind the visitor page's two scripts. It starts the main process; when a window loads the page, the preload runs and then the held scripts, in the order a parser would run them, with `DOMContentLoaded` and `load` heard as in Electron. A script written in the page is moved to a file ([what a page runs](site-policy.md)); [its policy](site-electron-policy.md) is widened. A page of the site that the list does not name has no boot; its scripts carry their own modules.

`__dirname` in the main process and the preload is the app's folder as the app would see it installed: the folder of `main` when `package.json` names another file as its `main`, else the folder of each source file. In a process and in a script of a page it is the folder of the source file.

## What the main process and the preload are bundled with

An app with a build of its own (its `package.json` names another file than `electron.main` as `main`) has a bundler config that puts values into that source. `build` reads them from it, so the SDK's bundle holds the same:

```
hint build/webpack.main.config.js: the main process is bundled with APP_LABEL replaced by "Toy", as this config has the app's own build do
```

- **Which config.** A webpack config whose entry is `main` or `preload` (one a script names with `--config`, or a `webpack*.config.*` in the project's folder or a folder of it), `vite.config.*` or the one a script names, `electron.vite.config.*`, and `forge.config.*` with the configs its webpack or Vite plugin names. Each runs in its own process, in the project's folder, with `NODE_ENV=production`, 30 seconds at most. Vite's and electron-vite's are loaded by the app's own, `__dirname` and all. A config that throws, ends that process or does not answer is a warning at its file, and the app is bundled without it.
- **What is read.** webpack's `DefinePlugin`, `EnvironmentPlugin` and `resolve.alias`; Vite's `define`, `resolve.alias` and `import.meta.env` (its own members, and the variables of the `.env` files and of the environment that `envPrefix` lets through); the names Electron Forge defines for each window, such as `MAIN_WINDOW_WEBPACK_ENTRY`. Each is a hint too.
- **What is not.** A value that is code and no value (`Date.now()`), a function, an alias that is a pattern or a relative path: each warns there, and the name stays as written. The options given to `vite-plugin-electron` are not read. `process.platform`, `process.arch`, `process.type` and `process.env.NODE_ENV` are the SDK's whatever the config gives them.
- **A name nothing declares**, which a script of your build writes into the built file after the bundler ran, would stop the app at the line that reads it. It is bundled as a member of `globalThis`, which reads `undefined`, with a warning at that line.
- **`bindings` and `node-gyp-build`** are bundled as a loader that throws when it is asked for an addon, with a warning at the line that asks: a package that has another way takes it. [Some get a stub](site-electron-source.md#a-native-addon). An installed `sodium-javascript` answers a `sodium-native` no plugin gives.
- **A `.wasm` import, `import.meta.glob` and a file kept compressed** are taken as the app's own build takes them: [what the source may hold](site-electron-source.md).

`electron.main` may also name the file your own build wrote (`dist/main.js`): it is bundled the same way, and no config is read: that file holds every value.

## What `start` does

`orivon-sdk start` makes the same app in `.orivon/start`, serves it behind the proxy, and makes it again after each edit, which reloads the open pages. An app whose page has a dev server of its own names it in `electron.start`: [an Electron app under `start`](site-electron-start.md).

## What stops a build, and what does not

| What | Level |
|---|---|
| `main`, `preload` or a process that is no file; a page that is no file once `electron.build` ran | Problem, at `orivon.json` |
| A page of the list outside the folder of the first page | Problem, at `orivon.json` |
| A Node built-in the shim has no module for, imported by a file of your own | Problem, at the file and line |
| The same in a package of `node_modules`, or a native addon | Warning: the package gets a module that throws when it is required, so the app runs until it needs it |
| A page whose `<base>` leads outside the site | Problem: the boot script cannot be placed in it |
| An `orivon-shim` with no Electron boot | Problem: install the version this SDK names |
| An `orivon-shim` with no script for a process, in an app that lists one | Warning: the app runs until it starts one |
| A path of `files` that leads outside the project or is not there, one in the out folder or `.orivon`, a link, a name with a backslash | Problem, at `orivon.json` or the file |
| More than 800 files in `files` | Warning: the first start waits for them |
| A process that holds the SQLite engine, in an app whose `orivon.json` does not set `"crossOriginIsolated": true` | Warning: a database file opens, and a file is read synchronously, only in an app that sets it, and a build never sets it |

With a problem nothing of a page is written: the pages stay as the app built them.

## The Electron identity

An app reads `process.versions.electron`, `process.type` and the `Electron/` token of the user agent to know that it runs in Electron. The configuration tells the boot which Electron: the version of the `electron` package the project installs, else the one the shim's table follows. The Chromium is the one the tab runs. `"identifyAsElectron": false` in `orivon.json` turns the three off; the boot still runs.

A site with no `electron` block whose own source imports `electron` has no boot. `build` places the shim's identity script in each of its pages that runs a script, as the first one, behind the visitor page:

```html
<script src="orivon-electron/identity.5c0de1ab.js" data-orivon-electron="44.9.3" data-orivon-chrome=""></script>
```

No page has both. The script is left out with `identifyAsElectron: false`, and where only a package of `node_modules` imports `electron`. `start` places the same tag in each page as the proxy sends it, and answers the script from memory.

## What is not carried yet

- **`electron.processes`** are bundled and named in the configuration, by the path `orivon.json` lists each by, with the script a process starts from; what starts one at run time is the shim's.
