# The manifest

For a developer editing `/.well-known/orivon.json`, this page says which fields of an integration's manifest you write, which `orivon-sdk` writes, and what the browser limits.

The normative description is Orivon's [integrations page](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/docs/architecture/integrations.md); this page covers what an integration author needs of it, for the Orivon this SDK version is synced to. `orivon-sdk check` reads the manifest as the browser's loader does and says what it refuses.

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
      "icon": "icon.svg",
      "onTheFly": true
    }
  ]
}
```

## The root

| Field | Who writes it | Rule |
|---|---|---|
| `orivonApiVersion` | you, once | exactly `0` |
| `id` | you | a package name: 2 to 8 lower-case labels of letters, digits and hyphens, joined by dots (`com.acme.names`); `check` refuses a name starting with `orivon.`, and the Store's publish page also refuses one whose first label is a number |
| `name`, `version` | you | `name` has a visible character; `version` is semver, and names the CAR file `pack` writes |
| `entry` | you | a file of the site, the site's own page; the template's is `index.html`, which loads the integration's scripts |
| `capabilities` | you | required; `{}` for a site that is only an integration |
| `integrations` | you | at most 16 entries, each told apart by `type` |
| `assets` | `hash` | see below; never edit it by hand |
| `standards` | you, rarely | codes the site expects to ask for through `orivon.use`; at most 16 |

Other root members (`consentGranularity`, `crossOriginIsolated`, `domain`, `support`, `widgets`) belong to sites that are pages for people; an integration does not need them. A member the targeted Orivon does not know is ignored, and `check` warns.

## An integration entry

The fields every type has, from the contracts of the synced Orivon:

| Field | You edit it | Rule |
|---|---|---|
| `type` | once | one of the eighteen in [types-and-codes.md](types-and-codes.md); an Orivon that does not know it skips the entry |
| `id` | yes | lower-case letters, digits and hyphens, starting with a letter, at most 40 characters, unique in the manifest; it names the entry in grants and in the person's order of preference |
| `name` | yes | what the person reads, at most 60 characters |
| `hosting` | rarely | `page`, `component` or `data`; left out, the type's default ([hosting.md](hosting.md)) |
| `entry` | yes | the hidden page of a page integration, as a path in the site |
| `module`, `hash`, `export` | component only | the `.wasm` file, its SHA-256 (64 lower-case hex digits), and the interface it exports; `check` compares `hash` with the file |
| `onTheFly` | yes | `true` lets the integration run for its own site alone, with no install, while the browser has none for what the site needs |
| `background` | rarely | `true` asks to keep running with no tab of the site open; its own grant, asked at install |
| `uses` | yes | the codes the integration calls: `{ "code", "optional"?, "why" }`; each is a grant the person sees at install, and `why` is the one line shown beside it |
| `panel` | rarely | a page the browser draws inside a confirmation it takes part in |
| `icon` | yes | an image of at most 65,536 bytes, an SVG, PNG, WebP or ICO by its first bytes, as a path in the site |

Every path is relative to the site folder: no leading `/`, no `..`, no `\`, no URL. The members each type adds (`namespaces`, `codes`, `schemes`, `kinds`, `feed`, `url`, `address`) are in the table of types. The fields you change after `init` are `id`, `name`, `version` of the root, the entry's `id`, `name` and type members, `uses` and `onTheFly`. `check` names a field the type does not have, because the browser skips an entry with one.

## What `hash` writes

- **`assets[]`** lists every file of the site except the manifest, the entry and the ddoc, each as a canonical path without its leading `/`, in byte order. A dot-file is never listed, and nothing under a dot folder but `.well-known/` is bundled. With nothing to list the member is left out, because the browser refuses an empty array. `check` warns about a file the list lacks.
- **`.well-known/orivon-ddoc.json`** is `{ "bundleHash", "leaves" }`: the bundle hash (`orivon-bundle-v1`) and one hash for each file, the manifest included. The ddoc is not a leaf of its own tree, and a manifest that lists it is refused.
- **The bundle hash** is the identity of the folder everywhere: the Unpacked card, the Store's `pkg-hash`, and the verdict of a Web3 Score provider ([getting-judged.md](getting-judged.md)). Any byte changed in a listed file changes it, so run `hash` after every edit.

The limits, as the browser holds them for the synced Orivon: a manifest of at most 278,400 bytes, `assets` of at most 4,094 entries, 4,096 entries in a bundle, 64 MiB for one file and 512 MiB in all. The rules of the hash, and the names a bundle may not hold, are in Orivon's [bundle hash page](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/docs/architecture/bundle-hash.md); `hash` reports each as the browser words it.

## The `package` block

A `package` block (a summary, a description and a page for the package) belongs to Orivon's integration packages. The Orivon this SDK version is synced to has none: its manifest has no `package` member, `check` warns that the browser ignores it, and the templates of this SDK version write none. The `id` of the manifest is already the package's name. When a targeted Orivon reads the block, `check --target` stops warning, and this page will say what the block holds.
