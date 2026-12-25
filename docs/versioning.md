# Versioning and compatibility

For a developer deciding which SDK version and which Orivon to build against: what the SDK's version means, which Orivon it is synced to, how `check --target` reads the compatibility table, and what a newer or older Orivon changes.

| Question | Short answer | Section |
|---|---|---|
| Which SDK version do I have? | One version for all six packages, the root `package.json`'s | [The SDK's version](#the-sdks-version) |
| Is there a newer SDK? | An installed `orivon-sdk` opens each command with a line that says so, and what to run | [Updating the SDK](#updating-the-sdk) |
| Which Orivon is it built for? | One commit, named at the top of the README | [The Orivon it is synced to](#the-orivon-it-is-synced-to) |
| What does `check` judge against? | The newest entry of the compatibility table, or the target you name | [The compatibility table](#the-compatibility-table) |
| My Orivon is newer or older | Newer: use no field the SDK does not know. Older: `check --target` reports what it lacks | [Newer and older Orivon](#newer-and-older-orivon) |
| What changes at a release? | A re-sync from the public Orivon, and a new table entry | [What changes at a release](#what-changes-at-a-release) |

## The SDK's version

The six packages (`orivon-contracts`, `orivon-standards`, `orivon-integration`, `orivon-site`, `orivon-cli`, `orivon-sdk`) carry one version, the root `package.json`'s. `npm run check:version` fails when one differs.

- **While `orivonApiVersion` in the manifest is 0,** the SDK's version is 0.x.
- **This SDK version is on npm.** The `reproduce` line of a listing names it (`npx orivon-cli@<version>`), which runs that version.

## Updating the SDK

An `orivon-sdk` installed from npm asks npm whether a newer version of it is published. When one is, every command opens with one line on standard error that says what to run, here for a project that installed it with `npm install orivon-sdk`:

```
orivon-sdk 0.2.0 is on npm and this is 0.1.0: run npm install orivon-sdk@latest to update
```

- **When it asks.** At most once a day. The answer is kept in `orivon-sdk/update-check.json` of your cache folder: `$XDG_CACHE_HOME` or `~/.cache` on Linux, `~/Library/Caches` on macOS, `%LOCALAPPDATA%` on Windows. The command that asks waits for npm for 1.5 seconds at most. An npm that does not answer in time is asked again a day later, and until then the line names the version known before, if any.
- **What it sends.** One request, `GET https://registry.npmjs.org/-/package/orivon-sdk/dist-tags`, which names nothing of you or your project. Only a version such as `1.2.3` or `1.2.3-beta.1` is printed or kept.
- **When it never asks.** In a clone of this repository, whose `package.json` is private and never on npm (update a clone with git); when standard error is not a terminal (a pipe, a file, a script); in CI (`CI` set to anything but `false` or `0`); and when `ORIVON_SDK_NO_UPDATE_CHECK` or `NO_UPDATE_NOTIFIER` is set to anything but the empty text. `help`, `--version` and a wrong command line do not ask either.

What the line says to run follows where the running package is installed:

| Installed | The line says to run |
|---|---|
| In a project: the folder above `node_modules` holds a `package.json` | The project's package manager, from `packageManager` or the lock file: `npm install`, `pnpm add`, `yarn add` or `bun add`, then `orivon-sdk@latest`, with `--save-dev` (`--dev` for Yarn and Bun) when `devDependencies` lists `orivon-sdk` |
| By npx, with no install in the project | `npx orivon-sdk@latest`, in place of `npx orivon-sdk` |
| Anywhere else | The global install of npm, or of pnpm, Bun or Yarn when their global folder holds it |

## The Orivon it is synced to

Each SDK release is synced to exactly one Orivon commit. `npm run sync` copies everything the SDK takes from Orivon, nobody edits it by hand, and [`SOURCE.json`](../SOURCE.json) records it with a hash. [How the sync works](#how-the-sync-works).

Three places say which Orivon that is:

| Where | What it says |
|---|---|
| The line `Synced from Orivon ...` at the top of [`README.md`](../README.md) | The release version when the commit is one a `v<semver>` tag names, and `Orivon at <short sha> (no release)` otherwise |
| `SOURCE.json` | `commit` is the full commit. `published` says whether it is reachable from Orivon's public repository (from Orivon's release of integrations on, a release of the SDK refuses `false`) |
| `orivon-sdk doctor` | The row `Synced Orivon` |

Everything these pages say about the browser, such as the hostings, the refusals, the limits and the log lines, holds for that Orivon. An Orivon that differs may behave otherwise.

### How the sync works

The SDK never writes Orivon's rules a second time: it **copies** them from one exact Orivon commit, so `check`, `preview`, `test` and `hash` answer as the browser does. That copy is the *sync*.

| Copied from | Into | Used by |
|---|---|---|
| The capability API and integration types | `orivon-contracts` | your editor |
| How Orivon answers each path of an installed site | `orivon-cli` | `preview` |
| The official codes, their test vectors and their validator | `orivon-standards` | `test` |
| The manifest and install rules and the policy a site's pages are served under, read into a compatibility table | `orivon-standards` | `check` |
| The browser's bundle hash | `orivon-cli` | `build`, `hash`, `pack` |
| The Store site's listing reader | `orivon-cli` | `listing` |

- **You never run it.** Maintainers sync when Orivon changes ([CONTRIBUTING.md](../CONTRIBUTING.md#the-sync)).
- **A copied file is never edited by hand.** `npm run check:synced` fails on a change to one.

## The compatibility table

`packages/standards/generated/compat.json` holds one entry per Orivon commit the SDK was synced from, oldest first, only ever added to. An entry records what that Orivon enforces:

- the integration types, and the hostings it runs for each (`runnable`);
- how a declaration with no `hosting` is hosted;
- the official codes and the limits;
- the shape of the manifest and of each type, and the keys it accepts inside `capabilities`;
- the names and schemes it reserves;
- `developerMode`: whether it can load a folder from the computer.

`orivon-sdk check` reads the manifest against one entry, its target:

| You give | `check` targets |
|---|---|
| Nothing | The newest entry |
| `--target <commit>` | That entry: a commit, any prefix of at least 7 digits. A release version (`v0.1.0` or `0.1.0`) names an entry only when the table records one for it, and none does yet: `--target v0.1.0` is a usage error that lists the commits it holds |
| `orivon` in `orivon.json` | The same, for the project. `--target` overrides it |
| A name the table does not hold in `--target` | A usage error (exit 2) that lists the targets it does hold |
| A name the table does not hold in `orivon` | A problem of the project file (exit 1) that lists them too |

Against its target, `check` warns or refuses for:

- a type the target does not know (the browser skips the entry);
- a hosting it does not run for the type;
- a code it does not have, unless your manifest defines it;
- a field it does not know (the browser ignores it);
- a key inside `capabilities` it does not know, at any level (the browser refuses the whole manifest). An entry synced before the keys were recorded checks none, and `check` says so with a hint;
- on each `.html` and `.htm` page of the site, an inline script, an `on...=` attribute, an inline import map, and a script from another host while the entry's script sources admit the site's own files only: the policy a registered site's pages are served with runs none of them, so the page works until the person accepts the site and is dead after. Each is a problem with its page and line, and says to run `orivon-sdk build` again for a page of a folder a build wrote that the build can still fit, or to move the script into a file for any other; three of a kind on a page are shown, then one line counts the rest. What the page fitting cannot fit (`javascript:` addresses, a `<base>` outside the site, a script never closed) is a warning, and in a project with no build a page with no `<link rel="orivon-manifest">`, the only thing that makes Orivon look for the manifest, is a hint, given for three pages and then counted. An entry synced before the script sources were recorded checks no page, and `check` says so with a hint.

`dev` reads `developerMode` of the target. The newest entry has `true`, so `dev` prints the steps that load the folder in Orivon. When the target has `false`, `dev` says the Orivon has no Unpacked integrations and prints the from-source steps ([getting-started.md](getting-started.md)).

## Newer and older Orivon

- **An Orivon newer than the one the SDK is synced to.** The SDK cannot say what it does with a manifest it was not synced to. Orivon documents how a browser treats what it does not know:
  - a type it does not know is skipped with that entry;
  - a field of an entry it does not know skips that entry;
  - a top-level field it does not know is ignored, with a logged warning.

  Use a field of a newer Orivon only after the SDK is synced to an Orivon that has it.
- **An Orivon older than the entry you target** may lack a type, a hosting or a code that your manifest uses. `check --target` reports each. It may also lack Unpacked integrations (`developerMode` is `false` in its entry), and then the from-source path of `dev --recipe` is its way to run a folder.
- **The vendored runtime.** `init` copies `site/vendor/orivon-integration.js` into a project, and its first line carries the SDK version. `orivon-sdk doctor` warns when a project's copy differs from the SDK's own: copy it again after updating the SDK. The seven files of the visitor page that a site template copies into `site/orivon-gate/` are held the same way.

## What changes at a release

From Orivon's release of integrations on, a release re-syncs from Orivon's public repository, so that no published package carries a contract Orivon has not released, and adds an entry to the table. Until then the packages carry the pre-release Orivon's ([PRE-RELEASE.md](../PRE-RELEASE.md)).

| Step | What it is |
|---|---|
| Checks | `npm run check:published` |
| Build | The five packages that are TypeScript are built to JavaScript; `orivon-sdk` is JavaScript already |
| Proof | The release uses their tarballs alone (`npm run verify:packed`) before it publishes any |
| Publish | GitHub sends them to npm with provenance, so npm shows the commit and the workflow each came from |

[`CONTRIBUTING.md`](../CONTRIBUTING.md#releasing) says how a release runs, and [how a change is made](../CONTRIBUTING.md#making-a-change).

In Orivon's docs: [Integrations](https://github.com/OrivonBrowser/orivon-mvp/blob/0788d9210d3597cd7c00f4e3287f87054e37bc8d/docs/architecture/integrations.md), the rules for types, entries and grants that the compatibility table records.

---

[All docs](../README.md#documentation) · Previous: [<- Getting judged](getting-judged.md) · Next: [The command line ->](cli.md)
