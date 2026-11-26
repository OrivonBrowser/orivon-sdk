# Traps

For an agent that meets a refusal, a blank page or a silent wrong result while taking a framework project to Orivon, this page lists what the SDK's own checks and measured projects have shown, each with what you see and what to do.

Each row holds for the Orivon this SDK version is synced to. A row marked *provisional* was seen in a project run in Orivon and no test of this repository holds it. The lines `check` and `build` print for a site, one by one, are in `docs/site-checking.md` of your clone of the SDK.

## Addresses

| Trap | What you see | What to do |
|---|---|---|
| An address that begins with `/` in a built page or style sheet (`/assets/app.js`) | Works in `dev`, in `preview` and at a name, which serve the root of an address. Under a gateway's `/ipfs/<cid>/` the file is not found and the page is blank: no message, only 404s in the browser's network panel. `check` warns that the address "answers nothing under a path such as a gateway's /ipfs/<cid>/" | Apply the setting `init` printed for the framework, build again, and read the warning's first address |
| An address your own code writes: a `public/` file named in a component (`/next.svg` in Next.js, `/favicon.svg` in Astro) | It stays root-absolute with the framework's setting, so it works at a name and is not found under a path. *Provisional*: the Vite React template does the same with `/icons.svg` after `base: './'` | Write it without the leading slash where the framework passes it through, or tell the developer the site is for a name; after `build`, look in `<out>/site` for addresses that begin with `/` |
| Nuxt under a gateway path | With `NUXT_APP_BASE_URL=./` it works at the root of an origin only: under a path the router replaces the address, a later chunk and a reload answer 404 | Open a Nuxt site by a name, and say so to the developer |
| A Nuxt page that loads a part later (a lazy component) fails once the site holds a grant | The default page carries an inline import map: `build` leaves it and warns, and `check` makes it a problem | `experimental: { entryImportMap: false }` in `nuxt.config`, then build again |
| A page in a folder (`about/index.html`) with a relative prefix | Blank: `./_next/...` or `./_astro/...` is read as `/about/_next/...`, a file the site lacks. `check` warns of each page in a folder | Leave `trailingSlash` at its default, `false`, in Next.js; give Astro `build.format: 'file'`; for another framework build two pages, run `preview` and open each |

## Scripts and pages

| Trap | What you see | What to do |
|---|---|---|
| The framework's own output or dev address opened in Orivon | The pages of SvelteKit, Next.js and Astro, whose output holds inline scripts, run until the person accepts the site and are blank after; the console reports the script as refused by the page's `script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'` (*provisional*) | Open `dev` or `preview`, which fit the pages. A Vite page holds no inline script and runs at either address: that is no sign the site is fitted |
| A script that reads `import.meta`, or a handler that relies on the scope of its attribute | `build` moved it and says so: `import.meta.url now names the file the script was moved to`; in a moved `on...=` handler `this`, `event` and `return false` work, but `document`, the form and the element as bare names do not, and an event that fires before the page is read is missed | Read each hint of `build`; write the handler in a file with `addEventListener` |
| A script loaded from another host (a CDN) | `check`: "this script is loaded from another host" ... "will not run in Orivon". Declaring the host changes nothing: Orivon serves "scripts, style sheets and frames from its own files only, whatever capabilities.net declares" | Save the file in the site and load it from there |
| A `fetch` or an image from a server the manifest does not declare | Orivon refuses a request to a server the manifest does not declare, so it does not load | Add the `host:port` of each server the site fetches to `capabilities.net.https.connect`: `docs/site-manifest.md` |
| A page of a site with no build that lacks the manifest link | Orivon never reads the manifest from that page: it is an ordinary web page. `check` hints | Add `<link rel="orivon-manifest" href=".well-known/orivon.json">` to its `<head>`; `build` writes it for a built site |

## Routes

| Trap | What you see | What to do |
|---|---|---|
| A history router (`/about`) | Reload and a followed link work: Orivon answers the entry. Your own `fetch('/about')` answers 404, and so does a route whose last part has a dot (`/people/jane.doe`) | Put the value in the query or after the `#`; a hash router works however the site is opened. The table is in `docs/site-routing.md` |
| A link to a folder (`/about/`) | This Orivon answers it with the entry, never with `about/index.html`: the page you meant does not open. A later Orivon may answer the folder's own `index.html`, and the SDK follows when it is synced there | Link to the file: `/about/index.html`. `/contact` is a route and never `contact.html`: link `/contact.html` |

## The build and its record

| Trap | What you see | What to do |
|---|---|---|
| A build output with no entry | `holds no "index.html", the entry page the manifest names` | Set `build.output` in `orivon-sdk.json` to the folder the build writes, or `entry` in the manifest source |
| `<out>/site` standing with no `build.json` beside it | `build` stops before it runs anything: "exists and no orivon-sdk build made it" | Move the folder away, or name another `out` |
| A manifest source with `assets` | `has assets, which orivon-sdk build writes` | Remove `assets` from `orivon.json` |
| A `.well-known/orivon.json` in `public/` | `build` says it "was replaced by orivon.json at the root of the project" | Edit `orivon.json`, and delete the copy |
| A change to the manifest source, the output, `gate` or the SDK after the last `build` | `check`, `hash`, `pack` and `preview` say "changed since orivon-sdk build made the site folder: run orivon-sdk build again" | Run `build` |
| `preview` running while you build again | 404 for the new file names: `preview` walked the folder once | Stop it and start it again |
| A SvelteKit site whose bundle hash differs between two builds of the same source | `_app/version.json` holds the time of the build. *Provisional*: `kit.version.name` in the SvelteKit configuration should fix it, and no test here sets it. Two builds printing one `Bundle` line would settle it | Set `kit.version.name` to a value of your own and compare two `Bundle` lines; until then, compare the files and not the `Bundle` line |

## The dev server

| Trap | What you see | What to do |
|---|---|---|
| The dev server answers somewhere other than `dev.url` | After ten seconds: "Still waiting for a dev server at ..." | Start the dev server where `dev.url` says, or set `dev.url` to where it answers |
| A dev server that answers over https | `dev` says "the dev server at ... is not an http address, and the proxy that puts its pages under Orivon's policy speaks http only in this version: run the dev server without https" | Run it without https, and set `dev.url` to its `http://` address |
| Port 4780 is in use | `port 4780 on 127.0.0.1 is in use, so nothing was started` | Stop what holds it, or set `dev.port`: Orivon keeps a site's grant for its address, so a changed port asks again |

## The visitor page

| Trap | What you see | What to do |
|---|---|---|
| A page with its own `<meta>` policy | `build` adds `'self'` to a `script-src` that lacks it; it warns of a `style-src`, `img-src` or `default-src` that refuses the visitor page's style sheet or mark, and of `strict-dynamic`. It says nothing when a `trusted-types` list omits `orivon-gate`: the site then runs as if there were no visitor page | Add `'self'` where it warns; add `orivon-gate` to the `trusted-types` list. A policy your host sends as a header is never read by `build`: `docs/visitor-page.md` |
| `gate` has no address | `check` hints: "gate has no address, so a visitor on an ordinary domain is offered the download and a copy of the address, never Open in Orivon" | Ask the developer for the `.eth` name, or the `ipfs://` or `ipns://` address, the site is published at. Never write a guess |
| The visitor page is not seen | It does nothing inside Orivon, and nothing in a frame | Open the address in another browser |
| A folder `orivon-gate` in the output with other content | `build` writes nothing and says "rename this folder" | Rename it, or set `"gate": "off"` when the developer wants no visitor page |
