# Types and codes

For a developer choosing what to write: the eighteen integration types, the official Standard codes, and how to declare a code of your own.

| Section | Read it to |
|---|---|
| [The eighteen types](#the-eighteen-types) | Pick a type, see what it declares and how it is hosted |
| [Official codes](#official-codes) | See which codes exist and what each is for |
| [Which types provide which codes](#which-types-provide-which-codes) | Know where a code goes in the manifest |
| [Namespaces and net servers](#namespaces-and-net-servers) | Write the two members that say where an entry answers and what it reaches |
| [Declaring a code of your own](#declaring-a-code-of-your-own) | Define a code that is not official |

The type table and the code tables are the compatibility table of the Orivon this SDK version is synced to (`packages/standards/generated/compat.json`). Orivon's [integrations page](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/docs/architecture/integrations.md) is the normative source.

## The eighteen types

A type decides three things: what the integration supplies, which members its entry carries beyond the common ones ([manifest.md](manifest.md)), and how it is hosted by default ([hosting.md](hosting.md)). A template is a starter project for `orivon-sdk init --template <name>`.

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

### What the synced Orivon runs

This is `runnable` in the compatibility table:

| Hosting | For these types |
|---|---|
| page | Every type except those below |
| page and component | `network-node`, `name-resolution` and `protocol` |
| component only | `library` |
| data only | `web3-score`, `standard`, `catalogue` and `search` |
| none | `extension`, which runs as a browser extension |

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

### Network node

| Code | What it is for |
|---|---|
| `ETH_NET_0_1` | Read the Ethereum chain, and send a transaction already signed |
| `GNOSIS_NET_0_1` | Read Gnosis Chain, and send a transaction already signed |
| `BTC_NET_0_1` | Read the Bitcoin chain, and send a transaction already signed |
| `ETH_PRICE_0_1` | The price of ether in a fiat currency |
| `BTC_PRICE_0_1` | The price of bitcoin in a fiat currency |
| `ETHFS_0_1` | Read files kept on Ethereum in EthFS, and store files there |
| `IPFS_0_1` | Read files from IPFS, and keep files through the IPFS node |
| `IPFS_0_2` | As 0_1, plus whole folders, previews and publishing under a lasting address |
| `SWARM_0_1` | Read files from Swarm |
| `SWARM_0_2` | As 0_1, plus publishing a folder and a lasting address for it |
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

### Core: answered by the browser

| Code | What it is for |
|---|---|
| `ADDRESS_LIST_0_1` | What an Address list tells the wallet about itself |
| `CRYPTO_ACCESS_0_1` | Which cryptocurrencies this browser supports |
| `CRYPTO_RULES_0_1` | What a Crypto does for the wallet: addresses, the request an Account signs |
| `PAY_0_1` | Whether a site may ask for a payment. Reached through `orivon.pay` |
| `INTEGRATION_LIST_0_1` | The installed integrations and how each is doing, for a dashboard |
| `WEB_FETCH_0_1` | Read a public web page as text, from an address the person was asked about |
| `WIDGETS_0_1` | The widgets you added, and showing them inside the page that asks |

## Which types provide which codes

- **Four types list their codes in `codes`:** `name-resolution` (kind name-resolution), `network-node` (kind network-node), `crypto` and `address-list` (kind crypto).
- **A `name-resolution` entry with no `codes`** provides `NAMES_0_1`.
- **Five types serve the one code of their own kind:** `account`, `payment`, `data-gathering`, `web3-score` and `protocol`.
- **The other types serve none.** A `tunnel` registers an opener with `provideTunnel`, and the browser reads or opens the rest.
- **`check` refuses** a code of another kind, and a code of kind `core`.

## Namespaces and net servers

`check` reads these two members as the browser does. Each refusal below is a problem; a warning is said to be one.

**`namespaces` of a `name-resolution` entry** is a list with at least one name, each `*` or a dot and a label:

- **A label** starts with a letter, holds lower-case letters, digits and hyphens, does not end in a hyphen and has at most 63 characters: `.acme`, `.a--b`, `.xn--p1ai`. `.-bad`, `.bad-`, `.1a` and `.123` are names Orivon cannot route. `init` refuses them too.
- **Never** a name the browser keeps for special use (`.local`, `.test`, `.orivon`, ...) or a two-letter label ISO 3166-1 holds (`.uk`, `.io`).
- **A warning** for a top-level domain ICANN delegates (`.box`, `.com`, `.onion`) and for `*`: the internet's DNS answers them, so the browser installs a resolver of them below its own engine row, and asks it only once the person moves it above. `example.box` keeps opening the ordinary site until then. `.eth`, `.wallet` and `.crypto` are not delegated and get no warning. The list is the public suffix list of the Orivon the SDK is synced to (`tldts`).
- **`*`** names every other name. `init` asks for a dot and a label, so write `*` in the manifest.

**`net` of a `protocol` entry** says which servers its sockets may reach; no other type has it.

| Value of `net` | The entry reaches | `--score-hints` |
|---|---|---|
| Left out | Any public server | Level 3 at most |
| `[]` | No server | Eligible for Level 4 |
| A list | The servers it names | Level 3 at most |

A list has at most 8 needs, each `{ "server": "host:port", "why": "...", "optional": true }`. The `server` is lower-case, with at least two labels, a last label that is not all digits, and a port from 1 to 65535 with no leading zero: no wildcard, address, path or range, and each one once. The `why` is 1 to 160 characters a person reads, and `optional` is `true` or `false`. `"net": "any"` is not a value: leave `net` out.

## Declaring a code of your own

A site defines its own code as `CODE@host`.

1. **Define it.** Add a `standard` entry to the manifest that names the code and its module. `hash` writes the module's hash.
2. **Provide it.** The integration that provides the code lists it in `codes`.

The browser refuses a bare code that is not an official one. It refuses a code `@host` unless the site is `host`, the site's own `https` host with no port and no subdomain. It refuses a module whose `code` is not its entry's, and so does `check`.

The SDK has no setting that fills the host in: the bundle is the bytes the browser reads. The host is written in each of these places, and a change of host changes them all, then `orivon-sdk hash`:

- the manifest: the `standard` entry's `code`, the `codes` of the entry that provides it, the `code` of each `uses` that asks for it;
- the module file: its `code`;
- each page file that names it (`defineIntegration`, `use`), and your tests.

While your folder is loaded as an unpacked integration, the site is not your published host: write the host the Unpacked card shows, and your own when you publish. `check` warns of a code defined elsewhere. `test` loads your own `standard` modules itself.

`@orivon/standards` validates a module (`validateModule`) and runs its vectors.

## Next

| Read | When |
|---|---|
| [Hosting](hosting.md) | You choose between a page, a component and data |
| [Testing](testing.md) | You run the vectors of a code |
| [Templates](templates.md) | You want a starter project for a type |

In Orivon's docs: [integrations](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/docs/architecture/integrations.md), the types and their entries; [Standard modules](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/docs/architecture/standard-boundary-module.md), the grammar and the module format.

---

[All docs](../README.md#documentation) · Previous: [<- The manifest](manifest.md) · Next: [Hosting ->](hosting.md)
