# Publishing

For a developer ready to list an integration in the Orivon Store, this page gives the steps in order, the listing format, how updates work, and what keeping the listing reachable asks of you.

The Store is the site `store.orivonstack.eth`, named here by its name and `.eth` address: this version of the docs states no public URL for it (provisional). Its publish page, not this SDK, signs and sends transactions. The SDK prepares a hashed folder, a CID and a draft of the listing. Everything here holds for this SDK version and the Store reader it carries (`packages/sdk/src/synced-store/`).

## The steps

1. **A public git host.** Put the project in a repository anyone can read and put its address in `listing.git` of `orivon-sdk.json`. A provider reads the source from it, and an integration with none is rated Level 1 at most ([getting-judged.md](getting-judged.md)). Tag each release `v<version>`: the draft's `reproduce` line checks that tag out.
2. **`orivon-sdk hash`, `pack`, `listing`.** `hash` declares the bundle, `pack` writes `out/<package>-<version>.car` and prints the CID and `pkg-hash`, and `listing` writes `out/listing.draft.json` and says whether the Store's own reader accepts it. Fill `listing.title`, `description`, `git`, `license` and the rest first; `check --score-hints` tells what a provider caps.
3. **An Orivon ID name.** A publisher is an Orivon ID name, `<label>.v<N>.orivonid.eth`. The Store calls a publisher verified when the address that published a listing owns the name and holds every role on it, so that nobody else can change the name's records.
4. **Become a publisher, once.** The publish page reads the fee from the Store's contract and shows it with your DAI before you approve it. When the Store's allowance is below the fee the wallet asks twice: `approve` of exactly the fee, then `register`. A fee raised between the two stops the run before `register` is signed.
5. **Your profile.** A display name, an About and two pictures, saved as records of the name in one transaction.
6. **List the integration.** In the publish page pick the `site/` folder (the page must show the CID `pack` printed, which equals `out/pack.json`'s `cid`), or paste the address of a package already published (`ipfs://` or `bzz://` with nothing after the content id). The page reads the package, the version and the types from the bundle, so none of them is typed. Paste the draft's fields and choose where the listing lives (below). `interactionsId` in the draft is a placeholder: the page predicts the id the contract will give, publishes, sends `create`, and builds the listing again if the id differs.
7. **Updates.** Raise `version` in the manifest, run `hash`, `pack` and `listing`, tag the release and use Manage > Update in the publish page. On IPNS or Swarm an update moves the listing to the new version with no transaction; on EthFS it is a new pointer written with the contract's `update`.

The publish page works only in Orivon, for a person who holds an Orivon ID name and a wallet. [`packages/sdk/commands.md`](../packages/sdk/commands.md) says what `pack` and `listing` check.

## The listing

`orivon-sdk listing` writes a listing in the format the Store's reader accepts, `orv.store.integration/1`. The reader refuses a listing whole and never trims one.

- **At most 24,575 bytes**, counted before it is parsed. Limits: `title` 80 characters, `description` 8,000 (markdown), `git` 300, `reproduce` 2,000, `changelog` 2,000, up to 8 screenshots, `license` an SPDX expression.
- **Required:** `schema`, `title`, `description`, `picture`, `download`, `git`, `reproduce`, `pkg-hash`, `interactionsId`, `package`, `version`, `types`. A key outside the list refuses the listing.
- **Addresses the Store can verify.** The picture and the download are `ipfs://`, `bzz://` or (for a picture) `ethfs:` addresses; the download is never an `ipns://` name, and an `https://` address alone is never read.
- **From the project file:** only the words you write, in `listing` of `orivon-sdk.json`: `title`, `description`, `git`, `reproduce`, `license`, `changelog`, `picture`, `screenshots`, `bzz`. The package, version, types, grants and `pkg-hash` are read from the bundle.
- **`reproduce`** is filled in as `git clone --branch v<version> <git> <package> && cd <package> && npx @orivon/sdk@<sdk> hash && npx @orivon/sdk@<sdk> pack  # CID <cid>, pkg-hash <hash>`, so anyone can rebuild the CID from your source. It works once that SDK version is on npm; the tag must be pushed.

When the reader refuses a draft, `listing` prints the reason and the field, with what to do ([`packages/sdk/commands.md`](../packages/sdk/commands.md)).

## Staying reachable

Keeping a listing and its bundle reachable is your own responsibility; nothing in the Store or in Orivon does it for you.

The publish page keeps the listing on an IPNS key of your own node and pins the bundle there. An IPNS record is served from your computer, so while the node is offline the listing cannot be read, and the Store hides a listing whose files it cannot fetch. `pack` and `listing` end with the same reminder: `Keep this bundle pinned where it stays reachable: the Store hides a listing whose files it cannot fetch.`

Three ways to stay reachable:

1. **Run a node that stays on.** The node that holds your IPNS key and pins the bundle runs whenever people may look for the listing.
2. **A pinning service plus an IPNS republisher of your own.** Send the CAR (`out/<package>-<version>.car`) to a pinning service that takes CARs, and republish the IPNS record yourself, because the record lives only as long as someone serves it.
3. **EthFS for the listing.** The listing is written to Ethereum with a transaction, which costs one transaction per update and stays reachable without a node of yours. The bundle still needs a place that serves it.

## Offering the install from your own site

A person can add an integration from a site in two ways in the Orivon this SDK version is synced to: the site info popover's Uses page lists what a site brings and offers an Add to browser button, and the Integrations section's "Add from a site..." takes an address the person types. A page calling an install itself (`orivon.integrations.install`) is not in that Orivon's capability API: `packages/contracts/surface.txt` lists the surface, and this page documents only what it lists.
