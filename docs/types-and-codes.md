# Types and codes

For a developer choosing what kind of integration to write, this page lists the eighteen integration types and the official Standard codes, and says how to declare a code of your own.

Both lists are the ones in the compatibility table of the Orivon this SDK version is synced to (`packages/standards/generated/compat.json`); `scripts/docs.test.ts` fails when either table here and that file disagree. Orivon's [integrations page](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/docs/architecture/integrations.md) is the normative source.

## The eighteen types

A type decides what the integration supplies, which members its entry carries beyond the common ones ([manifest.md](manifest.md)), and how it is hosted by default ([hosting.md](hosting.md)). A template is a starter project for `orivon-sdk init --template <name>`.

| Type | Supplies | Declares (`*` required) | Default hosting | Template |
|---|---|---|---|---|
| `account` | Key holding and signing | `descriptors*`, `hid` | page | none |
| `crypto` | One crypto code each; the browser keeps one per code | `codes*` | page | none |
| `address-list` | Addresses for a crypto code | `codes*` | page | none |
| `payment` | Payment legs, answered over `FACILITATOR_0_1` | `legs*` | page | none |
| `network-node` | Network codes, with fallback among the nodes the person has | `codes*`, `local`, `runner` | page | `network-node` |
| `tunnel` | A stream to host:port for the browser's own traffic | `kinds*` (`tcp`, `udp`) | page | `tunnel` |
| `name-resolution` | The records of a namespace such as `.sol`, and the account a name is paid to | `namespaces*`, `codes`, `contracts` | page | `name-resolution` |
| `data-gathering` | The bytes of a record type such as `arw` | `records*`, `endpoint` | page; data when only `endpoint` is given | none |
| `web3-score` | Judgements about sites | `address*`, `outputs` | data | `web3-score` |
| `extension` | A Chrome extension that acts on websites | `crx*`, `hash*` | none: it runs as an extension | none |
| `library` | A shared WebAssembly module with no state and no grants | `library*`, `module*`, `hash*` | component | none |
| `standard` | The definition of one standard code | `code*`, `module*`, `hash*` | data | none |
| `catalogue` | Browser-wide suggestions from a content-addressed feed | `feed*` | data | `catalogue` |
| `dashboard` | The new-tab page | nothing | page | none |
| `search` | An address-bar engine | `url*` (with `%s` for the query), `suggest` | data | `search` |
| `link-scheme` | Opens links of schemes such as `magnet` | `schemes*` | page | none |
| `ai-agent` | The assistant: turns what the person says into calls to codes; no network of its own | `panel*` | page | none |
| `protocol` | The pages of the address schemes it lists, such as `web3://`, over `PROTOCOL_0_1` | `schemes*`, `net`, `followsNames`, `loadingScreen` | page | `protocol` |

The hostings the synced Orivon runs (`runnable` in the compatibility table): `page` for every type except those below; `page` and `component` for `network-node`, `name-resolution` and `protocol`; `component` only for `library`; `data` only for `web3-score`, `standard`, `catalogue` and `search`; none for `extension`, which runs as a browser extension. `check --target` reports a type or hosting the target does not run. `orivon-sdk init` lists the templates this SDK version holds.

## Official codes

A code is `NAME_MAJOR_MINOR`, optionally with a profile and a definer: `NAMES_0_3`, `NAME_MAJOR_MINOR_PROFILE@host`. The functions of a code are defined by its Standard module, which the browser's runner checks every call against. The kind of a code says which types may provide it. A code of kind `core` is answered by the browser itself and no integration provides it. Only the browser calls a code that says so below.

