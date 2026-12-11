<div align="center">

# Orivon SDK

### Teach every Orivon a new trick.

**Tools, types and templates for writing Orivon integrations.**<br>
An integration is a small piece of code or data that a site offers and a person installs once.
From then on, Orivon runs it for every page: to resolve a new kind of name, serve a `[name]://`
protocol, carry traffic through a tunnel, score sites or list them.

[![Status: pre-release](https://img.shields.io/badge/status-pre--release-a7e638)](PRE-RELEASE.md)
[![Licence: BSL 1.1 and MIT](https://img.shields.io/badge/licence-BSL%201.1%20%2B%20MIT-6d3ff2)](#licence)
[![Node 22.18+](https://img.shields.io/badge/node-22.18%2B-1fb4ff)](https://nodejs.org)

**[Quick start](#quick-start)** · [Documentation](#documentation) · [Before the release](PRE-RELEASE.md) · [Orivon](https://github.com/OrivonBrowser/orivon-mvp) · [Orivon docs](https://docs.orivonstack.com) · [Discord](https://discord.gg/DuRg87MvgD)

Synced from Orivon at 7b536ff42 (no release)

</div>

> [!IMPORTANT]
> Integrations are not in a public Orivon release yet. **[Before the release](PRE-RELEASE.md)** says which Orivon to use until then and how to set both up.

## What you get

<table>
<tr>
<td width="50%" valign="top">

### 🧰 One command line

`orivon-sdk` writes a project from a template, checks it, tests it, packs it and drafts its Store listing.
`orivon-sdk doctor` says what your computer lacks.

</td>
<td width="50%" valign="top">

### 🎯 The browser's own rules

`check`, `test` and `hash` run rules and code copied from Orivon, never rewritten. What they refuse, the browser refuses.

</td>
</tr>
<tr>
<td valign="top">

### 📦 Eleven templates

A working project for each common kind of integration, and three for a Web3site: plain pages, and React in TypeScript or
JavaScript. All MIT. You never start from zero.

</td>
<td valign="top">

### 🔤 Types for everything

`@orivon/contracts` types the capability API and every integration. `@orivon/standards` types every official
code and ships its test vectors.

</td>
</tr>
<tr>
<td valign="top">

### 🔁 Live in the real browser

Turn on Unpacked integrations in Orivon, add your folder, press Reload after each edit. Errors read as the
browser logs them.

</td>
<td valign="top">

### 🏪 Ready for the Store

`pack` builds the bundle and its CID. `listing` drafts the Store listing and checks it with the Store's own
reader.

</td>
</tr>
</table>

## Quick start

```bash
# Until the packages are on npm, work from a clone of this repository
npm ci && npm link --workspace @orivon/sdk

orivon-sdk doctor            # Node, git and the Orivon this computer would use
orivon-sdk init my-names --template name-resolution --package com.acme.names --namespace .acme
cd my-names                  # then edit site/resolver.js and site/names.js
orivon-sdk check             # read the manifest as the browser does
orivon-sdk test              # run the official test vectors of each declared code
orivon-sdk dev               # keep the bundle hash fresh and load site/ in Orivon
orivon-sdk hash              # declare the bundle and print its hash
orivon-sdk pack              # the bundle as a CAR file, with its CID
orivon-sdk listing           # the Store listing draft, checked by the Store's own reader
```

[Getting started](docs/getting-started.md) walks through each command and what it writes.

## From folder to Store

```mermaid
flowchart LR
    A["init<br/>from a template"] --> B["Edit site/"]
    B --> C["check · test<br/>in Node"]
    C --> D["dev<br/>load it in Orivon"]
    D -->|edit, Reload| B
    D --> E["hash · pack<br/>bundle and CID"]
    E --> F["listing<br/>Store draft"]
    F --> G["Publish page<br/>of the Store"]
    G --> H["People install it"]
```

## What you can build

| Template | What you get |
|---|---|
| `name-resolution` | A resolver for one top-level domain, answering `NAMES_0_3` |
| `protocol` | A `[scheme]://` served from a table of pages, answering `PROTOCOL_0_1` |
| `tunnel` | A tunnel for `tcp`, relaying through the sockets the browser grants |
| `network-node` | An Ethereum node answering the reads of `ETH_NET_0_1` |
| `web3-score` | A Web3 Score provider, as data: a file and two sample verdicts |
| `catalogue` | A feed of integrations to suggest, as data |
| `search` | A search engine for the address bar, as data |
| `component-rust` | A `NAMES_0_3` resolver in Rust, built to a WebAssembly component |
| `site` | A Web3site with no build: one page that saves a note in the site's private storage |
| `web3site-react` | A Web3site in React and TypeScript on Vite |
| `web3site-react-js` | The same in JavaScript |
| `web3site-next` | A Web3site in Next.js and TypeScript, written as a static export |
| `web3site-next-js` | The same in JavaScript |

`orivon-sdk init <folder> --template <name>` writes one. [Templates](docs/templates.md) says what each needs;
[types and codes](docs/types-and-codes.md) lists every integration type, templated or not.

## Documentation

These are the twenty-five developer pages, each true for the Orivon named at the top.

| | Page | Read it to |
|---|---|---|
| **Start** | [Getting started](docs/getting-started.md) | Go from an empty folder to a draft listing |
| | [Templates](docs/templates.md) | Pick a starting point |
| | [Getting started with a site](docs/site-getting-started.md) | Go from a framework project to a site open in Orivon |
| **Write** | [The manifest](docs/manifest.md) | Know which fields of `orivon.json` you write and which the SDK writes |
| | [A site's manifest](docs/site-manifest.md) | Know where a site's manifest lives, which capabilities a page asks for and how `@orivon/site` follows them |
| | [Types and codes](docs/types-and-codes.md) | See every integration type and official code |
| | [Name resolvers](docs/name-resolvers.md) | Know what the browser keeps of a resolver's answer |
| | [Own codes](docs/own-codes.md) | Define a code of your own, end to end |
| | [Hosting](docs/hosting.md) | Choose page, component or data, and what each cannot do |
| | [Pages and routes of a site](docs/site-routing.md), [in folders](docs/site-folder-pages.md) | Know which file Orivon answers for an address of an installed site |
| **Test** | [Testing](docs/testing.md) | Run the official test vectors in Node |
| | [Debugging](docs/debugging.md) | Read the browser's log lines and `orivon://report` |
| | [Checking a site](docs/site-checking.md), [what a page runs](docs/site-policy.md) | Read what `check` says of a site and fix it |
| | [Your dev server](docs/site-dev.md) | Edit with hot reload |
| **Ship** | [Publishing](docs/publishing.md) | List in the Store, update and stay reachable |
| | [Publishing a site](docs/site-publishing.md) | Go from a built folder to an address someone can open |
| | [Getting judged](docs/getting-judged.md) | Know how a Web3 Score provider rates you |
| | [Versioning](docs/versioning.md) | Match an SDK version to an Orivon |
| **Look up** | [The command line](docs/cli.md) | Find every command, flag and exit code |
| | [The commands of a site](docs/cli-site.md) | Build with your framework into the folder Orivon runs |
| | [The visitor page](docs/visitor-page.md) | Know what a visitor without Orivon sees, and set it |
| | [Frameworks for a site](docs/site-frameworks.md) | Find your framework's row, its setting, and what was built and opened with it |
| | [Builds that repeat](docs/site-repeatable-builds.md) | Keep the `Bundle` line the same from build to build |

### In Orivon's own documentation

| Page | Read it for |
|---|---|
| [Orivon's README](https://github.com/OrivonBrowser/orivon-mvp#readme) | What Orivon is, and how to run it |
| [Architecture][o-arch] | How Orivon's pieces fit, in five minutes |
| [Integrations][o-int] | The rules for integration types, entries and grants, which these pages follow |
| [Integration hosting][o-host] | How a page, a component and data are hosted and sealed |
| [Bundle hash][o-hash] | How a bundle is hashed, and the file names it may not hold |
| [Standard modules][o-std] | What an official code is, and where its boundary sits |
| [Web3 Score providers][o-score] | What a provider rates, and how a level caps a page |
| [The capability API][o-api] | Every `orivon.*` member, as TypeScript types |
| [orivon-ports](https://github.com/OrivonBrowser/orivon-ports) | Real apps ported to Orivon, as examples |

[o-arch]: https://github.com/OrivonBrowser/orivon-mvp/blob/7b536ff429ec4ca5f12e9e8cde26806b28682152/ARCHITECTURE.md
[o-int]: https://github.com/OrivonBrowser/orivon-mvp/blob/7b536ff429ec4ca5f12e9e8cde26806b28682152/docs/architecture/integrations.md
[o-host]: https://github.com/OrivonBrowser/orivon-mvp/blob/7b536ff429ec4ca5f12e9e8cde26806b28682152/docs/architecture/integration-hosting.md
[o-hash]: https://github.com/OrivonBrowser/orivon-mvp/blob/7b536ff429ec4ca5f12e9e8cde26806b28682152/docs/architecture/bundle-hash.md
[o-std]: https://github.com/OrivonBrowser/orivon-mvp/blob/7b536ff429ec4ca5f12e9e8cde26806b28682152/docs/architecture/standard-boundary-module.md
[o-score]: https://github.com/OrivonBrowser/orivon-mvp/blob/7b536ff429ec4ca5f12e9e8cde26806b28682152/docs/architecture/web3-score-provider.md
[o-api]: https://github.com/OrivonBrowser/orivon-mvp/blob/7b536ff429ec4ca5f12e9e8cde26806b28682152/src/contracts/capability-api.ts

For Claude Code, [`skills/orivon-integration/`](skills/orivon-integration/README.md) writes, tests and prepares an
integration, and [`skills/orivon-web3site/`](skills/orivon-web3site/README.md) does the same for a Web3site built with a
framework: copy the folder from this clone into your project's `.claude/skills/`.

## Where the rules come from: the sync

The SDK never writes Orivon's rules a second time: it **copies** them from one exact Orivon commit, so `check`, `test`
and `hash` answer as the browser does. That copy is the *sync*.

| Copied from | Into | Used by |
|---|---|---|
| The capability API and integration types | `@orivon/contracts` | your editor |
| The official codes, their test vectors and their validator | `@orivon/standards` | `test` |
| The manifest and install rules, read into a compatibility table | `@orivon/standards` | `check` |
| The browser's bundle hash | `@orivon/sdk` | `hash`, `pack` |
| The Store site's listing reader | `@orivon/sdk` | `listing` |

- **You never run it.** Maintainers sync when Orivon changes ([CONTRIBUTING.md](CONTRIBUTING.md#the-sync)).
- **A copied file is never edited by hand.** `npm run check:synced` fails on a change to one.
- **[`SOURCE.json`](SOURCE.json) is the receipt:** the Orivon commit and the hash of every copied file.
- **The line at the top of this page** names that commit, and `orivon-sdk doctor` shows it. [Versioning](docs/versioning.md)
  says what a newer or older Orivon changes.

## Packages

| Package | What it is | Licence |
|---|---|---|
| [`@orivon/contracts`](packages/contracts/README.md) | The capability API and the integration types | MIT |
| [`@orivon/standards`](packages/standards/README.md) | The official codes, their test vectors, the validator and the compatibility table | MIT |
| [`@orivon/integration`](packages/integration/README.md) | The page runtime (one JavaScript file) and a Node test host | MIT |
| [`@orivon/site`](packages/site/README.md) | What a Web3site's page imports, and a fake `window.orivon` | MIT |
| [`@orivon/sdk`](packages/sdk/README.md) | The `orivon-sdk` command line, with the templates | BSL 1.1 |
| [`orivon-sdk`](packages/orivon-sdk/README.md) | What a developer installs: the command, `isOrivon()`, types, bundler paths | MIT |

## Licence

**What you take into your own project is MIT:** the packages marked MIT above and the
templates ([`LICENSE-MIT`](LICENSE-MIT)). A published integration carries no condition from this repository. Some of their
files are copied from Orivon: each package's `NOTICE` says which, and under what grant.

**The rest is [BSL 1.1](LICENSE):** the command line, the tooling and the docs. Every use is allowed except a commercial
product or service that competes, and each version becomes AGPL-3.0-only on the first anniversary of its first public
release.

## Contributing

[`CONTRIBUTING.md`](CONTRIBUTING.md) covers setup, the checks, the sync and releases. Report a vulnerability privately, as
[`SECURITY.md`](SECURITY.md) describes, never in a public issue.
