# Your dev server

For a developer whose Web3site is made by a framework's own build, this page says what `orivon-sdk dev` runs for it, what it prints, what it does not protect and what no tool says of a page that runs.

For a project with a `build` and a `dev` section (`command` starts your dev server, `url` is the `http://` address on this computer where it answers, `port` is where `orivon-sdk dev` itself listens), `orivon-sdk dev [--no-run]` runs your own dev server, hot reload included, behind a proxy that makes its pages run as Orivon runs an installed site. (A project with no build: [cli.md](cli.md#dev).) It prints:

```
Starting your dev server: vite
  (the dev server's own lines)
Your dev server answers at http://localhost:5173
Open http://127.0.0.1:4780 in Orivon and answer its question once. Ctrl+C stops both.
```

- **In order:** the manifest composed from `orivon.json` must be one the browser takes; an answer already at `start.url` is a problem (stop it, or `--no-run`); the proxy listens on `port` at `127.0.0.1` (4780 when left out) and no other (Orivon keeps a grant per address), so a port in use is a problem; `start.command` starts as `build`'s does, output passed through, input closed; then waits until `start.url` accepts a connection (`localhost` on IPv4 and IPv6), and the proxy goes first to the address that answered. After ten seconds it says it is still waiting, for your command to listen at `start.url` (set `start.url` to where it serves, if elsewhere) or, with `--no-run`, for a server there; no deadline.
- **Open** `http://127.0.0.1:<port>`: the proxy listens on `127.0.0.1` only, so the same port under `localhost` works where `localhost` names `127.0.0.1`, and `[::1]` does not reach it. A request addressed to any other name gets a 403 with a sentence. Orivon asks its question once for that address in each launch.
- **Another site's page** gets a 403 for anything it asks that is not the opening of a page (a script, an image, a `fetch`), so it cannot read what you are working on through the proxy. A page it opens is still answered, whatever its method: by a link, a posted form, a frame, an `<object>` or an `<embed>`, so a sign-in that returns by a posted form works during `dev`. The proxy adds no reach by this: the same request can be sent to your dev server's own port. It can still learn whether an address answers: a frame or an `<object>` it opens says whether it loaded. Two limits: a browser that sends no fetch metadata (`Sec-Fetch-Site`) is answered whatever it asks, and a page on another port of this computer counts as your own site's neighbour (`same-site`): it is answered for everything, and what the proxy finds in the pages it asks for is printed apart from yours, for twenty pages at most.
- **The proxy** answers `/.well-known/orivon.json` with the manifest composed from `orivon.json`, read again at every request, fits each HTML page as `build` does, and passes the rest through, the hot-reload socket included. An answer your dev server gives before it has read a posted body (a 413 for one that is too large) reaches the browser as the dev server gave it when the proxy reads it before a write of the body finds the connection closed. When the write finds it closed first, the answer is lost with the connection and the browser gets a 502 that says the connection closed while the body was being sent; the log says that once for each code. Neither is a stop of your dev server. With the dev server in a process of its own, measured on one computer, under one answer in a hundred was lost (provisional: no spec holds that rate, they hold what is said of either case). The files of the pages it fitted are kept in memory (512 files, the oldest dropped first); those of a page that another site opens are kept apart, thirty-two at most, so another site's pages cannot push out the files of yours. A page opened at the dev server's own address is not fitted, so it works in Orivon only when it carries no inline script.
- **What the proxy prints** about a page is printed once: a line is never printed twice in a run, and a page has twenty lines at most, then one line that says how many more it has (each line is named by the page's path as your browser asked for it: escaped, never decoded, cut at 100 characters, as is the file a moved `on...` attribute went into; two pages whose paths differ only after the cut have the same name, so a line one of them has is not printed again for the other). That holds for the first fifty pages your own browser opens: a request that says `Sec-Fetch-Site: same-origin` or `none`. A page that a page of another site opens prints nothing. A request that says `same-site`, or nothing, has twenty pages of its own, which cannot spend yours, so a run prints 1,472 lines about pages at most. No other line is unbounded: after ten different values of one kind (a host, an origin, a fetch mode, an answer the proxy cannot write, a connection that closed while a body was sent) one line says that no more are printed, and the dev server's stops are said twenty times for your own browser's requests and, counted apart, twenty times for every other request that is not another site's. A request that another site's page started and that fails on its way to the dev server prints nothing and changes nothing the proxy knows of the dev server.
- **What it does not protect:** `dev` fits every page your dev server answers, so an injection your own server reflects into a page runs there with the session's grant, which an installed site's policy would refuse. `dev` is for your own code.
- **`--no-run`** starts nothing: a dev server you started is expected at `start.url`, and Ctrl+C closes the proxy only.
- **It ends** on Ctrl+C or a termination request: the proxy closes, the dev server and all it started are asked to end and, after five seconds, ended; exit 0 once both are gone. When the dev server ends by itself the proxy closes and the exit code is the server's own (1 for a signal); one that ends before it answers is a problem with its code.
- **No `dev` section** in a project with a build is a problem (exit 1) that names the two keys to add; `init` writes them for the framework it detects. `build` then `preview` need no dev server.

## A project started through its framework

A project whose `orivon.json` writes no `build` is made by its framework: the one `framework` names, else the one the folder shows (a `vite` dependency, a `vite.config.*`). `react`, `vue`, `svelte` and `vite` are started and built through the project's own Vite; `html` (and a folder with an `orivon.json` and an `index.html` at its root) by the SDK itself; any other framework by the commands of its row, as above. A `start` the file writes is always your own dev server, as above. `orivon-sdk start` prints:

```
Permissions
  fs                          keep files in a private folder      src/App.tsx:3
  net.tcp.listen.local 8080   accept connections on this device   src/App.tsx:14
Web3site ready: open http://127.0.0.1:4780 in Orivon
```

- **The Permissions block** is what the source needs, a row for each permission beside the line that needs it; the manifest at `/.well-known/orivon.json` declares them, merged with what `orivon.json` writes. With no row there is no block. `build` prints the same block before it builds.
- **The packages you import** are read too, each file as a browser build takes it (`exports`, `browser`, `module`, `main`). In a package `fs` is a function it calls, not its import, and an address it builds is one warning for the package. What each file gave is kept in `.orivon/cache`, so a file that has not changed is not read again.
- **An edit** in the project (outside `node_modules`, `.git`, `.orivon` and the out folder) is read once the folder has been quiet for a tenth of a second: the manifest served is the one the project gives now, none while `orivon.json` is refused, and the block is printed again only when it changed.
- **Vite** listens on `127.0.0.1` at the port it takes, behind the proxy above; its own address is not printed, its warnings are. The plugin `orivon` is added after the plugins of your own configuration: a Node built-in (`fs`, `node:fs`, `fs/promises`) and `electron` resolve to the shim's compiled modules, in a page, in a worker and in a pre-bundled package alike (those names are kept out of Vite's dependency optimizer, so a page loads one copy of each). Code that runs on a server keeps Node's own modules and gets a stand-in for `electron`. A built-in the shim has no module for, imported by your own code, stops the build with its name and the line that imports it; in a package it is left to Vite, and where a package of its name is installed (`punycode`) the name is that package. A project with no `vite` installed is a problem that says so.
- **`build`** builds through the same adapter into `.orivon/raw`, never into your framework's own output folder, and makes `dist/` from it as it does from a command's output; a `dist/` left by a plain `vite build` is replaced. `build --no-run` makes `dist/` again from the last `.orivon/raw`.
- **`--no-run`, `--no-watch` and `--recipe`** are usage errors for `start` here: there is no command of yours to leave out and no folder to load.
- **A Vite you run yourself:** `import { orivon } from 'orivon-sdk/vite'` and `plugins: [orivon()]` in `vite.config` is the same plugin. `start` and `build` then add none: a configuration that already has a plugin named `orivon` is left as it is.

## A project webpack or esbuild builds

The SDK runs neither: `build` and `start` in `orivon.json` name your commands, as above. Add one line to the bundler's config, with `orivon` imported from `orivon-sdk/webpack` or `orivon-sdk/esbuild`: `plugins: [orivon()]`. In a page it does what the Vite plugin does, and a `require()` gets the CommonJS form of each module, so a package receives the module object. A build for Node (`target: 'node'`, `platform: 'node'`) keeps Node's modules and gets the stand-in for `electron`. `build` reads the page scripts your command wrote: a built-in still imported in one is a problem, one loaded by a call or a bundler's stand-in is a warning, each naming the line to add.

## What no tool says

A script makes these while the page runs:

| At run time | Measured under the policy |
|---|---|
| An `on...=` attribute in markup a script writes (`innerHTML`, `insertAdjacentHTML`) | Refused: set the handler with `addEventListener` |
| An event fired at a copy of an element (`cloneNode(true)`) that a script never puts in the page | Its `on...=` handler does not run: put the copy in the page first, or set the handler with `addEventListener` |
| Markup of another page of the site put in this one (an include, a swap of the body, a morph) | Its handler runs where this page holds the very same row; more in [a library that swaps or morphs pages](site-folder-pages.md#a-library-that-swaps-or-morphs-pages) |
| `element.onclick` read in the very script that puts markup in the page, or in a custom element's `connectedCallback` as the page is read | `null`, and a listener added there runs before the handler; `onclick = null` that script sets on a copy does not stay. To give a copy no handler, set `onclick = null` in a microtask queued after it is in the page, or remove its `onorivon` attribute before |
| An event of a copy put in a shadow tree that the document does not hear: a click in a closed tree, and in an open one `load`, `error`, `change`, `submit`, `toggle` and a click made with `new Event('click')` | A moved `on...=` handler does not run: set the handler with `addEventListener` from the script that puts the copy in the tree |
| HTML the site did not write that a script puts in the page | A moved handler finds its element by the attribute `onorivon`: markup that keeps it runs this page's handler of that value, with that element as `this`. A sanitizer removes it with the `on...=` attributes (DOMPurify 3.5.0 with its defaults in the three engines, `setHTML` in Chromium and Firefox), so such HTML goes through one: the policy does not refuse `onorivon` |
| A dynamic `import()` of a `blob:` or a `data:` address | Refused; of a file of the site, it runs |

Nothing in the built folder shows these, so `build` and `check` say neither.

---

[All docs](../README.md#documentation) · Previous: [<- The commands of a site](cli-site.md) · See also: [The policy a page runs under](site-policy.md#the-policy)
