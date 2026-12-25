# Own codes

For a developer whose site defines a code of its own (`CODE@host`): the three pieces to write, which type provides the code, the places the host is written, and what a person is asked when the site brings it.

| Section | Read it to |
|---|---|
| [The three pieces](#the-three-pieces) | Know what to add to the manifest and the folder |
| [An example module](#an-example-module) | Copy a module the SDK accepts |
| [Which type provides it](#which-type-provides-it) | Put the code in the right entry |
| [Where the host is written](#where-the-host-is-written) | Change the host once and hash |
| [What a person is asked](#what-a-person-is-asked) | Read the sheets your site brings up |

A code you define is written `CODE@host`, such as `ACME_PRICE_0_1@acme.eth`. The browser refuses a bare code that is not an official one ([types-and-codes.md](types-and-codes.md)), and a code `@host` unless the site is `host`: the site's own `https` host with no port and no subdomain, or its name, such as `acme.eth`.

## The three pieces

1. **A `standard` entry** in `integrations[]`: `{ "type": "standard", "id": "price-standard", "name": "Acme price", "code": "ACME_PRICE_0_1@acme.eth", "module": "standards/acme-price-0-1.json", "hash": "sha256:..." }`. `hash` writes the module's `hash` for you.
2. **The module file**, in the format `orivon-standard/1`: the functions, their argument and result shapes, who may call them, and the vectors the browser runs against whatever answers. [An example](#an-example-module) is below.
3. **A provider**: an integration of the type that fits the module's `kind`, which lists the code in `codes` and provides it.

A page of the site that calls `orivon.use('ACME_PRICE_0_1@acme.eth')` may also list the code in the root `standards`, so the browser can show it before the first call. An integration of yours that calls the code lists it in `uses`.

`test` loads your own `standard` modules by itself, and `check` refuses a module whose `code` is not its entry's, or that is not a valid standard. `orivon-standards` validates a module (`validateModule`) and runs its vectors.

## An example module

This module defines one function, `price(name)`, in one read-only group. It passes `validateModule`:

```json
{
  "format": "orivon-standard/1",
  "code": "ACME_PRICE_0_1@acme.eth",
  "kind": "network-node",
  "title": "Acme name prices",
  "waitWords": "an Acme price source",
  "description": "The price of a name at Acme.",
  "groups": {
    "read": {
      "words": "See the price of a name at Acme",
      "risk": 2,
      "section": "read",
      "learns": "which name you asked the price of",
      "privacy": "the current price, which every visitor sees"
    }
  },
  "functions": {
    "price": {
      "group": "read",
      "args": [{ "name": "name", "type": { "kind": "string", "maxLength": 253 } }],
      "result": { "kind": "object", "fields": { "usd": { "kind": "string", "maxLength": 32 }, "at": { "kind": "integer", "min": 0, "max": 9007199254740991 } } },
      "deadlineMs": 10000,
      "effect": "none"
    }
  },
  "behaviour": {
    "text": "price answers the price of one name in US dollars as a decimal string, and the time it was read in milliseconds since 1970.",
    "vectors": [
      { "fn": "price", "args": [""], "expect": { "kind": "error", "code": "invalid" } },
      { "fn": "price", "args": ["shop.acme"], "expect": { "kind": "shape" } }
    ]
  }
}
```

- **`words` and `learns`** are what the grant question prints for the group: the words of the row, and what the integration that answers learns. `privacy` says what the site learns about the person.
- **`risk` and `section`** set the risk the person sees. A section has a floor the risk is raised to and never lowered below.
- **The vectors** are what the browser calls at install and `test` calls here. `"expect": { "kind": "error", "code": "invalid" }` is passed by a provider that refuses the empty name with `invalid`. `{ "kind": "shape" }` is passed by any result of the right shape.
- **`profiles`** (not in the example) name narrower sets of groups, as `ETH_NET_0_1_READONLY` does for `ETH_NET_0_1`.

## Which type provides it

The module's `kind` decides which type provides the code. Only four types list their codes in `codes`, so a code of your own takes one of three kinds:

| `kind` | The provider is an entry of type |
|---|---|
| `network-node` | `network-node` |
| `name-resolution` | `name-resolution` |
| `crypto` | `crypto` or `address-list` |

The example's `kind` is `network-node`, so the provider is a `network-node` entry whose `codes` lists `ACME_PRICE_0_1@acme.eth`. `check` refuses a code listed in an entry of another kind ([types-and-codes.md](types-and-codes.md#which-types-provide-which-codes)).

### A node that runs on the fly

A node marked `onTheFly` answers a code the browser describes, and the browser describes your code only once the person adds its `standard` entry: a standard is added to the browser, never run for one site. Until then a page that calls `orivon.use` for your code is asked a question saying the site defines it and nothing answers it yet ([the words](#what-a-person-is-asked)), is answered `null` after Allow, and is offered no on-the-fly sheet. The node is not chosen or started. Once the `standard` entry is added (with the rest of what the site brings, or on its own row), the page's next call asks the question again and the site's `onTheFly` node answers it as it answers any code the browser describes.

## Where the host is written

The SDK has no setting that fills the host in: the bundle is the bytes the browser reads. A change of host changes each of these places, then `orivon-sdk hash`:

- the manifest: the `standard` entry's `code`, the `codes` of the entry that provides it, and the `code` of each `uses` that asks for it;
- the module file: its `code`;
- each page file that names it (`defineIntegration`, `use`), and your tests.

`hash` writes the module's `hash` in the manifest and says what it wrote. While your folder is loaded as an unpacked integration, the site is not your published host: write the host the Unpacked card shows, and your own when you publish. `check` warns of a code defined elsewhere.

## What a person is asked

Three sheets can appear, and they use the browser's words, which may change between builds:

- **The install question**, from the site info popover's "Add to browser" or from Integrations > "Add from a site...". It lists everything the site brings, `standard` entries too: "Add 3 integrations from <the site> to your browser?". The person presses "Add to browser". The install runs the module's vectors against the provider first, and a provider that fails one is refused with the count.
- **The grant question**, when a page calls `orivon.use` for a code. It is built from the module's `words`, `risk` and `learns`. For a code your site defines that the browser holds no definition of, the row reads "Use <code>, a standard <site> defines", then "Your browser does not hold <site>'s definition of it, so nothing answers it yet." and "Add the integrations <site> brings to define and answer it: one that runs only for <site> cannot."; Allow answers `null`.
- **The missing-provider sheet**, for an official code with no provider. It lists the site's own integration first and selected, if the site declares one with `onTheFly`, as "Use the site's own <name>" with "runs only inside <the site>"; it runs for that site alone, only while a page of the site is open. Continue starts its host at once, before the page's next call. A call whose deadline comes before the host has connected and the page has called `provide` ends as `timeout`, and the log says which of the two it was ([debugging.md](debugging.md)).

Adding the pieces one by one leaves the resolver or node that uses the code at "Needs setup" until a provider of the code is added too: add the `standard` entry and its provider together, or use the install question's "Add N integrations". The site info popover of a site that brings integrations says "Brings N integration(s) of its own", and a row of one that runs on the fly reads "runs only on this site". An integration's Details page shows `Version <hash>`: that is the declaration's hash, not the manifest's `version` or the bundle hash.

## Next

| Read | When |
|---|---|
| [Types and codes](types-and-codes.md) | You look for an official code first |
| [Testing](testing.md) | You run the vectors of your module |
| [Publishing](publishing.md) | You offer the integrations from your site |

In Orivon's docs: [Standard modules](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/standard-boundary-module.md), the grammar and the module format.

---

[All docs](../INTEGRATIONS.md#documentation) · Previous: [<- Name resolvers](name-resolvers.md) · Next: [Hosting ->](hosting.md)
