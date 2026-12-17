# web3site-vue

What `orivon-sdk init` writes in a folder that holds no project yet, when the answer is Vue: a Web3site on Vite.
`web3site-vue` is the project in TypeScript. `web3site-vue-js` is the same project in JavaScript, which `npm run
generate:templates` makes from the first by taking the types out (the `.ts` files become `.js` files, each `<script lang="ts">`
block a `<script>` block, and there is no `tsconfig.json`): edit `web3site-vue`, never the twin, and `npm run check:templates`
fails on a twin that is not what it makes.

## What init writes

| File | What it holds |
|---|---|
| `index.html` | The one page, which loads `src/main.ts` |
| `src/main.ts` | Mounts the router's view with the router of `src/router.ts` |
| `src/router.ts` | The router with the hash history (`createWebHashHistory()`), so a route opens the same way in Orivon, on a static host and through a gateway; `/` shows `App.vue` |
| `src/App.vue` | The page's component, which a developer replaces with their own: a clock whose timer `onMounted` opens and `onUnmounted` closes, held in a plain variable as a server or a socket would be |
| `vite.config.ts` | Vite with the Vue plugin, and no other setting |
| `tsconfig.json` | Strict TypeScript for the page, with Node's types (a component may import `node:http`), Vite's, and orivon-sdk's (`orivon-sdk/globals` and `orivon-sdk/types/electron` in `types`), so `window.orivon` is typed in every file with nothing imported, and so is `electron`, which a component imports with no Electron installed. `types` is where the project names the types no file imports, as it names Vite's |
| `orivon.json` | `{"framework": "vue"}`, the one setting that is not a default |
| `package.json` | Merged into the folder's own: init adds each script and dependency the file lacks, keeps every key it already has, and says what it added; it adds `orivon-sdk` too, at its own version, when no dependency list names it |
| `.gitignore` | `node_modules/`, `dist/` and `.orivon/`, added to the folder's own when it has one |

`template.json`, `smoke.test.ts`, `smoke.lock.json`, this README and `LICENSE` stay here. `smoke.lock.json` is the lock
`npm run smoke` installs from, so the CID `template.json` freezes holds: after a change of a version, write it again with
`node scripts/smoke-templates.ts --lock web3site-vue`. The twin packs to other bytes, because Vue compiles a `<script setup
lang="ts">` component through `defineComponent` and a JavaScript one without it, so `template.json` freezes its CID too, as
`smoke.jsCid`, which `npm run generate:templates` writes into the twin. Init writes nothing over a file the folder holds: it names
each one it would have written and writes nothing at all. Then it runs the install of the package manager the folder already
uses (npm when it shows none).

## Pinned versions

Every dependency is one exact version, so a project written today installs the same code tomorrow.

| Package | Version | Why |
|---|---|---|
| `vue` | 3.5.47 | The current Vue |
| `vue-router` | 5.7.0 | `createRouter` and `createWebHashHistory`, the hash history |
| `vite` | 8.4.2 | The current Vite, on Rolldown, which bundles a page's own `require()` with nothing set |
| `@vitejs/plugin-vue` | 6.1.1 | The Vue plugin for Vite 8: `.vue` files, and hot reload while you edit |
| `typescript` | 5.9.3 | The version `orivon-sdk` reads a project's source with, so the type check and the SDK read the code the same way |
| `vue-tsc` | 3.4.1 | The type check of `.vue` files (`npx vue-tsc --noEmit`), which `tsc` alone does not read |
| `@types/node` | 24.19.5 | Node 24's types, for the Node modules a component imports: the Node a Web3site's page gets is Node 24's |

The JavaScript twin has no `typescript`, no `vue-tsc`, no `@types/` package and no `tsconfig.json`.

## The desktop shell

`desktop/` holds what `orivon-sdk init --desktop` adds beside the files above, so that the same project is a desktop app in
Electron too. `init` without `--desktop` writes none of it.

| File | What it holds |
|---|---|
| `desktop/main.cjs` | The main process, written to the project as `main.cjs`: one window that loads the built page from `app://dist/`, a scheme of the app's own that the file answers from `dist/` alone, with the working folder set to `app.getPath('userData')`, so a relative path lands in the app's own folder. It gives the page Node (`nodeIntegration` on, `contextIsolation` off), which is what lets a component import `node:fs` as it is written, and which means code that runs in that page can do what the app can: the file loads the project's own page alone, and sends a link to another site to the person's browser |
| `desktop/vite.desktop.config.ts` | The build settings: `vite.config.ts` with `base: './'` and `orivon({ desktop: true })` laid over it, so one build of the page runs in Orivon and in Electron |
| `desktop/package.json` | What is merged into the project's `package.json`: `"main"`, the scripts `desktop`, `desktop:build` and `desktop:dev` (Vite's dev server with the same settings, which `orivon-sdk start` runs: `orivon.json` names it as `electron.start`), and the two packages below |

| Package | Version | Why |
|---|---|---|
| `electron` | 44.9.3 | The Electron the shim's table of functions follows, so the page reads one version in Orivon and on the desktop |
| `@electron/remote` | 2.1.4 | How a page reaches `dialog`, `clipboard` and the other modules Electron 44 keeps for the main process. The desktop app needs it when it runs, so a packager must keep it |

The smoke of this template then adds the shell with `init --desktop` and builds the page and the site again. It starts no
Electron. `docs/site-desktop.md` of the SDK says what the shell does and what it does not.

## Licence

The files of this template are under the MIT licence in `LICENSE`.
