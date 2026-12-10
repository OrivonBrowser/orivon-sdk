# {{name}}

An Ethereum node for Orivon: a hidden page that answers the read group of `ETH_NET_0_1` (balances, blocks, transactions, logs and
contract reads) for the browser and for the sites that ask. The package is `{{package}}`. Plain JavaScript, no build step.

**As it comes, it answers from a fixed table and reads no chain.** `site/chain.js` holds one made-up head block and one funded account,
and a question the table cannot answer (a contract call, a fee history, a proof, a block other than the head) is answered `unavailable`,
which makes the browser ask the next node the person has. The template exists to show the whole shape of a node that passes the standard's
tests; it is not a node anyone should rely on until the table is replaced. Say so in your listing until it is.

## What to edit

| File | What it holds |
|---|---|
| `site/chain.js` | the fixed table: chain id, the head block, the accounts and the fees |
| `site/node.js` | the 16 functions of the read group, and the checks the standard asks of any node |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, and the entry's `id`, `name`, `codes` and, if you want it, `onTheFly` |
| `orivon.json` | the site folder and the Store listing's fields only you can write: `listing.git` first, then `description` and the rest |
| `test/node.test.ts` | the official vectors, and assertions about your answers and their shape |

Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone: `orivon-sdk hash` writes them. `site/vendor/orivon-integration.js` is the
page runtime, copied in by `init` and never edited. The manifest's optional `package` block describes the package to a person (a summary, a description, a picture, a page of its own and a homepage) and the template writes none: an Orivon older than the one this SDK is synced to ignores it, and `orivon-sdk check` says when the one you target does.

## The code it answers

The entry declares `ETH_NET_0_1_READONLY`: the code `ETH_NET_0_1` on its read profile. A node that answers a profile provides exactly the
functions of the groups the profile holds, no more and no fewer (`provide` refuses both), and is tested with the vectors of those groups
only. The browser answers the rest of the code itself.

To accept signed transactions too, the node provides the whole of `ETH_NET_0_1`, which takes three edits together:

1. In the manifest, set the entry's `codes` to `["ETH_NET_0_1"]`.
2. In `site/node.js`, rename the key `ETH_NET_0_1_READONLY` to `ETH_NET_0_1` and add `sendRawTransaction`. In `test/node.test.ts`, rename it in
   its three places (the `provided` lookup, the test title and `runCodeVectors`), or the test and `orivon-sdk test` fail.
3. Make `sendRawTransaction` answer `invalid` for bytes that are no signed transaction. The standard's vector sends the single byte `00`,
   and a stub that answers `unavailable` fails it. The least that passes is a check that the first byte is a transaction type (`0x01` to
   `0x04`) or an RLP list prefix (`0xc0` or more); a node that sends the bytes on decodes them fully before it does.

Amounts are hexadecimal quantities with no leading zero (`0x0` for zero), counts and block numbers are integers, a block is a tag
(`latest`, `finalized`, `safe`), a hexadecimal number or a block hash, and `getLogs` refuses a range over 1024 blocks with `limit`.
`node.js` checks each of these and refuses `invalid` for an argument that is not one; keep those checks when the answers come from
somewhere else. The browser checks the shape of every answer before the asker sees it, and the test here does the same.

## From a table to a node

A network node holds the grant of its type, which reaches whatever the browser's rule for sockets allows, and that is public internet
addresses only: an address on this computer or a private network is refused. The type has no list of servers to declare, and `host.net` is
there when the person has granted the node its network. Two ways to use it:

- `host.net.connectSecure({ host, port })` opens a TLS connection to one server and hands back plaintext streams; you write the
  protocol on top.
- The page's own `fetch` in this host goes through the same sockets, so a JSON-RPC request to a server over `https` is a `fetch` call.

Replace what `node.js` takes from `chain.js` with calls to that server, keep the argument checks, answer `unavailable` when the server does
not answer, and decode what it sends into the shapes of the standard (amounts as quantities, byte strings as `Uint8Array`). An answer
the node proves against a block header is worth more than one it only relays: the Web3 Score provider's level for the node says which it
is, so write down in your README what you do. The test host gives the page a `net` you script (`createTestHost({ net })`), which is how
to test it without a server. The type's `runner` is an optional page the person opens from the node's card to run or tune a node that has
something to run; a node that only relays needs none.

## The commands

```
orivon-sdk check      # the manifest as the browser reads it
orivon-sdk test       # the official vectors of ETH_NET_0_1_READONLY, run through the browser's own host
orivon-sdk dev        # keeps the bundle hash fresh and says where to load the folder
orivon-sdk hash       # after an edit to anything under site/
orivon-sdk pack       # .orivon/{{package}}-<version>.car, the CID and the pkg-hash
orivon-sdk listing    # .orivon/listing.draft.json, judged by the Store's own reader
```

`test/node.test.ts` runs with vitest and the SDK's test host. Set it up in this order:

1. `npm install --save-dev vitest`.
2. Link the SDK's packages, which are not on npm yet: in a clone of the SDK run `npm install` and `npm link --workspace @orivon/integration --workspace @orivon/standards`, then in your project run `npm link @orivon/integration @orivon/standards`. Once they are on npm, `npm install --save-dev @orivon/integration @orivon/standards` replaces this step.
3. `npx vitest run`. The standard marks the vectors that need a live chain `live`, and both skip them.

`orivon-sdk test --live` runs those live vectors, a contract `call` among them, which the fixed table answers `unavailable`: `--live` fails on
this template as it ships, and passes once a node that reads a chain replaces the table.

The project's `package.json` holds `"type": "module"`: keep it, or Node warns on every script of `site/`. An editor or `tsc` reads the linked packages' TypeScript sources, so a `tsconfig.json` of yours needs `"allowImportingTsExtensions": true` (with `"noEmit": true`); vitest needs no such setting.

## Load it in Orivon

If `orivon-sdk dev` prints a recipe, follow it: the Orivon it targets cannot load a folder. Otherwise:

1. In Settings > Developer, turn on "Unpacked integrations" (once).
2. Open the Unpacked view of Integrations.
3. Press `Add folder...` and choose `site/`.

The install runs the same vectors and shows how many passed. The card shows the bundle hash, which must equal the one
`orivon-sdk dev` prints. After an edit, run `orivon-sdk hash` and press Reload there.

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Tag the release `v<version>`, then `orivon-sdk hash`, `orivon-sdk pack` and `orivon-sdk listing`, and in the Store's publish
page pick the `site/` folder and paste the draft's fields.

Besides the draft, the Store's publish page asks three things of you, and `docs/publishing.md` in your clone of the SDK explains each:

- An Orivon ID name: a publisher is a name under `orivonid.eth`, and the Store calls you verified only when your address owns it.
- A one-time fee: you pay it once to become a publisher, and the publish page shows the amount before you approve it.
- Staying reachable: keeping the listing and its bundle served is your own job, and the Store hides a listing whose files it cannot fetch.

## Another project from this template

`orivon-sdk init <dir> --template network-node` asks `package` and `name`. Each is also a flag (`--name "My name"`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence, and `listing.license`, to
the one you choose.
