# Getting started with a site

For a developer whose site is made by a framework's own tool (Vite, Next.js, Nuxt, SvelteKit, Astro, Angular, or any that writes a folder of pages): from that project to the site open in Orivon, in the order you do it.

| Step | Command | What you get |
|---|---|---|
| 1 | `orivon-sdk init` | `orivon-sdk.json` and `orivon.json`, and the setting a site that opens under a path applies |
| 2 | `orivon-sdk dev` | Your dev server behind a proxy, at an address to open in Orivon |
| 3 | `orivon-sdk build` | The site folder, made from your build |
| 4 | `orivon-sdk preview` | That folder, answered as Orivon answers an installed site |
| 5 | `orivon-sdk check` | What Orivon would refuse or ignore in it |
| 6 | `orivon-sdk pack` | The folder as a CAR file, and its CID |

## Before you start

- **Node 22.18 or newer**, and whatever your framework asks for on top.
- **Orivon**, the one this SDK version is synced to: `orivon-sdk --version` names it ([versioning.md](versioning.md#the-orivon-it-is-synced-to)), and everything here holds for it. Until the release that is the pre-release Orivon: [PRE-RELEASE.md](../PRE-RELEASE.md).
- **Two packages.** `@orivon/sdk` is the command line, a development tool. `@orivon/site` is what your page imports, at the end of this page. Neither is on npm yet: in a clone of this repository run `npm ci`, `npm link --workspace @orivon/sdk` and `npm link --workspace @orivon/site`, then `npm link @orivon/site` in your project.

## 1. init

In the folder of your project, which holds its `package.json`:

```
orivon-sdk init
```

A dependency such as `vite` or a file such as `next.config.mjs` names the framework: [site-frameworks.md](site-frameworks.md) has the table. For a Vite project whose scripts are the template's it prints:

```
detected Vite (dependency "vite")
wrote orivon-sdk.json and orivon.json
build: npm run build writes dist (your package.json script "build", which runs vite build)
dev: npm run dev serves http://localhost:5173 (your package.json script "dev", which runs vite)
orivon-sdk dev will serve the site for Orivon at http://127.0.0.1:4780
For relative asset addresses: set base: './' in vite.config.* (in the object defineConfig takes), so the built pages find their files at relative addresses.
Routing: Vite chooses no router: history routing (/about) works only once the site is installed in Orivon, and hash routing (/#/about) works however it is opened.
added out/ to .gitignore
Next:
  orivon-sdk build
  orivon-sdk check
  orivon-sdk dev
```

It writes two files and adds one line to your `.gitignore`; it edits nothing else, and it stops when either file exists. `orivon-sdk.json` is the project file: how your site is built and served, and where the SDK writes. `orivon.json` is the manifest source, the file that says what the site is ([site-manifest.md](site-manifest.md)):

```json
{ "sdk": 1, "build": { "command": "npm run build", "output": "dist" }, "dev": { "command": "npm run dev", "url": "http://localhost:5173", "port": 4780 }, "manifest": "orivon.json", "out": "out" }
```

```json
{ "orivonApiVersion": 0, "id": "my-site", "name": "my-site", "version": "0.1.0", "entry": "index.html", "capabilities": {} }
```

The line that starts `For relative asset addresses` names a setting that only a site that must also open under a path applies, and not a site with a history router whose routes have two parts (`/inbox/42`): [site-frameworks.md](site-frameworks.md#opening-under-a-path) says what it costs. For Next.js and SvelteKit it begins with what makes the framework write a static site, which you do apply. Read the line that starts `Routing` too.

## 2. dev

```
orivon-sdk dev
```

It starts your dev server and prints:

```
Starting your dev server: npm run dev
  (the dev server's own lines)
Your dev server answers at http://localhost:5173
Open http://127.0.0.1:4780 in Orivon and answer its question once. Ctrl+C stops both.
```

Open that address in Orivon, not the dev server's own: the proxy answers the manifest and fits the pages so that they run as an installed site's do. Orivon asks its question once for that address in each launch, and a new port asks again, so leave `dev.port` as it is. A source change reaches the open page by your framework's own hot reload, which the proxy passes through ([site-frameworks.md](site-frameworks.md#what-dev-showed) says what each did). The rest is in [cli-site.md](cli-site.md#your-dev-server).

## 3. build

```
orivon-sdk build
```

```
> npm run build
Copied dist to out/site: 14 files
Prepared 1 page: inline scripts moved into 2 files
Visitor page on 1 page (mode page): a browser that is not Orivon is told what this site needs
Bundle sha256:<64 hex> · 22 files · 243113 bytes
```

It runs your build command, copies the output to `out/site`, moves each inline script into a file (Orivon runs no inline script once a site is accepted), writes the link to the manifest, places [the visitor page](visitor-page.md) and prints the bundle hash. The rest, and what it refuses, is in [cli-site.md](cli-site.md#build).

## 4. preview

```
orivon-sdk preview
```

```
Serving out/site at http://127.0.0.1:4781 the way <the Orivon this SDK is synced to> answers an installed site
Open that address in Orivon. Ctrl+C stops it.
It answers paths and nothing more: it does not pin a copy of the site, run an update, or send the policy header that Orivon adds itself to a loopback address that holds a grant.
GET /  200  index.html (the entry)
```

Open the address in Orivon: it answers each path as an installed site is answered, from the folder you will publish. It reads the folder once, so start it again after a build. The table of answers is in [site-routing.md](site-routing.md).

## 5. check

```
orivon-sdk check
```

It prints a line for each `problem`, `warning` and `hint`, then:

```
the manifest, the files and the capability keys checked · 0 problems, 0 warnings
The browser's install plan runs more checks when the site is added in Orivon.
```

A problem is exit 1. What each line means and what to do is in [site-checking.md](site-checking.md).

## 6. pack

```
orivon-sdk pack
```

```
car out/com.acme.shop-1.2.0.car · 14 files · 17 blocks · 243113 bytes
CID <CID>
pkg-hash sha256:<64 hex>
Keep this bundle pinned where it stays reachable: the Store hides a listing whose files it cannot fetch.
```

The address a visitor opens, and a name for it, are in [site-publishing.md](site-publishing.md).

## A site with no build step

`orivon-sdk init my-site --template site` writes a site of plain files with a page that saves a note in the site's private storage. It asks two questions, `id` and `name`, each also a flag, and `--yes` takes the defaults. You run `orivon-sdk hash` after an edit in the place of `build`, and `orivon-sdk dev` prints the command that serves `site/` and the address to open in Orivon: `python3 -m http.server 4780 --bind 127.0.0.1 --directory site` and `http://127.0.0.1:4780/`. A project of plain pages with no `build` script, in `site/`, `public/`, `www/` or `docs/`, is taken the same way by `init`, which copies the visitor page into the folder and prints the two tags to add to each page. With its `index.html` at the root of the project, `init` stops and says to move the site into a folder: the root holds your `package.json` and `node_modules`, and neither belongs in the bundle.

## A framework `init` does not know

`init` says `no framework recognised in this project: the answers given say how it builds` and asks for what the framework did not say: `Build command` and `Folder the build writes`, then, to use `dev`, `Command that serves it while you edit (empty for none)` and `Address it answers at`. Each is also a flag, `--build`, `--output`, `--dev` and `--dev-url`; with no terminal to ask, `init` names the missing ones and exits 2. A project with a build and no `dev` section is refused by `dev`, which says which two keys to add; `build` and `preview` need none.

## What your page imports

`@orivon/site` is one file of plain JavaScript that touches nothing until a function is called, so it works in a server-rendering pass too. A page starts with three calls:

```js
import { siteState, grants, explain } from '@orivon/site'

const state = await siteState() // 'absent' | 'unregistered' | 'registered' | 'refused'
const granted = await grants.request({ capability: 'fs' }) // asks the person, then reads the grants again
  .catch((error) => { showMessage(explain(error).words); return false })
```

`siteState()` says what the page is to Orivon: `absent` outside it, `registered` once the site is accepted. `grants.request({ capability })` asks for a capability the manifest declares and answers true or false. `explain(error)` is `{ code, words }`: one sentence in the browser's words. The rest of the package, and the capabilities, are in [site-manifest.md](site-manifest.md#in-the-page).

---

[All docs](../README.md#documentation) · Next: [Frameworks for a site](site-frameworks.md)
