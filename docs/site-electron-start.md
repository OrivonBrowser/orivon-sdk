# An Electron app under `start`

For a developer whose Electron app is a Web3site, who wants to know what `orivon-sdk start` does with it while they edit.

What `build` makes of the app, and the keys of the `electron` block: [an Electron app as a Web3site](site-electron.md).

## With no dev server of its own

For an app with no `electron.start`, `orivon-sdk start` makes the same thing in `.orivon/start`, serves it behind the proxy and prints the ready line ([your dev server](site-dev.md)). The configuration says that it is `start`, so a main process that opens no window is said in the page.

- **An edit** in the project (outside `node_modules`, `.git`, `.orivon` and the out folder) makes the app again once the folder has been quiet for a tenth of a second: `electron.build` runs, the parts are bundled, the pages held. The line is `a file of the project changed: the app was built again, and the open pages reload`. A file written while `electron.build` runs is taken for the command's own, which may write outside its pages, and is read at the next edit.
- **A problem after an edit** (a command that fails, a part that does not bundle) is printed, and the pages are served as they were until the next edit mends it. A problem at the first making ends `start`.

## With the app's own dev server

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

- **When it ends or shows a broken page**: `start` says, as it runs the command and again if the command ends before it serves, to try `orivon.json` without `start` and with `build` alone, or to use a script that only serves the page. A script written for the desktop may open Electron or need its window.
- **Where it comes from**: `orivon-sdk init` writes a script of `package.json` that serves the page alone, or makes one where it can do so for certain ([`init` in an Electron app](site-init.md#init-in-an-electron-app)).
- **The command runs** as a site's dev server does, in a process group of its own, and `electron.build` does not run. `orivon.json` names no address for it: `start` reads the first `http://` address on `localhost`, `127.0.0.1` or `[::1]` that the command prints, waits until it answers there, and puts the proxy in front of it.
- **Each page of the list** is asked of the dev server by its path in the folder of the first page (`dist/index.html` is `/index.html`), and held behind the boot as the proxy sends it, as `build` holds it, with the reload script ahead of both and the visitor page's two scripts ahead of that, so nothing of the app runs [before the grant](visitor-page.md#in-orivon-before-the-grant). The boot, the runtime and the bundles are answered from memory. A page the list does not name gets no boot. An HTML answer at a route (a path whose last part has no dot, and that is no file of the folder of the first page nor a folder of it with an index page) is held as the first page is, as Orivon answers the built site there, so a reload at a route keeps the main process. A listed page the dev server does not answer stops `start`.
- **The files of `files`, and [those the code reads](site-electron-files.md),** are packed as `build` packs them and named in the boot's configuration. The index, the parts and a `sqlite3.wasm` beside a bundle stay in `.orivon/start` and are answered from there, byte for byte; the proxy keeps 256 such names. An edit of a listed file packs them again: `a file electron.files lists changed: the files were packed again, and the open pages reload`.
- **An edit of a file the main process, the preload or a process is made from** bundles them again: `a file the main process, the preload or a process is made from changed: they were bundled again, and the open pages reload`. Any other edit is the dev server's, and its own hot reload goes on.
- **A page that calls `require`** is read on the dev server as `build` reads the built page: the page and each script it names. The boot then gives the page `require`, and the scripts the dev server serves are not bundled again: each `require` in them is answered by the runtime when it runs.
- **Ctrl+C** ends the dev server and everything it started.

A `start` key of its own beside the `electron` block is a problem: it is a site's dev server, with an address, and an app's goes in `electron.start`.
