# Checking a site

For a developer about to open a Web3site in Orivon: what `orivon-sdk check` says about it, what causes each line, and what to do about it.

| Section | Read it when `check` says |
|---|---|
| [A capability key Orivon does not read](#a-capability-key-orivon-does-not-read) | `is not a key` |
| [A script that will not run](#a-script-that-will-not-run) | `will not run in Orivon` |
| [A server the manifest does not declare](#a-server-the-manifest-does-not-declare) | `loads from the server` |
| [A file a page loads that the folder lacks](#a-file-a-page-loads-that-the-folder-lacks) | `no such file is there` |
| [A page with no visitor page](#a-page-with-no-visitor-page) | `has no visitor page` |
| [A build that is stale](#a-build-that-is-stale) | `.orivon/build.json` |

Everything here holds for the Orivon this SDK version is synced to. `check` reads the site folder (`site/`, or `<out>` when `orivon.json` has a `build`) the way that Orivon reads an installed site, so each line names a thing Orivon would refuse or ignore, before you open the site there. It prints one line for each finding, then a summary and a closing line, and exits 1 when there is a problem:

```
the manifest, the files and the capability keys checked · 2 problems, 0 warnings
The browser's install plan runs more checks when the site is added in Orivon.
```

| Level | It means | Exit |
|---|---|---|
| `problem` | Orivon refuses the manifest, or the page will not run | 1 |
| `warning` | It works in some places only, or loads nothing | 0 |
| `hint` | Worth knowing; nothing is wrong | 0 |

Why it matters: Orivon serves a registered site's pages under a policy whose scripts come from the site's own files (`script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'`). A page with an inline script may run until the person accepts the site and stop after, with nothing shown but the browser's console. That sequence was seen with the output of Next, Nuxt, SvelteKit and Astro and no test here holds it: it is *provisional* until one in Orivon's repository does.

## A capability key Orivon does not read

```
problem .well-known/orivon.json: capabilities.clipboard is not a key the targeted Orivon at 0788d9210 (no release) reads there (it reads "net", "fs", "id", "web", "secrets", "media", "trust", "fetch", "integrations", "install", "devices", "resources" or "protocols"): it refuses the whole manifest
```

A key under `capabilities` that Orivon does not know, at any level (`capabilities.net.https.connectt` is one), makes it refuse the whole manifest. The browser refuses `clipboard`, which the contracts declare, ([site-manifest.md](site-manifest.md#capabilities)). Spell the key as listed, or remove it. `check` reads keys, the shape of each value, and a `*` in a listen, a bind or a host ([site-manifest.md](site-manifest.md#other-servers)): the JSON Schema `manifest.schema.json` of `orivon-contracts` checks keys and types.

## A script that will not run

```
problem index.html: line 5: this inline script, "window.cart = []", will not run in Orivon: a registered site's pages run scripts from the site's own files only, and a script written in the page is not one: move it into a file of the site and load it with <script src>
problem index.html: line 10: the onclick attribute of <button> will not run in Orivon: a registered site's pages run scripts from the site's own files only, and a handler written in the page is not one: attach it from a file of the site with addEventListener("click", ...)
problem index.html: line 6: an inline import map will not run in Orivon: a browser reads an import map from the page only, never from a file, and the policy of a registered site refuses inline scripts, so write the addresses of the modules in full
problem index.html: line 7: this script is loaded from another host, "https://cdn.acme.dev/lib.js", so it will not run in Orivon: a registered site's pages run scripts from the site's own files only: save the file in the site and load it from there
```

In order: a script written in the page, an `on...` attribute, an import map written in the page, and a script whose address is on another host. The fix is the one the line gives. For a built site, [`build` moves the first two itself](#what-build-fixes-by-itself), and a line about either means the folder was changed after the build: its sentence then ends "run orivon-sdk build again".

## A server the manifest does not declare

```
warning index.html: line 8: loads from the server img.acme.dev:443, which capabilities.net.https.connect of the manifest does not declare: Orivon refuses a request to a server the manifest does not declare, so it does not load; add "img.acme.dev:443" to it
warning index.html: line 5: a style sheet loads from the server fonts.acme.dev:443, and Orivon serves an installed site's scripts, style sheets and frames from its own files only, whatever capabilities.net declares: it will not load, so put the file in the site folder
hint app.js: scripts of this site hold addresses at the start of a string (api.acme.dev) and the manifest declares no net: Orivon refuses a fetch to a server the manifest does not declare, so declare each server the site fetches from in capabilities.net.https.connect; a host the site never fetches from needs nothing
```

The first is a page or a style sheet that loads an image, a font or other media from a server: add the `host:port` it names to `capabilities.net.https.connect` ([site-manifest.md](site-manifest.md#other-servers)). The second is a script, a style sheet or a frame: declaring changes nothing, so save the file in the site. The third reads the text of your scripts for `https://` addresses that start a string (`fetch("https://api.acme.dev/v1")`, `const API = "https://api.acme.dev"`), and only while the manifest has no `net` at all: once it has one, an address that only a script names is not checked, so declare each server your code fetches from. It leaves out what only mentions a server: an address in the middle of a string, the value of an `href` or `link`, and the addresses a framework's runtime writes in its own error messages (`https://react.dev/errors/`). A `wss:` address is not judged either, since `https.connect` opens no WebSocket.

## A file a page loads that the folder lacks

```
warning about/index.html: line 5: this page loads "./assets/app.js", which is "about/assets/app.js" in the site folder, and no such file is there: an installed site answers only the files it holds, so the script will not load and nothing it does will happen; a relative address is read from the folder of its page, or from the one its <base href> names
```

A script or a style sheet whose address leads to a file the folder does not hold. A page reads a relative address from its own folder, so one written for a page at the root leads nowhere from a page in a folder. Put the file where the line says, or change the address; [the routing page](site-routing.md#addresses-of-scripts-and-style-sheets) gives each framework's setting for addresses beside the page. Images and fonts are not checked.

## A page with no visitor page

```
hint index.html: has no visitor page: a visitor whose browser is not Orivon is shown this page as it is, and a Web3site cannot work there: put <script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js"></script> in its <head>, ahead of its first script or style sheet, the text of orivon-gate/noscript.html first in its <body>, and the seven files of the gate/ folder of orivon-site in the site folder as orivon-gate/ (the site template does all of it); "gate": "off" in orivon.json says you want none
```

Only for a project with no `build` and no integration, since `build` places the visitor page itself. Add what the line says, or set `"gate": "off"`. What the page shows a visitor, and the `gate` key, are in [the visitor page](visitor-page.md).

## A build that is stale

```
problem .orivon/build.json: is missing, so nothing says the out folder was built from this project as it stands: run orivon-sdk build first
problem .orivon/build.json: the manifest from orivon.json and package.json changed since orivon-sdk build made the out folder: run orivon-sdk build again
problem .orivon/build.json: says the last orivon-sdk build put the out folder in place and did not finish: run orivon-sdk build again
```

A project with a `build` is read through the record `build` wrote, and `check` stops at this line, with no other finding and exit 1, when the record is missing, did not finish, or no longer matches the manifest, the output folder or the visitor page's settings. Run `orivon-sdk build`. [cli-site.md](cli-site.md#a-site-that-was-not-built-from-this-project) lists what the record holds.

## What `build` fixes by itself

`build` moves, in every page, the inline scripts and `on...` attributes it can (what it leaves is below) into files beside the page, writes the link to the manifest, places the visitor page, and adds `'self'` to a `<meta>` policy's `script-src` that lacks it. It says so in one line (`Prepared 1 page: inline scripts moved into 2 files`) and `check` of the result says nothing about them.

It hints, with the line, when a script it moved reads `document.currentScript` for what the move changed (its `src` or its text), keeps the element in a variable or passes it on; a script that asks only for the element's place in the page (`parentElement`, `dataset`, `remove`) gets no hint.

What it leaves as written, and what `check` makes of each, is in [what Orivon runs in a page](site-policy.md#what-build-leaves-and-says).

## The other findings

| What | Level |
|---|---|
| A page with no `<link rel="orivon-manifest">` | hint |
| A site that writes its addresses from the root, or a `<base href="/">` | hint |
| An entry page of a project with a `build` whose own scripts or style sheets are relative addresses | hint |
| An entry page of a project with a `build` that loads no script or style sheet of its own through a tag or an `@import`, so what `build` wrote into it is relative | hint |
| A page in a folder, such as `about/index.html` | warning |
| A file of the folder that `assets` does not list: run `orivon-sdk hash` | warning |
| A page that loads the visitor page while a file of its seven is not in the folder: copy it again from `orivon-site` | warning |
| A project with a `build` whose `gate` names no `address`, so a visitor on an ordinary domain is never offered "Open in Orivon" | hint |
| A file written for another host (`netlify.toml`, `CNAME`), a `.gz` or `.br` copy beside its file, source maps over a quarter of the bundle | hint |
| `_redirects`, which Orivon does not read | hint |

A site that writes its addresses from the root is said once for the whole site, with the first address, its file and its line; a page's own links (`<a href="/about">`) are not counted. It is no fault: the site opens at the root of an address, where Orivon serves it, and not under a path ([site-routing.md](site-routing.md#addresses-of-scripts-and-style-sheets)). The hint for the entry page says that an address of more than one part with no file of its own (`/inbox/42`) is answered with the entry, which then asks for its own files below that address and gets none; a project with no `build` is not asked. The hint for an entry page with no file of its own says that `<base href="/">` first in `<head>` makes `build` write its addresses from the root; a `<base href="/">` after the page's first code does not reach what stands before it, and the page gets the hint. Both entry hints read the page the manifest's `entry` names, `index.html` where it names none. An entry in a folder gets the count from its folder: one folder down, an address of more than two parts. A page in a folder is warned of because no release of Orivon answers a folder with its own `index.html` yet, as the Orivon this SDK is synced to does ([site-routing.md](site-routing.md#a-site-of-several-html-pages)); the entry page is left out of that warning, since the root moves to it. Orivon does not read `_redirects`: [site-publishing.md](site-publishing.md#deep-links-in-another-browser) says what a gateway does with it.

---

[All docs](../README.md#documentation) · See also: [A site's manifest](site-manifest.md)
