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
| `processes` | Each file the app starts as a process of its own |

Paths start at the folder that holds `orivon.json`, which may be one package of a repository.

## What `build` writes

```
> npm run build:renderer
Bundled the main process and the preload: 1 page starts once the main process has run
Copied .orivon/raw to dist-orivon: 9 files
```

- **`electron.build` runs first**, in the project's folder, with `node_modules/.bin` on its `PATH`. A command that fails stops the build with its exit code named.
- **The site is the folder of the first page.** For `dist/index.html` that is `dist/`: every file of it is copied, `index.html` is the manifest's `entry`, and every other page of the list must be in that folder too. The folder itself is only read. An app with no build of its own, whose page is at the project's root, has that root as its site, without `node_modules`, `package.json`, `orivon.json` and the folders the SDK writes.
- **The main process, the preload and each process** are bundled from source into `orivon-electron/` of the site, each under the hash of its bytes: `main.<hash>.js`, `preload.<hash>.js`, `process-0.<hash>.js`. An app that lists a process also gets `process-runtime.<hash>.js`, the shim's script that a process starts from. `require('electron')` and a Node built-in (`fs`, `node:path`) are not inside a bundle: each asks the one runtime of the page, `runtime.<hash>.js`, so the main process, the preload and the page share one `electron`. A part is a classic script, or an ES module when its code awaits outside every function or holds the SQLite engine.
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

The boot script stands in the head ahead of every other code of the page, behind the visitor page's two scripts. It starts the main process; when a window loads the page, the preload runs and then the held scripts, in the order a parser would run them, with `DOMContentLoaded` and `load` heard as in Electron. A script written in the page is moved to a file first, as in any site ([what a page runs](site-policy.md)). A page of the site that the list does not name is left as it is and has no boot.

`__dirname` in the main process and the preload is the app's folder as the app would see it installed: the folder of `main` when `package.json` names another file as its `main`, else the folder of each source file. In a process and in a script of a page it is the folder of the source file.

## What the main process and the preload are bundled with

An app with a build of its own (its `package.json` names another file than `electron.main` as `main`) has a bundler config that puts values into that source. `build` reads them from the config, so the SDK's bundle of the same source holds the same:

```
hint build/webpack.main.config.js: the main process is bundled with APP_LABEL replaced by "Toy", as this config has the app's own build do
```

- **Which config.** A webpack config whose entry is `main` or `preload` (one a script names with `--config`, or a `webpack*.config.*` in the project's folder or a folder of it), `vite.config.*` or the one a script names, `electron.vite.config.*`, and `forge.config.*` with the configs its webpack or Vite plugin names. Each is run in a process of its own, in the project's folder, with `NODE_ENV=production`, for 30 seconds at most. A config that throws, ends that process or does not answer is a warning at its file, and the app is bundled without it.
- **What is read.** webpack's `DefinePlugin`, `EnvironmentPlugin` and `resolve.alias`; Vite's `define`, `resolve.alias` and `import.meta.env` (its own members, and the variables of the `.env` files and of the environment that `envPrefix` lets through); the names Electron Forge defines for each window, such as `MAIN_WINDOW_WEBPACK_ENTRY`. Each one is a hint at the config, as above.
- **What is not.** A value that is code and no value (`Date.now()`), a function, an alias that is a pattern or a relative path: each is a warning at the config, and the name stays as written. The options given to `vite-plugin-electron` are not read. `process.platform`, `process.arch`, `process.type` and `process.env.NODE_ENV` are the SDK's whatever the config gives them.
- **A name nothing declares**, which a script of your build writes into the built file after the bundler ran, would stop the app at the line that reads it. It is bundled as a member of `globalThis`, which reads `undefined`, with a warning at that line.
- **`bindings` and `node-gyp-build`** are bundled as a loader that throws when it is asked for an addon, with a warning at the line that asks: a package that has another way takes it.
- **A file kept compressed** (`.br`, `.gz`) with no plain file beside it, in an app whose main process inflates in a scheme handler (`protocol.handle`): in a tab the page fetches the file itself, so the site holds it inflated under its own name. One hint says how many.

`electron.main` may also name the file your own build wrote (`dist/main.js`): it is bundled the same way, and no config is read, since that file holds every value already.

## What `start` does

`orivon-sdk start` makes the same thing in `.orivon/start`, serves it behind the proxy and prints the ready line ([your dev server](site-dev.md)). The configuration says that it is `start`, so a main process that opens no window is said in the page.

- **An edit** in the project (outside `node_modules`, `.git`, `.orivon` and the out folder) makes the app again once the folder has been quiet for a tenth of a second: `electron.build` runs, the parts are bundled, the pages held. The line is `a file of the project changed: the app was built again, and the open pages reload`. A file written while `electron.build` runs is taken for the command's own, which may write outside its pages, and is read at the next edit.
- **A problem after an edit** (a command that fails, a part that does not bundle) is printed, and the pages are served as they were until the next edit mends it. A problem at the first making ends `start`.
- **`electron.start`** is read and not run in this version: the pages are the ones `electron.build` writes.

## What stops a build, and what does not

| What | Level |
|---|---|
| `main`, `preload` or a process that is no file; a page that is no file once `electron.build` ran | Problem, at `orivon.json` |
| A page of the list outside the folder of the first page | Problem, at `orivon.json` |
| A Node built-in the shim has no module for, imported by a file of your own | Problem, at the file and line |
| The same in a package of `node_modules`, or a native addon | Warning: the package gets a module that throws when it is required, so the app runs until it needs it |
| A page whose `<base>` leads outside the site | Problem: the boot script cannot be placed in it |
| An `@orivon/shim` with no Electron boot | Problem: install the version this SDK names |
| An `@orivon/shim` with no script for a process, in an app that lists one | Warning: the app runs until it starts one |

With a problem nothing of a page is written: the pages stay as the app built them.

## The Electron identity

An app reads `process.versions.electron`, `process.type` and the `Electron/` token of the user agent to know that it runs in Electron. The configuration tells the boot which Electron: the version of the `electron` package the project installs, else the one the shim's table follows. The Chromium is the one the tab runs. `"identifyAsElectron": false` in `orivon.json` turns the three off; the boot still runs.

A site with no `electron` block whose own source imports `electron` has no boot. `build` places the shim's identity script in each of its pages that runs a script, as the first one, behind the visitor page:

```html
<script src="orivon-electron/identity.5c0de1ab.js" data-orivon-electron="44.9.3" data-orivon-chrome=""></script>
```

No page has both. The script is left out with `identifyAsElectron: false`, and where only a package of `node_modules` imports `electron`. `start` does not place it in this version: under `start` such a page reads as it does without the identity.

## What is not carried yet

- **`electron.files`** are not shipped with the site in this version: the configuration says that there are none.
- **`electron.processes`** are bundled and named in the configuration, by the path `orivon.json` lists each by, with the script a process starts from; what starts one at run time is the shim's.
