# Debugging

For a developer whose integration misbehaves in Orivon: what the browser records about it, which log lines to look for, what each Health state means, and what the install refusals you meet most say.

Everything here describes the Orivon this SDK version is synced to. The source of each line is linked where it appears.

## What reaches `orivon://report`

A bug report made at `orivon://report` carries the browser's log, which holds a thousand lines for the whole browser.

| What | Reaches the report? |
|---|---|
| `console.warn` and `console.error` of a hosted page | Yes, in the log with the prefix `[orivon][integration-host <label>]` |
| `console.log`, `console.info`, `console.debug` | Never relayed |
| Install and update trouble | Yes, as a problem note of the area `integration`, listed with a code and a count |
| A host that crashes | In the log, with no area: the browser's supervisor writes the exit and its code |

### The relay budget

These numbers are `HOST_CONSOLE_LINES_PER_MINUTE` and `HOST_CONSOLE_MESSAGE_LIMIT` in Orivon's [`host-console.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/9040ed78d101500204f787439f3a20a3fb7e36d5/src/main/integration-host/host-console.ts).

| Limit | Value |
|---|---|
| Lines per host | 20 lines in a minute |
| Length of a line | 500 characters; a longer line ends in `...` |
| Past the budget | The browser writes one line, `more lines of this page are left out until the minute ends`, and drops the rest |

`@orivon/integration`'s `log` helper keeps to the same budget. Past 20 lines in a rolling minute it drops a line and, when the minute ends, writes `... <n> more lines dropped this minute`, which the browser lets through once a minute past its own budget.

A line you need must be one of the first twenty of its minute.

### What to log

Log what a person fixing the integration needs, once.

| Helper | Writes | Use it for |
|---|---|---|
| `log.warn` | `console.warn` | What you recovered from |
| `log.error` | `console.error` | What you could not recover from |
| `log.debug` | `console.log`, and only with `debug: true` | Tests: never expect it in a report |

When a function throws anything but `refuse(...)`, the helper writes `<CODE>.<function> failed: <message>` in a folder loaded in Unpacked, and `<CODE>.<function> failed: threw <error name>` (such as `TypeError`) in an installed integration, whose message may hold a name a person looked up.

### `progress` is shown, not logged

`progress(context, detail, fraction?)` goes to the loading screen of the page load the call serves, under your integration's name. It is plain text cut at 100 characters, at most a few lines a second, and only the latest is kept. It appears nowhere in `orivon://report`.

## The browser's log lines

`<principal>` is the integration's name in the browser, `integration:<origin>#<declarationId>`. The report hides every address in a line but its scheme and the last label of its host, except the host an unpacked folder is served at: that stays whole, with the entry's `id` after it, such as `integration:https://names-site-9fd42aa0.unpacked.invalid#names`. It is the host the Unpacked card shows, so a line is matched to its card.

