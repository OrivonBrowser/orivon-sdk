# The command line

For a developer or a script that runs `orivon-sdk`: every command with its usage, options, writes and exit codes, and the project file.

| Command | Use it to | Writes |
|---|---|---|
| [`init`](#init) | Start a project from a template | The project folder |
| [`check`](#check) | Read the manifest as the browser does | Nothing |
| [`doctor`](#doctor) | See what your computer is missing | Nothing |
| [`hash`](#hash) | Declare the bundle and print its hash | `assets[]`, each module's `hash`, the ddoc |
| [`pack`](#pack) | Build the CAR file, its CID and package hash | `<out>/<package>-<version>.car`, `<out>/pack.json` |
| [`listing`](#listing) | Draft the Store listing | `<out>/listing.draft.json` |
| [`test`](#test) | Run the official vectors in Node | Nothing |
| [`dev`](#dev) | Keep the hash fresh and load the folder in Orivon | What `hash` writes |

The usage and the one-line description of each command are the ones `orivon-sdk help` prints. `scripts/docs.test.ts` fails when this page and `help` differ.

Where to look for more:

- **What each command checks, writes and prints:** [`packages/sdk/commands.md`](../packages/sdk/commands.md).
- **The project file's keys:** [`packages/sdk/README.md`](../packages/sdk/README.md).
- **Every sentence a command prints:** `packages/sdk/src/words.ts` and the files of `packages/sdk/src/words/`.

## How a command line reads

- **Options.** An option takes its value as `--option value` or `--option=value`. A switch takes none.
- **Usage errors.** An unknown command or option, a missing value, an unexpected argument or an option given twice is a usage error.
- **`--config`.** A command that takes it reads `orivon-sdk.json` from the current folder, or from the path `--config` names: that file, or a folder that holds one. Folders it names are relative to that file.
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

- **Options:** `--template` names a folder of `templates/`. `--name` answers a question every template asks, `--package` one every integration template asks. The others belong to the template that asks them: `--id` (`site`), `--namespace` and `--codes` (`name-resolution`; `component-rust` asks `--namespace` only), `--scheme` (`protocol`), `--url` and `--suggest` (`search`), `--address` (`web3-score`). A flag the template does not ask is a usage error. One left out is asked at a terminal (an empty line takes the default). The package's default is the template's prefix and the folder's name (`com.acme.my-names` for `my-names`) when that name is a valid label of a package name, so two projects never share one; any other folder name leaves the template's own (`com.acme.names`).
- **Piped answers:** when standard input is a pipe or a file, each question no flag answers takes the next line, one per question in the order the terminal asks them (`printf 'com.acme.names\nAcme names\n.acme\nNAMES_0_3\n' | orivon-sdk init names --template name-resolution`). Each question is written with its answer. An empty line takes the default, and so does each question left once the input has ended, or when nothing is on it (`< /dev/null`). A refused line is exit 1: nobody is there to ask again. `--yes` asks nothing and reads nothing, which is how a script takes every default.
- **Writes:** the project into `<dir>`, which must not exist or hold nothing but `.git`, `.gitattributes`, `.gitkeep` and `.keep`, so `git init` can come first. It copies the page runtime in, runs `hash` and prints the next three commands, after a warning for each address of the manifest still on a placeholder host (`example.com`, `example.net` or `example.org`: `--suggest` answers a search template's second one). The paths it prints are relative to `<dir>`.
- **Exit 1:** a refused answer or folder, with nothing written.
- **Exit 2:** a missing or unknown template, `--template` given twice, or a flag the template does not ask.

```
orivon-sdk init [--build <command>] [--output <folder>] [--dev <command>] [--dev-url <address>] [--yes]
```

> add Orivon to the project in this folder: detect its framework and write orivon-sdk.json and orivon.json

With no `<dir>` and no `--template`, in a folder that holds a `package.json`. It prints what the framework needs, edits no file the framework owns and never overwrites one (exit 1). A framework it does not know takes `--build` and `--output`, required without a terminal (exit 2). More: [README](../packages/sdk/README.md#init-in-a-project).

## `check`

```
orivon-sdk check [--target <commit|version>] [--score-hints] [--config <path>]
```

> read the manifest the way the browser does and say what it refuses

- **Options:** `--target` names the Orivon the manifest is checked against, by the commit ([versioning.md](versioning.md)). `--score-hints` adds hints about what caps a Web3 Score level ([getting-judged.md](getting-judged.md)).
- **Reads the data of a project:** a catalogue's `feed`, a score provider's `address` and a verdict's bucket file as the browser does, and the feed file's CID the way `ipfs add --cid-version 1` prints it. An address in `url`, `suggest`, `endpoint` or `address` on `example.com`, `example.net` or `example.org` is a warning, as is a `feed` that is the CID of no feed file of the site.
- **Writes:** nothing.
- **Exit 1:** there is a problem, or `orivon` in the project file names no Orivon the SDK holds. An unknown `--target` is exit 2.

## `doctor`

```
orivon-sdk doctor [--config <path>]
```

> check this computer and this project folder

- **Rows:** one per check. Node, whether Node runs a `.ts` file, git, Kubo, Orivon, Unpacked integrations and the synced Orivon. In a project folder also the project, its vendored runtime and the `out folder`, the folder `pack` and `listing` write to.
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
- **An edit you save while it runs is kept:** `hash` reads the manifest again right before it writes, and if you changed it meanwhile it reads the folder again with your edit, not writing over it. `dev` does the same.

## `pack`

```
orivon-sdk pack [--kubo] [--config <path>]
```

> write the site folder as a CAR file and print its CID and pkg-hash

- **Writes:** `<out>/<package>-<version>.car` and `<out>/pack.json`. It prints the CID and the package hash.
- **`--kubo`:** also asks Kubo for the CID.
- **Exit 1:** `hash --check` would fail, `check` finds a problem in the project (the line says to run it), or Kubo computes another CID (nothing is written).

## `listing`

```
orivon-sdk listing [--interactions-id <n>] [--config <path>]
```

> write the Store listing draft for the packed bundle and say whether the Store's reader accepts it

- **Writes:** `<out>/listing.draft.json`, from the manifest, `<out>/pack.json` and `listing` of the project file.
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

## `dev`

```
orivon-sdk dev [--no-watch] [--recipe] [--config <path>]
```

> keep the bundle hash fresh while the site changes, and say where to load the folder in Orivon

- **Does:** the work of `hash`, prints the bundle hash and the steps that load the folder in Orivon, and then watches the site folder until Ctrl-C. A site with no integration is told how to serve it.
- **`--no-watch`:** exits after the steps.
- **The steps** are for the Orivon `dev` targets. The one this SDK is synced to loads a folder: turn on "Unpacked integrations" in Settings > Developer, then press `Add folder...` in Integrations > Unpacked; for an older one `dev` prints the from-source steps instead.
- **`--recipe`:** writes nothing and prints the from-source recipe in place of the steps. Orivon's ports tool takes the recipe as it is, saved as `apps/<id>/recipe.json` beside a copy (never a link) of your site folder at `apps/<id>/site/` ([getting-started.md](getting-started.md)). It holds `id` (the package name's last label), `name` (the manifest's), a free `port` from 8900 to 8999, `eth` (`<id>.eth`), `"site": "site"`, `"manifest": "site/.well-known/orivon.json"`, and `entry` when the manifest's is not `index.html`.

## The project file

`orivon-sdk.json` holds the folders and the words only you can write:

```json
{ "sdk": 1, "site": "site", "out": "out", "listing": { "git": "https://example.com/acme/names.git" } }
```

- `sdk` is exactly `1`.
- `site` is the folder holding `.well-known/orivon.json`.
- `out` is where `pack` writes, and it must lie outside `site`.
- `orivon` is optional and sets the default `--target`: a commit prefix that the compatibility table lists (or a release version, for an entry that records one: none does yet), or the newest entry when it is left out.
- `listing` holds the fields of the Store listing that are yours.
- A key not in that list is a problem.

The table of keys is in the [package page](../packages/sdk/README.md).

`listing.git` is the address of your source that a provider reads and the `reproduce` line clones, so it is held to what `git clone` does with no account:

| `listing.git` | What the SDK does |
|---|---|
| An `https://` repository address, such as `https://github.com/acme/names.git` | Accepts it |
| A placeholder: `replace-with-your-repository` anywhere in it (the templates' address), `example.com`, `example.net`, `example.org`, or a host ending in `.example`, `.invalid` or `.test` (and any host under `example.com`, `example.net` or `example.org`) | Warns; the listing draft is still written |
| An ssh address, `git@github.com:acme/names.git` or `ssh://...`, which only someone the host knows can clone | Warns; the listing draft is still written |
| Anything else: no address, a bare host, `http://` or `git://`, a local path, a space, a password in the address | A problem in `orivon-sdk.json`, from every command that reads it |

In Orivon's docs: [bundle hash](https://github.com/OrivonBrowser/orivon-mvp/blob/e45fe72cedcd72a1b0931894be29e065b4084aae/docs/architecture/bundle-hash.md), how `hash` and `pack` identify a folder.

---

[All docs](../README.md#documentation) · Previous: [<- Versioning](versioning.md)
