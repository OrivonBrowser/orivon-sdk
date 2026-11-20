# Debugging

For a developer whose integration misbehaves in Orivon, this page says what the browser records about it, which log lines to look for, what each Health state means and what the install refusals you meet most mean.

It describes the Orivon this SDK version is synced to; the sources are linked where a line comes from.

## What reaches `orivon://report`

A hosted page's `console.warn` and `console.error` lines are written to the browser's log with the prefix `[orivon][integration-host <label>]`. The log holds a thousand lines for the whole browser, and a bug report made at `orivon://report` carries it. `console.log`, `console.info` and `console.debug` are never relayed.

**The budget, which is the one home of these numbers.** Each host may write 20 lines in a minute, each cut at 500 characters (a longer line ends in `...`). Past the budget the browser writes one line, `more lines of this page are left out until the minute ends`, and drops the rest. The constants are `HOST_CONSOLE_LINES_PER_MINUTE` and `HOST_CONSOLE_MESSAGE_LIMIT` in Orivon's [`host-console.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/src/main/integration-host/host-console.ts), and `@orivon/integration`'s `log` helper keeps to them: past 20 lines in a rolling minute it drops a line and, when the minute ends, writes `... <n> more lines dropped this minute`. A page that logs in a loop therefore never fills a report, and a line you need must be one of the first twenty.

So log what a person fixing the integration needs, once: `log.warn` for what you recovered from, `log.error` for what you could not. `log.debug` writes `console.log` and only with `debug: true`: use it in tests, never expect it in a report.

**`progress` is shown, not logged.** `progress(context, detail, fraction?)` goes to the loading screen of the page load the call serves, under your integration's name. It is plain text cut at 100 characters, at most a few lines a second, and only the latest is kept. It appears nowhere in `orivon://report`.

**Install and update trouble** is recorded as a problem note of the area `integration`, which the report lists with a code and a count. A host that crashes carries no area: the browser's supervisor writes the exit and its code to the log.

## The browser's log lines

Each template literal is as the Orivon this SDK version is synced to writes it. `<principal>` is the integration's name in the browser, `integration:<origin>#<declarationId>`.

| Line | When |
|---|---|
| `[integrations] <name> failed its tests for <code>: <function> <reason>[; <function> <reason>]` | At install, a vector of a code failed. [`conformance-at-install.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/src/main/integrations/conformance-at-install.ts). `orivon-sdk test` prints the same line. |
| `[use] <asker> <method> <asked> failed: <code>: <message>` | A call through `use` ended in an error (`invalid`, `unavailable`, `limit`, `denied`, `timeout`); the message is cut at 300 characters. [`use.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/src/broker/transport/dispatch/use.ts) |
| `[integration-host] <principal> is failing: <words>` | Three strikes in ten minutes made it Failing. [`lifetime-manager.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/src/main/integration-host/lifetime-manager.ts) |
| `[integration-host] <principal>: its implementation of <code> lacks <functions>, so <code> is not routed to it` | The page provided the code without every function the Standard defines. |
| `[integration-host] <principal>: its background run ended` and ` (<failure>)` when it failed | A `background` integration stopped. |
| `[orivon][integration-host <label>] the renderer died: <reason> (exit <code>)` | The hidden page crashed. [`host-view.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/src/main/integration-host/host-view.ts) |

A strike is a missed deadline, a result that is not the shape the Standard defines, or a stop the supervisor had to undo. A clean answer clears them. While an integration is Failing the browser leaves it out of the order of providers for a minute, then lets one call through.

## Health states

The Integrations page shows one state for each row, as [`model.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/src/renderer/pages/integrations/model.ts) words them:

| State | Meaning |
|---|---|
| `Working` | The host is up and answering. |
| `Starting` | The host is starting. |
| `Off` (or the reason it gives) | The integration is switched off, by the person or by the browser (`Turned off by Orivon: <reason>`). |
| `Needs setup: <reason>` | Something the integration needs is missing. When the host could not start the row shows the reason alone. A fifth live host being refused is one such reason. |
| `Needs your OK: <reason>` | The integration waits for something the person must allow. |
| `Failing: <reason>` | Three strikes in ten minutes; the reason names them. |

## Install refusals you meet most

The install runs the plan before it asks the person, and a refusal leaves no row, record or file. `orivon-sdk check` finds most of these first. Words are the browser's, from [`install-refusals.ts`](https://github.com/OrivonBrowser/orivon-mvp/blob/53b541ee769f4cc83f3c22ab501c5cb84cb27747/src/main/integrations/install-refusals.ts), with `<...>` for what varies.

| The browser says | What it means and what to do |
|---|---|
| `This version of Orivon cannot run <type> integrations yet.` | The targeted Orivon does not run that type, or that hosting of it. `check --target` warns; choose another hosting or Orivon ([versioning.md](versioning.md)). |
| `<name> names no page to run, so it cannot be added.` | A page integration has no `entry`, or it names a file the site lacks. |
| `These integrations would need each other, so none of them could start: <a> needs <b>.` | The `uses` of your integrations form a loop. Remove one `uses`. |
| `<code> is defined for <kind> integrations, not for <a type>.` | `codes` holds a code of another kind ([types-and-codes.md](types-and-codes.md)). |
| `Orivon answers <code> itself. No integration can provide it.` | A `core` code is in `codes`. |
| `<code> names no definer, so only Orivon can define it. A site defines its own code as <code>@<host>.` | A code you define needs `@<host>`. |
| `<code> can be defined only by <definer>, and this site is <host>.` | The definer is not the site's own host. For an unpacked folder, it is the host the Unpacked card shows. |
| `<code> is one of Orivon's own codes. A site cannot define it.` | A `standard` entry names an official code. |
| `<namespace> is a name the network, Orivon or a country's two-letter code already uses, so no name resolver can claim it.` | Choose another top-level domain; `check` refuses the reserved ones. |
| `<namespace> is not a name Orivon can route. It starts with a letter, holds only letters, digits and hyphens, and does not end in a hyphen.` | The namespace grammar. |
| `<scheme> is not an address scheme an integration can serve here: the internet or Orivon already uses it.` | A reserved scheme; `check` refuses it too. |
| `<scheme>: links open in the browser through <by>, which serves <scheme>:// addresses, so no app can take them.` | Another integration already serves it. |
| `<origin> does not offer any integrations.` and `<origin> does not offer an integration called <id>.` | The manifest has none, or no entry with that `id`. |
| `<origin> cannot offer integrations: its address cannot name a publisher.` | The site's address is not one a publisher can be named from. |
| `Integrations cannot be added in a private window. Add them in a normal window.` | Install from a normal window. |

A vector that fails is not a refusal of the plan but a failed check, and prints the `[integrations] ... failed its tests` line. A file the manifest does not list is a missing asset: run `orivon-sdk hash`. [traps.md](../skills/orivon-integration/traps.md) lists the mistakes this repository's own tests have shown.
