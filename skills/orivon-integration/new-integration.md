# Starting a new integration

For an agent that is asked to write an Orivon integration from nothing, this page gives the order of the work and the decisions to take with the person before the first file is written.

It holds for the Orivon this SDK version is synced to (`orivon-sdk doctor`, row `Synced Orivon`). The long form of each step is `docs/getting-started.md` in your clone of the SDK.

## 1. Decide the type with the person

Ask what the integration supplies, then take the type from `docs/types-and-codes.md`: the table says what each of the eighteen supplies, what its entry must declare and how it is hosted by default. `orivon-sdk init <dir>` with no `--template` exits 2 and lists the templates this SDK version holds.

- A template exists only for some types. For a type with none, start from the nearest template and change the entry's `type` and its members by `docs/manifest.md`; `check` then names what the type needs.
- A type that is only data (`web3-score`, `catalogue`, `search`) has no script to test: its work is the declaration.
- A type that reaches the network (a network node, a tunnel, a protocol, data gathering) asks the person for that reach at install. Say so before writing it.
- Two questions only the person can answer: the package name (`id` of the manifest, such as `com.acme.names`, never starting with `orivon.`, and one no other folder or site in their browser has added: a second folder with the same one is refused) and what the integration is called.

## 2. Scaffold

```bash
orivon-sdk init <dir> --template <name> --package <id> --name "<text>" [--namespace <.tld>] [--codes <CODE>]
```

Pass every answer as a flag, and `--yes` so nothing waits on standard input: a question no flag answers takes the next line of a pipe, or its default, and the default package name, `com.acme.` and the folder's name, is not the person's. `init` writes the project, copies the page runtime into `site/vendor/`, runs `hash` and prints the next three commands. It refuses a folder that is not empty and writes nothing in that case.

## 3. Edit only what is yours

| You edit | You never edit |
|---|---|
| `site/*.js`, `site/index.html`, `site/icon.svg` | `site/vendor/orivon-integration.js` |
| The manifest's `id`, `name`, `version`, the entry's `id`, `name`, its type members, `uses`, `onTheFly` | `assets[]`, each module's `hash` and `site/.well-known/orivon-ddoc.json` (`hash` writes them) |
| `orivon-sdk.json`, `README.md`, `test/` | Anything under `packages/` or `SOURCE.json` of the SDK's own repository |

Every code the entry provides is named in the entry (`codes`, `namespaces`, `schemes`, `kinds` by type) and has a function per function of its Standard. A code that is not official is written `CODE@host`, where the host is the site's own; `docs/own-codes.md` says how to declare one, and `docs/name-resolvers.md` what a resolver's answer must hold.

For each code the page calls, add a `uses` row with a `why` of one plain line, for the narrowest profile that holds what is read (`ETH_NET_0_1_READONLY` to read a chain). The person reads the `why` under that grant in the install and update questions, quoted as your integration's words, and on its Details page.

A library (a hash function, an ABI coder) is a file of `site/`: copy its browser-ready ES module next to the page (`site/vendor/keccak.js`), import it by a relative path and run `hash`. The page may fetch nothing else.

## 4. Loop

`orivon-sdk check`, then `test`, then your own tests ([testing.md](testing.md)), then `hash`. Repeat until `check` prints `0 problems` and `test` prints no failure. A warning is read, not ignored: `check` warns for what the browser ignores or skips.

## 5. Rewrite the template's words

A template's README and the `listing.description` of `orivon-sdk.json` are written for the template. Rewrite both for this integration before handing it over: the README says what it does, who runs it and what it keeps, and the description goes into the Store draft as written.

## 6. Show the person

Say what was built in the person's words, name the one thing that cannot be tried without the browser (a component, or anything that needs the real network), and give the path to try it: the Unpacked view of Integrations, or the from-source recipe, as `orivon-sdk dev` prints it. Publishing is the person's: [publishing.md](publishing.md).
