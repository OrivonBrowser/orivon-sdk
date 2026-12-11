# @orivon/sdk

For a developer who writes an integration for Orivon, this page says what the `orivon-sdk` command line does, how its project file is written and what its exit codes mean.

The `orivon-sdk` command line: init, build, check, doctor, hash, pack, listing, test, start, dev and preview.

**In this repository today: `init`, `build`, `check`, `doctor`, `hash`, `pack`, `listing`, `test`, `start`, `dev` and `preview`.** The
package is not published. Run it from a clone, after `npm ci`:

```bash
node packages/sdk/bin/orivon-sdk.js init my-names --template name-resolution
node packages/sdk/bin/orivon-sdk.js check --config path/to/orivon.json
```

Every other command runs the same way. `npm link --workspace @orivon/sdk` puts `orivon-sdk` on the PATH. Run from a clone, `init` reads the templates at the root of the repository. From source Node runs the files as they
are, stripping their types: every file the command line loads is plain TypeScript. A release is built to JavaScript. Node 22.18 or newer is required: `bin/orivon-sdk.js`, which every
way of running the command goes through, says so in one line and exits 1 on an older Node.

## Commands

| Command | What it does |
|---|---|
| `init <dir> --template <name> [--<question> <answer>]... [--yes]` | Writes a new project from a template under `templates/`, asking the questions the flags leave open (none with `--yes`), copies the page runtime in, declares the bundle and prints the next three commands. |
| `init [--build <command>] [--output <folder>] [--dev <command>] [--dev-url <address>] [--yes]` | Adds Orivon to the project in this folder: [site-init.md](../../docs/site-init.md#init-in-a-project). |
| `init [--framework <name>] [--lang <ts\|js>] [--yes]` | A new Web3site where there is no project ([site-init.md](../../docs/site-init.md#init-in-a-new-folder)). |
| `build [--no-run] [--config <path>]` | Runs the project's `build.command`, copies its output to `<out>`, fits its pages and gives them the visitor page, writes the manifest `orivon.json` composes and declares the bundle ([cli-site.md](../../docs/cli-site.md#build)). |
| `check [--target <commit\|version>] [--score-hints] [--config <path>]` | Reads the site's manifest the way the browser reads it and says what the browser refuses, and what the Orivon it targets will not run. |
| `doctor [--config <path>]` | Checks this computer and, in a project folder, the project. |
| `hash [--check] [--config <path>]` | Writes the manifest's `assets[]` and `.well-known/orivon-ddoc.json` from the files of the site folder and prints the bundle hash. With `--check` it writes nothing and fails when either file is stale. |
| `pack [--kubo] [--config <path>]` | Writes the site folder as a CAR file in the out folder and prints its CID and the package hash. With `--kubo` it asks Kubo for the CID too. It stops, saying to run `check`, when `check` finds a problem. |
| `test [--live] [--code <CODE>] [--entry <id>] [--config <path>]` | Runs the official vectors of each code a page-hosted integration declares, through the browser's own host and runner, in Node. |
| `start [--no-watch] [--recipe] [--no-run] [--config <path>]` | Keeps the bundle hash fresh while the site folder changes and says where to load the folder in Orivon; with `--recipe`, prints how to run it from source. In a project with a `build`, runs your dev server behind a proxy that makes its pages run as an installed site's do, and `--no-run` leaves starting that server to you ([site-dev.md](../../docs/site-dev.md)). |
| `dev [--no-watch] [--recipe] [--no-run] [--config <path>]` | The older name for `start`: the same command. |
| `preview [--port <n>] [--quiet] [--config <path>]` | Serves the site folder on 127.0.0.1 and answers each path the way Orivon answers an installed site ([cli-site.md](../../docs/cli-site.md#preview)). |
| `listing [--interactions-id <n>] [--config <path>]` | Writes `.orivon/listing.draft.json`, the fields of the Store's publish page, from the manifest, `.orivon/pack.json` and `orivon.json`, and says whether the Store's own reader accepts it. It stops, saying to run `check`, when `check` finds a problem. |

`orivon-sdk help`, `--help` and `-h` print the list; `--version` and `-v` print this SDK's version and the Orivon it is synced to. What each command checks, writes and prints is in [commands.md](commands.md).

### Exit codes

| Code | Meaning |
|---|---|
| 0 | Nothing found. A warning or a hint does not change the code. |
| 1 | At least one problem was found. That includes a project file whose `orivon` names no synced Orivon, and a `pack` or `listing` that stopped because `check` finds a problem. |
| 2 | The command line was wrong: an unknown command or option, a missing value or folder, an unknown template, an unknown `--target`, a `test --code` or `--entry` that names nothing the manifest has. |


## The project file

`orivon.json` at the project's root, read from the current folder or from the path `--config` names, which may be the folder that
holds it. The file and each key are optional. Folders it names are relative to it.

```json
{
  "site": "site",
  "listing": { "git": "https://example.com/acme/names.git" }
}
```

| Key | Meaning |
|---|---|
| `site` | The folder holding `.well-known/orivon.json`, for a site with no build. |
| `out` | Where `build` writes the site: `dist`, or `dist-orivon` with `electron`. `.orivon/` holds the record and what `pack` writes. |
| `orivon` | Optional. What `check` targets by default: a commit prefix of 7 digits or more that the compatibility table lists, or a release version. Default the newest entry. A name the table lacks is a problem of the project file (exit 1), and a usage error in `--target` (exit 2). |
| `listing` | The publisher's fields: `title`, `description`, `git`, `reproduce`, `license`, `changelog`, `picture`, `screenshots`, `bzz`. `git` is held to [the table in `docs/cli.md`](../../docs/cli.md#the-project-file). |
| `build`, `start`, `port`, `gate` | For a site a build makes: [cli-site.md](../../docs/cli-site.md#the-build-section). |
| `framework`, `detectPermissions`, `identifyAsElectron`, `electron` | Read and checked (`src/project-settings.ts`). |
| A root key of the contracts' `Manifest` but `assets` | The manifest `build` writes. `$schema` is left out. |

Any other key is a problem that names the key it resembles.

## Dependencies

Besides the four workspace packages (`@orivon/contracts`, `@orivon/standards`, `@orivon/integration`, whose test host
`test` runs, and `@orivon/site`, whose file `init` copies into a site), the command line has ten dependencies, five for `pack`, one for `check` and `init`, one for fitting pages, one that reads a project's source, one that bundles it and one that is the Node and Electron modules a site imports. Each is pure JavaScript (WebAssembly counts) under a
permissive licence. Before a dependency is added here, it and everything it installs are
checked by hand for `install` scripts and native binaries: none of these has either. `ipfs-unixfs-importer` brings `rabin-wasm`, a WebAssembly chunker this package does not use; `parse5` brings `entities` (BSD-2-Clause).

| Dependency | Why | Licence |
|---|---|---|
| `ipfs-unixfs-importer` | Cuts the folder into UnixFS blocks the way Kubo does, so the CID is the one every node computes for the same files. | Apache-2.0 OR MIT |
| `@ipld/dag-pb` | Reads the links of a directory or file block, to write the CAR's blocks in `ipfs dag export` order. | Apache-2.0 OR MIT |
| `@ipld/car` | Writes the CAR v1 file. | Apache-2.0 OR MIT |
| `blockstore-core` | The in-memory block store the importer writes to. | Apache-2.0 OR MIT |
| `multiformats` | The CID type: reads Kubo's answer and prints the root. | Apache-2.0 OR MIT |
| `parse5` | Reads a page as the HTML standard builds its tree and says where each tag is written, so `src/bundle/page.ts` edits by splices and every other byte stays. Pinned: the splices rely on its offsets. | MIT |
| `tldts` | The public suffix list the browser asks which top-level domains the internet's DNS answers, so `check` warns of a namespace such as `.box` as the browser would treat it. Pinned to the version the synced Orivon pins. | MIT |
| `typescript` | Reads a project's source with its parser at run time, to see which modules it imports and with which arguments. Pinned, so the source is parsed the same way on every machine. | Apache-2.0 |
| `esbuild-wasm` | The SDK's own bundler for a project that has no `esbuild` of its own. WebAssembly, so no native module. Pinned: a bundle's bytes depend on it. | MIT |
| `@orivon/shim` | The Node and Electron modules a site imports, as pages. Its `esbuild` peer is optional and is not installed. Pinned to one version, the one this SDK is tested with. | MIT |

## Layout

| File | Holds |
|---|---|
| `bin/orivon-sdk.js`, `bin/node-version.js` | the command `orivon-sdk`, in plain JavaScript so any Node reads it: refuses a Node older than the package's `engines` in one line, then loads `src/cli.ts` (`dist/src/cli.js` in a published package) |
| `src/cli.ts` | the executable the file above loads: ends a closed pipe quietly, then calls `main` |
| `src/main.ts`, `src/args.ts`, `src/prompt.ts` | the command registry, dispatch, the argument parser and the questions put to a terminal or a pipe |
| `src/words.ts`, `src/words/` | every sentence the command prints, so none is written twice: `words.ts` re-exports the files of `words/`, one for each family of sentences |
| `src/project.ts`, `src/project-settings.ts`, `src/manifest/compose.ts`, `src/manifest-read.ts`, `src/json-position.ts` | `orivon.json`, the manifest it composes, the manifest as text, the position of a syntax error |
| `src/integration-shape.ts`, `src/compat.ts` | the table-driven shape checks and the compatibility table as the checks read it |
| `src/check-gate.ts`, `src/engine-first.ts` | what `pack` and `listing` ask of `check`, and whether the browser installs a namespace's resolver below its engine row |
| `src/rules/` | each rule its own small function, grouped as root, capabilities, entry, types, codes, compat, score hints and pages |
| `src/commands/` | `init.ts`, `init-site.ts`, `init-scaffold.ts`, `build.ts`, `check.ts`, `doctor.ts`, `hash.ts`, `pack.ts`, `listing.ts`, `test.ts` and `dev.ts` |
| `src/frameworks.ts`, `src/framework-detect.ts`, `src/project-scripts.ts`, `src/site-project.ts` | the table of frameworks `init` knows, its choice of a row, a package manager and a script, and the text of the two files it writes |
| `src/scaffold.ts`, `src/listing.ts`, `src/git-address.ts` | a project written from a template, the Store listing of a packed bundle, and what `listing.git` may be |
| `src/dev/` | what `dev` does in a project with a build: the proxy in front of your dev server (`proxy.ts`, with `proxy-guard.ts` for who may use it, `proxy-headers.ts`, `proxy-upstream.ts` for how it reaches the dev server, `proxy-upgrade.ts` for the hot-reload socket, `proxy-body.ts` for a request's body, `proxy-store.ts`, `proxy-log.ts`, `proxy-reload.ts`), the fitting of its pages (`proxy-fit.ts`), the dev server as a process (`server-process.ts`, with `tree-end.ts` to end what it started on Windows) and the wait for its address (`wait.ts`) |
| `src/preview/` | what `preview` does: which file answers a path (`answer.ts`, the browser's own decision over the files the folder holds) and the server on loopback (`serve.ts`) |
| `src/bundle/` | the walk of the site folder (`walk.ts`), the manifest text with `assets[]` replaced (`assets-text.ts`), the declaration (`declare.ts`) what `hash` and `pack` start from (`prepare.ts`), the fitting of a site's pages (`page.ts`, `tree.ts`), what `build` writes and reads back (`build-record.ts`, `build-source.ts`), and the visitor page (`visitor.ts`) |
| `src/synced/` | the browser's bundle hash and the four files it imports, copied from Orivon by the sync; never edited here |
| `src/synced-store/` | the Store site's listing reader and the rules it uses, copied by the sync from the Store site; never edited here |
| `src/car.ts`, `src/kubo.ts` | the folder as a CAR and its CID; the cross-check with Kubo |

Licence: [BSL 1.1](../../LICENSE), as the repository. It is a tool, not code a developer ships.
