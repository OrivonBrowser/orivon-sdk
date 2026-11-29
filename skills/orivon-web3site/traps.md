# Traps

For an agent that meets a refusal, a blank page or a silent wrong result while taking a framework project to Orivon, this page lists what the SDK's checks and measured projects have shown, each with what you see and what to do.

Each row holds for the Orivon this SDK version is synced to. A row marked *provisional* was seen in a project run in Orivon and no test of this repository holds it. The lines `check` and `build` print for a site are in `docs/site-checking.md` of your clone of the SDK.

## Addresses

| Trap | What you see | What to do |
|---|---|---|
| An address that begins with `/` in a built page or style sheet (`/assets/app.js`) | Works in Orivon, `dev`, `preview`, a name and a subdomain gateway, which serve the root of an address. Seen with a Vite project and React Router, routes `/`, `/about` and `/inbox/42`, typed, reloaded and by a click, in `preview` and installed. Under a gateway's `/ipfs/<cid>/` the file is not found and the page is blank: no message, only 404s in the network panel. `check` hints once for the whole site that it "opens at the root of an address, as it does in Orivon, under a name and at a subdomain gateway, and not under a path such as a gateway's /ipfs/<cid>/"; a link of a page (`<a href="/about">`) is not counted | Nothing, for a site opened at the root of an address. For a site that must also open under a path, the relative setting of its row in `docs/site-frameworks.md`, after the next row |
| A route of two parts (`/inbox/42`) in a site built with the relative setting | Blank when the address is typed or the page is reloaded: a relative address is read beside the page, so `./assets/app.js` at `/inbox/42` is asked for as `/inbox/assets/app.js`, a file the site lacks, and `preview` prints `GET /inbox/assets/...  404` for each. A click from `/` to the route shows it, since the scripts are loaded. In a project with a `build`, `check` hints once that the entry page loads its own scripts or style sheets by relative addresses, the first, "./assets/app.js", and that an address of more than one part with no file of its own, such as /inbox/42, does not load them. *Provisional*: a React Router project built with it showed `/` and `/about` and a blank page at `/inbox/42`, typed or reloaded, in `preview` and installed; a click from `/` to `/inbox/42` showed it, and no test here opens it in Orivon | Remove the relative setting (`base: './'` in Vite) and build again: the routes then work wherever the site stands at the root of an address. A site that must also open under a path keeps its routes to one part, or uses hash routing (`/#/inbox/42`), which keeps its route after the `#`, which no server is sent, so it needs no rule anywhere; a hash router under a path was not run |
| An address your own code writes: a `public/` file named in a component (`/next.svg` in Next.js, `/favicon.svg` in Astro) | It stays root-absolute with the framework's setting, so it works at a name and is not found under a path. *Provisional*: the Vite React template does the same with `/icons.svg` after `base: './'` | Write it without the leading slash where the framework passes it through, or tell the developer the site is for a name; after `build`, look in `<out>/site` for addresses that begin with `/` |
| Nuxt built with `NUXT_APP_BASE_URL=./`, which `init` does not print | It works at the root of an origin only: under a path the router replaces the address, a later chunk and a reload answer 404. A second page costs more: `nuxt generate` stopped on `/./about (404)` | Open a Nuxt site by a name, and leave the variable out: with none, a project of two pages built four, the second as `about/index.html`, and a click to it, back and a click again worked in `preview` and installed |
| A Nuxt page that loads a part later (a lazy component) fails once the site holds a grant | The default page carries an inline import map: `build` leaves it and warns, and `check` makes it a problem | `experimental: { entryImportMap: false }` in `nuxt.config`, then build again |
| A page in a folder (`about/index.html`) with a relative prefix | Blank: `./_next/...` or `./_astro/...` is read as `/about/_next/...`, a file the site lacks. `check` warns of each page in a folder | Leave `trailingSlash` at its default, `false`, in Next.js; give Astro `build.format: 'file'`; for another framework build two pages, run `preview` and open each |

## Scripts and pages

| Trap | What you see | What to do |
|---|---|---|
| The framework's own output or dev address opened in Orivon | The pages of SvelteKit, Next.js and Astro, whose output holds inline scripts, run until the person accepts the site and are blank after; the console reports the script as refused by the page's `script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'`. A dev server opened at its own address is not fitted: Vue ran and React's page stayed blank, since the React plugin writes an inline script (*provisional*, both) | Open `dev` or `preview`, which fit the pages. A built Vite page holds no inline script and runs at either address: that is no sign the site is fitted |
| A script that reads `import.meta`, or a handler that relies on the scope of its attribute | `build` moved it and says so: `import.meta.url now names the file the script was moved to`; in a moved `on...=` handler `this`, `event` and `return false` work, but `document`, the form and the element as bare names do not, and an event that fires before the page is read is missed | Read each hint of `build`; write the handler in a file with `addEventListener` |
| A script loaded from another host (a CDN) | `check`: "this script is loaded from another host" ... "will not run in Orivon". Declaring the host changes nothing: Orivon serves "scripts, style sheets and frames from its own files only, whatever capabilities.net declares" | Save the file in the site and load it from there |
| A `fetch` or an image from a server the manifest does not declare | Orivon refuses a request to a server the manifest does not declare, so it does not load | Add the `host:port` of each server the site fetches to `capabilities.net.https.connect`: `docs/site-manifest.md` |
| A page of a site with no build that lacks the manifest link | Orivon never reads the manifest from that page: it is an ordinary web page. `check` hints | Add `<link rel="orivon-manifest" href=".well-known/orivon.json">` to its `<head>`; `build` writes it for a built site |

