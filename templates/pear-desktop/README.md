# {{name}}

A Pear desktop app for Orivon: an Electron main, a page, and a Bare worker that joins a Hyperswarm topic and relays the page's messages to
every peer. Its id is `{{id}}`. Plain JavaScript, no build step of its own: `orivon-sdk build` makes the site and the worker.
The worker is provisional: [Porting a Pear desktop app](https://github.com/OrivonBrowser/orivon-sdk/blob/main/docs/pear-desktop.md).

## What each file is

| File | What it holds |
|---|---|
| `electron/main.js` | the main process: one window, and `PearRuntime.run(require.resolve('../workers/main.js'), [topic, bootstrap])` when the page asks for the worker |
| `electron/preload.js` | the page's bridge to the main process: `start`, `send` and `onEvent` |
| `renderer/` | the page: it starts the worker, lists what the worker tells and sends each line to every peer |
| `workers/main.js` | the worker, run by Bare: it joins the topic and relays between `Bare.IPC` and the peers, one frame of `framed-stream` for each message |
| `orivon.json` | the project file: the Electron parts. The plugin adds what the worker needs of the network, and the build prints it |
| `package.json` | also `upgrade`, a Pear link: replace it with your own, made by `pear touch`, here and in `electron/main.js`, which passes it and `--no-updates` to the worker |

## The worker's arguments

The worker reads two: the topic's name (empty for the default one) and a list `host:port,host:port` of DHT bootstrap nodes (empty for the
public network). The page takes them from its address, `?topic=<name>&bootstrap=<host:port,...>`, so a test can run two peers against a
network of its own, for example one made with `hyperdht/testnet`.

## Build and run

```bash
npm install --ignore-scripts     # no dependency needs an install script to build
npx orivon-sdk build             # dist-orivon/ holds the site with the worker, and the manifest asks what it needs
npx orivon-sdk check
```

The worker runs as WebAssembly in the page's own sandbox. The plugin [`orivon-bare-wasm`](https://github.com/OrivonBrowser/orivon-sdk/blob/main/docs/plugins.md),
listed in `devDependencies`, finds `workers/main.js` from the `PearRuntime.run` call, bundles it with everything it requires into
`dist-orivon/orivon-plugins/orivon-bare-wasm/`, puts `bare.wasm` beside it and asks the manifest for cross-origin isolation, a private folder (`fs: {}`), 512 sockets and
the UDP that Hyperswarm needs.

Nothing asks for `net.udp.sendLan`: Orivon refuses a whole manifest that holds a key it does not know. The UDP asked for reaches public
addresses only, so two peers in one home may then not meet.

## Dependencies

Each is pinned to one exact version, so that a project written today builds the same worker tomorrow. All are Apache-2.0 or MIT. `npm install`
builds nothing: the add-ons the worker loads are linked into `bare.wasm` (four: `sodium-native`, `udx-native`, `bare-inspect` and
`bare-type`, at the versions of your `package-lock.json`, or of the same major from the program's `packages/` folder), and `build` stops and names one that is not.

| Package | Version | Licence | Used by |
|---|---|---|---|
| `pear-runtime` | 1.5.0 | Apache-2.0 | the main process, for `PearRuntime.run` |
| `hyperswarm` | 4.17.2 | MIT | the worker, to find and connect to peers |
| `hypercore-crypto` | 3.7.0 | MIT | the worker, to hash the topic |
| `b4a` | 1.9.1 | Apache-2.0 | the worker, for bytes |
| `framed-stream` | 1.0.1 | MIT | the main process and the worker, to cut a connection into messages |
| `orivon-bare-wasm` | 0.1.0 | MIT; `bare.wasm` holds other projects' code, listed in its `THIRD-PARTY-NOTICES` | `build`, as a plugin |
