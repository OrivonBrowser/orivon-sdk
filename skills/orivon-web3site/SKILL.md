---
name: orivon-web3site
description: Use when a developer has a project built with a framework (Vite, SvelteKit, Next.js, Nuxt, Astro, Angular, React Router, Create React App, Parcel) or plain HTML and wants it to run in Orivon as a Web3site, when running `orivon-sdk` in such a project (init, dev, build, check, preview, pack, hash, doctor), when editing `orivon.json` or the framework's own configuration for Orivon, when a `build`, `check` or `preview` line about scripts, addresses, routes or the visitor page has to be read, and when a built site is prepared for an address people can open.
---

# Taking a framework project to Orivon as a Web3site

A Web3site is the files of a site that Orivon runs from a folder, with a manifest at `/.well-known/orivon.json` that says what its pages may ask the person for. `orivon-sdk` fits a framework's output to Orivon, checks it, shows how Orivon answers it and packs it. What follows holds for the Orivon this SDK version is synced to: the "Synced Orivon" row of `orivon-sdk doctor` names it.

## The model in one screen

- **The manifest** says what the site is (`id`, `name`, `version`, `entry`) and which capabilities its pages may ask for (`capabilities`). Its source is `orivon.json` at the root of the project; `build` copies it into the site and writes `<link rel="orivon-manifest">` into every page, since Orivon reads a site's manifest only after it sees that link.
- **Grants are the person's.** A page declares a capability in the manifest and asks for it with `orivon.app.requestGrant` when the person presses something that needs it. The answer can be no, and can change later in Settings.
- **No inline script once installed.** An installed site's pages run scripts from the site's own files only: no `<script>` with text, no `on...=` attribute, no `javascript:` address, no script of another host. `build` moves the first two into files; the rest are yours to remove. An `on...=` attribute is moved into one file in the head, which sets it as the event handler of its element as the page reads it (the attribute is gone: `removeAttribute` takes nothing off). One inside a `<template>` is moved as any, and a copy a script puts in the page runs it (in a shadow tree, only for an event that leaves it). One inside a `<template shadowrootmode>`, or in markup a script writes at run time (`innerHTML`, `insertAdjacentHTML`), is moved by nothing and will not run: `build` warns of the first and no tool can see the second, so set those handlers with `addEventListener`; `docs/site-policy.md` lists what runs and what `build` leaves, and `docs/site-dev.md` what no tool sees.
- **Addresses.** Orivon, `preview`, `dev`, a name and a subdomain gateway serve a site at the root of an address, where the addresses Vite, Next.js, Nuxt and Astro write with no setting, from the root, find their files at every depth and a history router needs no setting. Only a path such as a gateway's `/ipfs/<cid>/` needs relative ones, and they cost. A route of two parts does not load, and for Next.js and Astro neither does a page in a folder: the page is blank in Orivon when typed or reloaded. `init` prints no setting for addresses: apply one only for a site that must open under a path and has neither, from the row of its framework in `docs/site-frameworks.md`; [traps-addresses.md](traps-addresses.md) has the rows.
- **The visitor page.** A visitor whose browser is not Orivon is told what the site needs and can open it in Orivon, download Orivon or go on. `build` places it on every page; `gate` in `orivon.json` sets it.

## The commands

Run them in the project's folder, in this order: `orivon-sdk init` once; `dev` while you edit; then after each change `build`, `check`, `preview`, and `pack` when the site is ready. A project with no build runs `hash` where a framework's runs `build`. `doctor` checks the machine and the project. The first run, step by step: [first-run.md](first-run.md). A refusal or a blank page: [traps.md](traps.md), and [traps-addresses.md](traps-addresses.md) for an address or a route.

## The rules that bite

1. Edit the project, never `dist/`: the next `build` replaces that folder.
2. `build` again after every change to the source or to `orivon.json`: `check`, `hash`, `pack` and `preview` refuse a site folder that is not the build of the project as it stands.
3. `init` edits no file the framework owns. Apply what makes the framework write a static site (Next.js, Nuxt, SvelteKit and React Router print it, in the line that starts `For a static site`), then build. Apply a setting for addresses only for a site that must open under a path.
4. Open the site in Orivon through `dev` or `preview`, never at the framework's own output or dev address: those pages are not fitted, so an inline script of theirs stops once the person accepts the site.
5. Never edit `assets[]`, the ddoc or a file of `orivon-gate/` by hand.
6. A name, an `ipfs://` address, a signature and a transaction are the developer's. Never invent a `gate.address`, and never type a CID from memory: `pack` prints it.
7. Say which Orivon a statement holds for: copy the "Synced Orivon" row of `doctor`, never a commit from memory.

## Read next

| For | Page |
|---|---|
| The first run in an existing project | [first-run.md](first-run.md) |
| The refusals and the silent mistakes met so far | [traps.md](traps.md) |
| A blank page, a file or a route not found, a link that opens the wrong page | [traps-addresses.md](traps-addresses.md) |
| An address another person can open | [publishing.md](publishing.md) |
| A package that adds to the build (a plugin runs as code of the build, like any dependency) | `docs/plugins.md` of your clone of the SDK |
| The long form | The `docs/` folder of your clone of the SDK: `docs/site-getting-started.md`, `docs/site-frameworks.md`, `docs/site-repeatable-builds.md`, `docs/site-folder-pages.md`, `docs/site-manifest.md`, `docs/site-routing.md`, `docs/site-checking.md`, `docs/site-policy.md`, `docs/site-publishing.md`, `docs/visitor-page.md`, `docs/cli-site.md` |
