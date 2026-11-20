# The orivon-integration skill

For a developer who uses Claude Code and wants it to write, test and prepare Orivon integrations with the SDK, this page says what the skill holds and how to install it.

The skill is a folder of Markdown pages: `SKILL.md` (the model and the rules that bite, under sixty lines), `new-integration.md`, `testing.md`, `publishing.md` and `traps.md`. It carries no code. It names the pages under `docs/` of your clone of the SDK for the long form (`docs/getting-started.md`), by their path and never by a link, so a copy works outside it, and says which Orivon it holds for in each page.

## Install

Copy the folder into your project's `.claude/skills/`. From a clone of this repository:

```bash
mkdir -p .claude/skills
cp -r path/to/orivon-sdk/skills/orivon-integration .claude/skills/
```

Until the packages are on npm, `npm install -g @orivon/sdk` fails: link the command line from the clone instead (`npm ci && npm link --workspace @orivon/sdk`). The link puts `orivon-sdk` on the PATH, but the skill is not in the global `node_modules`: it stays in the clone, at `skills/orivon-integration`, so copy it from there as above.

Once the package is published, the same folder is inside the installed package, at `$(npm root -g)/@orivon/sdk/skills/orivon-integration`:

```bash
mkdir -p .claude/skills
cp -r "$(npm root -g)/@orivon/sdk/skills/orivon-integration" .claude/skills/
```

The project that `orivon-sdk init` writes does not copy it for you: a skill is the developer's choice. Claude Code loads it when a task matches the `description` in `SKILL.md`, such as writing an integration, running `orivon-sdk`, or reading a failed `check`.

## Keeping it right

The skill's pages are held to the same check as the docs: `npm run check:docs-links` fails on a link that does not resolve and on a link to Orivon's repository that names a path this SDK version does not know. When the SDK is synced to another Orivon, re-read each page's rules against `docs/versioning.md` of the clone and copy the folder again.

Each page says which scope it bounds: the Orivon this SDK version is synced to. A fact that depends on the browser a person runs is a fact about that browser, not about the SDK.
