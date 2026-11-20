# Before the release

**Integrations are not in a public Orivon release yet.** Until they are, this SDK and the Orivon that runs
integrations are shared privately, with the people writing the first ones. This page says how to work in that
period. It is deleted at the release: `npm run check:published` refuses a release while it exists.

## What you need

| What | Where | Why |
|---|---|---|
| This SDK | this repository | The `orivon-sdk` command line, the templates and the docs |
| The pre-release Orivon | the private Orivon repository you were invited to | The only Orivon that runs integrations and loads a folder |
| Node 22.18 or newer, and git | your computer | Both run from source |

## Set up, once

**1. Accept both invitations** on GitHub: this repository, and the pre-release Orivon repository.

**2. Run the pre-release Orivon from source.**

```bash
git clone <the pre-release Orivon repository> orivon
cd orivon
npm ci
npm run dev -- --user-data-dir=../orivon-profile
```

The named folder keeps a profile of its own across launches, apart from any Orivon you have installed. Orivon's
README, section Run from source, has the details.

**3. Link the SDK's command line** from a clone of this repository.

```bash
git clone <this repository> orivon-sdk
cd orivon-sdk
npm ci
npm link --workspace @orivon/sdk
```

**4. Tell the SDK where Orivon is**, then check both.

```bash
export ORIVON_MVP_ROOT=/path/to/orivon
orivon-sdk doctor
```

`doctor` prints one row per check. The `Orivon` row warns when your Orivon is too old for the SDK, and
`Unpacked integrations` says whether the SDK's Orivon can load a folder.

**5. Turn on Unpacked integrations** in Orivon: Settings > Developer. From then on, Integrations > Unpacked >
`Add folder...` loads a project's `site/` folder. [Getting started](docs/getting-started.md) takes you from there.

## Keep the two in step

The SDK copies Orivon's rules from one Orivon commit ([the sync](README.md#where-the-rules-come-from-the-sync)). The
line `Synced from Orivon at <commit>` at the top of the [README](README.md) names it. Run that commit of Orivon or a
newer one: when you pull this repository, pull Orivon too, and run `orivon-sdk doctor` again.

## What is different until the release

| | Until the release | From the release |
|---|---|---|
| **Links into Orivon's repository** | Name the synced commit, which the public repository does not hold yet, so GitHub answers 404. Read the file in your clone: `git -C orivon show <commit>:<path>` | Open on GitHub |
| **[`SOURCE.json`](SOURCE.json)** | Says `"published": false`, for the same reason | The SDK is synced from public Orivon; a release refuses anything else |
| **Installing the SDK** | `npm link` from a clone (step 3). A project links the libraries the same way, as its README says | `npm i -g @orivon/sdk`, and the `npx @orivon/sdk` of a listing's `reproduce` line, work |
| **Publishing** | The Store does not take listings yet (*provisional*). `orivon-sdk listing` already checks a draft with the Store's own reader: stop there | [Publishing](docs/publishing.md) applies |

Both repositories stay private until the release.

## Problems

- **The SDK or its docs:** open an issue in this repository.
- **Orivon itself:** open `orivon://report` in Orivon, which gathers what is needed to debug it.
