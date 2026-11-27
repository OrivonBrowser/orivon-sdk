# The commands of a site

For a developer whose Web3site is made by a framework's own build, this page says what `orivon-sdk build` does and writes, and which commands refuse a site that was not built from the project as it stands.

| Command | Use it to | Writes |
|---|---|---|
| [`build`](#build) | Run your build and turn its output into the site folder | `<out>/site`, `<out>/build.json` |
| [`preview`](#preview) | Open the site folder in Orivon, answered as an installed site is | Nothing |
| [`dev`](#your-dev-server) | Run your dev server behind a proxy for Orivon | Nothing |

The usage and the one-line description of each command are the ones `orivon-sdk help` prints, and `scripts/docs.test.ts` fails when this page and `help` differ. Every other command, `--config` and the exit codes are in [cli.md](cli.md).

## `build`

```
orivon-sdk build [--no-run] [--config <path>]
```

> run the project's build command, copy its output to <out>/site, fit its pages and declare the bundle; --no-run builds from an output already there

For a project whose `orivon-sdk.json` has a `build` section ([below](#the-build-section)); a project without one is told that its site folder is used as it is, and that `hash` declares it (exit 0). What it prints:

```
> vite build
Copied dist to out/site: 14 files
Prepared 1 page: inline scripts moved into 2 files
Visitor page on 1 page (mode page): a browser that is not Orivon is told what this site needs
Bundle sha256:<64 hex> · 22 files · 243113 bytes
```

The first line is your build command, followed by what it prints, untouched. The last line is the one `hash` prints. Between them are the files copied, what was done to the pages and, unless `gate` is `off`, the pages the visitor page was placed on. A page that needed nothing moved says so, and a warning about a page is printed after those lines, before the last.

- **It runs, in order:** your `build.command` through the system shell, in the folder of the project file, with the project's `node_modules/.bin` first on the `PATH` and `NODE_ENV` as you have it; a check of the output folder; the copy; the fitting of each HTML page (an inline script moves into a file beside the page, an `on...=` attribute into a listener file, the link to the manifest is written, and [the visitor page](#the-visitor-page) is placed); the manifest written from its source; `hash`; and `build.json`.
- **The command runs with your rights.** `build` runs the command written in `orivon-sdk.json`, as you wrote it, and nothing else.
- **The output folder** must exist, hold the manifest's entry page (`index.html` unless the manifest source's `entry` names another), hold no symbolic link, and stay inside the file and size limits `hash` holds a folder to. Only the files the bundle holds are copied (a name that starts with a dot is left out, except `.well-known/`), as bytes: no mode and no time is kept.
- **The manifest** is the source file at the root of the project, copied to `<out>/site/.well-known/orivon.json` without its `$schema`, with every other byte as you wrote it. It must not have `assets`: `build` writes them. A `.well-known/orivon.json` in the output (a `public/` folder copies one) is replaced, with a hint that the source at the root is the one read.
- **It stops at the first step that fails.** The earlier site folder and its `build.json` stay as they were until the new one is ready; from then on a failure leaves a `build.json` that says the build did not finish, so the next command says to build again.
- **It replaces `<out>/site`, and only a folder a build made.** When something stands there with no `build.json` beside it, `build` stops before it runs anything and says to move it away or to name another `out`.
- **`--no-run`** skips the command, for an output a CI job already built. With no output folder it says so.
- **Exit 1:** a project file or a manifest source that is refused, an output that cannot be copied, pages that cannot be fitted, or a folder that cannot be hashed. **Exit code of the command:** a build command that fails ends `build` with its own exit code and one sentence.

## `preview`

```
orivon-sdk preview [--port <n>] [--quiet] [--config <path>]
```

> serve the site folder on 127.0.0.1 and answer each path the way Orivon answers an installed site

Serves the folder you will publish (`<out>/site` for a project with a `build`, else `site`) on this computer alone, so that you can type its address into Orivon, which asks once, and see how a path is answered there before you publish. A stale build is refused before a port is opened, as `check` refuses it, and so is a folder `hash` cannot declare. What it prints:

```
Serving out/site at http://127.0.0.1:4781 the way Orivon at e45fe72ce (no release) answers an installed site
Open that address in Orivon. Ctrl+C stops it.
It answers paths and nothing more: it does not pin a copy of the site, run an update, or send the policy header that Orivon adds itself to a loopback address that holds a grant.
GET /  200  index.html (the entry)
GET /inbox/42  200  index.html (the entry: no file at this path)
GET /missing.js  404
```

- **Which file answers a path** is decided by Orivon's own code, taken from it at the commit this SDK is synced at (`src/synced/path.ts`), over the files `hash` walks; it is never a second copy of the rules. What that commit answers:

| A request for | Answer |
|---|---|
| `/` | 200 with the entry, or 302 to it when the entry is in a folder |
| A file the bundle holds, by its escaped path (`/app.js`, `/docs/a%20b.css`, `/.well-known/orivon.json`) | 200 with the folder's own file, byte for byte |
| A route no file names (the last part has no `.`), when a page is loading | 200 with the entry |
| The same route, asked by a script, a style sheet or `fetch()` | 404 |
| A folder such as `/about/` | The same as a route: the entry, never `about/index.html` |
| A name with an extension that the folder does not hold | 404, a page load or not |
| What the bundle leaves out: a name under a dot folder other than `.well-known/`, and the ddoc | 404 |
| A path with a `.` or `..` part, plain or as `%2e`, or one no bundle can hold | 404 |
| Any method but GET and HEAD | 405 |

- **A later Orivon** may answer a folder with its own `index.html`; the SDK follows when it is synced there.
- **What it reads once:** the files are walked when it starts and a file added after is not answered, so start it again after a build. A path only picks among the files it walked: `..`, a backslash, a null byte, or a file that became a link cannot reach a file outside the folder, and a folder that holds a link is refused as `hash` refuses it.
- **Headers:** a content type by extension, `Cache-Control: no-store`, and none of the policy header an installed site is served under.
- **Who may ask:** a request addressed to `127.0.0.1`, `localhost` or `[::1]`; any other gets a 403 with a sentence and no byte of a file.
- **`--port`** is 1024 to 65535, and 4781 without it. A port in use is a problem (exit 1) and no other is taken, because Orivon keeps a grant for each address. **`--quiet`** prints no line for a request.
- **It ends** on Ctrl+C or a termination request, closing every connection, with exit code 0. A wrong `--port` is exit 2.

## The build section

```json
{ "sdk": 1, "build": { "command": "vite build", "output": "dist" }, "dev": { "command": "vite", "url": "http://localhost:5173" }, "manifest": "orivon.json" }
```

- `build.command` is the command that makes your site, as you run it in the project's folder.
- `build.output` is the folder it writes, inside the project. It must not be `out` or inside it, must not lie inside `node_modules`, and `out` must not lie inside it: the copy would be copied into itself.
- `manifest` is the manifest source, a file of the project (`orivon.json` when left out). With `build`, `site` is not set: the site folder is `<out>/site`.
- `gate` is what a visitor whose browser is not Orivon is shown: [the visitor page](visitor-page.md).
- `dev` is for `orivon-sdk dev`: [below](#your-dev-server).
- `init` in a project with a framework writes the section, with your own `package.json` script run by your package manager (`npm run build`) where one runs the framework's command, and adds `out/` to the `.gitignore` it finds.

## Your dev server

For a project with a `build` and a `dev` section (`command` starts your dev server, `url` is the `http://` address on this computer where it answers, `port` is where `orivon-sdk dev` itself listens), `orivon-sdk dev [--no-run]` runs your own dev server, hot reload included, behind a proxy that makes its pages run as Orivon runs an installed site. (A project with no build: [cli.md](cli.md#dev).) It prints:

```
Starting your dev server: vite
  (the dev server's own lines)
Your dev server answers at http://localhost:5173
Open http://127.0.0.1:4780 in Orivon and answer its question once. Ctrl+C stops both.
```

- **In order:** the manifest source must be there and read as a manifest; an answer already at `dev.url` is a problem (stop it, or use `--no-run`); the proxy listens on `dev.port` at `127.0.0.1` (4780 when left out) and on no other port (Orivon keeps a grant for each address), so a port in use is a problem; `dev.command` starts as `build` starts its command, its output passed through and its input closed; then it waits until `dev.url` accepts a connection (`localhost` is tried on IPv4 and IPv6). After ten seconds it says where it waits and that `dev.url` names that address, and waits on, with no deadline.
- **Open** `http://127.0.0.1:<port>`, or the same port under `localhost` or `[::1]`: any other name gets a 403 with a sentence, so a page of another site cannot reach your dev server through the proxy. Orivon asks its question once for that address in each launch.
- **The proxy** answers `/.well-known/orivon.json` from the manifest source, read again at every request, fits each HTML page as `build` does, and passes the rest through, the hot-reload socket included. A page opened at the dev server's own address is not fitted, so it works in Orivon only when it carries no inline script.
- **`--no-run`** starts nothing: a dev server you started is expected at `dev.url`, and Ctrl+C closes the proxy only.
- **It ends** on Ctrl+C or a termination request: the proxy closes, the dev server and all it started are asked to end and, after five seconds, ended; exit 0 once both are gone. When the dev server ends by itself the proxy closes and the exit code is the server's own (1 for a signal); one that ends before it answers is a problem with its code.
- **No `dev` section** in a project with a build is a problem (exit 1) that names the two keys to add; `init` writes them for the framework it detects. `build` then `preview` need no dev server.

## The visitor page

[The visitor page](visitor-page.md) is what a visitor whose browser is not Orivon is shown, and how `gate` sets it.

## A site that was not built from this project

`build` writes `<out>/build.json` beside the site folder:

```json
{
  "sdk": "0.0.0",
  "manifest": "sha256:<64 hex>",
  "output": "sha256:<64 hex>",
  "gate": { "mode": "page", "address": "mysite.eth", "files": "sha256:<64 hex>" },
  "site": "sha256:<64 hex>"
}
```

`manifest` is the digest of the manifest source's bytes. `output` is the digest of the output folder: for each file the bundle holds, in the order of their paths, the path and the hash of its content. `gate` is what the visitor page was placed from: the mode, the address and the mount where the project names them, and the digest of the five files of the package (left out when the mode is `off`). `site` is the bundle hash. There is no time and no machine path, so two builds of the same source write the same file.

`check`, `hash`, `hash --check` and `pack` read it first. With no `build.json` they say to run `orivon-sdk build` first. When the manifest source or a file of the output is not what the record says, or the gate mode, address or mount, or the package's files, are not what the visitor page was placed from, they name which changed and say to run `orivon-sdk build` again. An output folder that is gone (a CI job that kept only `out/`) is not stale, and a project with no `build` is not asked.

---

[All docs](../README.md#documentation) · Previous: [<- The command line](cli.md)