| Code | Kind | What it is for |
|---|---|---|
| `NAMES_0_1` | name-resolution | Look up what a name points to: the owner's default and the other records |
| `NAMES_0_2` | name-resolution | The same, and change where your own names point |
| `NAMES_0_3` | name-resolution | The same as 0_1, down to the address of the server a name is at |
| `NAMES_PAY_0_1` | name-resolution | Find which account a name is paid to, on the coin the caller names |
| `ETH_NET_0_1` | network-node | Read the Ethereum chain, and send a transaction already signed |
| `GNOSIS_NET_0_1` | network-node | Read Gnosis Chain, and send a transaction already signed |
| `BTC_NET_0_1` | network-node | Read the Bitcoin chain, and send a transaction already signed |
| `ETH_PRICE_0_1` | network-node | The price of ether in a fiat currency |
| `BTC_PRICE_0_1` | network-node | The price of bitcoin in a fiat currency |
| `ETHFS_0_1` | network-node | Read files kept on Ethereum in EthFS, and store files there |
| `IPFS_0_1` | network-node | Read files from IPFS, and keep files through the IPFS node |
| `IPFS_0_2` | network-node | As 0_1, plus whole folders, previews and publishing under a lasting address |
| `SWARM_0_1` | network-node | Read files from Swarm |
| `SWARM_0_2` | network-node | As 0_1, plus publishing a folder and a lasting address for it |
| `LLM_0_1` | network-node | Ask a language model the person connected to answer a conversation |
| `BOLTZ_NET_0_1` | network-node | Swap fees and swaps from Bitcoin to Lightning at Boltz; only the browser's own payments ask it |
| `THORNODE_NET_0_1` | network-node | Quote swaps and follow deposits on THORChain; only the browser's own payments ask it |
| `BTC_0_1` | crypto | Bitcoin addresses, payments from your coins, signatures from your keys |
| `ETH_0_1` | crypto | Ethereum addresses and signatures of messages, typed data and transactions |
| `NOSTR_0_1` | crypto | Your Nostr public key, signing events, encrypting private messages |
| `PASSWORD_0_1` | crypto | The logins saved for websites; only the browser calls it |
| `ACCOUNT_0_1` | account | The keys an installed Account holds and what it signs with them; only the browser calls it |
| `FACILITATOR_0_1` | payment | Legs of a payment route that a facilitator offers, prepares and follows; only the browser's own payments call it |
| `DATA_GATHERING_0_1` | data-gathering | Load the content a record names, one file at a time, checked by its source |
| `WEB3_SCORE_0_1` | web3-score | Ask the person's Web3 Score providers what they say about other sites |
| `PROTOCOL_0_1` | protocol | The pages of an address scheme served by an installed integration; only the browser calls it |
| `ADDRESS_LIST_0_1` | core | What an Address list tells the wallet about itself |
| `CRYPTO_ACCESS_0_1` | core | Which cryptocurrencies this browser supports |
| `CRYPTO_RULES_0_1` | core | What a Crypto does for the wallet: addresses, the request an Account signs |
| `PAY_0_1` | core | Whether a site may ask for a payment; reached through `orivon.pay` |
| `INTEGRATION_LIST_0_1` | core | The installed integrations and how each is doing, for a dashboard |
| `WEB_FETCH_0_1` | core | Read a public web page as text, from an address the person was asked about |
| `WIDGETS_0_1` | core | The widgets you added, and showing them inside the page that asks |

Four types list the codes they provide in `codes`: `name-resolution` (kind name-resolution), `network-node` (kind network-node) and `crypto` and `address-list` (kind crypto). A `name-resolution` entry with no `codes` provides `NAMES_0_1`. `account`, `payment`, `data-gathering`, `web3-score` and `protocol` each serve the one code of their own kind, and the other types serve none: a `tunnel` registers an opener with `provideTunnel`, and the browser reads or opens the rest. `check` refuses a code of another kind, and a code of kind `core`.

## Declaring a code of your own

A site defines its own code as `CODE@host`, with a `standard` entry of the manifest that names the code, its module and the module's hash, and an integration that provides it lists the code in `codes`. The browser refuses a bare code that is not an official one, and a code `@host` unless the site is `host`: the host is the site's own `https` host with no port and no subdomain.

While your folder is loaded as an unpacked integration the site is not your published host. The host is the one the Unpacked card shows, so the code you write for testing ends in that host, and you change it once, to your own host, when you publish. `orivon-sdk check` reports a code defined elsewhere as a warning. This is a known friction of this SDK version.

The grammar and the Standard module format are in Orivon's [Standard module page](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/docs/architecture/standard-boundary-module.md); `@orivon/standards` validates a module (`validateModule`) and runs its vectors.
