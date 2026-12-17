# One project, a Web3site and a desktop app

For a developer who wants the project that opens in Orivon to run as a desktop app in Electron too, from the same source.

```
npx orivon-sdk init --desktop
```

In a folder that holds no project, `init --desktop` writes a new Web3site in React, Vue or Svelte (`--framework`, `--lang` and `--yes` as [`init` in a new folder](site-init.md#init-in-a-new-folder) takes them) and a desktop shell beside it, and installs once. In a folder that already holds a Web3site built through Vite, it adds the shell alone. A component that imports `node:fs` or `electron` then runs in both places as it is written, and `isOrivon()` of `orivon-sdk` answers `true` in Orivon and `false` on the desktop.

`init --desktop --dry-run` names every file and every key it would write, and writes nothing.

## What it writes

| File | What it holds |
|---|---|
| `main.cjs` | The main process: one window, which loads the built page `dist/index.html` at the address `app://dist/index.html`, which the file answers from `dist/` alone. Electron starts from it. In Orivon the same file runs in the page, before the page's own code, and its window is the tab |
| `vite.desktop.config.ts` | The build settings: the project's own `vite.config.ts` with `base: './'` and `orivon({ desktop: true })` laid over it. `.js` beside a JavaScript configuration |
| `package.json` | `"name"`, where the project has none, the folder's name as [`init` in a new folder](site-init.md#init-in-a-new-folder) gives it, `"main": "main.cjs"`, the scripts `desktop` (`electron .`), `desktop:build` (`vite build --config vite.desktop.config.ts`) and `desktop:dev` (`vite --config vite.desktop.config.ts`), `electron` in `devDependencies` and `@electron/remote` in `dependencies`, each at one exact version |
| `orivon.json` | The `electron` block: `main`, the built `page`, `build`, the command that runs `desktop:build`, and `start`, the command that runs `desktop:dev` |
| `.gitignore` | `dist-orivon/`, when the project has the file and it does not name the folder |

It changes nothing a developer wrote. A file that is already there is kept, a key of `package.json` that is already set keeps its value, and each is named in what `init` prints. A `"main"` of your own is kept too: Electron then starts from your file, and `init` says to name `main.cjs` there. With an `electron` block already in `orivon.json` it has nothing to add. `init` installs nothing in a project that exists: it prints the install to run.

```json
{
  "framework": "react",
  "electron": {
    "main": "main.cjs",
    "page": "dist/index.html",
    "build": "npm run desktop:build",
    "start": "npm run desktop:dev"
  }
}
```

`framework` stays: detection reads the permissions from your source through it. The `electron` block makes `build` and `start` treat the project as an Electron app ([site-electron.md](site-electron.md)), so the site is written to `dist-orivon/` and `dist/` is the page Vite built.

## Running it

```
npm run desktop:build     the page, once, into dist/
npm run desktop:dev       the page, served by Vite while you edit
npm run desktop           the desktop app: Electron opens the page built into dist/
npx orivon-sdk start      the Web3site, served for Orivon
npx orivon-sdk build      the Web3site, into dist-orivon/
```

`build` runs `desktop:build` itself, since `orivon.json` names it: the Web3site is made from the page the desktop app loads. `start` runs `desktop:dev`, Vite's dev server with the same settings, and serves its page behind the boot: an edit of a component reaches the open page by Vite's hot reload, and `desktop:build` is not run.

While you edit the desktop app, `main.cjs` loads the address the variable `ELECTRON_RENDERER_URL` names in place of the built page, so Vite's dev server can serve it: `npm run desktop:dev` in one terminal, and `ELECTRON_RENDERER_URL=http://localhost:5173 npm run desktop` in another.

## How one build runs in both places

Without the settings, the `orivon` plugin puts Orivon's modules for `node:fs` or `electron` into the page, and those need Orivon. With `orivon({ desktop: true })`, an import of a Node module or of `electron` becomes a small module that asks for the real one when the page runs:

- **On the desktop** the window's own `require` answers, with Node's and Electron's modules. `main.cjs` gives the window that `require` (`nodeIntegration`), in the world the page's code runs in (no `contextIsolation`).
- **In Orivon** the modules Orivon gives an Electron app answer, which are loaded before `main.cjs` runs.

The names a module exports are read from the tables of Node's and Electron's exports that come with `orivon-sdk`, so `import { readFile } from 'node:fs/promises'` builds as written, and a name the page never uses is left out. A name those tables do not hold is reached through the default export (`import fs from 'node:fs'`, then `fs.name`).

`base: './'` makes the page name its scripts beside it, so one build is served from the app's own address on the desktop and from the site's address in Orivon.

The window loads `app://dist/index.html`, not the file. A page loaded from a file cannot run the module script Vite writes, and turning `webSecurity` off to allow it would let any code in the window read any file. So `main.cjs` registers `app` as a standard, secure scheme before the app is ready, answers it from the `dist/` folder, answers a path outside that folder with 404, and leaves web security on.

## What differs on the desktop

- **The page has Node.** That is what lets a component import `node:fs`, and it means any code that runs in the page can do what the app can. Load only your own page in the window. `main.cjs` sends every link to another site to the person's browser, and whatever else you show belongs in an `<iframe sandbox>` or a `<webview>`.
- **No permissions are asked.** Orivon asks the person for what the manifest declares. Electron asks nothing: on the desktop every Node function works for every path and every port. `main.cjs` asks for no file, so the Web3site declares `fs` only where your own code uses files (or where `electron.files` packs some), and asks for no private folder before it.
- **A relative path is a folder of the app's own.** `writeFile('note.txt', text)` writes into the site's private folder in Orivon, and into `app.getPath('userData')` on the desktop: `main.cjs` makes it the working folder once the app is ready, before the window opens. A path under `app.getPath('userData')` is a private folder in both. Electron names that folder after the `name` of `package.json` (`~/.config/<name>` on Linux), so no other app keeps its files there unless it has the same name; a project with no name would be `Electron`, the folder every Electron app without a name shares, which is why `init --desktop` writes one.
- **`dialog`, `clipboard` and the other modules of the main process** reach the page through `@electron/remote` on the desktop, which `main.cjs` turns on for its window. In Orivon the page has them itself. You import them from `electron` either way.
- **Routes live in the hash.** The app's address answers the files of `dist/`, not routes, so `/about` is a 404: keep the hash router the templates start with.

## What it does not do

- **Next.js.** `init --desktop --framework next` is refused, and so is a Next.js project: the shell is written for a page that Vite builds.
- **A project built by its own command.** With a `build` or a `start` in `orivon.json`, `init --desktop` stops: the settings are laid over a build that goes through the `orivon` plugin.
- **A configuration written as a function.** `vite.desktop.config.ts` merges an object. Where `vite.config.ts` exports a function, call it in `vite.desktop.config.ts` and merge what it returns.
- **Web Workers with Node.** A worker that imports a Node module keeps Orivon's module, which works in Orivon. On the desktop a worker has no `require` unless you turn `nodeIntegrationInWorker` on, and the settings do not cover it.
- **An installer.** The scripts run the app from the project's folder. A packager of your choice must keep `main.cjs`, `dist/` and `@electron/remote`.

The tests of the SDK build the page once and run it both ways without starting Electron: behind Orivon's boot in a test page, and from its file with Node's own `require`. They run `main.cjs` against a stand-in for `electron`, which holds the scheme it registers, what it answers, the address the window loads and the working folder. A run in Electron itself is not part of them yet.
