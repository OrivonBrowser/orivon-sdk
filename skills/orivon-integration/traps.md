# Traps

For an agent that has met an unexpected refusal or a silent wrong result while writing an Orivon integration, this page lists the mistakes this SDK's own tests and checks have shown, each with what you see and what to do.

Each row holds for the Orivon this SDK version is synced to; the browser's own words for an install refusal are in `docs/debugging.md` of your clone of the SDK.

## The folder and its hash

| Trap | What you see | What to do |
|---|---|---|
| An edit under `site/` with no `hash` after it | `check` only warns `<file> is in the site folder but not in assets`; `hash --check` and `pack` say `assets is not the list of files the site folder holds`, and the Unpacked card shows another `Bundle sha256:` than the one you printed | Run `orivon-sdk hash`, then Reload on the card |
| Two files whose names are one file once case and Unicode fold (`Same.js` and `same.js`) | `hash` says `paths collide under percent-decoding/case/Unicode folding with "Same.js" -- this bundle cannot have one identity across platforms` | Rename one: a bundle is the same on every platform, and a case-folding disk would lose one |
| A dot-file or a dot-folder in `site/` | Nothing: it is never bundled, and `.well-known/` is the only dot-folder that is | Rename a file the page needs |
| `out` inside `site/`, a folder named `node_modules`, a name with `:`, `\`, a trailing dot or a device name such as `CON.txt` | `hash` names the path and refuses | Keep `out` beside `site/`; rename the path |
| A hand edit of `site/vendor/orivon-integration.js` | `doctor` warns that the runtime differs from the SDK's own copy | Copy the SDK's again; put your code in your own files |
| A hand edit of `assets[]` or of the ddoc | The next `hash` rewrites it, and a wrong one fails `hash --check` | Never edit them |
| A rebuilt `.wasm` with the old `hash` in its entry | `check` compares the entry's `hash` with the file and refuses | Run `hash`: it writes the SHA-256 of the module alone into the entry |

## The page

| Trap | What you see | What to do |
|---|---|---|
| `provide` of a code the entry does not declare, or of a function the Standard does not define | `invalid` at load, in the test host and in the browser | Declare the code in the entry first; match the Standard's function names |
| A provided code that lacks a function of its Standard | `[integration-host] <principal>: its implementation of <code> lacks <functions>, so <code> is not routed to it` | Provide every function the Standard defines |
| A result whose shape is wrong (a record `type` the Standard does not list, such as `ip4`) | The test host passes; the browser answers `invalid` and counts a strike | Assert it with `checkResult(spec, answer)` in your own test |
| Three wrong answers or missed deadlines in ten minutes | The row is `Failing`, and is left out of the order for a minute | Fix the function; log the cause once |
| A page that calls `provide` after slow work | A call whose deadline comes first ends `timeout`, and the log says `the call's deadline came while the integration's host was still starting` or `the call's deadline came before the integration's document called provide for this code`; three seconds after the host connected with no `provide`, `unavailable` | Call `provide` for every code at load, and do the slow work inside the functions |
| `console.log` to find a bug | Nothing reaches `orivon://report`: only `console.warn` and `console.error` are relayed, 20 lines a minute | Use `log.warn` or `log.error`, once, with what a person needs |
| A `progress` line over 100 characters, or a loop of them | Cut at 100 characters, and only the latest is kept | Short plain text, a few times at most |
| `fetch`, a WebSocket or another origin in a script | Works in Node, is refused in the browser | Go through `net` (only for a type that reaches the network) or through codes |
| An inline module script that imports a relative file | Fails in Node | Put the imports in a file of the site and load that file with `src` |
| `context.use(code)` for a code the entry does not list in `uses`, or one the person did not grant | `null`, or a refusal; the test host grants nothing | Add the `uses` row with a `why`; handle `null` |

## The codes and the names

| Trap | What you see | What to do |
|---|---|---|
| A code of your own with no `@<host>` | `<code> names no definer, so only Orivon can define it` | Write it `CODE@<host>`, the site's own host |
| A defined code in an unpacked folder | `<code> can be defined only by <definer>, and this site is <host>` | The host is the one the card shows while the folder is loaded; you write your own host when you publish (`docs/own-codes.md`) |
| A top-level domain such as `.test`, `.example`, `.local`, `.orivon`, or a two-letter code | `<namespace> is a name the network, Orivon or a country's two-letter code already uses` | Choose another; `check` refuses these first |
| A second folder loaded with the `id` of one already added (a copy of a project folder, or two projects given the same `--package`) | The card says `<host> cannot add the package <id>: <host of the first> added a package of that name to this browser first, and only it may add to it or update it. Remove that package to free the name.` | Give each folder its own package name (`init --package`), or press Remove on the first card |
| A node or resolver of your own that sets `onTheFly` and uses a code your site defines | The page is answered `null` until the person adds the site's `standard` entry: the browser holds no definition of the code before | Test it as installed; `onTheFly` runs for codes the browser itself describes (`docs/own-codes.md`) |
| A manifest `id` starting with `orivon.`, or whose first label is a number | `check` refuses the first; the Store's publish page refuses the second | Use a reverse-DNS name of your own, such as `com.acme.names` |
| A type, hosting or field the targeted Orivon does not know | The browser skips the entry or ignores the field; `check --target` warns | Read the warning; target the Orivon the person runs |
| Two entries whose `uses` need each other | `These integrations would need each other, so none of them could start` | Remove one `uses` |

## The listing

| Trap | What you see | What to do |
|---|---|---|
| A listing key the Store's reader does not know, or a listing over 24,575 bytes | `listing` prints the field and refuses; the draft stays | Fix the project file; never trim by hand |
| A `listing.git` that is empty | A provider rates the integration Level 1 at most | Ask the person for the public repository |
| A `listing.git` in ssh form (`git@github.com:acme/names.git`), or a placeholder (`example.com`, `example.org`, the template's `replace-with-your-repository`) | A warning: only someone the host knows can clone an ssh address, and a placeholder clones nothing; an address that is no `https://` repository address is a problem in every command | Ask the person for the `https://` address of the public repository |
| `listing` after an edit that `pack` did not see | `out/pack.json: was written for another state of the site folder`, with both hashes | Run `hash`, `pack` and `listing` again; raise `version` if the bundle was listed before |
| Waiting for a Web3 Score level | `Integration not rated`, held at Level 2 | Nothing is owed to you; the verdict is a provider's (`docs/getting-judged.md`) |
