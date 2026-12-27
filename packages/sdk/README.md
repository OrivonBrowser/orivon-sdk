# orivon-cli

For a developer who writes an integration for Orivon, this page says what the `orivon-sdk` command line does, how its project file is written and what its exit codes mean.

The `orivon-sdk` command line: init, build, check, doctor, hash, pack, release, listing, test, start, dev and preview.

**In this repository today: `init`, `build`, `check`, `doctor`, `hash`, `pack`, `release`, `listing`, `test`, `start`, `dev` and `preview`.** The
package is on npm, and `npm install orivon-sdk` (which depends on it) lets `npx orivon-sdk <command>` run it. To run this repository's own copy, after `npm ci`:

```bash
node packages/sdk/bin/orivon-sdk.js init my-names --template name-resolution
node packages/sdk/bin/orivon-sdk.js check --config path/to/orivon.json
```

Every other command runs the same way. `npm link --workspace orivon-cli` puts the clone's copy on the PATH. Run from a clone, `init` reads the templates at the root of the repository. Node 22.18 or newer is required: `bin/orivon-sdk.js`, which every
way of running the command goes through, says so in one line and exits 1 on an older Node.

## Commands

| Command | What it does |
|---|---|
| `init <dir> --template <name> [--<question> <answer>]... [--yes]` | Writes a new project from a template ([templates.md](../../docs/templates.md#what-init-writes)). |
| `init [--build <command>] [--output <folder>] [--dev <command>] [--dev-url <address>] [--yes]` | Adds Orivon to the project in this folder: [site-init.md](../../docs/site-init.md#init-in-a-project). |
| `init [--framework <name>] [--lang <ts\|js>] [--yes]` | A new Web3site where there is no project ([site-init.md](../../docs/site-init.md#init-in-a-new-folder)). |
| `init --desktop [--framework <name>] [--lang <ts\|js>] [--dry-run] [--yes]` | A desktop app beside the Web3site ([site-desktop.md](../../docs/site-desktop.md)). |
| `build [--no-run] [--full] [--config <path>]` | Makes the site from the project's `build.command`, fits its pages and declares the bundle ([cli-site.md](../../docs/cli-site.md#build)). |
| `check [--target <commit\|version>] [--score-hints] [--config <path>]` | Reads the site's manifest the way the browser does and says what it refuses ([commands.md](commands.md#check)). |
| `doctor [--config <path>]` | Checks this computer and, in a project folder, the project. |
| `hash [--check] [--config <path>]` | Declares the bundle: writes `assets[]` and the ddoc, prints the bundle hash; `--check` writes nothing and fails when either is stale ([commands.md](commands.md#hash)). |
| `pack [--kubo] [--config <path>]` | Writes the site folder as a CAR file and prints its CID and the package hash ([commands.md](commands.md#pack)). |
| `test [--live] [--code <CODE>] [--entry <id>] [--config <path>]` | Runs the official vectors of each code a page-hosted integration declares ([commands.md](commands.md#test)). |
| `start [--no-watch] [--recipe] [--no-run] [--full] [--config <path>]` | Keeps the bundle hash fresh and says where to load the folder in Orivon; with a `build`, runs your dev server behind a proxy ([site-dev.md](../../docs/site-dev.md)). |
| `dev [--no-watch] [--recipe] [--no-run] [--full] [--config <path>]` | The older name for `start`: the same command. |
| `preview [--port <n>] [--quiet] [--config <path>]` | Serves the site folder on 127.0.0.1 and answers each path the way Orivon answers an installed site ([cli-site.md](../../docs/cli-site.md#preview)). |
| `release ipns [--config <path>]` | Writes the file to publish ([site-release.md](../../docs/site-release.md)). |
| `listing [--interactions-id <n>] [--config <path>]` | Writes the Store listing draft and says whether the Store's own reader accepts it ([commands.md](commands.md#listing)). |

`orivon-sdk help`, `--help` and `-h` print the list; `--version` and `-v` print this SDK's version and the Orivon it is synced to. What each command checks, writes and prints is in [commands.md](commands.md).

### Exit codes

0 nothing found, 1 at least one problem was found, 2 the command line was wrong. [cli.md](../../docs/cli.md#exit-codes) says what each includes.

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
| `orivon` | Optional. What `check` targets by default: a commit prefix of 7 digits or more that the compatibility table lists, or a release version. Default the newest entry ([versioning.md](../../docs/versioning.md#the-compatibility-table)). |
| `listing` | The publisher's fields: `title`, `description`, `git`, `reproduce`, `license`, `changelog`, `picture`, `screenshots`, `bzz`. `git` is held to [the table in `docs/cli.md`](../../docs/cli.md#the-project-file). |
| `build`, `start`, `port`, `gate` | For a site a build makes: [cli-site.md](../../docs/cli-site.md#the-build-section). |
| `framework`, `detectPermissions`, `identifyAsElectron`, `keepSourceMaps`, `electron` | Checked in `src/project-settings.ts`. |
| `server`, `ipns` | [Servers](../../docs/site-server.md); [`release`](../../docs/site-release.md). |
| `plugins` | By package name: a plugin's options, or `false` ([plugins](../../docs/plugins.md)). |
| A root key of the contracts' `Manifest` but `assets` | The manifest `build` writes. `$schema` is left out. |

Any other key is a problem that names the key it resembles.

## Dependencies

Besides the four workspace packages (`orivon-contracts`, `orivon-standards`, `orivon-integration`, whose test host
`test` runs, and `orivon-site`, whose file `init` copies into a site), the command line has eleven dependencies, listed below. Each is pure JavaScript (WebAssembly counts) under a
permissive licence. Before adding one, it and all it installs are
checked by hand for `install` scripts and native binaries: none of these has either. `ipfs-unixfs-importer` brings `rabin-wasm`, a WebAssembly chunker this package does not use; `parse5` brings `entities` (BSD-2-Clause).

| Dependency | Why | Licence |
|---|---|---|
| `ipfs-unixfs-importer` | Cuts the folder into UnixFS blocks the way Kubo does, so the CID is the one every node computes for the same files. | Apache-2.0 OR MIT |
| `@ipld/dag-pb` | Reads the links of a directory or file block, to write the CAR's blocks in `ipfs dag export` order. | Apache-2.0 OR MIT |
| `@ipld/car` | Writes the CAR v1 file. | Apache-2.0 OR MIT |
| `blockstore-core` | The in-memory block store the importer writes to. | Apache-2.0 OR MIT |
| `multiformats` | The CID type: reads Kubo's answer and prints the root. | Apache-2.0 OR MIT |
| `parse5` | Reads a page as the HTML standard builds its tree and says where each tag is written, so `src/bundle/page.ts` edits by splices and every other byte stays. Pinned: the splices rely on its offsets. | MIT |
| `tldts` | The public suffix list the browser asks which top-level domains the internet's DNS answers, so `check` warns of a namespace such as `.box` as the browser would treat it, and refuses a host pattern such as `*.co.uk` that no site owns. Pinned to the version the synced Orivon pins. | MIT |
| `typescript` | Reads a project's source with its parser at run time, to see which modules it imports and with which arguments, and the inline scripts of a page, to tell which may share a file. Pinned, so the source is parsed the same way on every machine. | Apache-2.0 |
| `esbuild-wasm` | The SDK's own bundler for a project that has no `esbuild` of its own. WebAssembly, so no native module. Pinned: a bundle's bytes depend on it. | MIT |
| `orivon-buffer` | npm's `buffer`, for a project that puts another package under that name. | MIT |
| `orivon-shim` | The Node and Electron modules a site imports, as pages. Its `esbuild` peer is optional and is not installed. Pinned to one version, the one this SDK is tested with. | MIT |

## Layout

| File | Holds |
|---|---|
| `bin/orivon-sdk.js`, `bin/node-version.js` | the command `orivon-sdk`, in plain JavaScript so any Node reads it, which refuses an older Node as the top of this page says and loads `src/cli.ts` (`dist/src/cli.js` in a published package) |
| `src/cli.ts` | the executable the file above loads: ends a closed pipe quietly, then calls `main` |
| `src/main.ts`, `src/args.ts`, `src/prompt.ts` | the command registry, dispatch, the argument parser and the questions put to a terminal or a pipe |
| `src/update-check.ts` | the line a command opens with when npm holds a newer `orivon-sdk`, and the command it names |
| `src/words.ts`, `src/words/` | every sentence the command prints, so none is written twice: `words.ts` re-exports the files of `words/`, one for each family of sentences |
| `src/release/` | `release` |
| `src/project.ts`, `src/project-settings.ts`, `src/manifest/compose.ts`, `src/manifest-read.ts`, `src/json-position.ts` | `orivon.json`, the manifest it composes, the manifest as text, the position of a syntax error |
| `src/integration-shape.ts`, `src/compat.ts` | the table-driven shape checks and the compatibility table as the checks read it |
| `src/check-gate.ts`, `src/engine-first.ts` | what `pack` and `listing` ask of `check`, and whether the browser installs a namespace's resolver below its engine row |
| `src/rules/` | each rule its own small function, grouped as root, capabilities, entry, types, codes, compat, score hints and pages |
| `src/commands/` | one file per command, with `init-site.ts` and `init-scaffold.ts` beside `init.ts` |
| `src/frameworks.ts`, `src/framework-detect.ts`, `src/project-scripts.ts`, `src/site-project.ts` | the table of frameworks `init` knows, its choice of a row, a package manager and a script, and the text of the two files it writes |
| `src/scaffold.ts`, `src/listing.ts`, `src/git-address.ts` | a project written from a template, the Store listing of a packed bundle, and what `listing.git` may be |
| `src/adapters/`, `src/electron/`, `src/server/` | what makes a site: Vite, Next.js, a folder of pages, a command, a plugin, a server; an Electron app |
| `src/plugins/` | finding a project's plugins, what they build, and placing it ([plugins](../../docs/plugins.md)) |
| `src/detect/`, `src/report/` | what a project's source asks of Orivon, and the support report `start` and `build` print of it |
| `src/dev/` | what `dev` does in a project with a build: the proxy in front of your dev server (`proxy.ts`, with `proxy-guard.ts` for who may use it, `proxy-headers.ts`, `proxy-upstream.ts`, `proxy-upgrade.ts` for the hot-reload socket, `proxy-body.ts`, `proxy-store.ts`, `proxy-log.ts`, `proxy-reload.ts`), the fitting of its pages (`proxy-fit.ts`), the scripts a page forks, answered bundled (`forked.ts`, sent by `proxy-forked.ts`), the dev server as a process (`server-process.ts`, `tree-end.ts`, `framework-env.ts`) and the wait for its address (`wait.ts`) |
| `src/preview/` | what `preview` does: which file answers a path (`answer.ts`, the browser's own decision over the files the folder holds) and the server on loopback (`serve.ts`) |
| `src/bundle/` | the walk of the site folder (`walk.ts`), the manifest text with `assets[]` replaced (`assets-text.ts`), the declaration (`declare.ts`) what `hash` and `pack` start from (`prepare.ts`), the fitting of a site's pages (`page.ts`, `tree.ts`), what `build` writes and reads back (`build-record.ts`, `build-source.ts`), the scripts a page forks, bundled (`forked.ts`), and the visitor page (`visitor.ts`) |
| `src/synced/` | the browser's bundle hash and the four files it imports, copied from Orivon by the sync; never edited here |
| `src/synced-store/` | the Store site's listing reader and the rules it uses, copied by the sync from the Store site; never edited here |
| `src/car.ts`, `src/kubo.ts` | the folder as a CAR and its CID; the cross-check with Kubo |

Licence: [BSL 1.1](../../LICENSE), as the repository. It is a tool, not code a developer ships.