## Routes

| Trap | What you see | What to do |
|---|---|---|
| A history router (`/about`) | Reload and a followed link work: Orivon answers the entry for an address that names no file or built folder, and your own `fetch` of it answers 404, as does a route whose last part has a dot (`/people/jane.doe`) | Put the value in the query or after the `#`; a hash router keeps its route after the `#`, which no server is sent. See `docs/site-routing.md` and `docs/site-folder-pages.md` |
| A link to a folder (`/about/`) | The Orivon this SDK is synced to answers it with `about/index.html`, and `/about` moves to `/about/`; no release of Orivon does yet, and one answers it with the entry: the page you meant does not open | Link to the file, which every Orivon answers: `/about/index.html`. `/contact` is a route and never `contact.html`: link `/contact.html` |

## The build and its record

| Trap | What you see | What to do |
|---|---|---|
| A build output with no entry | `holds no "index.html", the entry page the manifest names` | Set `build.output` in `orivon-sdk.json` to the folder the build writes, or `entry` in the manifest source |
| `<out>/site` standing with no `build.json` beside it | `build` stops before it runs anything: "exists and no orivon-sdk build made it" | Move the folder away, or name another `out` |
| A manifest source with `assets` | `has assets, which orivon-sdk build writes` | Remove `assets` from `orivon.json` |
| A `.well-known/orivon.json` in `public/` | `build` says it "was replaced by orivon.json at the root of the project" | Edit `orivon.json`, and delete the copy |
| A change to the manifest source, the output, `gate` or the SDK after the last `build` | `check`, `hash`, `pack` and `preview` say "changed since orivon-sdk build made the site folder: run orivon-sdk build again" | Run `build` |
| `preview` running while you build again | 404 for the new file names: `preview` walked the folder once | Stop it and start it again |
| A SvelteKit site whose bundle hash differs between two builds of the same source | `_app/version.json` and `index.html` hold the time of the build: with `@sveltejs/kit` 3.4.1 it alone moved the `Bundle` line | `version: { name: ... }` in the options `sveltekit()` takes in `vite.config.ts`: the commit or a version you raise at each release, never a literal that does not change, which fixes the version the browser app compares to detect a new deployment. `docs/site-repeatable-builds.md` |
| A Next.js site with another bundle hash at each build | Next writes a random build id into every page, `_next/static/<id>/` and the payload files (next 16.4.6) | `generateBuildId` in `next.config.ts`, returning the commit or a version you raise at each release: an id that never changes also fixes Next's own cache paths for `_next/static/<id>/`. `docs/site-repeatable-builds.md` |
| A Nuxt site with another bundle hash at each build | Three reasons (nuxt 4.7.0): a random build id, a time in `_nuxt/builds/`, and `prerenderedAt`, a time Nuxt writes into every prerendered page | `buildId` at the top of `nuxt.config.ts` fixes the id; `experimental: { appManifest: false }` removes the time and the app manifest Nuxt's client reads. No setting of Nuxt was found for `prerenderedAt`: a hook of your own gave one line, narrowed to your site first. No browser opened a site built with the hook or `appManifest: false`: `docs/site-repeatable-builds.md` |

## The dev server

| Trap | What you see | What to do |
|---|---|---|
| The dev server answers somewhere other than `dev.url` | After ten seconds: "Still waiting for dev.command ... to listen at ..." while the command runs, and with `--no-run` "Still waiting for a dev server at ..." | Start the dev server where `dev.url` says, or set `dev.url` to where it answers; a command still compiling says the first line too, and needs only time |
| A dev server you started already answers at `dev.url` | `dev` says "something already answers at <url>, so nothing was started: stop it, or run orivon-sdk dev --no-run when it is your own dev server" | Stop it and run `orivon-sdk dev`, or run `orivon-sdk dev --no-run`, which starts nothing |
| A dev server that answers over https | `dev` says "the dev server at ... is not an http address, and the proxy that puts its pages under Orivon's policy speaks http only in this version: run the dev server without https" | Run it without https, and set `dev.url` to its `http://` address |
| Port 4780 is in use | `port 4780 on 127.0.0.1 is in use, so nothing was started` | Stop what holds it, or set `dev.port`: Orivon keeps a site's grant for its address, so a changed port asks again |

## The visitor page

| Trap | What you see | What to do |
|---|---|---|
| A page with its own `<meta>` policy | `build` adds `'self'` to a `script-src` that lacks it; it warns of a `style-src`, `img-src` or `default-src` that refuses the visitor page's style sheet or mark, and of `strict-dynamic`. It says nothing when a `trusted-types` list omits `orivon-gate`: the site then runs as if there were no visitor page | Add `'self'` where it warns; add `orivon-gate` to the `trusted-types` list. A policy your host sends as a header is never read by `build`: `docs/visitor-page.md` |
| `gate` has no address | `check` hints: "gate has no address, so a visitor on an ordinary domain is offered the download and a copy of the address, never Open in Orivon" | Ask the developer for the `.eth` name, or the `ipfs://` or `ipns://` address, the site is published at. Never write a guess |
| The visitor page is not seen | It does nothing inside Orivon, and nothing in a frame | Open the address in another browser |
| A folder `orivon-gate` in the output with other content | `build` writes nothing and says "rename this folder" | Rename it, or set `"gate": "off"` when the developer wants no visitor page |
