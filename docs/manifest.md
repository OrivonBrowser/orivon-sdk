# The manifest

For a developer editing `site/.well-known/orivon.json`: which fields of an integration's manifest you write, which `orivon-sdk` writes, and what the browser limits.

| Section | Read it to |
|---|---|
| [The file](#the-file) | See a manifest as `init` writes it |
| [The root](#the-root) | Know the fields of the manifest itself |
| [An integration entry](#an-integration-entry) | Know the fields every type has |
| [What `hash` writes](#what-hash-writes) | Leave `assets[]`, the ddoc and the module hashes to it |
| [Limits](#limits) | Stay under what the browser holds |
| [The `package` block](#the-package-block) | Describe your package to a person |

Orivon's [integrations page](https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/docs/architecture/integrations.md) is the normative description. This page covers what an integration author needs of it, for the Orivon this SDK version is synced to. `orivon-sdk check` reads the manifest as the browser's loader does and says what it refuses.

## The file

`orivon-sdk init` writes it at `site/.well-known/orivon.json`. This is the manifest of a name resolver:

```json
{
  "orivonApiVersion": 0,
  "id": "com.acme.names",
  "name": "Acme names",
  "version": "0.1.0",
  "entry": "index.html",
  "assets": ["icon.svg", "names.js", "resolver.js", "vendor/orivon-integration.js"],
  "capabilities": {},
  "integrations": [
    {
      "type": "name-resolution",
      "id": "names",
      "name": "Acme names",
      "namespaces": [".acme"],
      "codes": ["NAMES_0_3"],
      "entry": "index.html",
      "icon": "icon.svg"
    }
  ]
}
```

## The root

| Field | Who writes it | Rule |
|---|---|---|
| `orivonApiVersion` | you, once | Exactly `0` |
| `id` | you | In a manifest with `integrations` or `package`, the package's name: 2 to 8 lower-case labels of letters, digits and hyphens, joined by dots (`com.acme.names`), at most 120 characters. `check` refuses a name starting with `orivon.`. The Store's publish page also refuses one whose first label is a number. On one browser the first folder or site to add a name holds it, and a second one with the same `id` is refused ([testing.md](testing.md#try-it-in-orivon)). Any other manifest takes any text of 1 to 255 characters, as the browser reads it |
| `name`, `version` | you | `name` has a visible character. `version` is numbers between dots (`1.2`, `2.0.9.1`), with a semver pre-release and build where you want them, and names the CAR file `pack` writes. Once the package is added, its integration's Details read "Version <version> · added <date>" over "Declaration <short hash>" |
| `entry` | you | A file of the site, the site's own page. The template's is `index.html`, which loads the integration's scripts |
| `capabilities` | you | Required. `{}` for a site that is only an integration. `check` refuses a key the targeted Orivon does not read, at any level (`capabilities.net.https.connectt`), because the browser refuses the whole manifest for one |
| `integrations` | you | At most 16 entries, each told apart by `type` |
| `assets` | `hash` | Never edit it by hand ([below](#what-hash-writes)) |
| `standards` | you, rarely | Codes the site expects to ask for through `orivon.use`. At most 16 |
| `package` | you, optional | How the package is described to a person ([below](#the-package-block)) |

Other root members belong to sites that are pages for people: `consentGranularity`, `crossOriginIsolated`, `domain`, `otherDomains`, `support` and `widgets`. An integration does not need them. If you write `support`, it is `{ "issues": "https://..." }` with one https address, and `check` holds it to the browser's rule for one, as it holds a search `url`, a `suggest` and an `endpoint` (see [hosting.md](hosting.md)). A member the targeted Orivon does not know is ignored, and `check` warns.

## An integration entry

The fields every type has, from the contracts of the synced Orivon:

| Field | You edit it | Rule |
|---|---|---|
| `type` | once | One of the eighteen in [types-and-codes.md](types-and-codes.md). An Orivon that does not know it skips the entry |
| `id` | yes | Lower-case letters, digits and hyphens, starting with a letter, at most 40 characters, unique in the manifest. It names the entry in grants and in the person's order of preference |
| `name` | yes | What the person reads, at most 60 characters |
| `hosting` | rarely | `page`, `component` or `data`. Left out, the type's default ([hosting.md](hosting.md)) |
| `entry` | yes | The hidden page of a page integration, as a path in the site |
| `module`, `hash`, `export` | component only | The `.wasm` file, its SHA-256 (64 lower-case hex digits), and the interface it exports. `check` compares `hash` with the file, and `hash` writes it |
| `onTheFly` | yes | `true` lets the integration run for its own site alone, with no install, while the browser has none for what the site needs. For a code with no provider the missing-provider sheet lists it as "Use the site's own <name>", and its host starts when the person presses Continue, before the page's next call; a call whose deadline comes before the host has connected and the page has called `provide` ends as `timeout`, and the log says which ([debugging.md](debugging.md)). A name resolver that has it is never asked for a tab's address ([name-resolvers.md](name-resolvers.md)). For a code your site defines (`CODE@host`) it answers only once the person has added that `standard` entry: until then the page is answered `null` after Allow and shown no sheet ([own-codes.md](own-codes.md#a-node-that-runs-on-the-fly)) |
| `background` | rarely | `true` asks to keep running with no tab of the site open. It is its own grant, asked at install |
| `uses` | yes | The codes the integration calls: `{ "code", "optional"?, "why" }`. Each is a grant the person sees at install. `why` is one line the person reads under that grant in the install and update questions, as `<integration name> says: "<why>"`, and on the integration's Details page. A row asks the whole code and cannot narrow a group, so ask the narrowest profile: `ETH_NET_0_1_READONLY` for a chain read (`ETH_NET_0_1` also asks for sending transactions, at a higher risk) |
| `capabilities` | rarely | What it asks for as a site does, read as the site's `capabilities` and held to the same keys. An `account` or a `crypto` declares no `net`, `fetch` or `web`, and an `account` has `media.camera` and no microphone or screen. A `library` declares none, and no `uses` or `background` |
| `panel` | rarely | A page the browser draws inside a confirmation it takes part in |
| `icon` | yes | An image of at most 65,536 bytes, an SVG, PNG, WebP or ICO by its first bytes, as a path in the site |

- **Paths** are relative to the site folder: no leading `/`, no `..`, no `\`, no URL.
- **Members each type adds** (`namespaces`, `codes`, `schemes`, `kinds`, `feed`, `url`, `address`) are in the table of types. A search `url` carries `%s` once and never in its host, with `https` or a scheme the browser opens and does not keep for itself, and a data source's `endpoint` is a server alone for `ipfs` or `bzz` records. A catalogue's `feed` is `ipfs://` and a CID, and a score provider's `address` is an `ipfs://` address, an ENS name or an https address. `check` warns when a `feed` is the CID of none of the site's feed files, and for an address on `example.com`, `example.net` or `example.org`.
- **A field the type does not have** is named by `check`, because the browser skips an entry with one.

### What you change after `init`

- **In the root:** `id`, `name` and `version`.
- **In the entry:** `id`, `name`, the type's own members, `uses` and `onTheFly`.

## What `hash` writes

- **`assets[]`** lists every file of the site except the manifest, the entry and the ddoc. Each is a canonical path without its leading `/`, in byte order. A dot-file is never listed, and nothing under a dot folder but `.well-known/` is bundled. With nothing to list the member is left out, because the browser refuses an empty array. `check` warns about a file the list lacks.
- **`hash` of an entry** that names a `module` or a `crx` is that file's SHA-256. `hash` writes it where it is missing or stale and keeps the rest of your manifest as you wrote it.
- **`.well-known/orivon-ddoc.json`** is `{ "bundleHash", "leaves" }`: the bundle hash (`orivon-bundle-v1`) and one hash for each file, the manifest included. The ddoc is not a leaf of its own tree, and a manifest that lists it is refused.
- **The bundle hash** is the identity of the folder everywhere: the Unpacked card, the Store's `pkg-hash`, and the verdict of a Web3 Score provider ([getting-judged.md](getting-judged.md)). Any byte changed in a listed file changes it, so run `hash` after every edit.

## Limits

As the browser holds them for the synced Orivon:

| What | Limit |
|---|---|
| The manifest | 278,400 bytes |
| `assets` | 4,094 entries |
| A bundle | 4,096 entries |
| One file | 64 MiB |
| All files | No limit of their own: what the disk has room for |

The rules of the hash, and the names a bundle may not hold, are in Orivon's [bundle hash page](https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/docs/architecture/bundle-hash.md). `hash` reports each as the browser words it. An Orivon before 0.2.1 refuses a bundle whose files are over 512 MiB together, and `check` says so of one that large.

## The `package` block

The origin that offers a manifest is one package, and its `id` is the package's name. An optional `package` block describes it to a person on the package's card and Info page. Every member is optional and the block is not empty when present:

| Member | Holds | Bound |
|---|---|---|
| `summary` | One line | 1 to 120 characters |
| `description` | Plain text, line breaks allowed | 1 to 4,000 characters |
| `picture` | The image on the card: a path in the site, vetted as `icon` is | 512 KiB |
| `gui` | The package's own page: an HTML file in the site, shown at `orivon://integrations/GUI/<id>` and linked from a website as `orvint://GUI/<id>` | A path in the site |
| `homepage` | One absolute `https` address | As `support.issues` is |

- **The browser refuses the manifest** when `package` is not an object, is empty, or a member breaks its bound. It skips a member it does not know. `check` does not read the members yet.
- **The templates write none.** Add the block by hand and run `hash`, which lists the `picture` and `gui` files in `assets[]`.
- **A target older than the synced Orivon** does not read the block: `check --target` warns that the browser ignores it.

## Next

| Read | When |
|---|---|
| [Types and codes](types-and-codes.md) | You pick a type or a code |
| [Hosting](hosting.md) | You choose between a page, a component and data |
| [Testing](testing.md) | You run the vectors of your codes |

In Orivon's docs: [integrations](https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/docs/architecture/integrations.md), the entries and grants; [bundle hash](https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/docs/architecture/bundle-hash.md), how a folder is hashed.

---

[All docs](../INTEGRATIONS.md#documentation) · Previous: [<- Templates](templates.md) · Next: [Types and codes ->](types-and-codes.md)
