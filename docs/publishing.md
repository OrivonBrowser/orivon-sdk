# Publishing

For a developer ready to list an integration in the Orivon Store: the steps in order, the listing format, how updates work, and how to keep the listing reachable.

Until Orivon's release the Store takes no listings (provisional): stop at `orivon-sdk listing` ([PRE-RELEASE.md](../PRE-RELEASE.md)).

| | Who | Does |
|---|---|---|
| **The SDK** | `orivon-sdk` | Prepares a hashed folder, a CID and a draft of the listing |
| **The Store's publish page** | The site `store.orivonstack.eth` | Signs and sends the transactions. It works only in Orivon, for a person who holds an Orivon ID name and a wallet |

This version of the docs states no public URL for the Store, only its name and `.eth` address (provisional). Everything here holds for this SDK version and the Store reader it carries (`packages/sdk/src/synced-store/`).

```mermaid
flowchart LR
  A[1 git host and tag] --> B[2 hash, pack, listing]
  B --> C[3 Orivon ID name]
  C --> D[4 become a publisher]
  D --> E[5 profile]
  E --> F[6 list it]
  F --> G[7 update]
  G -.-> B
```

## The steps

1. **A public git host.** Put the project in a repository anyone can read, and put its address in `listing.git` of `orivon.json`.
   - A provider reads the source from it. An integration with none is rated Level 1 at most ([getting-judged.md](getting-judged.md)).
   - Tag each release `v<version>`: the draft's `reproduce` line checks that tag out.
2. **Prepare the bundle.** Fill `listing.title`, `description`, `git`, `license` and the rest first. Then run:

   ```bash
   npx orivon-sdk hash      # declares the bundle
   npx orivon-sdk pack      # writes .orivon/<package>-<version>.car, prints the CID and pkg-hash
   npx orivon-sdk listing   # writes .orivon/listing.draft.json, says whether the Store's own reader accepts it
   ```

   `check --score-hints` tells what a provider caps.
3. **An Orivon ID name.** A publisher is an Orivon ID name, `<label>.v<N>.orivonid.eth`. The Store calls a publisher verified when the address that published a listing owns the name and holds every role on it, so that nobody else can change the name's records.
4. **Become a publisher, once.** The publish page reads the fee from the Store's contract and shows it with your DAI before you approve it.
   - When the Store's allowance is below the fee the wallet asks twice: `approve` of exactly the fee, then `register`.
   - A fee raised between the two stops the run before `register` is signed.
5. **Your profile.** A display name, an About and two pictures, saved as records of the name in one transaction.
6. **List the integration.** In the publish page:
   - Pick the `site/` folder. The page must show the CID `pack` printed, which equals `.orivon/pack.json`'s `cid`. Or paste the address of a package already published: `ipfs://` or `bzz://` with nothing after the content id.
   - The page reads the package, the version and the types from the bundle, so none of them is typed.
   - Paste the draft's fields, and choose where the listing lives ([Staying reachable](#staying-reachable)).
   - `interactionsId` in the draft is a placeholder. The page predicts the id the contract will give, publishes, sends `create`, and builds the listing again if the id differs.
7. **Update.** Raise `version` in the manifest, run `hash`, `pack` and `listing`, tag the release, and use Manage > Update in the publish page.

| Where the listing lives | What an update does |
|---|---|
| IPNS or Swarm | Moves the listing to the new version, with no transaction |
| EthFS | Writes a new pointer with the contract's `update` |

What `pack` and `listing` check: [`packages/sdk/commands.md`](../packages/sdk/commands.md).

## The listing

`orivon-sdk listing` writes a listing in the format the Store's reader accepts, `orv.store.integration/1`. The reader refuses a listing whole and never trims one. When it refuses a draft, `listing` prints the reason and the field, with what to do ([`packages/sdk/commands.md`](../packages/sdk/commands.md)).

| Limit | Value |
|---|---|
| The whole listing | At most 24,575 bytes, counted before it is parsed |
| `title` | 80 characters |
| `description` | 8,000 characters (markdown) |
| `git` | 300 characters |
| `reproduce` | 2,000 characters |
| `changelog` | 2,000 characters |
| Screenshots | Up to 8 |
| `license` | An SPDX expression |

- **Required:** `schema`, `title`, `description`, `picture`, `download`, `git`, `reproduce`, `pkg-hash`, `interactionsId`, `package`, `version`, `types`.
- **Optional:** `grants`, `members`, `screenshots`, `license`, `changelog`. A key outside both lists refuses the listing.
- **Addresses the Store can verify.** The picture and the download are `ipfs://`, `bzz://` or (for a picture) `ethfs:` addresses. The download is never an `ipns://` name, and an `https://` address alone is never read.
- **From the project file:** only the words you write, in `listing` of `orivon.json`: `title`, `description`, `git`, `reproduce`, `license`, `changelog`, `picture`, `screenshots`, `bzz`. The package, version, types, grants and `pkg-hash` are read from the bundle.

