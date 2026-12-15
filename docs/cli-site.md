# The commands of a site

For a developer whose Web3site is made by a framework's own build, this page says what `orivon-sdk build` does and writes, and which commands refuse a site that was not built from the project as it stands.

| Command | Use it to | Writes |
|---|---|---|
| [`build`](#build) | Run your build and turn its output into the site folder | `<out>` (`dist/`), `.orivon/build.json` |
| [`preview`](#preview) | Open the site folder in Orivon, answered as an installed site is | Nothing |
| [`dev`](site-dev.md) | Run your dev server behind a proxy for Orivon | Nothing |

The usage and the one-line description of each command are the ones `orivon-sdk help` prints, and `scripts/docs.test.ts` fails when this page and `help` differ. Every other command, `--config` and the exit codes are in [cli.md](cli.md).

## `build`

```
orivon-sdk build [--no-run] [--full] [--config <path>]
```

> run the project's build command, copy its output to <out>, fit its pages and declare the bundle; --no-run builds from an output already there

For a project whose `orivon.json` has a `build` ([below](#the-build-section)); a project without one is told that its site folder is used as it is, and that `hash` declares it (exit 0). What it prints:

```
> vite build
Copied dist to dist: 14 files
Prepared 1 page: inline scripts moved into 2 files
Visitor page on 1 page (mode page): a browser that is not Orivon is told what this site needs
Bundle sha256:<64 hex> · 22 files · 243113 bytes
```

The first line is your build command, followed by what it prints, untouched. The last line is the one `hash` prints. Between them are the files copied, what was done to the pages and, unless `gate` is `off`, the pages the visitor page was placed on. A page that needed nothing moved says so, and a warning about a page is printed after those lines, before the last.

- **It runs, in order:** your `build.command` through the system shell, in the folder of `orivon.json`, with the project's `node_modules/.bin` first on the `PATH` and `NODE_ENV` as you have it; a check of the output folder; the copy; the fitting of each HTML page (an inline script moves into a file beside the page, an `on...=` attribute that compiles into one early file in the head, which sets it as the event handler of its element as the page reads it, and on a copy a script puts in the page; [site-policy.md](site-policy.md#what-build-moves) says what stays), the link to the manifest is written, and [the visitor page](#the-visitor-page) is placed); the manifest composed from `orivon.json`; `hash`; and `build.json`.
- **An `on...=` attribute inside a `<template>` that declares a shadow root stays where it is written.** No script copies that template and Orivon will not run the attribute, so a warning names it: set the handler from a script, with `addEventListener`. In any other `<template>` it is moved, and a copy a script puts in the page runs it (in a shadow tree, only for an event that leaves it). Markup a script writes at run time (`innerHTML`, `insertAdjacentHTML`) with an `on...=` attribute is not moved, and no tool can say it: nothing in the built folder shows it. [What Orivon runs in a page](site-policy.md#what-build-leaves-and-says) lists this and everything else `build` leaves.
- **The command runs with your rights.** `build` runs the command written in `orivon.json`, as you wrote it, and nothing else.
- **The output folder** must exist, hold the manifest's entry page (`index.html` unless `entry` in `orivon.json` names another), hold no symbolic link, and stay inside the file and size limits `hash` holds a folder to. Only the files the bundle holds are copied (a name that starts with a dot is left out, except `.well-known/`), as bytes: no mode and no time is kept.
- **The manifest** is the manifest keys of `orivon.json`, with `id`, `name` and `version` from `package.json` where it writes none, written to `<out>/.well-known/orivon.json`. `orivon.json` must not have `assets`: `hash` writes them. A `.well-known/orivon.json` in the output (a `public/` folder copies one) is replaced, with a hint that says so.
- **It stops at the first step that fails.** The earlier site folder and its `build.json` stay as they were until the new one is ready; from then on a failure leaves a `build.json` that says the build did not finish, so the next command says to build again.
- **It replaces `<out>`, and only a folder a build made.** When a folder with files stands there that `.orivon/build.json` does not name, `build` stops before it runs anything and says so. An output that is `out` itself, as Vite's `dist` is, is moved to `.orivon/raw` first.
- **`--no-run`** skips the command, for an output a CI job already built, or builds again from `.orivon/raw`. With neither it says so.
- **Exit 1:** an `orivon.json` or a manifest that is refused, an output that cannot be copied, pages that cannot be fitted, or a folder that cannot be hashed. **Exit code of the command:** a build command that fails ends `build` with its own exit code and one sentence.

## `preview`

```
orivon-sdk preview [--port <n>] [--quiet] [--config <path>]
```

> serve the site folder on 127.0.0.1 and answer each path the way Orivon answers an installed site

Serves the folder you will publish (`<out>` for a project with a `build`, else `site`) on this computer alone, so that you can type its address into Orivon, which asks once, and see how a path is answered there before you publish. A stale build is refused before a port is opened, as `check` refuses it, and so is a folder `hash` cannot declare. What it prints:

```
Serving dist at http://127.0.0.1:4781 the way Orivon at 8b0685c93 (no release) answers an installed site
Open that address in Orivon. Ctrl+C stops it.
It answers paths and nothing more: it does not pin a copy of the site, run an update, or send the policy header that Orivon adds itself to a loopback address that holds a grant.
GET /  200  index.html (the entry)
GET /inbox/42  200  index.html (the entry: no file at this path)
GET /about/  200  about/index.html (the folder's own index.html)
GET /about  302  about/index.html (a folder: the address moves to the one with a closing slash)
GET /missing.js  404
```

- **Which file answers a path** is decided by Orivon's own code, taken from it at the commit this SDK is synced at (`src/synced/path.ts`), over the files `hash` walks; it is never a second copy of the rules. What that commit answers:

| A request for | Answer |
|---|---|
| `/` | 200 with the entry, or 302 to it when the entry is in a folder |
| A file the bundle holds, by its escaped path (`/app.js`, `/docs/a%20b.css`, `/.well-known/orivon.json`) | 200 with the folder's own file, byte for byte |
| A route no file names (the last part has no `.`), when a page is loading | 200 with the entry |
| The same route, asked by a script, a style sheet or `fetch()` | 404 |
| A folder that holds an `index.html`, such as `/about/` | 200 with that file, for a page load and for anything else; `/about` is sent to `/about/` (302, query kept) |
| A folder that holds none | The same as a route: the entry for a page load, 404 for anything else |
| A name with an extension that the folder does not hold | 404, a page load or not |
| What the bundle leaves out: a name under a dot folder other than `.well-known/`, and the ddoc | 404 |
| A path with a `.` or `..` part, plain or as `%2e`, or one no bundle can hold | 404, unless its last part has no `.`: a page load is then answered as a route |
| Any method but GET and HEAD | 405 |

- **A folder's own `index.html`** is answered by the Orivon this SDK is synced to and by no release of Orivon yet; a release answers the folder as a route.
- **What it reads once:** the files are walked when it starts and a file added after is not answered, so start it again after a build. A path only picks among the files it walked: `..`, a backslash, a null byte, or a file that became a link cannot reach a file outside the folder, and a folder that holds a link is refused as `hash` refuses it.
- **Headers:** a content type by extension, `Cache-Control: no-store`, and none of the policy header an installed site is served under.
- **Who may ask:** a request addressed to `127.0.0.1` or `localhost`; any other name gets a 403 with a sentence and no byte of a file. From another site's page, anything that is not the opening of a page (a script, an image, a `fetch`) gets the same 403, so it cannot read or probe the folder through `preview`; a page it opens, by a link, a posted form or a frame, is answered like any request (a posted form gets the 405 every method but GET and HEAD gets). A browser that sends no fetch metadata is answered whatever it asks, and other ports of this computer are not `preview`'s to guard.
- **`--port`** is 1024 to 65535, and 4781 without it. A port in use is a problem (exit 1) and no other is taken, because Orivon keeps a grant for each address. **`--quiet`** prints no line for a request.
- **It ends** on Ctrl+C or a termination request, closing every connection, with exit code 0. A wrong `--port` is exit 2.

## The build section

```json
{ "build": { "command": "vite build", "output": "dist" }, "start": { "command": "vite", "url": "http://localhost:5173" }, "name": "My site" }
```

- `build.command` is the command that makes your site, as you run it in the project's folder.
- `build.output` is the folder it writes, inside the project. It may be `out` itself, but must not lie inside `out` or hold it, nor lie inside `node_modules`.
- The manifest keys beside it (`name` here, `capabilities` and the rest) are the site's manifest. With `build`, `site` is not set: the site folder is `<out>`.
- `gate` is what a visitor whose browser is not Orivon is shown: [the visitor page](visitor-page.md).
- `start` and `port` are for `orivon-sdk start`: [Your dev server](site-dev.md).
- [`init`](site-frameworks.md) writes them for a framework built by its commands (not Vite or Next.js), with your `package.json` script run by your package manager where one runs it, and adds `.orivon/` to the `.gitignore` it finds.

## Your dev server

`orivon-sdk dev` in a project with a `build` and a `start` section runs your own dev server behind a proxy: [Your dev server](site-dev.md).

## The visitor page

[The visitor page](visitor-page.md) is what a visitor whose browser is not Orivon is shown, and how `gate` sets it.

## A site that was not built from this project

`build` writes `.orivon/build.json`:

```json
{
  "sdk": "0.0.0",
  "out": "dist",
  "manifest": "sha256:<64 hex>",
  "output": "sha256:<64 hex>",
  "gate": { "mode": "page", "address": "mysite.eth", "files": "sha256:<64 hex>" },
  "site": "sha256:<64 hex>",
  "written": "sha256:<64 hex>"
}
```

`out` is the folder it wrote. `manifest` is the digest of the manifest `orivon.json` and `package.json` give. `output` is the digest of the output folder, and `written` of the out folder as `build` left it: for each file the bundle holds, in the order of their paths, the path and the hash of its content. `gate` is what the visitor page was placed from: the mode, the address and the mount where the project names them, and the digest of the five files of the package (left out when the mode is `off`). `site` is the bundle hash. There is no time and no machine path in it, so the same output of your build command gives the same `build.json`. Two builds of one source give the same output only when the framework's own build does: Vite, Angular, Astro and a project with no framework were seen to; SvelteKit, Next.js and Nuxt were not ([site-repeatable-builds.md](site-repeatable-builds.md)).

`check`, `hash`, `hash --check` and `pack` read it first. With no `build.json` they say to run `orivon-sdk build` first. When that manifest or a file of the output (of the out folder, for an output that is `out`) is not what the record says, or the gate mode, address or mount, or the package's files, are not what the visitor page was placed from, they name which changed and say to run `orivon-sdk build` again. An output folder that is gone (a CI job that kept only `dist/` and `.orivon/`) is not stale, and a project with no `build` is not asked.

---

[All docs](../README.md#documentation) · Previous: [<- The command line](cli.md)