| Line | Means |
|---|---|
| `[integrations] <name> failed its tests for <code>: <function> <reason>[; <function> <reason>]` | At install, a vector of a code failed. Source: [`conformance-at-install.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/9040ed78d101500204f787439f3a20a3fb7e36d5/src/main/integrations/conformance-at-install.ts). `orivon-sdk test` prints the same line. |
| `[use] <asker> <method> <asked> failed: <code>: <message>` | A call through `use` ended in an error: `invalid`, `unavailable`, `limit`, `denied` or `timeout`. The message is cut at 300 characters. Source: [`use.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/9040ed78d101500204f787439f3a20a3fb7e36d5/src/broker/transport/dispatch/use.ts) |
| `[integration-host] <principal> <code>.<function> failed (<kind>)`, and `: <words>` when there are words | A call to your integration ended in an error (at most 20 such lines a minute for each host). `<kind>` is `invalid`, `unavailable`, `limit` or `timeout`. `<words>` is the text of your `refuse(...)` or thrown error on one line of at most 2,048 characters, **only for a folder loaded in Unpacked**: an installed integration's line ends at the kind, because that text may hold a name a person looked up. For a call the browser ended, any integration gets the browser's words: `the integration did not answer before the call's deadline`, `the integration has not provided this code: its document did not call provide for it`, `too many calls in flight on this host`. A failure of the browser's own reads `use(<codes>) failed (<kind>)` or `call of <code>.<function> failed (<kind>)` |
| An `[integration-host]` line whose principal ends `#<id>.under-test` | The install's check of the integration, run in a host of its own before anything is written: not the installed integration |
| `[integration-host] <principal> use(<code>) -> null: <reason>` | A call to `use` answered `null`: `not granted`, or `unavailable, nothing answers this code` |
| `[integration-host] <principal> tunnel connection to <kind> failed (<code>): <reason>` | A tunnel's code refused a connection or did not answer in time. The kind, the code and the reason are in [the tunnel template](../templates/tunnel/README.md#when-connections-fail) |
| `[integration-host] <principal> is failing: <words>` | Three strikes in ten minutes made it Failing ([strikes](#strikes)). Source: [`lifetime-manager.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/9040ed78d101500204f787439f3a20a3fb7e36d5/src/main/integration-host/lifetime-manager.ts) |
| `[integration-host] <principal>: its implementation of <code> lacks <functions>, so <code> is not routed to it` | The page provided the code without every function the Standard defines: provide all of them. |
| `[integration-host] <principal>: its background run ended`, and ` (<failure>)` when it failed | A `background` integration stopped |
| `[orivon][integration-host <label>] the renderer died: <reason> (exit <code>)` | The hidden page crashed. Source: [`host-view.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/9040ed78d101500204f787439f3a20a3fb7e36d5/src/main/integration-host/host-view.ts) |

### Strikes

A strike is a missed deadline, a result that is not the shape the Standard defines, or a stop the supervisor had to undo. A clean answer clears the strikes. Three in ten minutes make the integration Failing, and while it is Failing the browser leaves it out of the order of providers for a minute, then lets one call through.

## Health states

The Integrations page shows one state for each row, as [`model.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/9040ed78d101500204f787439f3a20a3fb7e36d5/src/renderer/pages/integrations/model.ts) words them:

| State | Meaning |
|---|---|
| `Working` | The host is up and answering |
| `Starting` | The host is starting |
| `Off` (or the reason it gives) | The integration is switched off, by the person or by the browser (`Turned off by Orivon: <reason>`) |
| `Needs setup: <reason>` | Something the integration needs is missing. When the host could not start, the row shows the reason alone. A fifth live host being refused is one such reason |
| `Needs your OK: <reason>` | The integration waits for something the person must allow |
| `Failing: <reason>` | Three strikes in ten minutes; the reason names them. A tunnel's reason says why its connections failed ([tunnel template](../templates/tunnel/README.md#when-connections-fail)) |

## Install refusals you meet most

The install runs the plan before it asks the person, and a refusal leaves no row, record or file. `orivon-sdk check` finds most of these first.

The words are the browser's, from [`install-refusals.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/9040ed78d101500204f787439f3a20a3fb7e36d5/src/main/integrations/install-refusals.ts), with `<...>` for what varies.

| The browser says | What it means and what to do |
|---|---|
| `This version of Orivon cannot run <type> integrations yet.` | The targeted Orivon does not run that type, or that hosting of it. `check --target` warns: choose another hosting or Orivon ([versioning.md](versioning.md)) |
| `<name> names no page to run, so it cannot be added.` | A page integration has no `entry`, or it names a file the site lacks |
| `These integrations would need each other, so none of them could start: <a> needs <b>.` | The `uses` of your integrations form a loop: remove one `uses` |
| `<code> is defined for <kind> integrations, not for <a type>.` | `codes` holds a code of another kind ([types-and-codes.md](types-and-codes.md)) |
| `Orivon answers <code> itself. No integration can provide it.` | A `core` code is in `codes` |
| `<code> names no definer, so only Orivon can define it. A site defines its own code as <code>@<host>.` | A code you define needs `@<host>` |
| `<code> can be defined only by <definer>, and this site is <host>.` | The definer is not the site's own host. For an unpacked folder, it is the host the Unpacked card shows |
| `<code> is one of Orivon's own codes. A site cannot define it.` | A `standard` entry names an official code |
| `<namespace> is a name the network, Orivon or a country's two-letter code already uses, so no name resolver can claim it.` | Choose another top-level domain: `check` refuses the reserved ones |
| `<namespace> is not a name Orivon can route. It starts with a letter, holds only letters, digits and hyphens, and does not end in a hyphen.` | The namespace grammar: `check` refuses it too ([types-and-codes.md](types-and-codes.md#namespaces-and-net-servers)) |
| `<scheme> is not an address scheme an integration can serve here: the internet or Orivon already uses it.` | A reserved scheme: `check` refuses it too |
| `<scheme>: links open in the browser through <by>, which serves <scheme>:// addresses, so no app can take them.` | Another integration already serves it |
| `<origin> does not offer an integration called <id>.` | No entry of the manifest has that `id` |
| `<origin> cannot offer integrations: its address cannot name a publisher.` | The site's address is not one a publisher can be named from |
| `<origin> cannot add the package <name>: <holder> added a package of that name to this browser first, and only it may add to it or update it. Remove that package to free the name.` | Another folder or site already holds your manifest's `id`: give each folder an `id` of its own, or remove the first ([testing.md](testing.md#try-it-in-orivon)) |
| `Integrations cannot be added in a private window. Add them in a normal window.` | Install from a normal window |

## Add from a site refusals

"Add from a site..." checks the typed address, then reads the site's `/.well-known/orivon.json`. The words are:

| The page says | What to do |
|---|---|
| `That is not the address of a site. Type a name such as bisq.eth, or an https address.` | Type a name or an `https` address, with no user name or blank |
| `<scheme>:// addresses cannot name a publisher, so no integration can be added from one. Type a name such as bisq.eth, or an https address.` | An `ipfs://<cid>` address names content, not a publisher: type the site's name |
| `Orivon could not read what <origin> offers: <reason>` | The manifest does not parse, as `<reason>` says, such as `assets[1] duplicates entry: "index.html"`: run `orivon-sdk check` on the folder and open `<origin>/.well-known/orivon.json` |
| `<origin> does not offer any integrations.` | The site has no manifest, or its manifest lists no integration |
| `<name> is added already.` | An integration with that `id` is in this browser: remove its row before you add it again |

A vector that fails does not refuse the plan. It is a failed check, and it prints the `[integrations] ... failed its tests` line.

A file the manifest does not list is a missing asset: run `orivon-sdk hash`. [traps.md](../skills/orivon-integration/traps.md) lists the mistakes this repository's own tests have shown.

---

[All docs](../README.md#documentation) · Previous: [<- Testing](testing.md) · Next: [Publishing ->](publishing.md)
