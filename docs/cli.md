# The command line

For a developer or a script that runs `orivon-sdk`, this page lists every command with its usage, its options, what it writes and when it exits 1, the exit codes, and the project file.

The usage and the one-line description of each command are the ones `orivon-sdk help` prints, and `scripts/docs.test.ts` fails when this page and `help` differ. What each command checks, writes and prints is in [`packages/sdk/commands.md`](../packages/sdk/commands.md); the project file's keys are in [`packages/sdk/README.md`](../packages/sdk/README.md). Every sentence a command prints is in `packages/sdk/src/words.ts`.

An option takes its value as `--option value` or `--option=value`. A switch takes none. An unknown command or option, a missing value or an unexpected argument is a usage error. A command that takes `--config` reads `orivon-sdk.json` from the current folder, or from the path `--config` names; folders it names are relative to that file.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Nothing found. A warning or a hint does not change the code. |
| 1 | At least one problem was found. |
| 2 | The command line was wrong: an unknown command or option, a missing value or folder, an unknown template or target. |

`orivon-sdk help`, `--help` and `-h` (anywhere on the line) print the list and exit 0; no command at all prints it and exits 2.

## `init`

```
orivon-sdk init <dir> --template <name> [--<question> <answer>]... [--yes]
```

> write a new project from a template, hashed and ready to check; each question has a flag, --yes asks nothing

`--template` names a folder of `templates/`. `--package`, `--name`, `--namespace` and `--codes` answer the template's questions; one left out is asked at a terminal (an empty line takes the default) and takes its default with nobody to ask. Writes the project into `<dir>` (which must not exist or be empty), copies the page runtime in, runs `hash` and prints the next three commands. Exit 1 for a refused answer or folder, with nothing written; exit 2 for a missing or unknown template.

## `check`

```
orivon-sdk check [--target <commit|version>] [--score-hints] [--config <path>]
```

> read the manifest the way the browser does and say what it refuses

`--target` names the Orivon the manifest is checked against ([versioning.md](versioning.md)). `--score-hints` adds hints about what caps a Web3 Score level ([getting-judged.md](getting-judged.md)). Writes nothing. Exit 1 when there is a problem.

## `doctor`

```
orivon-sdk doctor [--config <path>]
```

> check this computer and this project folder

One row per check: Node, git, Kubo, Orivon, the synced Orivon and, in a project folder, the project, its vendored runtime and the output folder. Orivon is found through `ORIVON_APP`, the PATH or `ORIVON_MVP_ROOT`. Writes nothing. Exit 1 only for a `fail` row.

## `hash`

```
orivon-sdk hash [--check] [--config <path>]
```

> write assets[] and the ddoc from the site folder; --check writes nothing and fails when either is stale

Writes `assets[]` into the manifest and `.well-known/orivon-ddoc.json`, and prints the bundle hash. `--check` writes nothing, for CI. Exit 1 for a folder that cannot be hashed as a bundle, and with `--check` for a stale file.

## `pack`

```
orivon-sdk pack [--kubo] [--config <path>]
```

> write the site folder as a CAR file and print its CID and pkg-hash

Writes `<out>/<package>-<version>.car` and `<out>/pack.json`, and prints the CID and the package hash. `--kubo` also asks Kubo for the CID. Exit 1 when `hash --check` would fail, or when Kubo computes another CID (nothing is written).

## `listing`

```
orivon-sdk listing [--interactions-id <n>] [--config <path>]
```

> write the Store listing draft for the packed bundle and say whether the Store's reader accepts it

Writes `<out>/listing.draft.json` from the manifest, `<out>/pack.json` and `listing` of the project file. Exit 1 when the Store's reader refuses the draft (the draft stays), or when `pack.json` is of another state of the folder.

## `test`

```
orivon-sdk test [--live] [--code <CODE>] [--entry <id>] [--config <path>]
```

> run the official vectors of each code a page integration declares, through the browser's own host and runner

`--live` also runs the vectors that need the real network. `--code` and `--entry` keep one code or one integration. Writes nothing. Exit 1 for a failed vector or an entry whose scripts throw ([testing.md](testing.md)).

## `dev`

```
orivon-sdk dev [--no-watch] [--recipe] [--config <path>]
```

> keep the bundle hash fresh while the site changes, and say where to load the folder in Orivon

Does the work of `hash`, prints the bundle hash and the steps that load the folder in Orivon, and then watches the site folder until Ctrl-C. `--no-watch` exits after the steps. `--recipe` writes nothing and prints the from-source recipe in place of the steps ([getting-started.md](getting-started.md)).

## The project file

`orivon-sdk.json` holds the folders and the words only you can write:

```json
{ "sdk": 1, "site": "site", "out": "out", "listing": { "git": "https://example.com/acme/names.git" } }
```

`sdk` is exactly `1`; `site` is the folder holding `.well-known/orivon.json`; `out` is where `pack` writes and must lie outside `site`; `orivon` is optional and sets the default `--target`: a release version or a commit prefix that the compatibility table lists, or the newest entry when it is left out; `listing` holds the fields of the Store listing that are yours. A key not in that list is a problem. The table of keys is in the [package page](../packages/sdk/README.md).
