# Templates

For a developer choosing a starting point: what each template of this SDK version writes, and what it needs.

`orivon-sdk init <folder> --template <name>` writes one of the first thirteen, each a working project with its README and licence, and all but `pear-desktop`, `node` and the two `java-` ones with a test of their own. `orivon-sdk init` in a folder that holds no project writes one of the last eight ([site-init.md](site-init.md#init-in-a-new-folder)).

## The twenty-six templates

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
| `site` | A Web3site with no build: one page, one stylesheet and one script that save a note in the site's private storage | no integration |
| `pear-desktop` | A Pear desktop app: an Electron main, a page and a Bare worker on Hyperswarm, built with the worker as WebAssembly (provisional) | no integration |
| `node` | An ordinary Node.js server that runs in the tab, with its page over its console, by the plugin `orivon-node-wasm` (provisional) | no integration |
| `java-console` | A Java program in a terminal page: your `src/Main.java`, built to `app.jar`, run in the tab by the plugin `orivon-jvm-wasm` | no integration |
| `java-server` | A Java web server (`jdk.httpserver`) whose page the site shows in a frame, run in the tab by the plugin `orivon-jvm-wasm` | no integration |
| `linux-wayland` | A C program on Wayland with a window, for the page and for Linux ([site-linux.md](site-linux.md)) | no integration |
| `linux-opengl` | The same on EGL and OpenGL ES 2 | no integration |
| `linux-gtk4` | A GTK 4 program | no integration |
| `linux-sdl3` | An SDL 3 program | no integration |
| `linux-qt6` | A Qt 6 program, built with CMake | no integration |
| `web3site-react` | A Web3site in React and TypeScript on Vite, with the hash router | no integration |
| `web3site-react-js` | The same in JavaScript, made from `web3site-react` by `npm run generate:templates` | no integration |
| `web3site-vue` | A Web3site in Vue and TypeScript on Vite, with the hash history | no integration |
| `web3site-vue-js` | The same in JavaScript, made from `web3site-vue` | no integration |
| `web3site-svelte` | A Web3site in Svelte and TypeScript on Vite | no integration |
| `web3site-svelte-js` | The same in JavaScript, made from `web3site-svelte` | no integration |
| `web3site-next` | A Web3site in Next.js and TypeScript, written as a static export | no integration |
| `web3site-next-js` | The same in JavaScript, made from `web3site-next` | no integration |

What the hostings mean: [hosting.md](hosting.md). The integration types, templated or not: [types-and-codes.md](types-and-codes.md).

## What each one needs

- **The `java-` templates** hold Java source and are built by your JDK (or Maven) into a jar, which the plugin `orivon-jvm-wasm` (not part of this repository) puts in the site. `npm run smoke` runs `init` for them alone.
- **Every template but the `linux-` ones, `component-rust`, `node`, `pear-desktop`, the two `java-` ones and the eight `web3site-` ones** is plain JavaScript or JSON, with no build.
- **`pear-desktop`** is plain JavaScript, built by `orivon-sdk build` into a site that holds its Bare worker as WebAssembly, by the plugin `orivon-bare-wasm` ([pear-desktop.md](pear-desktop.md)), after `npm install --ignore-scripts` of its dependencies, each pinned to one version for the reason its README gives.
- **`node`** is an ordinary Node.js project, built by `orivon-sdk build` with the plugin `orivon-node-wasm`, which puts Node.js as WebAssembly in the site and starts the project in the page. It is *provisional*: `npm run smoke` writes it and does not install or build it.
- **The `linux-` templates** need Linux on x86-64 to build; `init` alone runs anywhere. `npm run smoke` runs `init` for them alone.
- **The `web3site-` templates** are built by Vite (the two Next ones by Next.js) and need the dependencies `init` installs, each pinned to one version for the reason its README gives. `npm run check:templates` holds each JavaScript one to the generator's output.
- **`component-rust`** needs a Rust toolchain and jco, at the versions its README names.
- **`site`** declares no integration, so `test` and `listing` have nothing to do and `dev` says how to serve the folder and open it in Orivon. Its own test runs with vitest. Its page carries the visitor page, the seven files in `site/orivon-gate/`, which `doctor` holds to the package's own, with the two pictures `init` copies beside them.
- **`npm run smoke`** writes each `web3site-` template with `init` in a folder that holds only `orivon-sdk`, installs and builds it, packs it to its frozen CID, and builds it again with the Web3sites page's first example in its component. It does not build `component-rust`: `check` reports only the module the build would write, and `pack` and `listing` refuse until it is built.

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

What each command checks, writes and prints: [commands.md](../packages/sdk/commands.md). Its options: [the package's README](../packages/sdk/README.md).

## What `init` writes

`init <dir> --template <name>` writes a project from `templates/<name>/`, copies the page runtime in, runs `hash` and
prints `wrote <dir> from the <template> template · <n> files` (the ddoc counted), the files `hash` wrote (from the project's
root), the hash line and the next three commands, after a warning for each address of the manifest still on a placeholder host (`example.com`, `example.net` or `example.org`: `--suggest` answers a search template's second one). Each question of a template is a flag by its `key` in `template.json`;
one no flag answers is asked at a terminal (a refused answer again, three times at most) or answered by the next line of a pipe
or file, in the terminal's order, and an empty line, the end of the input and `--yes` give the default. Refused, with nothing
written: a folder holding more than `.git`, `.gitattributes`, `.gitkeep` or `.keep`, a package name the Store refuses, a
namespace `check` refuses, an answer that misses its pattern. No template, two `--template`, an unknown template or flag: exit 2.

`--name` answers a question every template asks, `--package` one every integration template asks. The others belong to the template that asks them: `--id` (`node`, `pear-desktop` and `site`), `--connect` (`node`), `--namespace` and `--codes` (`name-resolution`; `component-rust` asks `--namespace` only), `--scheme` (`protocol`), `--url` and `--suggest` (`search`), `--address` (`web3-score`). A flag the template does not ask is a usage error. The package's default is the template's prefix and the folder's name (`com.acme.my-names` for `my-names`) when that name is a valid label of a package name, so two projects never share one; any other folder name leaves the template's own (`com.acme.names`).

### Piped answers

When standard input is a pipe or a file, each question no flag answers takes the next line, one per question in the order the terminal asks them (`printf 'com.acme.names\nAcme names\n.acme\nNAMES_0_3\n' | orivon-sdk init names --template name-resolution`). An empty line takes the default, and so does each question left once the input has ended, or when nothing is on it (`< /dev/null`). A refused line is exit 1: nobody is there to ask again. `--yes` asks nothing and reads nothing, which is how a script takes every default.

## Next

| Read | When |
|---|---|
| [The manifest](manifest.md) | You change a field of the template's manifest |
| [Types and codes](types-and-codes.md) | Your integration is none of the eight |
| [`init` in a folder](site-init.md) | You add Orivon to a project, or start a Web3site where there is none |
| [The command line](cli.md) | You want every flag and exit code |

In Orivon's docs: [integrations](https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/docs/architecture/integrations.md), what each integration type is and supplies.

---

[All docs](../README.md#documentation) · Previous: [<- Getting started](getting-started.md) · Next: [The manifest ->](manifest.md)
