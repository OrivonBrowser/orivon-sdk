# A server with its own pages

For a developer whose project is a program that serves its own web pages over HTTP, and who wants it to open in Orivon as a site.

The project is one whose `package.json` `start` runs one file with `bare` (`"start": "./node_modules/.bin/bare bin/server.js"`), and which has no pages, framework or `build` script of its own. The server then runs on the visitor's computer, and the site shows the pages it serves. You write no page and no launcher.

```bash
npm install -D orivon-sdk orivon-bare-wasm
npx orivon-sdk init
npx orivon-sdk start
npx orivon-sdk build
```

The SDK runs no server itself: a [plugin](plugins.md) does, and [`orivon-bare-wasm`](https://www.npmjs.com/package/orivon-bare-wasm) runs one written for Bare (*provisional*). With no plugin, `build`, `check` and `start` stop and name the command that installs one. A server run with `node` needs none of this: with [`orivon-node-wasm`](https://www.npmjs.com/package/orivon-node-wasm) installed, `npx orivon-sdk build` makes the project a site as it is (*provisional*; [start from a Node.js project](../README.md#what-you-can-start-from)).

## What `init` writes

It reads your `start` script and server code (a program that serves no pages is [one of the terminal](site-bare.md)), writes `orivon.json`, and prints what it found. The only file of yours it edits is `.gitignore`.

```json
{
  "server": { "run": "bin/server.js", "with": "bare", "port": 8123, "files": ["web/assets"] },
  "capabilities": { "net": { "tcp": { "connect": ["*:*"] } } }
}
```

| Key of `server` | Meaning |
|---|---|
| `run` | The file the server starts from, from the folder of `orivon.json`. |
| `with` | What runs it: `bare`. |
| `port` | The port its pages are served on, 1024 to 65535. |
| `args`, `env` | The arguments and variables your `start` line gives it. |
| `files` | Files and folders it reads by path while it runs. |

A project has `server` or one of `electron`, `framework`, `site`, `build` and `start`, never both.

**The port.** `--port` says it. At a terminal `init` asks, with its guess as the answer: the first `http://127.0.0.1:<port>` or `localhost:<port>` of `README.md`, else the `EXPOSE` of a `Dockerfile`. With no guess and no terminal it exits 2 and names `--port`. Where the server holds 4780, the port `orivon-sdk start` serves the site on is written as 4782.

**The files.** `init` takes the folders the server's code names beside `import.meta.url` or `__dirname`, or in `join('a', 'b', name)` from its working folder, and prints them. Read the list and correct it. While the server runs, its code is one bundle, so a path worked out from `import.meta.url` or `__dirname` points inside the bundle: a file is found only where the server also tries it from its working folder, `/orivon/app`, which is where `files` are put.

**Connections.** Where the code loads `http`, `https`, `net`, `tls` or Bare's modules for them, `init` asks for `net.tcp.connect` `*:*`, any server. Narrow it to what yours reaches.

## What the site holds and asks for

`build` writes a page of the SDK's, the plugin's program, and a copy of `files` under `orivon-server/`. Nothing else of your project is published, and the SDK writes nothing into it outside `.orivon/` and `dist-orivon/`.

- A compressed copy (`x.br`, `x.gz`, `x.zst`) of a listed file `x` is left out, and a hint counts them: the server is on the visitor's computer, so they save nothing. A copy `files` names by its own path is kept.
- A name that starts with a dot is left out, and said. A link inside a folder is not followed.

The manifest asks to serve on `server.port` and ports 49152 to 65535, to connect to that port on this computer and show its pages, and to keep files. The plugin adds what its program needs, `orivon.json` adds what your server reaches, and the commands print each line.

## In the browser

The page starts the server, waits until the port answers, and shows it over the whole tab under your page's title. Only one tab of the site runs the server, since its files are locked while it runs: another tab shows the same one, and starts its own when the first closes. A link that opens a window opens a tab. A download from the shown page is not saved, and the page says so.

When the server ends, the page shows the code, its last lines and a button that starts it again. What it prints also reaches the console.

`start` serves the same page and files from your folder and rebuilds when a listed file or the server's code changes.

---

[All docs](../README.md#documentation) · See also: [Plugins](plugins.md), [`init` in a folder](site-init.md)
