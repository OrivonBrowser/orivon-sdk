<div align="center">

# Orivon integrations

### Teach every Orivon a new trick.

**An experimental feature of the Orivon SDK: tools, types and templates for writing integrations.**<br>
An integration is a small piece of code or data that a site offers and a person installs once.
From then on, Orivon runs it for every page: to resolve a new kind of name, serve a `[name]://`
protocol, carry traffic through a tunnel, score sites or list them.

[![Status: experimental](https://img.shields.io/badge/status-experimental-ff9f1c)](PRE-RELEASE.md)
[![Licence: BSL 1.1 and MIT](https://img.shields.io/badge/licence-BSL%201.1%20%2B%20MIT-6d3ff2)](README.md#licence)
[![Node 22.18+](https://img.shields.io/badge/node-22.18%2B-1fb4ff)](https://nodejs.org)

**[Quick start](#quick-start)** · [Documentation](#documentation) · [The SDK](README.md) · [Before the release](PRE-RELEASE.md) · [Orivon](https://github.com/OrivonBrowser/orivon-mvp) · [Orivon docs](https://docs.orivonstack.com) · [Discord](https://discord.gg/DuRg87MvgD)

For the Orivon named at the top of the [README](README.md)

</div>

> [!WARNING]
> **Integrations are experimental in this SDK.** They are not in a public Orivon release yet, and the Store does not take
> listings yet. The SDK's main path is the [Web3site](README.md). **[Before the release](PRE-RELEASE.md)** says which
> Orivon runs integrations until then and how to set both up.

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

`check`, `test` and `hash` run rules and code copied from Orivon ([the sync](docs/versioning.md#how-the-sync-works)),
never rewritten. What they refuse, the browser refuses.

</td>
</tr>
<tr>
<td valign="top">

### 📦 Eight templates

A working project for each common kind of integration, each with its test, README and MIT licence. You never start
from zero.

</td>
<td valign="top">

### 🔤 Types for everything

`orivon-contracts` types the capability API and every integration. `orivon-standards` types every official
code and ships its test vectors. `orivon-integration` is the page runtime and a Node test host.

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
# In the folder you work in, install the command line from npm
npm install orivon-sdk

npx orivon-sdk doctor            # Node, git and the Orivon this computer would use
npx orivon-sdk init my-names --template name-resolution --package com.acme.names --namespace .acme
cd my-names                  # then edit site/resolver.js and site/names.js
npx orivon-sdk check             # read the manifest as the browser does
npx orivon-sdk test              # run the official test vectors of each declared code
npx orivon-sdk start             # keep the bundle hash fresh and load site/ in Orivon
npx orivon-sdk hash              # declare the bundle and print its hash
npx orivon-sdk pack              # the bundle as a CAR file, with its CID
npx orivon-sdk listing           # the Store listing draft, checked by the Store's own reader
```

[Getting started](docs/getting-started.md) walks through each command and what it writes.

## From folder to Store

```mermaid
flowchart LR
    A["init<br/>from a template"] --> B["Edit site/"]
    B --> C["check · test<br/>in Node"]
    C --> D["start<br/>load it in Orivon"]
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

`npx orivon-sdk init <folder> --template <name>` writes one. [Templates](docs/templates.md) says what each needs;
[types and codes](docs/types-and-codes.md) lists every integration type, templated or not.

## Documentation

These are the pages for integrations, each true for the Orivon named at the top of the [README](README.md). The rest
of the developer pages are in [its list](README.md#documentation).

| | Page | Read it to |
|---|---|---|
| **Start** | [Getting started](docs/getting-started.md) | Go from an empty folder to a draft listing |
| | [Templates](docs/templates.md) | Pick a starting point |
| **Write** | [The manifest](docs/manifest.md) | Know which fields of `orivon.json` you write and which the SDK writes |
| | [Types and codes](docs/types-and-codes.md) | See every integration type and official code |
| | [Name resolvers](docs/name-resolvers.md) | Know what the browser keeps of a resolver's answer |
| | [Own codes](docs/own-codes.md) | Define a code of your own, end to end |
| | [Hosting](docs/hosting.md) | Choose page, component or data, and what each cannot do |
| **Test** | [Testing](docs/testing.md) | Run the official test vectors in Node |
| | [Debugging](docs/debugging.md) | Read the browser's log lines and `orivon://report` |
| **Ship** | [Publishing](docs/publishing.md) | List in the Store, update and stay reachable |
| | [Getting judged](docs/getting-judged.md) | Know how a Web3 Score provider rates you |
| **Look up** | [The command line](docs/cli.md) | Find every command, flag and exit code, `test` and `listing` among them |
| | [Versioning](docs/versioning.md) | Match an SDK version to an Orivon |

### In Orivon's own documentation

| Page | Read it for |
|---|---|
| [Integrations][o-int] | The rules for integration types, entries and grants, which these pages follow |
| [Integration hosting][o-host] | How a page, a component and data are hosted and sealed |
| [Standard modules][o-std] | What an official code is, and where its boundary sits |
| [Web3 Score providers][o-score] | What a provider rates, and how a level caps a page |
| [Catalogue feed][o-feed] | The format of a feed of integrations to suggest |
| [The capability API][o-api] | Every `orivon.*` member, as TypeScript types |

[o-int]: https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/integrations.md
[o-host]: https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/integration-hosting.md
[o-std]: https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/standard-boundary-module.md
[o-score]: https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/web3-score-provider.md
[o-feed]: https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/catalogue-feed.md
[o-api]: https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/src/contracts/capability-api.ts

For Claude Code, [`skills/orivon-integration/`](skills/orivon-integration/README.md) writes, tests and prepares an
integration: copy the folder from this clone, or from `node_modules/orivon-cli/skills/`, into your project's
`.claude/skills/`.

## Packages

What an integration takes into its own project is MIT; the command line is BSL 1.1. The README lists
[all six packages](README.md#packages) and says what [each licence](README.md#licence) allows.

| Package | What it is for an integration |
|---|---|
| [`orivon-integration`](packages/integration/README.md) | The page runtime (one JavaScript file) and a Node test host |
| [`orivon-standards`](packages/standards/README.md) | The official codes, their test vectors, the validator and the compatibility table |
| [`orivon-contracts`](packages/contracts/README.md) | The capability API and the integration types |
| [`orivon-cli`](packages/sdk/README.md) | `init`, `check`, `test`, `dev`, `hash`, `pack` and `listing` |
