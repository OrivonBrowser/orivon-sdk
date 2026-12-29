# The first run in an existing project

For an agent whose developer has a framework project and wants to see it in Orivon: the steps from `init` to a built site opened through `preview`, what each prints and what to do with it.

Each step holds for the Orivon this SDK version is synced to (the "Synced Orivon" row of `orivon-sdk doctor`). The lines below are the SDK's own: your framework prints its own between them.

## 1. Read the project, change nothing

Open `package.json` (its `build` and `dev` scripts, its dependencies), the framework's configuration file, and the folder the framework copies as it is (`public/`, or `static/` in SvelteKit and Gatsby). Note which files a component names by an address that begins with `/`: [traps-addresses.md](traps-addresses.md) says why. A project that is plain HTML has an `index.html` in `site/`, `public/`, `www/` or `docs/` and no `build` script.

## 2. `orivon-sdk init`

In the project's folder, with no folder name and no `--template`. It detects the framework by a dependency or a configuration file, writes `orivon.json` with what the visitor page names the site by (`gate`, its two pictures in `.orivon/visitor-page/`: `docs/visitor-page-site.md`), and adds the out folder `dist/` and `.orivon/*` with `!.orivon/visitor-page/` to the `.gitignore` it finds. It runs nothing of the project and edits no file the framework owns. For Vite, and React, Vue and Svelte on it, and Next.js, which the SDK builds itself, `orivon.json` holds `framework` alone: `start` and `build` run the project's own Vite or Next.js, so none of its scripts is run or written, and the type check a React template's `build` script runs before Vite (`tsc -b`) is yours to run. In a Next.js project `build` first names each setting `next.config.*` or `package.json` still lacks, with the line to add. For any other framework it writes the `build` and `start` sections too: where a script of your `package.json` runs the framework's command, it writes the script's run (`npm run build`) and names the script in its line, so the project's own `build` runs. `--build`, `--output`, `--dev` or `--dev-url` writes them for any framework. For a Vite project it prints:

```
detected Vite (dependency "vite")
wrote orivon.json
Visitor page: wrote gate.title, gate.description, gate.icon and gate.background into orivon.json, the pictures into .orivon/visitor-page/: what a browser that is not Orivon shows of the site, so change any of the four there
Addresses: Orivon, a name and a subdomain gateway serve a site at the root of an address, where addresses written from the root (/assets/app.js) find their files at every depth; to open the site under a path such as a gateway's /ipfs/<cid>/ as well, see section Opening under a path of docs/site-frameworks.md of the SDK.
Routing: Vite chooses no router: history routing (/inbox/42) loads on a typed address and on a reload in Orivon, installed and through orivon-sdk preview, when the site's addresses are written from the root, and with relative addresses only for a route of one part (/about); under a gateway's /ipfs/<cid>/ no history router showed a route with either kind of address; hash routing (/#/inbox/42) keeps its route after the #, which no server is sent, so it needs no rule anywhere.
added dist/, .orivon/* and !.orivon/visitor-page/ to .gitignore
```

then the commands to run next. The line that starts `Addresses` says where Orivon serves a site and that addresses written from the root find their files at every depth there; `init` applies no setting for them, and `docs/site-frameworks.md`, section Opening under a path, says what opening the site under a path as well takes, and what it costs. For Next.js, Nuxt, SvelteKit and React Router a line that starts `For a static site` comes first, and says what makes the framework write one, which you do apply. Read the "Routing" line against the project's router. For Next.js, Nuxt and SvelteKit a line that starts `Repeatable builds` says what makes two builds of the same source print the same `Bundle` line (`docs/site-repeatable-builds.md`). A project whose `package.json` has a `build` script no row knows is asked three things, each also a flag: `--build` (the command), `--output` (the folder it writes), and `--dev` with `--dev-url` (the dev server); without a terminal a missing `--build` or `--output` is exit 2. A folder with no framework, no pages and no `build` script gets a new project instead (`docs/site-init.md`, section `init` in a new folder). A row it marks as not confirmed says "check it there before you rely on it" after its lines. `init` stops with exit 1 when `orivon.json` is already there. The row of each framework: `docs/site-frameworks.md`.

