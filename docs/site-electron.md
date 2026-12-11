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
| `start` | The command that serves the page alone, without opening Electron, when the app has one |
| `processes` | Each file the app starts as a process of its own, or loads by path while it runs |
| `files` | Each file, or folder of files, the app reads by path while it runs |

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

The boot script stands in the head ahead of every other code of the page, behind the visitor page's two scripts. It starts the main process; when a window loads the page, the preload runs and then the held scripts, in the order a parser would run them, with `DOMContentLoaded` and `load` heard as in Electron. A script written in the page is moved to a file first, as in any site ([what a page runs](site-policy.md)). A page of the site that the list does not name is left as it is and has no boot.

`__dirname` in the main process and the preload is the app's folder as the app would see it installed: the folder of `main` when `package.json` names another file as its `main`, else the folder of each source file. In a process and in a script of a page it is the folder of the source file.

## What `start` does

For an app with no `electron.start`, `orivon-sdk start` makes the same thing in `.orivon/start`, serves it behind the proxy and prints the ready line ([your dev server](site-dev.md)). The configuration says that it is `start`, so a main process that opens no window is said in the page.

- **An edit** in the project (outside `node_modules`, `.git`, `.orivon` and the out folder) makes the app again once the folder has been quiet for a tenth of a second: `electron.build` runs, the parts are bundled, the pages held. The line is `a file of the project changed: the app was built again, and the open pages reload`. A file written while `electron.build` runs is taken for the command's own, which may write outside its pages, and is read at the next edit.
- **A problem after an edit** (a command that fails, a part that does not bundle) is printed, and the pages are served as they were until the next edit mends it. A problem at the first making ends `start`.

### With the app's own dev server

`electron.start` is a command that serves the page alone, as Vite's dev server does:

```json
{
  "electron": {
    "main": "src/main/index.js",
    "page": "dist/index.html",
    "build": "vite build",
    "start": "vite"
  }
}
```

- **The command runs** as a site's dev server does, in a process group of its own, and `electron.build` does not run. `orivon.json` names no address for it: `start` reads the first `http://` address on `localhost`, `127.0.0.1` or `[::1]` that the command prints, waits until it answers there, and puts the proxy in front of it.
- **Each page of the list** is asked of the dev server by its path in the folder of the first page (`dist/index.html` is `/index.html`), and held behind the boot as the proxy sends it, as `build` holds it, with the reload script ahead of both and the visitor page's two scripts ahead of that, so nothing of the app runs [before the grant](visitor-page.md#in-orivon-before-the-grant). The boot, the runtime and the bundles are answered from memory. A page the list does not name gets no boot, and a listed page the dev server does not answer stops `start`.
- **The files of `files`** are packed as `build` packs them and named in the boot's configuration. The index, the parts and a `sqlite3.wasm` beside a bundle stay in `.orivon/start` and are answered from there, byte for byte; the proxy keeps 256 such names. An edit of a listed file packs them again: `a file electron.files lists changed: the files were packed again, and the open pages reload`.
- **An edit of a file the main process, the preload or a process is made from** bundles them again: `a file the main process, the preload or a process is made from changed: they were bundled again, and the open pages reload`. Any other edit is the dev server's, and its own hot reload goes on.
- **A page that calls `require`** is read on the dev server as `build` reads the built page: the page and each script it names. The boot then gives the page `require`, and the scripts the dev server serves are not bundled again: each `require` in them is answered by the runtime when it runs.
- **Ctrl+C** ends the dev server and everything it started.

A `start` key of its own beside the `electron` block is a problem: it is a site's dev server, with an address, and an app's goes in `electron.start`.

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
