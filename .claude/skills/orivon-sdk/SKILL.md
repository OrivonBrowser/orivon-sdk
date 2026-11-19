---
name: orivon-sdk
description: Use when working in this repository on a template, a docs page, a guard, the command line or the skill itself, and when asked to write an Orivon integration from here. Points at the skill that holds the integration-writing rules and at the pages an agent reads before changing each part.
---

# Working in orivon-sdk

Writing an integration is a separate skill, kept as a folder of pages that developers copy into their own projects: [`skills/orivon-integration/SKILL.md`](../../../skills/orivon-integration/SKILL.md). Read it before you write or change an integration, and read the page it names for the step you are on:

| Step | Page |
|---|---|
| Starting a project | [`new-integration.md`](../../../skills/orivon-integration/new-integration.md) |
| Testing | [`testing.md`](../../../skills/orivon-integration/testing.md) |
| Preparing a Store listing | [`publishing.md`](../../../skills/orivon-integration/publishing.md) |
| A refusal or a wrong result | [`traps.md`](../../../skills/orivon-integration/traps.md) |

Changing this repository's own parts: `CLAUDE.md` says what to read first, and `CONTRIBUTING.md` says how a change is made. The pages of `docs/` and `skills/` are held by `npm run check:docs-links` and `npm run check:size`, and a count or a table in them is held to the code by `scripts/docs.test.ts`: change both together.
