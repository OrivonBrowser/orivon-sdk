# orivon-sdk

The one package a developer installs to build a Web3site, a web page that runs Node.js and Electron code in Orivon. MIT-licensed, and thin: it holds no logic
of its own, only the names a project imports and runs, each pointing at the package that holds the thing.

```sh
npm install orivon-sdk
npx orivon-sdk start
```

The package is on npm. Its dependencies are `orivon-cli` (the command line), `orivon-site` (the page library),
`orivon-contracts` (the types of `window.orivon`) and `orivon-shim` (Node and Electron, rebuilt on `orivon.*`). Licence: [MIT](../../LICENSE-MIT). Its
[`NOTICE`](NOTICE) says which files of the MIT packages are copied from Orivon: none of this package's.

## What it holds

| Specifier | What it is |
|---|---|
| `orivon-sdk` (the command) | `npx orivon-sdk <command>` runs the command line of [`orivon-cli`](../sdk/README.md): `bin/orivon-sdk.js` loads that package's executable, so the check for an old Node and every command are the same ones. `--version` and `--help` say `orivon-sdk` |
| `import ... from 'orivon-sdk'` | Everything [`orivon-site`](../site/README.md) exports: `orivon`, the page's `window.orivon` typed as the contracts type it, and `isOrivon()` among the rest. It needs no window, so it can be imported in Node, in a server render and in the main process of an Electron app, where `isOrivon()` answers `false` |
| `orivon-sdk/globals` | Types only: `window.orivon` (with `fetch`, `resolve`, `askCrypto`, `askAddress`, `askAddresses` and `getStandards`), `window.orivonIntegration` and the global `orivon`, as the contracts declare them, each possibly `undefined`, since in any other browser it is: a page that calls `orivon` with no check imports it from `orivon-sdk`. `import ... from 'orivon-sdk'` brings the types too, so installing the package is all a project does to have `window.orivon` typed. A project `init` writes in TypeScript names it already: in `types` of `tsconfig.json` for React, Vue and Svelte, in `orivon-env.d.ts` for Next.js |
| `orivon-sdk/types/electron` | An ambient `declare module 'electron'` for a project that does not install Electron, below |
| `orivon-sdk/vite` | `orivon()`, the Vite plugin: `plugins: [orivon()]` in `vite.config` sends every Node built-in and `electron` a page imports to the shim's modules, in a Vite you run yourself. `orivon-sdk start` and `build` add the same plugin to a Vite project that has none of that name. Re-exported from `orivon-cli` without a copy |
| `orivon-sdk/next` | `withOrivon()`: `export default withOrivon(nextConfig)` in `next.config` sends every Node built-in and `electron` a page imports to the shim's modules, under Turbopack and under webpack, and leaves every setting you wrote. `orivon-sdk start` and `build` run the project's own Next.js, and stop on a configuration that does not call it. Re-exported from `orivon-cli` without a copy |
| `orivon-sdk/webpack`, `/esbuild` | `orivon()`, the plugin of that bundler: `plugins: [orivon()]` in `webpack.config`, or in the options of an esbuild build, does for a page what the Vite plugin does. A build for Node keeps Node's own modules and gets the shim's stand-in for `electron`. The SDK runs neither bundler: `build` and `start` in `orivon.json` name the project's own commands. Re-exported from `orivon-cli` without a copy |
| `orivon-sdk/linux` | The page library of a Linux program with windows: `openDisplay`, for a project that has a page of its own ([Linux programs](../../docs/site-linux.md)). Re-exported from `orivon-site/linux` |
| `orivon-sdk/plugin` | What a plugin of the SDK is written against: the types `Plugin`, `PluginApp`, `PluginSetup`, `PluginBuild` and the rest, and `PLUGIN_API`, the number of that interface ([plugins](../../docs/plugins.md)) |
| `orivon-sdk/node/<module>` | The shim's module of that name, for `fs`, `fs/promises`, `http`, and every other module the shim rebuilds. For `import` and for `require` |
| `orivon-sdk/electron` | The shim's Electron module, with the `browser`, `node` and `default` conditions the shim's own has |

## The import

```js
import { orivon, isOrivon } from 'orivon-sdk'

if (isOrivon()) {
  const page = await orivon.fetch('docs.orivonstack.eth')
}
```

