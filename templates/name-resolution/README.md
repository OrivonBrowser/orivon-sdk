# {{name}}

A name resolver for Orivon: it answers `{{codes}}` for the names under `{{namespace}}` from a table you edit, in a hidden
page the browser runs when a site asks for one of those names. The package is `{{package}}`. Plain JavaScript, no build step.

## What to edit

| File | What it holds |
|---|---|
| `site/names.js` | the table: the label before `{{namespace}}`, then the records it points to: `shop` to `sample-site/` by its CID, `docs` to a server by its address |
| `site/resolver.js` | the answer: the name check, the `progress` line, the refusal for what is not a name |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, and the entry's `id`, `name` and `namespaces`, and `onTheFly` only if you add it ([what it would do](#what-onthefly-would-do)) |
| `sample-site/` | a one-page site for `shop{{namespace}}` to open once you serve it ([below](#serve-the-sample-site)); it is not part of the bundle |
| `orivon.json` | the site folder and the Store listing's fields only you can write: `listing.git` first, then `description` and the rest |
| `test/resolver.test.ts` | the assertions about your table |

Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone: `orivon-sdk hash` writes them. `site/vendor/orivon-integration.js` is the
page runtime, copied in by `init` and never edited; `orivon-sdk doctor` says when it is older than the SDK's own. The manifest's optional `package` block describes the package to a person (a summary, a description, a picture, a page of its own and a homepage) and the template writes none: an Orivon older than the one this SDK is synced to ignores it, and `orivon-sdk check` says when the one you target does. `{{namespace}}` must not be a name the browser keeps for special use, and `check` refuses
those.

## What a name can answer

`resolve` answers `{ ownerDefault, records, provenance }`. The browser reads `ownerDefault` and at most 16 `records`, each a `type` and a
`value` of at most 2048 characters. It keeps a record only when its `type` is in the table and its `value` has that type's form, drops
any other record on its own, and never reads `provenance`. A reply that held something and kept nothing fails the row, with "your name
resolver, <name>, answered something Orivon cannot use". A name the resolver has nothing for answers `ownerDefault: null` and
`records: []`.

| Field and `type` | `value` | The browser keeps it as |
|---|---|---|
| `ownerDefault`: `ipfs`, `ipns`, `bzz`, `arw`, `web3` | the address with its scheme: `ipfs://<CID>`, `ipns://<key or DNS name>`, `bzz://<64 hex digits>`, `ar://<43 characters of base64url>`, `web3://0x<40 hex digits>` (`:<chain>` after it when the chain is not Ethereum) | the Site Owner Default |
| `records`: `contentHash` | the contenthash as the chain stores it (EIP-1577): `0x` and whole bytes in hexadecimal, as ENS's `contenthash(bytes32)` returns them; kept when the bytes name IPFS, IPNS, Swarm or Arweave content, any other value is dropped | the Site Owner Default, after `ownerDefault` |
| `records`: `ipfs` | `ipfs://<CID>`, or `ipns://<key>`, or `ipns://<domain>` to follow its DNSLink; never a path | the `content.ipfs` record |
| `records`: `bzz`, `arw` | `bzz://<64 hex digits>`, `ar://<43 characters of base64url>` | the `content.bzz`, `content.arw` record |
| `records`: `magnet`, `ethfs`, `web3` | `magnet:?xt=urn:btih:<40 hex or 32 base32 digits>` (or `urn:btmh:1220<64 hex digits>`), `eth://0x<40 hex digits>`, `web3://0x<40 hex digits>` (the bare address also parses) | the `content.magnet`, `content.ethfs` and `contentcontract` record |
| `records`: `https`, `http` | `https://host/path`, with no query, fragment or credentials, on the port of its scheme, not on this computer or a private network | the `content.https`, `content.http` record |
| `records`: `ddoc` | `sha256:<64 hex digits>` | the `content.ddoc` record |
| `records`: `ipv4`, `ipv6` | the address of a server on the public internet; only a `NAMES_0_3` resolver may answer these | an address, used only when the reply holds no content |

A `link` record is never taken from a resolver. When a reply holds content records and addresses, the content is used and the addresses
are left out. Several `contentHash` records load in the order the resolver gave them, each pointer once.

A `contentHash` is dropped when it is empty (`0x`), has an odd number of digits or a stray character, is an `ipfs://` text (answer an
`ipfs` record for that), holds the bytes of an `eth://` address, names a codec Orivon does not read, or is longer than 2048 characters.
A resolver for a registry on a chain returns the bytes it read and writes no decoder. The forms in the table were read from Orivon's
source at the synced commit, and no test here checks them against it (provisional). The same table is in `docs/name-resolvers.md` of the SDK.

## When the answer needs another code

A resolver that reads a chain, IPFS or another resolver calls that code through `uses` in its entry: `{ "code": "...", "why": "..." }`, each
a grant the person sees when installing. A row asks the whole code and cannot narrow one of its groups, so ask the narrowest code that
holds what you read: `ETH_NET_0_1_READONLY` for chain reads. `ETH_NET_0_1` also asks for sending transactions, and the person is asked
for that at a higher risk (Medium). The `why` is shown under that grant in the install and update questions, quoted as the integration's
words, and on its Details page, under "Uses from your browser".

## What `onTheFly` would do

The manifest ships without `onTheFly`. With `"onTheFly": true` the browser runs this resolver for its own site alone, with no install,
while it has none for what that site asks for: a page of the site that calls `orivon.use` for `{{codes}}` gets an answer. It does not serve
the browser's own lookups. Typing `shop{{namespace}}` in the address bar asks the name resolvers a person has installed, so an
`onTheFly` resolver never opens a `{{namespace}}` address in a tab. The names open once the resolver is installed: load the folder as
[below](#load-it-in-orivon) while you develop.

## Serve the sample site

`shop{{namespace}}` answers `ipfs://` and the CID of `sample-site/` as it ships: the same bytes make the same CID on every node. The
name resolves from the start, and its page opens once a node that others can reach serves those bytes. To serve them, or to point the
name at any other folder, file or site:

1. Add the folder to a node that stays online. With Kubo, `ipfs daemon` running, `ipfs add -r --cid-version 1 -Q sample-site` prints the
   CID (the one in `site/names.js` for the folder as it ships, another one after an edit) and keeps the content pinned. A pinning service
   does the same job.
2. Put `ipfs://` and that CID in the record of `shop` in `site/names.js`. Any CID works, a site someone else pinned included.
3. `orivon-sdk hash`, then Reload in Orivon.

## The commands

```
orivon-sdk check      # the manifest as the browser reads it
orivon-sdk test       # the official vectors of {{codes}}, run through the browser's own host
orivon-sdk dev        # keeps the bundle hash fresh and says where to load the folder
orivon-sdk hash       # after an edit to anything under site/
orivon-sdk pack       # .orivon/{{package}}-<version>.car, the CID and the pkg-hash
orivon-sdk listing    # .orivon/listing.draft.json, judged by the Store's own reader
```

`test/resolver.test.ts` adds the assertions about your own table, and runs with vitest and the SDK's test host. Set it up in this order:

1. `npm install --save-dev vitest`.
2. Link the SDK's package, which is not on npm yet: in a clone of the SDK run `npm install` and `npm link --workspace @orivon/integration`, then in your project run `npm link @orivon/integration`. Once it is on npm, `npm install --save-dev @orivon/integration` replaces this step.
3. `npx vitest run`.

The project's `package.json` holds `"type": "module"`: keep it, or Node warns on every script of `site/`. An editor or `tsc` reads the linked package's TypeScript sources, so a `tsconfig.json` of yours needs `"allowImportingTsExtensions": true` (with `"noEmit": true`); vitest needs no such setting.

`orivon-sdk test --live` also runs the standard's live vector, which asks `resolve("vitalik.eth")`. A resolver of `{{namespace}}` answers it
`invalid`, so `--live` fails on this template as it ships: run it only for a resolver that serves `.eth`. The answers of your own names
are asserted in `test/resolver.test.ts`.

## Load it in Orivon

If `orivon-sdk dev` prints a recipe, follow it: the Orivon it targets cannot load a folder. Otherwise:

1. In Settings > Developer, turn on "Unpacked integrations" (once).
2. Open the Unpacked view of Integrations.
3. Press `Add folder...` and choose `site/`.

The card shows the bundle hash, which must equal the one `orivon-sdk dev` prints. After an edit, run `orivon-sdk hash`
and press Reload there.

Names under `{{namespace}}` open over https only: `http://shop{{namespace}}/` is refused with "This name opens only over https".

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Tag the release `v<version>` (the draft's `reproduce` line checks that tag out). Then `orivon-sdk hash`, `orivon-sdk pack` and
`orivon-sdk listing`, and in the Store's publish page pick the `site/` folder and paste the draft's fields. `docs/testing.md` and `docs/getting-started.md` in your clone of the SDK cover the rest of this path.

Besides the draft, the Store's publish page asks three things of you, and `docs/publishing.md` in your clone of the SDK explains each:

- An Orivon ID name: a publisher is a name under `orivonid.eth`, and the Store calls you verified only when your address owns it.
- A one-time fee: you pay it once to become a publisher, and the publish page shows the amount before you approve it.
- Staying reachable: keeping the listing and its bundle served is your own job, and the Store hides a listing whose files it cannot fetch.

## Another project from this template

`orivon-sdk init <dir> --template name-resolution` asks `package`, `name`, `namespace` and `codes`. Each is also a flag (`--codes NAMES_0_3`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence, and `listing.license`, to
the one you choose.
