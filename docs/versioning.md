# Versioning and compatibility

For a developer deciding which SDK version and which Orivon to build against, this page says what the SDK's version means, which Orivon it is synced to, how `check --target` reads the compatibility table, and what a newer or older Orivon changes.

## The SDK's version

The four packages (`@orivon/contracts`, `@orivon/standards`, `@orivon/integration`, `@orivon/sdk`) carry one version, the root `package.json`'s, and `npm run check:version` fails when one differs. While `orivonApiVersion` in the manifest is 0, the SDK's version is 0.x. This SDK version is not published: the version in the package files is a placeholder, and the `reproduce` line of a listing names it (`npx @orivon/sdk@<version>`), which works once that version is on npm.

## The Orivon it is synced to

Each SDK release is synced to exactly one Orivon commit. Everything the SDK takes from Orivon (the capability API types, the integration types, the official Standard modules and their runner, the bundle hash, and the Store's listing reader) is copied from that commit by `npm run sync`, never edited, and recorded with a hash in [`SOURCE.json`](../SOURCE.json). Three places say which Orivon that is:

- the line `Synced from Orivon ...` at the top of [`README.md`](../README.md), which shows the release version when the commit is one a `v<semver>` tag names, and `Orivon at <short sha> (no release)` otherwise;
- `SOURCE.json`, where `commit` is the full commit and `published` says whether it is reachable from Orivon's public repository (a release refuses `false`);
- `orivon-sdk doctor`, on the row `Synced Orivon`.

Everything these pages say about the browser, such as the hostings, the refusals, the limits and the log lines, holds for that Orivon. An Orivon that differs may behave otherwise.

## The compatibility table

`packages/standards/generated/compat.json` holds one entry per Orivon commit the SDK was synced from, oldest first, only ever added to. An entry records what that Orivon enforces: the integration types, the hostings it runs for each (`runnable`), how a declaration with no `hosting` is hosted, the official codes, the limits, the shape of the manifest and of each type, the names and schemes it reserves, and `developerMode`, whether it can load a folder from the computer.

`orivon-sdk check` reads the manifest against one entry, its target:

- with no option it targets the newest entry;
- `--target <commit|version>` names another: a commit (any prefix of at least 7 digits) or a release version (`v0.1.0` or `0.1.0`) the table holds;
- `orivon` in `orivon-sdk.json` sets the same for the project, and `--target` overrides it;
- a name the table does not hold is a usage error (exit 2) that lists the targets it does.

Against its target, `check` warns or refuses for a type the target does not know (the browser skips the entry), a hosting it does not run for the type, a code it does not have unless your manifest defines it, and a field it does not know (the browser ignores it). `dev` reads `developerMode` of the target: when it is false, `dev` says the Orivon has no Unpacked integrations and prints the from-source steps ([getting-started.md](getting-started.md)).

## Newer and older Orivon

- **An Orivon newer than the one the SDK is synced to.** The SDK cannot say what it does with a manifest it was not synced to. What Orivon documents is how a browser treats what it does not know: a type it does not know is skipped with that entry, a field of an entry it does not know skips that entry, and a top-level field it does not know is ignored with a logged warning. Use a field of a newer Orivon only after the SDK is synced to an Orivon that has it.
- **An Orivon older than the entry you target** may lack a type, a hosting or a code that your manifest uses. `check --target` reports each. An older Orivon has no Unpacked integrations, and the from-source path of `dev --recipe` is its way to run a folder.
- **The vendored runtime.** `site/vendor/orivon-integration.js` is copied into a project by `init` and carries the SDK version in its first line. `orivon-sdk doctor` warns when a project's copy differs from the SDK's own; copy it again after updating the SDK.

## What changes at a release

A release re-syncs from Orivon's public repository, so that no published package carries a contract Orivon has not released, and adds an entry to the table. `npm run check:published` and the strict form of `check:public-words` are the release's own checks, and the release builds the four packages to JavaScript and uses their tarballs alone (`npm run verify:packed`) before it publishes any; the [README](../README.md) says how. [`CONTRIBUTING.md`](../CONTRIBUTING.md) says how a change is made.
