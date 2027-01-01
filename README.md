<div align="center">

# Orivon SDK

### Take your site to Orivon.

**Tools, types and templates for building Web3sites.**<br>
A Web3site is a site that carries a manifest and that Orivon runs from its folder; its pages can ask the person for
the capabilities the manifest declares. Bring the project your framework already builds: the SDK fits its pages to what
Orivon runs, tells a browser that is not Orivon what the site needs, and packs the folder with its CID.

[![Status: pre-release](https://img.shields.io/badge/status-pre--release-a7e638)](PRE-RELEASE.md)
[![Licence: BSL 1.1 and MIT](https://img.shields.io/badge/licence-BSL%201.1%20%2B%20MIT-6d3ff2)](#licence)
[![Node 22.18+](https://img.shields.io/badge/node-22.18%2B-1fb4ff)](https://nodejs.org)

**[Quick start](#quick-start)** · [Documentation](#documentation) · [Integrations](INTEGRATIONS.md) · [Before the release](PRE-RELEASE.md) · [Orivon](https://github.com/OrivonBrowser/orivon-mvp) · [Orivon docs](https://docs.orivonstack.com) · [Discord](https://discord.gg/DuRg87MvgD)

Synced from Orivon at 565b3edd3 (no release)

</div>

> [!IMPORTANT]
> The Orivon this SDK is synced to is not in a public release yet. **[Before the release](PRE-RELEASE.md)** says which Orivon to use until then and how to set both up.

## What you get

<table>
<tr>
<td width="50%" valign="top">

### 🧭 Your framework, as it is

`orivon-sdk init` recognises Vite, Next.js, Nuxt, SvelteKit, Astro, Angular, plain HTML and more. It writes the project
file and the manifest source, and prints the settings your framework needs; it edits no file of the framework.

</td>
<td width="50%" valign="top">

### 🧩 Pages Orivon runs

`build` runs your build and fits each page to the policy Orivon serves a site under: inline scripts and `on...=`
handlers move into files. `check` names, with page and line, what still will not run.

</td>
</tr>
<tr>
<td valign="top">

### 🔁 Live in the real browser

`start` runs your own dev server behind a proxy, hot reload included, so a page runs in Orivon as an installed site's
does. `preview` answers the built folder path by path, with the browser's own code.

</td>
<td valign="top">

### 🚪 A page for every other browser

In a browser that is not Orivon, each built page shows the visitor page: what the site needs, a button that opens it in
Orivon, and a way to go on. As a whole page, as a card, or off.

</td>
</tr>
<tr>
<td valign="top">

### 🎯 The browser's own rules

`check`, `preview` and `hash` run rules and code copied from Orivon, never rewritten
([how the sync works](docs/versioning.md#how-the-sync-works)). What they refuse, the browser refuses.

</td>
<td valign="top">

### 🔤 Types for everything

`orivon-site` gives a page its state in Orivon, its grants as a store and errors in plain words, with a fake
`window.orivon` for tests. `orivon-contracts` types the capability API.

</td>
</tr>
<tr>
<td valign="top">

### 📦 Twenty-six templates

A Web3site as plain files or in React, Vue, Svelte or Next.js, a Pear desktop app, Node.js or Java, five Linux programs, and each common kind of
[integration](INTEGRATIONS.md). All MIT.

</td>
<td valign="top">

### 📌 Ready to publish

`pack` writes the folder as a CAR file and prints its CID, the one Kubo computes. The same folder always gives the same
CID.

</td>
</tr>
</table>

## Quick start

```bash
# In the folder you work in, install the command line from npm
npm install orivon-sdk

cd my-app                        # a project your framework builds
npx orivon-sdk doctor            # Node, git and the Orivon this computer would use
npx orivon-sdk init              # detect the framework, write orivon.json
npx orivon-sdk start             # your dev server behind a proxy: open the address it prints in Orivon
npx orivon-sdk build             # your build, its pages fitted, the visitor page placed, the bundle hashed
npx orivon-sdk preview           # the built folder, answered as Orivon answers an installed site
npx orivon-sdk check             # what Orivon would refuse or ignore in it
npx orivon-sdk release ipns      # publish: one file to upload, under your IPNS name
```

[Getting started with a site](docs/site-getting-started.md) walks through each command and what it prints. No framework?
`npx orivon-sdk init my-site --template site` writes a site of plain files, and `hash` takes the place of `build`.

## From project to address

```mermaid
flowchart LR
    A["init<br/>in your project"] --> B["start<br/>live in Orivon"]
    B --> C["build<br/>pages fitted, visitor page placed"]
    C --> D["preview · check<br/>as Orivon answers it"]
    D -->|edit| B
    D --> E["release ipns<br/>one package, your IPNS name"]
    E --> F["Upload it<br/>launch.orivon.eth.limo"]
    F --> H["People open it<br/>in Orivon"]
```

Back up the key `release ipns` makes: only it can update the address. See [publishing with one command](docs/site-release.md), and
[publishing a site](docs/site-publishing.md) for a node of your own.

## What you can start from

| Start from | What you get |
|---|---|
| Your framework's project | `orivon-sdk init` in its folder: the project file and, where your framework needs one, the setting for a static site |
| A folder of plain pages | `init` where `index.html` is in `site/`, `public/`, `www/` or `docs/` ([what it writes](docs/site-init.md)) |
| A Bare server with its own pages | `orivon-sdk init` in its folder, with the plugin `orivon-bare-wasm` installed ([a server with its own pages](docs/site-server.md)) |
| `site` | `init my-site --template site`: one page that saves a note privately, no build |
| `pear-desktop` | A Pear desktop app (*provisional*): Electron main, page and Hyperswarm Bare worker, as WebAssembly |
| `node` | Node.js (*provisional*) |
| `java-console` | A Java console program |
| `java-server` | Java web server |
| `linux-wayland` | [Linux](docs/site-linux.md): Wayland |
| `linux-opengl` | OpenGL ES |
| `linux-gtk4` | GTK 4 |
| `linux-sdl3` | SDL 3 |
| `linux-qt6` | Qt 6 |

Or a new Web3site from a framework template:

| Framework | TypeScript | JavaScript |
|---|---|---|
| React | `web3site-react` | `web3site-react-js` |
| Vue | `web3site-vue` | `web3site-vue-js` |
| Svelte | `web3site-svelte` | `web3site-svelte-js` |
| Next.js | `web3site-next` | `web3site-next-js` |

A plugin adds to what `build` makes. A Pear desktop app takes one (*provisional*): `npm i orivon-bare-wasm`. See [plugins](docs/plugins.md).
[Frameworks for a site](docs/site-frameworks.md) has a row for each framework `init` knows, and
[Templates](docs/templates.md) says what each needs. The others write
[integrations](INTEGRATIONS.md#what-you-can-build).

## Documentation

Each of the forty developer pages is true for the Orivon named at the top. Those for integrations are on
[their own page](INTEGRATIONS.md#documentation); the rest are below.

| | Page | Read it to |
|---|---|---|
| **Start** | [Getting started with a site](docs/site-getting-started.md) | From a framework project to a site in Orivon |
| | [Templates](docs/templates.md), [`init` in a folder](docs/site-init.md) | Pick a starting point, or add Orivon to a project |
| | [Frameworks for a site](docs/site-frameworks.md) | Find your framework's row, its setting, and what was built and opened with it |
| **Write** | [A site's manifest](docs/site-manifest.md) | Know where a site's manifest lives, what a page asks for and how `orivon-site` follows it |
| | [An Electron app](docs/site-electron.md), [its `start`](docs/site-electron-start.md), [a desktop app too](docs/site-desktop.md), [a Pear desktop app](docs/pear-desktop.md) | Run an Electron or a Pear desktop app in Orivon, or one project in both |
| | [Plugins](docs/plugins.md) | Use a plugin in a project, or write one |
| | [Linux programs](docs/site-linux.md), [libraries](docs/site-linux-libraries.md), [limits](docs/site-linux-differences.md) | Run a program with a window |
| | [A server with its own pages](docs/site-server.md) | Open a server that serves its web pages as a site |
| | [Pages and routes of a site](docs/site-routing.md), [in folders](docs/site-folder-pages.md) | Know which file Orivon answers for an address of an installed site |
| **Test** | [Your dev server](docs/site-dev.md), [started through its framework](docs/site-start.md) | Edit with hot reload |
| | [Checking a site](docs/site-checking.md), [what a page runs](docs/site-policy.md) | Read what `check` says of a site and fix it |
| **Ship** | [Publishing](docs/site-release.md), [by hand](docs/site-publishing.md) | Go from a built folder to an address someone can open |
| | [The visitor page](docs/visitor-page.md), [the site it names](docs/visitor-page-site.md), [what it promises](docs/visitor-page-promise.md) | Know what a visitor without Orivon sees, and set it |
| | [Builds that repeat](docs/site-repeatable-builds.md) | Keep the `Bundle` line the same from build to build |
| | [Versioning](docs/versioning.md) | Match an SDK version to an Orivon, and update the SDK |
| **Look up** | [The command line](docs/cli.md), [publishing](docs/cli-release.md) | Find every command, flag and exit code |
| | [The commands of a site](docs/cli-site.md) | Build with your framework into the folder Orivon runs |

### In Orivon's own documentation

| Page | Read it for |
|---|---|
| [Orivon's README](https://github.com/OrivonBrowser/orivon-mvp#readme) | What Orivon is |
| [Architecture][o-arch] | How its pieces fit |
| [Serving a site][o-path] | The code `preview` runs |
| [A site's page policy][o-csp] | Its policy header |
| [Bundle hash][o-hash] | Bundle hashing and names |
| [The capability API][o-api] | Each `orivon.*` member, in TypeScript |
| [orivon-ports](https://github.com/OrivonBrowser/orivon-ports) | Ported apps |

[o-arch]: https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/ARCHITECTURE.md
[o-path]: https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/src/loader/serve/path.ts
[o-csp]: https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/src/loader/serve/csp.ts
[o-hash]: https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/docs/architecture/bundle-hash.md
[o-api]: https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/src/contracts/capability-api.ts

For Claude Code, [`skills/orivon-web3site/`](skills/orivon-web3site/README.md) takes a project built with a framework, or
plain HTML, to Orivon as a Web3site: copy the folder into your project's `.claude/skills/`.

## Packages

| Package | What it is | Licence |
|---|---|---|
| [`orivon-sdk`](packages/orivon-sdk/README.md) | What a developer installs: the command, `isOrivon()`, types, bundler paths | MIT |
| [`orivon-cli`](packages/sdk/README.md) | The `orivon-sdk` command line, with the templates and the skills | BSL 1.1 |
| [`orivon-site`](packages/site/README.md) | What a Web3site's page imports, a fake `window.orivon` for tests, and the visitor page | MIT |
| [`orivon-contracts`](packages/contracts/README.md) | The capability API and the integration types | MIT |
| [`orivon-standards`](packages/standards/README.md) | The official codes, their test vectors, the validator and the compatibility table | MIT |
| [`orivon-integration`](packages/integration/README.md) | For [integrations](INTEGRATIONS.md): the page runtime (one JavaScript file) and a Node test host | MIT |

## Licence

**What you take into your own project is MIT:** the packages marked MIT above and the
templates ([`LICENSE-MIT`](LICENSE-MIT)). A published site or integration carries no condition from this repository.
Some of their files are copied from Orivon: each package's `NOTICE` says which, and under what grant.

**The rest is [BSL 1.1](LICENSE):** the command line, the tooling and the docs. Every use is allowed except a commercial
product or service that competes, and each version becomes AGPL-3.0-only on the first anniversary of its first public
release.

## Contributing

[`CONTRIBUTING.md`](CONTRIBUTING.md) covers setup, the checks, the sync and releases. Report a vulnerability privately, as
[`SECURITY.md`](SECURITY.md) describes, never in a public issue.