## 3. Write the manifest

`orivon.json` holds the manifest's keys beside the SDK's: `build` writes them into the site, with `id`, `name` and `version` from `package.json` where it writes none. Set `name`, and declare in `capabilities` only the keys a page asks for. Leave `assets` out: `hash` writes it, and `orivon.json` is refused with it. Which keys, and what each lets a page do: `docs/site-manifest.md`.

## 4. `orivon-sdk dev`, while you edit

For a project whose `orivon.json` holds `framework` alone, it starts the project's own Vite or Next.js and prints what `docs/site-start.md` shows; the rest of this step is a project built by its commands. It starts the project's own dev server behind a proxy that makes its pages run as Orivon runs an installed site:

```
Starting your dev server: npm run dev
If that crashes, try removing 'start' from orivon.json and keeping only 'build': it might just be that the start script is not compatible with orivon-sdk.
Alternatively, create or use a 'start' script compatible with Orivon: one that only serves the site.
  (the dev server's own lines)
Your dev server answers at http://localhost:5173
Web3site ready: open http://127.0.0.1:4780 in Orivon
Ctrl+C stops this proxy and your dev server.
```

Open the address of the ready line in Orivon, which asks once whether the site may use what its manifest declares. Hot reload works through the proxy. If you started the dev server yourself, `orivon-sdk dev --no-run` expects it at `start.url` and starts nothing. The proxy listens on `127.0.0.1` only: open it there, or at `localhost` where that name means `127.0.0.1`; a request addressed to any other name gets a 403.

## 5. `orivon-sdk build`

For a project whose `orivon.json` holds `framework` alone, `build` runs the project's own Vite or Next.js and no command of yours; the rest of this step is a project built by its commands.

```
> npm run build
Copied dist to dist: 14 files
Prepared 1 page: inline scripts moved into 2 files
Visitor page on 1 page (mode page): a browser that is not Orivon is told what this site needs
Bundle sha256:<64 hex> · 22 files · 243113 bytes
```

The first line is your build command and what it prints. The rest is the SDK's: the output moved to `.orivon/raw` and copied to `dist`, the pages fitted (inline scripts and `on...=` attributes moved into files, the manifest link written), the visitor page placed, and the bundle hash. A failing command ends `build` with its own exit code and nothing is copied: fix what it printed above the SDK's line.

A project with no build runs `orivon-sdk hash` in place of `build`, and `site/` is the folder.

## 6. `orivon-sdk check`

```
the manifest, the files and the capability keys checked · 0 problems, 0 warnings
The browser's install plan runs more checks when the site is added in Orivon.
```

A finding is a line before these: `problem`, `warning` or `hint`, with the file and the cause. A problem is exit 1; fix each. A warning or a hint is yours to judge with the developer. What causes each line and the one thing to do: `docs/site-checking.md`. The hint that `gate` has no address is the developer's to settle once the site has a name ([publishing.md](publishing.md)): never write one yourself.

## 7. `orivon-sdk preview`, before you publish

```
Serving dist at http://127.0.0.1:4781 the way <the Orivon> answers an installed site
Open that address in Orivon. Ctrl+C stops it.
GET /  200  index.html (the entry)
GET /inbox/42  200  index.html (the entry: no file at this path)
GET /missing.js  404
```

Open the address in Orivon, answer the question once and walk through every page and route: follow each link, then type each address and reload on it, a route of two parts (`/inbox/42`) first of all, since it is the one a relative address leaves blank. Every request is a line. A 404 on a script or a style sheet is a file the site lacks or an address that left the folder; a 404 on a page load is an address whose last part has a dot and names no file. `preview` reads the folder once, so start it again after each `build`. It sends no policy header, pins no copy and runs no update, so it shows how Orivon answers a path and nothing more.

The visitor page does nothing inside Orivon. Open the address in another browser to see it; `docs/visitor-page.md` says what a visitor sees there.

## 8. `orivon-sdk pack`

When `check` is clean and the walk through `preview` was right, `pack` writes the CAR file, its CID and the package hash: [publishing.md](publishing.md).

The long form of this page, for a framework you have not met: `docs/site-getting-started.md`.
