# Getting judged

For a developer who wants a published integration to carry a Web3 Score level: the 1 to 4 scale, what an unrated integration shows, what the SDK reports about a level, and how to ask a provider for a verdict.

A Web3 Score provider is a service the person has turned on that publishes evaluations. Orivon's [provider page](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/docs/architecture/web3-score-provider.md) is the normative source for what follows, for the Orivon this SDK version is synced to. Nothing you write rates your own integration.

| Question | Answer |
|---|---|
| Who rates it? | A provider, or nobody |
| On what scale? | The `integration` scale, 1 to 4 |
| What if nobody did? | `Integration not rated`, and the integration is held at Level 2 |
| What is a verdict filed under? | An identifier made from the bundle hash |
| What does the SDK say? | `check --score-hints` prints hints, never a rating |
| How do you ask for one? | An issue on the provider's repository |

## The scale

An installed integration is rated on the `integration` scale, 1 to 4, judged as a website is.

| Level | Class |
|---|---|
| 1 | Web2 |
| 2 and 3 | Web2.5 |
| 4 | Web3 |

The meaning of each level is the one the provider's canonical page gives. The browser shows it as `Integration L<n>` with the provider's name. The level caps a page that rests on the integration, and it is the level the code-grant prompt shows beside an installed one.

## What is rated

A verdict is about one integration, filed under an identifier:

| The integration | Identifier |
|---|---|
| Installed with its site's bundle pinned (a page or a component of your folder) | `integration:<64 hex>#<declaration id>`: the bundle hash without `sha256:`, then the `id` of its manifest entry |
| Only data (`web3-score`, `catalogue`, `search`) | `integration:decl:<64 hex>`: the SHA-256 of its declaration as the browser's manifest reader returns it |

The bundle hash is the one `orivon-sdk hash` prints and `pkg-hash` lists. An installed site pins one bundle for all its integrations, so one hash gives every integration of the site a verdict. Every new version has a new hash and needs a new verdict.

**What is never read.** The level comes from the provider's file and the person's install record. Your declaration, manifest and answers are not read for it.

## When no provider has rated it

- **The browser shows** `Integration not rated`.
- **Orivon treats** a source no provider rated as Level 2: a page that rests on it is held at Level 2, and a Level 4 verdict puts no cap on it.
- **A provider that publishes no `integration` subject** leaves every third-party integration unrated.
- **Until a verdict exists,** your integration works, and is held at Level 2.

## What the SDK reports

`orivon-sdk check --score-hints` prints hints, never a rating:

| `check` finds | The hint says |
|---|---|
| An entry that declares `net` servers of its own | A provider rates an integration that reaches servers of its own at Level 3 at most |
| A project with no `listing.git` in `orivon-sdk.json` | A provider reads the source from it, and an integration with none is rated Level 1 at most |
| An entry that asks the browser for codes and reaches no server of its own | Eligible for Level 4 |

The hints say what the project's official provider documents as capping a level for an integration. The provider's own file is the only rating, and the hints do not change when it does. The provider's criteria are the provider's to state (provisional for this SDK version).

## Aiming for Level 4

- **Reach only through codes.** Declare the codes you call in `uses` (each with a `why`) and no `net` servers, so the browser stays the only party that touches the network.
- **Publish the source and a reproducible build.** A verdict is about exactly the bytes the bundle hash names. Put the source at `listing.git`, tag each release `v<version>`, keep the draft's `reproduce` line, and make `hash` and `pack` of that tag give the CID the Store lists ([publishing.md](publishing.md)).
- **Keep the integration small.** Write plain JavaScript to be read, with the page runtime copied unchanged: a provider reads what it rates.
- **Ship every change as a new version.** An update has a new hash, so ask again after each ([versioning.md](versioning.md) says what the SDK tracks for you).

## Ask for a verdict

This SDK version knows of no automatic intake: an integration is judged when a provider publishes an evaluation for its identifier.

To ask the project's official provider, open an issue on its repository, [web3-score-manager](https://github.com/OrivonBrowser/web3-score-manager). Name five things:

1. The package.
2. The version.
3. The bundle hash (`pkg-hash`).
4. The `git` address.
5. The tag.

The route is provisional: the provider defines its intake. This page lists what the issue needs and promises neither a verdict nor a date.

In Orivon's docs: [Web3 Score providers](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/docs/architecture/web3-score-provider.md), what a provider rates and how a level caps a page.

---

[All docs](../README.md#documentation) · Previous: [<- Publishing](publishing.md) · Next: [Versioning ->](versioning.md)
