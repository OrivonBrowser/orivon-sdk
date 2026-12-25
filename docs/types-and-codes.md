# Types and codes

For a developer choosing what to write: the eighteen integration types, the official Standard codes, and where a code goes in the manifest.

| Section | Read it to |
|---|---|
| [The eighteen types](#the-eighteen-types) | Pick a type, see what it declares and how it is hosted |
| [Official codes](#official-codes) | See which codes exist and what each is for |
| [Which types provide which codes](#which-types-provide-which-codes) | Know where a code goes in the manifest |
| [Namespaces](#namespaces) | Write the member that says where a name resolver answers |
| [A code of your own](#a-code-of-your-own) | Find the page that defines a code that is not official |

The type table and the code tables are the compatibility table of the Orivon this SDK version is synced to (`packages/standards/generated/compat.json`). Orivon's [integrations page](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/integrations.md) is the normative source.

## The eighteen types

A type decides three things: what the integration supplies, which members its entry carries beyond the common ones ([manifest.md](manifest.md)), and how it is hosted by default ([hosting.md](hosting.md)). A template is a starter project for `orivon-sdk init --template <name>`.

| Type | Supplies | Declares (`*` required) | Default hosting | Template |
|---|---|---|---|---|
| `account` | Key holding and signing | `descriptors*` | page | none |
| `crypto` | One crypto code each; the browser keeps one per code | `codes*` | page | none |
| `address-list` | Addresses for a crypto code | `codes*` | page | none |
| `payment` | Payment legs, answered over `FACILITATOR_0_1` | `legs*` | page | none |
| `network-node` | Network codes, with fallback among the nodes the person has | `codes*`, `local`, `runner`, `tunnelOnly` | page | `network-node` |
| `tunnel` | A stream to host:port for the browser's own traffic | `kinds*` (`tcp`, `udp`) | page | `tunnel` |
| `name-resolution` | The records of a namespace such as `.sol`, and the account a name is paid to ([name-resolvers.md](name-resolvers.md)) | `namespaces*`, `codes`, `contracts`, `gateways` | page | `name-resolution` |
| `data-gathering` | The bytes of a record type such as `arw` | `records*`, `endpoint`, `loadRows` | page | none |
| `web3-score` | Judgements about sites | `address*`, `outputs` | data | `web3-score` |
| `extension` | A Chrome extension that acts on websites | `crx*`, `hash*` | none: it runs as an extension | none |
| `library` | A shared WebAssembly module with no state and no grants | `library*`, `module*`, `hash*` | component | none |
| `standard` | The definition of one standard code | `code*`, `module*`, `hash*` | data | none |
| `catalogue` | Browser-wide suggestions from a content-addressed feed | `feed*` | data | `catalogue` |
| `dashboard` | The new-tab page | nothing | page | none |
| `search` | An address-bar engine | `url*` (with `%s` for the query), `suggest`, `keyword`, `mode` (`web2`, `web3`) | data | `search` |
| `link-scheme` | Opens links of schemes such as `magnet` | `schemes*`, `opens` (`payment`) | page | none |
| `ai-agent` | The assistant: turns what the person says into calls to codes; no network of its own | `panel*` | page | none |
| `protocol` | The pages of the address schemes it lists, such as `web3://`, over `PROTOCOL_0_1` | `schemes*`, `followsNames`, `loadingScreen`, `loadRows`, `identity`, `readsEndpoints` | page | `protocol` |

### What the synced Orivon runs

This is `runnable` in the compatibility table:

| Hosting | For these types |
|---|---|
| page | Every type except those below |
| page and component | `network-node`, `name-resolution` and `protocol` |
| component only | `library` |
| data only | `web3-score`, `standard`, `catalogue` and `search` |
| none | `extension`, which runs as a browser extension |

`data-gathering` always needs `records`, and it is a page. An entry with an `endpoint` and no `entry` reads as `data`, which this Orivon does not run for the type: `check` says so, and the entry needs an `entry` page as well.

`check --target` reports a type or hosting the target does not run. `orivon-sdk init` lists the templates this SDK version holds.

## Official codes

A code is `NAME_MAJOR_MINOR`, such as `NAMES_0_3`. It may carry a profile and a definer: `NAME_MAJOR_MINOR_PROFILE@host`.

- **Its functions** are defined by its Standard module, which the browser's runner checks every call against.
- **Its kind** says which types may provide it.
- **A code of kind `core`** is answered by the browser itself, and no integration provides it.
- **Only the browser calls** a code whose row says so.

### Name resolution

| Code | What it is for |
|---|---|
| `NAMES_0_1` | Look up what a name points to: the owner's default and the other records |
| `NAMES_0_2` | The same, and change where your own names point |
| `NAMES_0_3` | The same as 0_1, down to the address of the server a name is at |
| `NAMES_PAY_0_1` | Find which account a name is paid to, on the coin the caller names |
| `NAMES_OWNER_0_1` | Find which account controls a name, always beside a code that looks names up |

### Network node

| Code | What it is for |
|---|---|
| `ETH_NET_0_1` | Read the Ethereum chain, and send a transaction already signed |
| `GNOSIS_NET_0_1` | Read Gnosis Chain, and send a transaction already signed |
| `SEPOLIA_NET_0_1` | Read the Sepolia test network, and send a transaction already signed. Only the browser's own wallet and payments ask it |
| `HOODI_NET_0_1` | The same, for the Hoodi test network |
| `BTC_NET_0_1` | Read the Bitcoin chain, and send a transaction already signed |
| `ETH_PRICE_0_1` | The price of ether in a fiat currency |
| `BTC_PRICE_0_1` | The price of bitcoin in a fiat currency |
| `ETHFS_0_1` | Read files kept on Ethereum in EthFS, and store files there |
| `IPFS_0_1` | Read files from IPFS, and keep files through the IPFS node |
| `IPFS_0_2` | As 0_1, plus whole folders, previews and publishing under a lasting address |
| `IPFS_0_3` | As 0_2, plus blocks, providers and the records of names |
| `SWARM_0_1` | Read files from Swarm |
| `SWARM_0_2` | As 0_1, plus publishing a folder and a lasting address for it |
| `SWARM_0_3` | As 0_2, plus reading what a lasting address names now |
| `SWARM_0_4` | Read files from Swarm and from the newest update of a feed, publish a folder, and keep what a reference names |
| `PINNING_0_1` | Keep a published folder at the pinning service the person chose, and let it go |
| `LLM_0_1` | Ask a language model the person connected to answer a conversation |
| `BOLTZ_NET_0_1` | Swap fees and swaps from Bitcoin to Lightning at Boltz. Only the browser's own payments ask it |
| `THORNODE_NET_0_1` | Quote swaps and follow deposits on THORChain. Only the browser's own payments ask it |

### Crypto

| Code | What it is for |
|---|---|
| `BTC_0_1` | Bitcoin addresses, payments from your coins, signatures from your keys |
| `ETH_0_1` | Ethereum addresses and signatures of messages, typed data and transactions |
| `NOSTR_0_1` | Your Nostr public key, signing events, encrypting private messages |
| `PASSWORD_0_1` | The logins saved for websites. Only the browser calls it |

### One code for a type

| Code | Kind | What it is for |
|---|---|---|
| `ACCOUNT_0_1` | account | The keys an installed Account holds and what it signs with them. Only the browser calls it |
| `FACILITATOR_0_1` | payment | Legs of a payment route that a facilitator offers, prepares and follows. Only the browser's own payments call it |
| `DATA_GATHERING_0_1` | data-gathering | Load the content a record names, one file at a time, checked by its source |
| `WEB3_SCORE_0_1` | web3-score | Ask the person's Web3 Score providers what they say about other sites |
| `PROTOCOL_0_1` | protocol | The pages of an address scheme served by an installed integration. Only the browser calls it |
| `LINK_PAYMENT_0_1` | link-scheme | What a link of a scheme that asks for a payment, such as a `bitcoin:` link, asks to be paid. Only the browser calls it |

### Core: answered by the browser

| Code | What it is for |
|---|---|
| `ADDRESS_LIST_0_1` | What an Address list tells the wallet about itself |
| `CRYPTO_ACCESS_0_1` | Which cryptocurrencies this browser supports |
| `CRYPTO_RULES_0_1` | What a Crypto does for the wallet: addresses, the request an Account signs |
| `CRYPTO_RULES_0_2` | As 0_1, plus the facts the person reads of a call of a coin |
| `PAY_0_1` | Whether a site may ask for a payment. Reached through `orivon.pay` |
| `INTEGRATION_LIST_0_1` | The installed integrations and how each is doing, for a dashboard |
| `WEB_FETCH_0_1` | Read a public web page as text, from an address the person was asked about |
| `WIDGETS_0_1` | The widgets you added, and showing them inside the page that asks |

## Which types provide which codes

- **Four types list their codes in `codes`:** `name-resolution` (kind name-resolution), `network-node` (kind network-node), `crypto` and `address-list` (kind crypto).
- **A `name-resolution` entry with no `codes`** provides `NAMES_0_1`.
- **Six types serve the one code of their own kind:** `account`, `payment`, `data-gathering`, `web3-score`, `protocol`, and a `link-scheme` that `opens` `payment`.
- **The other types serve none.** A `tunnel` registers an opener with `provideTunnel`, and the browser reads or opens the rest.
- **`check` refuses** a code of another kind, and a code of kind `core`.

## Namespaces

`check` reads `namespaces` as the browser does. Each refusal below is a problem; a warning is said to be one.

**`namespaces` of a `name-resolution` entry** is a list with at least one name, each `*` or a dot and a label:

- **A label** starts with a letter, holds lower-case letters, digits and hyphens, does not end in a hyphen and has at most 63 characters: `.acme`, `.a--b`, `.xn--p1ai`. `.-bad`, `.bad-`, `.1a` and `.123` are names Orivon cannot route. `init` refuses them too.
- **Never** a name the browser keeps for special use (`.local`, `.test`, `.orivon`, ...) or a two-letter label ISO 3166-1 holds (`.uk`, `.io`).
- **A warning** for a top-level domain ICANN delegates (`.box`, `.com`, `.onion`) and for `*`: the internet's DNS answers them, so the browser installs a resolver of them below its own engine row, and asks it only once the person moves it above. `example.box` keeps opening the ordinary site until then. `.eth`, `.wallet` and `.crypto` are not delegated and get no warning. The list is the public suffix list of the Orivon the SDK is synced to (`tldts`).
- **`*`** stands for every top-level domain no other resolver claims: the resolver is asked for every name. `check` accepts it, with the warning above, and `init` refuses it (it asks for a dot and a label), so write `*` in the manifest.

## A code of your own

A site defines its own code as `CODE@host`: a `standard` entry names it and its module, and the provider lists it in `codes`. [own-codes.md](own-codes.md) walks the path end to end, with an example module, which type provides the code, the places the host is written and what a person is asked. A code the site defines itself is never run on the fly: the browser holds no definition of it until the person adds the `standard` entry ([own-codes.md](own-codes.md#a-node-that-runs-on-the-fly)).

## Next

| Read | When |
|---|---|
| [Name resolvers](name-resolvers.md) | You write a `name-resolution` entry |
| [Own codes](own-codes.md) | You define a code that is not official |
| [Hosting](hosting.md) | You choose between a page, a component and data |
| [Templates](templates.md) | You want a starter project for a type |

In Orivon's docs: [integrations](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/integrations.md), the types and their entries; [Standard modules](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/standard-boundary-module.md), the grammar and the module format.

---

[All docs](../INTEGRATIONS.md#documentation) · Previous: [<- The manifest](manifest.md) · Next: [Name resolvers ->](name-resolvers.md)
