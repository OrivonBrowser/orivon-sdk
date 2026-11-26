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

## Next

| Read | When |
|---|---|
| [The manifest](manifest.md) | You change a field of the template's manifest |
| [Types and codes](types-and-codes.md) | Your integration is none of the eight |
| [The command line](cli.md) | You want every flag and exit code |

In Orivon's docs: [integrations](https://github.com/OrivonBrowser/orivon-mvp/blob/e45fe72cedcd72a1b0931894be29e065b4084aae/docs/architecture/integrations.md), what each integration type is and supplies.

---

[All docs](../README.md#documentation) · Previous: [<- Getting started](getting-started.md) · Next: [The manifest ->](manifest.md)
