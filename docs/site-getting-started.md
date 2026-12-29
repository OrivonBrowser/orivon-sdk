# Getting started with a site

For a developer whose site is made by a framework's own tool (Vite, Next.js, Nuxt, SvelteKit, Astro, Angular, or any that writes a folder of pages): from that project to the site open in Orivon, in the order you do it.

| Step | Command | What you get |
|---|---|---|
| 1 | `orivon-sdk init` | `orivon.json`, and what makes your framework write a static site |
| 2 | `orivon-sdk dev` | Your dev server behind a proxy, at an address to open in Orivon |
| 3 | `orivon-sdk build` | The site folder, made from your build |
| 4 | `orivon-sdk preview` | That folder, answered as Orivon answers an installed site |
| 5 | `orivon-sdk check` | What Orivon would refuse or ignore in it |
| 6 | `orivon-sdk release ipns` | One file to upload, under an IPNS name that stays yours |

## Before you start

- **Node 22.18 or newer**, and whatever your framework asks for on top.
- **Orivon**, the one this SDK version is synced to: `orivon-sdk --version` names it ([versioning.md](versioning.md#the-orivon-it-is-synced-to)), and everything here holds for it. Until the release that is the pre-release Orivon: [PRE-RELEASE.md](../PRE-RELEASE.md).
- **Two packages**, both on npm. `orivon-sdk` is the command line, a development tool: `npm install orivon-sdk` in your project, and `npx orivon-sdk <command>` runs it. `orivon-site` is what your page imports, at the end of this page: `npm install orivon-site` in your project.

## 1. init

In your project's folder:

```
npx orivon-sdk init
```

A dependency such as `vite` or a file such as `next.config.mjs` names the framework: [site-frameworks.md](site-frameworks.md) has the table. For a Vite project it prints:

```
detected Vite (dependency "vite")
wrote orivon.json
Visitor page: wrote gate.title, gate.description, gate.icon and gate.background into orivon.json, the pictures into .orivon/visitor-page/: what a browser that is not Orivon shows of the site, so change any of the four there
Addresses: Orivon, a name and a subdomain gateway serve a site at the root of an address, where addresses written from the root (/assets/app.js) find their files at every depth; to open the site under a path such as a gateway's /ipfs/<cid>/ as well, see section Opening under a path of docs/site-frameworks.md of the SDK.
Routing: Vite chooses no router: history routing (/inbox/42) loads on a typed address and on a reload in Orivon, installed and through orivon-sdk preview, when the site's addresses are written from the root, and with relative addresses only for a route of one part (/about); under a gateway's /ipfs/<cid>/ no history router showed a route with either kind of address; hash routing (/#/inbox/42) keeps its route after the #, which no server is sent, so it needs no rule anywhere.
added .orivon/* and !.orivon/visitor-page/ to .gitignore
Next:
  orivon-sdk build
  orivon-sdk check
  orivon-sdk dev
```

It writes `orivon.json` and two pictures in `.orivon/visitor-page/`, and adds two lines to your `.gitignore`: git ignores `.orivon/`, where the SDK keeps its own files, but for those pictures. It edits nothing else, and it stops when `orivon.json` exists. The file says how your site is built and served, and what [the visitor page](visitor-page-site.md) shows of it:

```json
{
  "framework": "vite",
  "gate": {
    "title": "my-site",
    "description": "To open it you need a browser that supports its advanced capabilities.",
    "icon": ".orivon/visitor-page/icon.svg",
    "background": ".orivon/visitor-page/background.svg"
  }
}
```

The SDK builds and starts a Vite project, and React, Vue and Svelte on it, through its own Vite, and a Next.js project through its own Next.js, so the file names the framework and no command, and none of your `package.json` scripts is run. A project built by its commands (Nuxt, SvelteKit, Astro, Angular and the other rows of the table) gets its `build` and `start` beside `framework`, with your `package.json` script run by your package manager where one runs the framework's command, and so does any project given `--build`, `--output`, `--dev` or `--dev-url`.

The manifest, the file that says what the site is, is composed from it: `id`, `name` and `version` come from your `package.json` until you write them in `orivon.json` ([site-manifest.md](site-manifest.md)).

The line that starts `Addresses` says where Orivon serves a site and that addresses written from the root find their files at every depth there; `init` applies no setting for them, and [site-frameworks.md](site-frameworks.md#opening-under-a-path) says what opening the site under a path as well takes, and what it costs. For Next.js, Nuxt, SvelteKit and React Router a line that starts `For a static site` comes first, and says what makes the framework write one, which you do apply. Read the line that starts `Routing` too. For Next.js, Nuxt and SvelteKit a line that starts `Repeatable builds` says what makes two builds of the same source print the same `Bundle` line ([site-repeatable-builds.md](site-repeatable-builds.md)).

## 2. dev

```
npx orivon-sdk dev
```

For a project whose file holds `framework` alone, the SDK starts the project's own Vite or Next.js and prints what [site-start.md](site-start.md#a-project-started-through-its-framework) shows. What follows is a project built by its commands. It starts your dev server and prints:

```
Starting your dev server: npm run dev
If that crashes, try removing 'start' from orivon.json and keeping only 'build': it might just be that the start script is not compatible with orivon-sdk.
Alternatively, create or use a 'start' script compatible with Orivon: one that only serves the site.
  (the dev server's own lines)
Your dev server answers at http://localhost:5173
Web3site ready: open http://127.0.0.1:4780 in Orivon
Ctrl+C stops this proxy and your dev server.
```

Open the address of the ready line in Orivon, not the dev server's own: the proxy answers the manifest and fits the pages so that they run as an installed site's do. Orivon asks its question once for that address in each launch, and a new port asks again, so leave `port` as it is. A source change reaches the open page by your framework's own hot reload, which the proxy passes through ([below](#what-dev-showed) says what each did). The rest is in [site-dev.md](site-dev.md).

### What `dev` showed

Through `orivon-sdk dev`, a Vite React and a SvelteKit project were opened in Orivon: the page ran as a registered site's, and a source change reached it in place in about a second, with the document kept. Behind a proxy of the same kind that passes the hot-reload socket through, five more dev servers rendered their page after the question was answered: in place for Vue, Angular and Nuxt, by Fast Refresh for Next, by a whole reload for Astro. A dev server opened at its own address, with no proxy, is not fitted: Vue ran and React's page stayed blank, since the React plugin writes an inline script; the pages of the others carry inline scripts too, from reading them, not from a run.

## 3. build

```
npx orivon-sdk build
```

For a project whose file holds `framework` alone, `build` runs the project's own Vite or Next.js, with no command of yours ([site-start.md](site-start.md#a-project-started-through-its-framework)). What follows is one built by its commands.

```
> npm run build
Copied dist to dist: 14 files
Prepared 1 page: inline scripts moved into 2 files
Visitor page on 1 page (mode page): a browser that is not Orivon is told what this site needs
Bundle sha256:<64 hex> · 22 files · 243113 bytes
```

It runs your build command, moves its output to `.orivon/raw` and writes the site to `dist`, moves each inline script into a file (Orivon runs no inline script once a site is accepted), writes the link to the manifest, places [the visitor page](visitor-page.md) and prints the bundle hash. The rest is in [cli-site.md](cli-site.md#build).

## 4. preview

```
npx orivon-sdk preview
```

```
Serving dist at http://127.0.0.1:4781 the way <the Orivon this SDK is synced to> answers an installed site
Open that address in Orivon. Ctrl+C stops it.
It answers paths and nothing more: it does not pin a copy of the site, run an update, or send the policy header that Orivon adds itself to a loopback address that holds a grant.
GET /  200  index.html (the entry)
```

It answers each path as an installed site is answered, from the folder you will publish, read once: start it again after a build. The table of answers is in [site-routing.md](site-routing.md).

## 5. check

```
npx orivon-sdk check
```

It prints a line for each `problem`, `warning` and `hint`, then:

```
the manifest, the files and the capability keys checked · 0 problems, 0 warnings
The browser's install plan runs more checks when the site is added in Orivon.
```

A problem is exit 1. What each line means and what to do is in [site-checking.md](site-checking.md).

## 6. release

```
npx orivon-sdk release ipns
```

```
IPNS Key created
CID <CID> added to ipns://k51...
Package path: /path/to/project/orivon-release/<name>-<date>.orivon-console.zip

Open https://launch.orivon.eth.limo to host your package and domain for free!
```

Back up the key file it made: it is the only thing that can update the address. The key and the file are in [site-release.md](site-release.md); `orivon-sdk pack`, for a node or a pinning service of your own, in [site-publishing.md](site-publishing.md).

## A site with no build step

`orivon-sdk init my-site --template site` writes a site of plain files with a page that saves a note in the site's private storage. It asks two questions, `id` and `name`, each also a flag, and `--yes` takes the defaults. You run `orivon-sdk hash` after an edit in the place of `build`, and `orivon-sdk dev` prints the command that serves `site/` and the address to open in Orivon: `python3 -m http.server 4780 --bind 127.0.0.1 --directory site` and `http://127.0.0.1:4780/`. A project of plain pages with no `build` script, in `site/`, `public/`, `www/` or `docs/`, is taken the same way by `init`, which copies the visitor page into the folder and prints the two tags to add to each page. With its `index.html` at the root of the project, `init` writes `orivon.json` with `"framework": "html"` and the visitor page's `gate`, and edits no file of the folder.

## A framework `init` does not know

For a project whose `package.json` has a `build` script and no framework of the table, `init` says `no framework recognised in this project: the answers given say how it builds` and asks for what the framework did not say: `Build command` and `Folder the build writes`, then, to use `dev`, `Command that serves it while you edit (empty for none)` and `Address it answers at`. Each is also a flag, `--build`, `--output`, `--dev` and `--dev-url`; with no terminal to ask, `init` names the missing ones and exits 2. A project with a build and no `start` section is refused by `dev`, which says which two keys to add; `build` and `preview` need none.

A folder that holds no framework, no pages and no `build` script gets a new project: `init` writes a Web3site in React, Vue or Svelte on Vite (React unless `--framework` says otherwise), merged into the `package.json` there, and installs it ([site-init.md](site-init.md#init-in-a-new-folder)).

## What your page imports

`orivon-site` is one file of plain JavaScript that needs no window, so it works in a server-rendering pass too. A page starts with three calls:

```js
import { siteState, grants, explain } from 'orivon-site'

const state = await siteState() // 'absent' | 'unregistered' | 'registered' | 'refused'
const granted = await grants.request({ capability: 'fs' }) // asks the person, then reads the grants again
  .catch((error) => { showMessage(explain(error).words); return false })
```

`siteState()` says what the page is to Orivon: `absent` outside it, `registered` once the site is accepted. `grants.request({ capability })` asks for a capability the manifest declares and answers true or false. `explain(error)` is `{ code, words }`: one sentence in the browser's words. The rest of the package, and the capabilities, are in [site-manifest.md](site-manifest.md#in-the-page).

---

[All docs](../README.md#documentation) · Next: [Frameworks for a site](site-frameworks.md)