`reproduce` is filled in as:

```
git clone --branch v<version> <git> <package> && cd <package> && npx orivon-cli@<sdk> hash && npx orivon-cli@<sdk> pack  # CID <cid>, pkg-hash <hash>
```

Anyone can rebuild the CID from your source with it. It works once that SDK version is on npm, and the tag must be pushed.

## Staying reachable

**Keeping a listing and its bundle reachable is your own responsibility.** Nothing in the Store or in Orivon does it for you.

The publish page keeps the listing on an IPNS key of your own node and pins the bundle there. An IPNS record is served from your computer, so while the node is offline the listing cannot be read. The Store hides a listing whose files it cannot fetch.

`pack` and `listing` end with the same reminder: `Keep this bundle pinned where it stays reachable: the Store hides a listing whose files it cannot fetch.`

| Way | What you do | The catch |
|---|---|---|
| **A node that stays on** | The node that holds your IPNS key and pins the bundle runs whenever people may look for the listing | Your computer, or a server, stays up |
| **A pinning service and an IPNS republisher of your own** | Send the CAR (`.orivon/<package>-<version>.car`) to a pinning service that takes CARs, and republish the IPNS record yourself | The record lives only as long as someone serves it |
| **EthFS for the listing** | The listing is written to Ethereum with a transaction | One transaction per update. It stays reachable without a node of yours, but the bundle still needs a place that serves it |

## Offering the install from your own site

A person adds what your site brings in two ways in the Orivon this SDK version is synced to:

- **The site info popover.** For a site that brings integrations the main page says "Brings N integration(s) of its own" and leads to a list, "Brings its own", with an "Add to browser" on each row. A row of an integration marked `onTheFly` reads "runs only on this site". A row of an integration the browser holds already reads "Added", with an "Open" link to its card in Integrations.
- **Integrations > "Add from a site...".** The person types a name such as `acme.eth` or an `https` address. The browser reads the site's `/.well-known/orivon.json` and asks one question about all its integrations: "Add N integrations from <the site> to your browser?".

What goes where:

- **The manifest** is `/.well-known/orivon.json` of the site, the file `init` writes in `site/`. Every integration, `standard` entries too, is an entry of its `integrations[]`.
- **The site** is a name Orivon can prove, such as `acme.eth`, or an `https` address. A site opened at `ipfs://<cid>` names no publisher and offers nothing.
- **The manifest's `id` is the package's name**, and the first site to add it to a browser holds it: a second site offering the same `id` is refused there, and so is a second unpacked folder ([testing.md](testing.md#try-it-in-orivon)). Give your site an `id` of its own, such as `com.acme.shop`.
- **A name your own resolver serves cannot host the offer.** A site opened through an installed name resolver (`shop.acme`) brings nothing, because the browser cannot prove such a name. Publish the site under a `.eth` name, and let the resolver serve the other names.
- **A row's Add installs that one declaration.** A resolver or node that uses a code your site defines stays at "Needs setup" until the `standard` entry and the provider of the code are added too ([own-codes.md](own-codes.md)). "Add from a site..." adds them together.

What the typed address says when it is refused ([debugging.md](debugging.md#add-from-a-site-refusals)):

- an `ipfs://<cid>` or another address of content: "ipfs:// addresses cannot name a publisher, so no integration can be added from one. Type a name such as bisq.eth, or an https address.";
- a manifest that does not parse: "Orivon could not read what <origin> offers: <reason>", such as `assets[1] duplicates entry: "index.html"`;
- a site with no manifest, or one that lists no integration: "<origin> does not offer any integrations.";
- an integration of the same `id` in the browser already: "<name> is added already."
- a site whose address cannot give its package a name: "<origin> cannot offer integrations: its address gives no name for the package they would make." Give the manifest an `id` that is a package name.
- a package name another site added first: "<origin> cannot add the package <id>: <the first site> added a package of that name to this browser first, and only it may add to it or update it. Remove that package to free the name."

A page calling an install itself (`orivon.integrations.install`) is not in that Orivon's capability API. `packages/contracts/surface.txt` lists the surface, and this page documents only what it lists.

In Orivon's docs: [Bundle hash](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/bundle-hash.md), how the bundle hash is made; [Integrations](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/integrations.md), the rules for types, entries and grants.

---

[All docs](../INTEGRATIONS.md#documentation) · Previous: [<- Debugging](debugging.md) · Next: [Getting judged ->](getting-judged.md)