`orivon` is `window.orivon`: in Orivon the same object, typed as `Orivon`, with no check needed before a call. In any other place, a desktop app, a
website, a frame, a server render, a test with no fake, it is an object with the same members, and each function rejects, or throws where the browser's own
answers at once, with one sentence that says the page is not running in Orivon and names `isOrivon()`. A module that was read before the browser put its
object in the page still reaches it: each call looks again. A page with no build step has `window.orivon` alone, which the browser gives every page. The
global `orivon`, bare or on `window`, is typed as possibly `undefined`, because in any other browser it is.

A bundler leaves the stand-in out of a page that imports only `isOrivon`: the call that makes `orivon` is marked as having no effect, so nothing of it
stays. Measured with esbuild 0.28 and rolldown 1.2, which Vite 8 runs; `tests/import.test.ts` holds it for esbuild.

`isOrivon()` is `getOrivon() !== null`: `true` when `window.orivon` is there, `false` in any other browser, in a frame, in a test, in Node and in the main
process of an Electron app. `getOrivon()` is the same object or `null`. The rest of the page library is described in [`orivon-site`](../site/README.md).

The Vite, webpack and esbuild plugins are also named `orivon`: `import { orivon } from 'orivon-sdk/vite'` is the plugin of a build configuration, and
`import { orivon } from 'orivon-sdk'` is the page's object. A file that needs both renames one.

## The types of `electron`

A Web3site can call `dialog`, `clipboard` and the rest of Electron's modules, and a project that has no `electron` installed has no types for them.
`orivon-sdk/types/electron` declares the module. Name it once:

```ts
/// <reference types="orivon-sdk/types/electron" />
```

or list it in the `types` of `tsconfig.json`. A project `init` writes in TypeScript names it already: in `types` of `tsconfig.json` for React, Vue
and Svelte, in `orivon-env.d.ts` for Next.js. It covers the members the examples of the Web3site pages call and no more:

| Module | Members |
|---|---|
| `app` | `getPath`, `getName`, `getVersion`, `whenReady` |
| `clipboard` | `readText`, `writeText` |
| `dialog` | `showOpenDialog`, `showSaveDialog`, `showMessageBox` |
| `shell` | `openExternal`, `openPath`, `showItemInFolder` |
| `safeStorage` | `isEncryptionAvailable`, `encryptString`, `decryptString` |

A project that installs `electron` leaves it out: Electron's own types are the whole module, and a member not in the table is there. Under
`skipLibCheck`, which the templates set, a project that names both still passes and reads Electron's own; without it the compiler finds each member
declared twice.

## The bundler paths

A bundler that sends `fs` to the shim needs a specifier that resolves from the project's root. Under a strict package layout such as pnpm's, only a
project's own dependencies resolve from there, and `orivon-shim` is a dependency of this package, so `orivon-shim/node/fs` does not. `orivon-sdk/node/fs`
does, and it is a file of this package that re-exports the shim's:

```js
// node/fs.js
export * from 'orivon-shim/node/fs'
export { default } from 'orivon-shim/node/fs'
```

```js
// node/fs.cjs
module.exports = require('orivon-shim/node/fs')
```

`electron.js` and `electron.cjs` are the same for `orivon-shim/electron`. The shim chooses its Electron file by condition: the runtime for a page under
`browser`, and under `node` a stand-in that answers a server render. The re-export names the shim's specifier, so the choice is made where the bundler
meets it, and `orivon-sdk/electron` carries the three conditions so that its map reads like the shim's.

These files are generated and never edited. `npm run generate:orivon-sdk` writes them from the list of modules the shim ships (its `aliases` file, or in a shim
that has none the table that file is made from), and `npm run check:orivon-sdk`, one of `npm run check`, fails on a file that is edited, missing or left over.
The files have no types: a project that imports a shim module by hand already has `@types/node`.

## Dependencies

| Dependency | Why |
|---|---|
| `orivon-cli` | The command and the four adapters this package re-exports. Business Source License 1.1 |
| `orivon-site` | The page library `orivon-sdk` re-exports, `isOrivon()` included |
| `orivon-contracts` | The types of `window.orivon`, which `globals.d.ts` names |
| `orivon-shim` | What `orivon-sdk/node/*` and `orivon-sdk/electron` re-export |

No other dependency, and no native module.
