# Porting a Pear desktop app

For a developer whose Electron app starts a Bare worker, as Pear desktop apps do, and who wants `build` to make the worker and Orivon to run it.

**Provisional.** The manifest a worker asks for is written for the Orivon this SDK is synced to, and changes with it: `check` says what that Orivon accepts. The page holds for that Orivon only.

A Pear desktop app starts its worker with `PearRuntime.run(require.resolve('../workers/main.js'), args)` from `pear-runtime`. In Orivon the main process is a script of the page and cannot start a process. The plugin [`orivon-bare-wasm`](plugins.md) makes the worker run in `bare.wasm`, Bare and its add-ons built as one WebAssembly program, in the page's own sandbox under the site's own permissions. The worker itself is not changed.

## The plugin

In the app's folder:

```bash
npm install orivon-sdk
npm install orivon-bare-wasm
```

That is all: the SDK finds it in `package.json`. `orivon.json` has no key to set.

| It does | In short |
|---|---|
| Finds the workers | A file started by a written path, as above; else a file that uses Bare and that no other file of the project loads. The build prints what it took |
| Bundles each | Into `orivon-plugins/orivon-bare-wasm/` of the site, beside `bare.wasm` and its `THIRD-PARTY-NOTICES` |
| Answers imports | `bare-sidecar` and `pear-runtime` in the main process and the page start the worker in the page; `corestore` and `hyperswarm` required there throw when one is made |
| Writes the manifest | `"crossOriginIsolated": true`, which the worker's threads need ([what that costs](site-manifest.md)), `capabilities.fs: {}` (a private folder for its files), `capabilities.net.concurrentSockets: 512`, and the UDP a worker on Hyperswarm needs ([permissions](#permissions)); what `orivon.json` writes stands. The commands print each |

When the list of workers is wrong, or a worker lives below `node_modules`, name the files. This is the one option:

```json
{ "plugins": { "orivon-bare-wasm": { "entries": ["workers/main.js"] } } }
```

The environment variable `ORIVON_BARE_PROGRAM` names another `bare.wasm` to use. The rest is in the package's own page (`node_modules/orivon-bare-wasm/README.md`).

A bundle holds code and no licence files: what a package's licence asks of a copy is yours to meet.

## Permissions

The worker reaches the network as the page would, with the permissions the visitor grants the site. Where a worker loads a package that stands on `udx-native`, as Hyperswarm and HyperDHT do, the plugin asks for its UDP: a port of its own and any peer's public address. It is what this would write:

```json
{ "capabilities": { "net": { "udp": { "bind": { "network": ["49152-65535"] }, "send": ["*:*"] } } } }
```

To ask for less, write `net.udp.bind` or `net.udp.send` in `orivon.json`: each takes the place of the plugin's. Nothing else the worker's code uses is detected: a web server it calls is yours to list, under `net.https` or `net.tcp`. `"*:*"` reaches public addresses only. Two peers in one home, a laptop and a desktop, meet at their private addresses, which `net.udp.sendLan` asks for: the person is asked about the devices in their home as a question of its own. An Orivon that does not know the key refuses the whole manifest, so leave it out until the Orivon your visitors have knows it; without it two peers in one home may not connect.

## What a worker meets

| Area | In a WebAssembly worker |
|---|---|
| Add-ons | Those linked into the program, each at one version; no `.bare` file is opened. An add-on of another major stops the build with its name. One that is not linked is a warning: the worker runs, and the code that loads that add-on fails |
| Platform | `Bare.platform` is `wasix`, `Bare.arch` is `wasm32`, which a package's `exports` may not list |
| What the host has no answer for | The call says so (`ENOSYS`, `ENOTSUP`) |
| Speed and memory | The JavaScript runs on QuickJS, many times slower at computing than native Bare, and memory never shrinks once taken |

## An app you already have

Followed on a clean copy of an existing app, a file-sharing app whose worker holds about 950 files, these steps changed no line of its JavaScript.

1. **Install as the app is**: `npm ci --ignore-scripts`, then `npm install --save-dev --ignore-scripts orivon-bare-wasm`. No script of its add-ons is needed.
2. **Write `orivon.json`** beside `package.json`: an `electron` block with `main`, `preload` and `page` ([site-electron.md](site-electron.md)), where `build` is the command that builds the page alone (never the one that packages the app), and `files` lists what the main process or the worker reads by path, such as a settings file, its tray and window icons or the folder of the built page ([site-electron.md](site-electron.md)). Add the network permissions below.
3. **Run `orivon-sdk build`.** An add-on of another major version than the linked one is the usual stop: install a newer version of the package the line names as asking for it. A line for each add-on that gets the linked version's JavaScript is a note, not a problem.
4. **Open it** ([`preview`](cli-site.md#preview)) and look at the page's console, where the main process and the worker print too.

What such an app meets, and what it takes:

| In the app | In Orivon | To do |
|---|---|---|
| The main process requires `corestore`, `hyperswarm` or `sodium-native` at its top, for the package's updater | They load; making a store or a swarm there throws | Nothing, if the app makes none without an `upgrade` link |
| `new PearRuntime()` | Throws: Orivon updates apps itself | Start the worker with `PearRuntime.run` where there is no `upgrade` link |
| `safeStorage` without waiting | Works only after `setUsePlainTextEncryption(true)`, with a key that is no secret | Use the `Async` forms to have the browser keep the key |
| The window reaches the worker over a socket of its own: `bare-pipe` listening on a path, `net.connect(path)` in the main process | They meet at the path, and the peer is this user | Nothing |
| A folder that must have the mode `0700` | Modes are kept and shown on both sides | Nothing |
| A policy of the page's own in a `<meta>` | It would bind the main process and the worker too | Nothing: `build` allows the built page the worker's start, and says so |
| `app.isPackaged` | `true`, under `orivon-sdk start` as well | Do not wait for a development build's variables |
| Peers on the person's own network | Two people behind one address may not meet ([permissions](#permissions)) | Nothing yet |
| A file or folder the person picks or drops | Its path opens in the worker too, until the page reloads: then it is gone, as if deleted | Ask again after a reload, before the app takes it for deleted |

## What is different from the installed app

- A download is written into the site's own storage, not the computer's Downloads folder.
- A file or folder the person picks is reachable while the page is open.
- Nothing runs once the tab is closed: no tray, no start at login, no updater of the app's own.
- A key the app keeps is a file of the site: clearing the site's data loses it.

## The template

`orivon-sdk init my-app --template pear-desktop` writes the smallest app of this kind: a main that starts `workers/main.js`, a page that sends a message to every peer and a worker on a Hyperswarm topic. Its README names each file and each dependency with its licence, and how to put your own `upgrade` link in (`pear touch`). `npm install --ignore-scripts` then `orivon-sdk build` make it.
