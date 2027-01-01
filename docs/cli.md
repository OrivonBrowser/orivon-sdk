# The command line

For a developer or a script that runs `orivon-sdk`: every command with its usage, options, writes and exit codes, and the project file.

| Command | Use it to | Writes |
|---|---|---|
| [`init`](#init) | Start a project from a template | The project folder |
| [`build`](cli-site.md#build) | Build a framework's site | `<out>`, `.orivon/build.json` |
| [`check`](#check) | Read the manifest as the browser does | Nothing |
| [`doctor`](#doctor) | See what your computer is missing | Nothing |
| [`hash`](#hash) | Declare the bundle and print its hash | `assets[]`, each module's `hash`, the ddoc |
| [`pack`](cli-release.md#pack) | Build the CAR file, its CID and package hash | `.orivon/<package>-<version>.car`, `.orivon/pack.json` |
| [`release`](cli-release.md#release) | Publish a site as one file to upload, by hand or by GitHub | `orivon-release/`, the IPNS key |
| [`listing`](#listing) | Draft the Store listing | `.orivon/listing.draft.json` |
| [`test`](#test) | Run the official vectors in Node | Nothing |
| [`start`](#start) | Load the folder in Orivon, or proxy your dev server | What `hash` writes |
| [`dev`](#dev) | The older name for `start` | What `hash` writes |
| [`linux`](#linux) | Build a Linux program by hand | `orivon-libs/`, the cache |
| [`preview`](cli-site.md#preview) | Serve the built site as Orivon answers an installed one | Nothing |

What each command checks, writes and prints: [`packages/sdk/commands.md`](../packages/sdk/commands.md). The project file's keys: [`packages/sdk/README.md`](../packages/sdk/README.md).

## How a command line reads

- **Options.** An option takes its value as `--option value` or `--option=value`. A switch takes none.
- **Usage errors.** An unknown command or option, a missing value, an unexpected argument or an option given twice is a usage error.
- **`--config`.** A command that takes it reads `orivon.json` from the current folder, or from the path `--config` names: that file, or the folder that holds it. Folders it names are relative to that file.
- **Help.** `orivon-sdk help`, `--help` and `-h` (anywhere on the line) print the list and exit 0. No command at all prints it and exits 2.
- **Version.** `orivon-sdk --version` and `-v` print this SDK's version and the Orivon it is synced to, such as `orivon-sdk 0.0.0 · Orivon at 53b541ee7 (no release)`, and exit 0.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Nothing found. A warning or a hint does not change the code. |
| 1 | At least one problem was found. That includes a project file whose `orivon` names no synced Orivon, and a `pack` or `listing` that stopped because `check` finds a problem. |
| 2 | The command line was wrong: an unknown command or option, a missing value or folder, an unknown template, an unknown `--target`, a `test --code` or `--entry` that names nothing the manifest has. |

## `init`

```
orivon-sdk init <dir> --template <name> [--<question> <answer>]... [--yes]
```

> write a new project from a template, hashed and ready to check; each question has a flag, --yes asks nothing

- **Options:** `--template` names a folder of `templates/`. Each question of a template is a flag, and a flag the template does not ask is a usage error: [templates.md](templates.md#what-init-writes) says which template asks which, and what the package name defaults to. One left out is asked at a terminal, or answered by the next line of a pipe or a file, and `--yes` takes every default ([templates.md](templates.md#piped-answers)).
- **Writes:** the project into `<dir>`, which must not exist or hold nothing but `.git`, `.gitattributes`, `.gitkeep` and `.keep`, so `git init` can come first. It copies the page runtime in, runs `hash` and prints the next three commands, after a warning for each address of the manifest still on a placeholder host ([templates.md](templates.md#what-init-writes)). The paths it prints are relative to `<dir>`.
- **Exit 1:** a refused answer or folder, with nothing written.
- **Exit 2:** a missing or unknown template, `--template` given twice, or a flag the template does not ask.

```
orivon-sdk init [--build <command>] [--output <folder>] [--dev <command>] [--dev-url <address>] [--yes]
```

> add Orivon to the project in this folder: detect its framework and write orivon.json

```
orivon-sdk init [--framework <name>] [--lang <ts|js>] [--yes]
```

> in a folder that holds no project, write a new Web3site from a framework template and install it

```
orivon-sdk init --desktop [--framework <name>] [--lang <ts|js>] [--dry-run] [--yes]
```

> add a desktop app to the Web3site in this folder, or write a new Web3site with one; --dry-run names what it would write and writes nothing

[site-desktop.md](site-desktop.md) says what it writes. Exit 1: an Electron app, a Next.js project, or one with a `build` of its own. Exit 2: a `<dir>`, a `--template`, `--framework next`, `--dry-run` without `--desktop`, or a flag it does not take.

With no `<dir>` and no `--template`: in a project it overwrites nothing (exit 1), and a `build` script no row knows needs `--build` and `--output` without a terminal (exit 2); with no project it writes React. More: [site-init.md](site-init.md#init-in-a-project).

## `check`

```
orivon-sdk check [--target <commit|version>] [--score-hints] [--config <path>]
```

> read the manifest the way the browser does and say what it refuses

- **Options:** `--target` names the Orivon the manifest is checked against, by the commit ([versioning.md](versioning.md)). `--score-hints` adds hints about what caps a Web3 Score level ([getting-judged.md](getting-judged.md)).
- **Reads the data of a project:** a catalogue's `feed`, a score provider's `address` and a verdict's bucket file as the browser does, and the feed file's CID the way `ipfs add --cid-version 1` prints it. An address in `url`, `suggest`, `endpoint` or `address` on `example.com`, `example.net` or `example.org` is a warning, as is a `feed` that is the CID of no feed file of the site.
- **Plugins:** asked too ([plugins.md](plugins.md)).
- **Writes:** nothing.
- **Exit 1:** there is a problem, or `orivon` in the project file names no Orivon the SDK holds. An unknown `--target` is exit 2.

## `doctor`

```
orivon-sdk doctor [--config <path>]
```

> check this computer and this project folder

- **Rows:** one per check. Node, whether Node runs a `.ts` file, git, Kubo, Orivon, Unpacked integrations and the synced Orivon. In a project folder also the project, its vendored runtime, its visitor page and the `working folder`, `.orivon/`, where `pack` and `listing` write.
- **Finding Orivon:** through `ORIVON_APP`, the PATH or `ORIVON_MVP_ROOT`.
- **Writes:** nothing.
- **Exit 1:** only for a `fail` row.

## `hash`

```
orivon-sdk hash [--check] [--config <path>]
```

> write assets[], the hash of each module and the ddoc from the site folder; --check writes nothing and fails when any is stale

- **Writes:** `assets[]` and each entry's `hash` into the manifest, and `.well-known/orivon-ddoc.json`. It prints the bundle hash.
- **`--check`:** writes nothing, for CI, and names each member that is stale: `assets`, a `hash`, the ddoc.
- **Exit 1:** a folder that cannot be hashed as a bundle, and with `--check` a stale file.
- **An edit saved while it runs is kept:** `hash`, and `dev`, read the manifest again right before writing, and the folder again with your edit.

## `listing`

```
orivon-sdk listing [--interactions-id <n>] [--config <path>]
```

> write the Store listing draft for the packed bundle and say whether the Store's reader accepts it

- **Writes:** `.orivon/listing.draft.json`, from the manifest, `.orivon/pack.json` and `listing` of `orivon.json`.
- **Exit 1:** `check` finds a problem in the project (the line says to run it), the Store's reader refuses the draft (the draft stays), or `pack.json` is of another state of the folder.

## `test`

```
orivon-sdk test [--live] [--code <CODE>] [--entry <id>] [--config <path>]
```

> run the official vectors of each code a page integration declares, through the browser's own host and runner

- **Options:** `--live` also runs the vectors that need the real network. `--code` and `--entry` keep one code or one integration.
- **Writes:** nothing.
- **Exit 1:** a failed vector, or an entry whose scripts throw ([testing.md](testing.md)).
- **Exit 2:** `--code` or `--entry` names a code or an integration the manifest does not have.

## `start`

```
orivon-sdk start [--no-watch] [--recipe] [--no-run] [--full] [--config <path>]
```

> keep the hash fresh and say where to load the folder in Orivon, or proxy your dev server

The command [`dev`](#dev) describes, under its newer name.

## `dev`

```
orivon-sdk dev [--no-watch] [--recipe] [--no-run] [--full] [--config <path>]
```

> the older name for start

- **Does:** the work of `hash`, prints the bundle hash and the steps that load the folder in Orivon, and then watches the site folder until Ctrl-C. A site with no integration is told how to serve it.
- **`--no-watch`:** exits after the steps.
- **The steps** are for the Orivon `dev` targets. The one this SDK is synced to loads a folder ([getting-started.md](getting-started.md#5-load-it-in-orivon) lists the steps); for an older one `dev` prints the from-source steps instead.
- **`--recipe`:** writes nothing and prints the from-source recipe in place of the steps. Orivon's ports tool takes the recipe as it is, saved as `apps/<id>/recipe.json` beside a copy (never a link) of your site folder at `apps/<id>/site/` ([getting-started.md](getting-started.md#if-your-orivon-cannot-load-a-folder), which lists its fields).
- **`--no-run`:** starts nothing: a dev server you started is expected at `start.url`, and Ctrl+C closes the proxy only. It is for a project with a `build` and a `start` section ([site-dev.md](site-dev.md)); any other project is exit 2.

## `linux`

```
orivon-sdk linux <setup|libs|env|pkg-config|data|record|native> [...]
```

> the compiler, C library and libraries for a build of one's own of a Linux program

[site-linux.md](site-linux.md#building-by-hand) lists what each does.

## The project file

`orivon.json`, at the project's root, holds the SDK's settings and the manifest's keys, each optional:

```json
{ "site": "site", "listing": { "git": "https://example.com/acme/names.git" } }
```

- `site` is the folder holding `.well-known/orivon.json`.
- `out` is where `build` writes the site (`dist`); `.orivon/` holds the SDK's own files.
- `orivon` is optional and sets the default `--target`: a commit prefix that the compatibility table lists (or a release version, for an entry that records one: none does yet), or the newest entry when it is left out.
- `listing` holds the fields of the Store listing that are yours.
- `build`, `start`, `port`, `gate` and the manifest's keys (`name`, `capabilities`, all but `assets`) are for a site a build makes: [cli-site.md](cli-site.md#the-build-section).
- Any other key is a problem, naming the key it resembles.

The table of keys: the [package page](../packages/sdk/README.md).

`listing.git` is the address of your source that a provider reads and the `reproduce` line clones, so it is held to what `git clone` does with no account:

| `listing.git` | What the SDK does |
|---|---|
| An `https://` repository address, such as `https://github.com/acme/names.git` | Accepts it |
| A placeholder: `replace-with-your-repository` anywhere in it (the templates' address), `example.com`, `example.net`, `example.org`, or a host ending in `.example`, `.invalid` or `.test` (and any host under `example.com`, `example.net` or `example.org`) | Warns; the listing draft is still written |
| An ssh address, `git@github.com:acme/names.git` or `ssh://...`, which only someone the host knows can clone | Warns; the listing draft is still written |
| Anything else: no address, a bare host, `http://` or `git://`, a local path, a space, a password in the address | A problem in `orivon.json`, from every command that reads it |

In Orivon's docs: [bundle hash](https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/docs/architecture/bundle-hash.md), how `hash` and `pack` identify a folder.

---

[All docs](../README.md#documentation) · Previous: [<- Versioning](versioning.md)
