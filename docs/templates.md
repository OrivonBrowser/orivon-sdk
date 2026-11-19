# The templates

For a developer choosing a starting point: what each template of this SDK version writes, and what it needs.

`orivon-sdk init <folder> --template <name>` writes one of these. Each is a working project with its own test, README and licence.

| Template | What you get |
|---|---|
| `name-resolution` | a resolver for one top-level domain, answering `NAMES_0_3` from a table |
| `protocol` | a `[scheme]://` served from a table of pages (`PROTOCOL_0_1`), with the ways to fetch from further away |
| `tunnel` | a tunnel for `tcp` that relays through the sockets the browser grants it |
| `network-node` | an Ethereum node answering the read group of `ETH_NET_0_1` from a fixed table, ready to point at a real server |
| `web3-score` | a Web3 Score provider as data: `provider.json` and two sample verdicts, no code |
| `catalogue` | a feed of integrations as data: `catalogue.json` with two entries, no code |
| `search` | a search engine for the address bar as data: an address with `%s`, and an optional suggest address |
| `component-rust` | a `NAMES_0_3` resolver written in Rust as a WebAssembly component, with the build script and the jco step |

The first seven are plain JavaScript or JSON with no build. `component-rust` needs a Rust toolchain and jco, which its README
names with their versions; `npm run smoke` skips its build and checks that `check` reports only the module the build would write.

| Command | What it does |
|---|---|
| `init` | writes a project from a template and declares its bundle |
| `check` | reads the manifest the way the browser does and says what it refuses |
| `doctor` | checks this computer and the project folder |
| `hash` | writes `assets[]` and the ddoc, prints the bundle hash |
| `pack` | the site folder as a CAR, its CID and its package hash; `--kubo` cross-checks the CID |
| `listing` | the Store listing draft, judged by the Store's own reader |
| `test` | the official vectors of each declared code, through the browser's own host |
| `dev` | keeps the bundle hash fresh and says how to load the folder in Orivon |

What each one checks, writes and prints is in [`packages/sdk/commands.md`](../packages/sdk/commands.md); the options are in
[`packages/sdk/README.md`](../packages/sdk/README.md).

Each template is a project you edit: its README says what to change first, and `orivon-sdk init <folder> --template <name> --yes` writes it with every default.
