# A project started through its framework

For a developer whose `orivon.json` writes no `build`: how `orivon-sdk start` and `build` make and serve the project through its framework, and what `start` prints.

A project whose `orivon.json` writes no `build` is made by its framework: the one `framework` names, else the one the folder shows (a `vite` dependency, a `vite.config.*`). `react`, `vue`, `svelte` and `vite` are started and built through the project's own Vite; `next` through the project's own Next.js; `html` (and a folder with an `orivon.json` and an `index.html` at its root) by the SDK itself; any other framework by the commands of its row, as [your dev server](site-dev.md) says. A `start` the file writes is always your own dev server, behind that proxy. An `electron` block makes it an [Electron app](site-electron.md). `orivon-sdk start` prints:

```
Permissions
  fs                          keep files in a private folder      src/App.tsx:3
  net.tcp.listen.local 8080   accept connections on this device   src/App.tsx:14
Web3site ready: open http://127.0.0.1:4780 in Orivon
```

- **The Permissions block** is what the manifest at `/.well-known/orivon.json` holds: what the source needs merged with what `capabilities` in `orivon.json` writes, a row for each permission beside the line that asks for it. A row detection found is at the line of the code; where the file writes the same permission its value wins and its row is at its line of `orivon.json` (`fs.quotaBytes 1073741824 ... orivon.json:6`). With `detectPermissions` false the block is the file's alone, and each use the file leaves out is a warning. No row, no block. `build` prints the same block before it builds.
- **The support report** follows the Permissions block, in `start` and in `build`: each function of Node or Electron the source reaches that does not work in a tab as it does there. A row is printed for every one in your own code (anything outside `node_modules`) and for every one that does not work at all, wherever it is. The rest of each package is one line (`webtorrent: 412 functions work slightly differently`), and `--full` prints a row for each. The counts under the report are of every row, and the report never changes an exit code.
- **The packages you import** are read too, as a browser build takes them (`exports`, `browser`, `module`, `main`). In a package `fs` is a function it calls, not its import, and an address it builds is one warning for the package. `.orivon/cache` keeps each reading: an unchanged file is not read again.
- **An edit** in the project (outside `node_modules`, `.git`, `.orivon` and the out folder) is read once the folder is quiet for a tenth of a second: the manifest served is the one the project gives now, none while `orivon.json` is refused, and the block is printed again only when it changed. A line says when the edit makes the site wait for its permissions or ends that, and a page that waits loads again when the manifest changed.
- **Vite** listens on `127.0.0.1` at the port it takes, behind the proxy of [your dev server](site-dev.md); its own address is not printed, its warnings are. The plugin `orivon` is added after your configuration's own plugins: a Node built-in (`fs`, `node:fs`, `fs/promises`) and `electron` resolve to the shim's compiled modules, in a page, a worker and a pre-bundled package alike (a page loads one copy of each). Server code keeps Node's own modules and gets a stand-in for `electron`. A built-in the shim has no module for, imported by your own code, stops the build with its name and the line that imports it; in a package it is left to Vite, and a name with a package installed (`punycode`) is that package. With no `vite` installed, a problem says so.
- **`build`** builds through the same adapter into `.orivon/raw`, not your framework's own output folder, and makes `dist/` from it. `build` runs Vite, not your `build` script (`tsc -b && vite build` in the React template), so run the type check yourself. A Vite build is a production build whatever `NODE_ENV` the shell or a test runner has set, and leaves the variable as it found it; a `dist/` left by a plain `vite build` is replaced. `build --no-run` makes `dist/` again from the last `.orivon/raw`.
- **`--no-run`, `--no-watch` and `--recipe`** are usage errors for `start` here.
- **A Vite you run yourself:** `import { orivon } from 'orivon-sdk/vite'` and `plugins: [orivon()]` in `vite.config` is the same plugin, and `start` and `build` then add none.

## Next.js

Next.js is started and built through the project's own Next.js, which must be installed: `start` runs `next dev` on this computer alone at a free port behind the proxy, and `build` runs `next build`; neither runs a script of your `package.json`. `next.config.*` passes through `withOrivon` from `orivon-sdk/next` and sets `output: "export"`, as the template's does. A project with no Next.js installed, a configuration that does not call `withOrivon` and one with no `output: "export"` each stop with one finding that names the file. `build` takes the export from `out`, or from the `distDir` the configuration names, and moves it to `.orivon/raw`, so no `out` is left, and makes `dist/` from it. A project `init` ran in writes `build` and is made by that command: [site-frameworks.md](site-frameworks.md#nextjs).

---

[All docs](../README.md#documentation) · See also: [Your dev server](site-dev.md)