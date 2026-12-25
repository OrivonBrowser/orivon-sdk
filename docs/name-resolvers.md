# Name resolvers

For a developer writing a `name-resolution` integration: what the browser keeps of an answer, which names reach your resolver, what it may ask other codes, and what the tests do and do not show.

| Section | Read it to |
|---|---|
| [What the browser keeps of an answer](#what-the-browser-keeps-of-an-answer) | Return values the browser uses, in the form it reads |
| [Which names reach your resolver](#which-names-reach-your-resolver) | Know when a tab asks your page, and when it never does |
| [Asking for other codes](#asking-for-other-codes) | Ask the narrowest grant for a chain read |
| [Testing a resolver](#testing-a-resolver) | Know what `test`, `--live` and your own test cover |

The code a resolver answers is `NAMES_0_1`, `NAMES_0_2` or `NAMES_0_3` ([types-and-codes.md](types-and-codes.md)). The template is `name-resolution` ([templates.md](templates.md)).

## What the browser keeps of an answer

`resolve(context, name)` answers `{ ownerDefault, records, provenance }`:

- `ownerDefault` is `{ type, value }` or `null`.
- `records` is a list of at most 16 `{ type, value }`, each `value` at most 2048 characters.
- `provenance` is for people reading a log. The browser never reads it.

The browser keeps a record only when its `type` is in the table and its `value` has that type's form. It drops every other record on its own and says nothing. A reply that held something and kept nothing fails the lookup, and the person reads "your name resolver, <name>, answered something Orivon cannot use". A name you have nothing for answers `ownerDefault: null` and `records: []`.

| Field and `type` | `value` | The browser keeps it as |
|---|---|---|
| `ownerDefault`: `ipfs`, `ipns`, `bzz`, `arw`, `web3` | The address with its scheme: `ipfs://<CID>`, `ipns://<key or DNS name>`, `bzz://<64 hex digits>`, `ar://<43 characters of base64url>`, `web3://0x<40 hex digits>` (`:<chain>` after it when the chain is not Ethereum) | The Site Owner Default |
| `records`: `contentHash` | The contenthash as the chain stores it (EIP-1577): `0x` and whole bytes in hexadecimal, in either case, as ENS's `contenthash(bytes32)` returns them. Kept when the bytes name IPFS content, an IPNS key or DNS name, Swarm content or an Arweave transaction | The Site Owner Default, after `ownerDefault` |
| `records`: `ipfs` | `ipfs://<CID>`, `ipns://<key>` or `ipns://<domain>` to follow its DNSLink; never a path | The `content.ipfs` record |
| `records`: `bzz`, `arw` | `bzz://<64 hex digits>`, `ar://<43 characters of base64url>` | The `content.bzz`, `content.arw` record |
| `records`: `magnet`, `ethfs`, `web3` | `magnet:?xt=urn:btih:<40 hex or 32 base32 digits>` (or `urn:btmh:1220<64 hex digits>`), `eth://0x<40 hex digits>`, `web3://0x<40 hex digits>` (the bare address also parses) | The `content.magnet`, `content.ethfs` and `contentcontract` record |
| `records`: `https`, `http` | `https://host/path`, with no query, fragment or credentials, on the port of its scheme, not on this computer or a private network | The `content.https`, `content.http` record |
| `records`: `ddoc` | `sha256:<64 hex digits>` | The `content.ddoc` record |
| `records`: `ipv4`, `ipv6` | The address of a server on the public internet. Only a `NAMES_0_3` resolver may answer these | An address, used only when the reply holds no content |

- **A `link` record** is never taken from a resolver.
- **Content wins.** When a reply holds content records and addresses, the content is used and the addresses are left out.
- **Several `contentHash` records** load after `ownerDefault`, in the order the resolver gave them, each pointer once.
- **A `contentHash` is dropped** when it is empty (`0x`), has an odd number of digits or a stray character, is an `ipfs://` text (answer an `ipfs` record for that), holds the bytes of an `eth://` address, names a codec Orivon does not read, or is longer than 2048 characters. A resolver for a registry on a chain returns the bytes it read and writes no decoder.
- **The forms in the table** were read from Orivon's source at the synced commit, and no test here checks them against it (provisional).

A registry that stores EIP-1577 contenthashes returns them as a `contentHash` record. A registry that stores a CID returns an `ipfs` record or an `ownerDefault`.

## Which names reach your resolver

- **The namespace decides.** A tab that types `shop.acme` asks the installed resolvers whose `namespaces` hold `.acme`. `*` is every other name ([types-and-codes.md](types-and-codes.md#namespaces-and-net-servers)).
- **An installed resolver answers a tab.** `onTheFly` does not. It runs your page for its own site alone, with no install, so an `onTheFly` resolver never opens a `.acme` address in a tab. Leave `onTheFly` out unless you want that.
- **A name opens over https only.** A name under your namespace is refused over plain http: `http://shop.acme/` gives "This name opens only over https".
- **A site reached through a resolver offers nothing.** The browser cannot prove the name, so a site opened as `shop.acme` brings no integration, whatever its manifest holds ([publishing.md](publishing.md#offering-the-install-from-your-own-site)).

## Asking for other codes

A resolver that reads a chain, IPFS or another resolver lists the code in `uses`, `{ "code": "...", "why": "..." }`. Each row is a grant the person is shown when installing.

- **A row asks the whole code.** It cannot narrow one of its groups: a row for `ETH_NET_0_1` asks for reading and for sending transactions.
- **Ask the narrowest code that holds what you read.** `ETH_NET_0_1_READONLY` is the read-only profile. With `ETH_NET_0_1` the person is asked to allow broadcast, at a higher risk (Medium), for a resolver that never sends.
- **`why` is in the question, as your words.** The install and update questions show it under the grant it explains, as `<integration name> says: "<why>"`, so the person never reads it as the browser's. The Details page shows it too, under "Uses from your browser".

## Testing a resolver

- **`orivon-sdk test`** runs the official vectors of the code. A resolver has two, and one is live. They show that the page loads and answers well-formed calls, not that a name of yours resolves to the right place.
- **`orivon-sdk test --live`** also runs the live vector, which asks `resolve("vitalik.eth")`. The template's resolver refuses that name as `invalid`, so `--live` fails on it as it ships. Run `--live` only for a resolver that serves `.eth`, and assert your own names in your own test.
- **Your own test** calls `resolve` for a name of your table and checks the answer. [testing.md](testing.md#script-use-answers) shows how to hold the result to the Standard's shape with `checkResult`.

## Next

| Read | When |
|---|---|
| [Types and codes](types-and-codes.md) | You choose namespaces or declare a code of your own |
| [Testing](testing.md) | You write the test of your table |
| [Publishing](publishing.md) | You offer the resolver from a site |

---

[All docs](../INTEGRATIONS.md#documentation) · Previous: [<- Types and codes](types-and-codes.md) · Next: [Own codes ->](own-codes.md)
