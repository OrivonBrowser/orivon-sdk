# Templates

For a developer choosing a starting point: what each template of this SDK version writes, and what it needs.

`orivon-sdk init <folder> --template <name>` writes one. Each is a working project with its own test, README and licence.

## The nine templates

| Template | What you get | Hosting |
|---|---|---|
| `name-resolution` | A resolver for one top-level domain, answering `NAMES_0_3` from a table | page |
| `protocol` | A `[scheme]://` served from a table of pages (`PROTOCOL_0_1`), with the ways to fetch from further away | page |
| `tunnel` | A tunnel for `tcp` that relays through the sockets the browser grants it | page |
| `network-node` | An Ethereum node answering the read group of `ETH_NET_0_1` from a fixed table, ready to point at a real server | page |
| `web3-score` | A Web3 Score provider as data: `provider.json` and two sample verdicts, no code | data |
| `catalogue` | A feed of integrations as data: `catalogue.json` with two entries, no code | data |
| `search` | A search engine for the address bar as data: an address with `%s`, and an optional suggest address | data |
| `component-rust` | A `NAMES_0_3` resolver written in Rust as a WebAssembly component, with the build script and the jco step | component |
| `site` | A Web3site with no build: one page, one stylesheet and one script that save a note in the site's private storage; no integration | no integration |

What the hostings mean: [hosting.md](hosting.md). The integration types, templated or not: [types-and-codes.md](types-and-codes.md).

## What each one needs

- **Every template but `component-rust`** is plain JavaScript or JSON. They have no build.
- **`component-rust`** needs a Rust toolchain and jco. Its README names them with their versions.
- **`site`** declares no integration, so `test` has nothing to run, `listing` has nothing to draft and `dev` says how to serve the folder and open it in Orivon. Its own test runs with vitest. Its page carries the visitor page, the five files in `site/orivon-gate/`, which `doctor` holds to the package's own.
- **`npm run smoke`** skips the `component-rust` build and checks that `check` reports only the module the build would write, and that `pack` and `listing` refuse until it is built.

## After `init`

Each template is a project you edit. Its README says what to change first. `orivon-sdk init <folder> --template <name> --yes` writes it with every default.

| Command | What it does |
|---|---|
| `init` | Writes a project from a template and declares its bundle |
| `check` | Reads the manifest the way the browser does and says what it refuses |
| `doctor` | Checks this computer and the project folder |
| `hash` | Writes `assets[]`, each module's hash and the ddoc, prints the bundle hash |
| `pack` | The site folder as a CAR, its CID and its package hash; `--kubo` cross-checks the CID |
| `listing` | The Store listing draft, judged by the Store's own reader |
| `test` | The official vectors of each declared code, through the browser's own host |
| `dev` | Keeps the bundle hash fresh and says how to load the folder in Orivon |

What each command checks, writes and prints: [`packages/sdk/commands.md`](../packages/sdk/commands.md). Its options: [`packages/sdk/README.md`](../packages/sdk/README.md).

## What `init` writes

`init <dir> --template <name>` writes a project from `templates/<name>/`, copies the page runtime in, runs `hash` and
prints `wrote <dir> from the <template> template · <n> files` (the ddoc counted), the files `hash` wrote (from the project's
root), the hash line and the next three commands. Each question of a template is a flag by its `key` in `template.json`;
one no flag answers is asked at a terminal (a refused answer again, three times at most) or answered by the next line of a pipe
or file, in the terminal's order, and an empty line, the end of the input and `--yes` give the default. Refused, with nothing
written: a folder holding more than `.git`, `.gitattributes`, `.gitkeep` or `.keep`, a package name the Store refuses, a
namespace `check` refuses, an answer that misses its pattern. No template, two `--template`, an unknown template or flag: exit 2.

### Piped answers

When standard input is a pipe or a file, each question no flag answers takes the next line, one per question in the order the terminal asks them (`printf 'com.acme.names\nAcme names\n.acme\nNAMES_0_3\n' | orivon-sdk init names --template name-resolution`). An empty line takes the default, and so does each question left once the input has ended, or when nothing is on it (`< /dev/null`). A refused line is exit 1: nobody is there to ask again. `--yes` asks nothing and reads nothing, which is how a script takes every default.

## `init` in a project

In a folder that holds a `package.json`, `init` with no `<dir>` and no `--template` takes the project for one row of the table in `src/frameworks.ts` (Next.js, Nuxt, SvelteKit, Astro, React Router, Gatsby, Angular, Create React App, Parcel, Vite, or plain HTML), the first row that matches by a dependency or a config file at the root, so a framework comes before the one it is built on. It writes `orivon.json` (`framework`, the row's id; `build`; `start` with the dev server's `url`; `port`, the one `orivon-sdk start` serves on, only when the dev server holds 4780, as the next of 4782 and 4783; `out` only when the framework's own output lies inside `dist`, as `dist-orivon`), and prints what it detected, the build and dev commands it wrote, for Next.js, Nuxt, SvelteKit and React Router what makes the framework write a static site, one sentence about where Orivon serves a site and the addresses it needs, one caveat about pages and routes, and the next three commands. The manifest's `id`, `name` and `version` come from `package.json` when `build` composes it. It runs nothing of the project and edits no file the framework owns; the lines it adds to an existing file are `.orivon/` and an `out` it wrote, in `.gitignore`.

- **Plain HTML** is an `index.html` in `site/`, `public/`, `www/` or `docs/`, in a project with no `build` script. It writes `site` in place of `build`, and puts the manifest, with an `id`, `name` and `version` taken from `package.json` where the manifest rules take them, in that folder at `.well-known/orivon.json`. A site at the project root is refused: its `package.json` and `node_modules` would go into the bundle.
- **A framework no row matches** is asked three things, each also a flag: the build command (`--build`), the folder it writes (`--output`), and the command that serves it while you edit with its address (`--dev` and `--dev-url`). `--yes` takes the project's own `build` script as the command. Without a terminal a missing `--build` or `--output` is exit 2. A flag also overrides what a row says.
- **A row not confirmed** against the framework's current documentation says so after the caveat about pages and routes. A row's facts are printed and written, never applied: the table can be wrong without breaking a project.
- **Exit 1:** `orivon.json` or the site's manifest already there (nothing is written), a `package.json` that cannot be read, a value the project file refuses. **Exit 2:** a folder with no template, no `package.json`, a flag `init` has no question for.

## Next

| Read | When |
|---|---|
| [The manifest](manifest.md) | You change a field of the template's manifest |
| [Types and codes](types-and-codes.md) | Your integration is none of the eight |
| [The command line](cli.md) | You want every flag and exit code |

In Orivon's docs: [integrations](https://github.com/OrivonBrowser/orivon-mvp/blob/7b536ff429ec4ca5f12e9e8cde26806b28682152/docs/architecture/integrations.md), what each integration type is and supplies.

---

[All docs](../README.md#documentation) · Previous: [<- Getting started](getting-started.md) · Next: [The manifest ->](manifest.md)
