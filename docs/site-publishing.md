# Publishing a site

For a developer with a site who wants an address another person can open: what `pack` writes, the address the visitor page hands to Orivon, what an update is, and what a service worker of the site does.

This page is for a Web3site, a site that carries a manifest (`.well-known/orivon.json`) and that Orivon runs from its folder. The Store lists integrations, not sites: [publishing.md](publishing.md) is the page for listing one, and `orivon-sdk listing` has nothing to draft for a site. Everything here holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)).

**Provisional.** `pack` and the address of the visitor page are held by tests. A first visit by the address was made by hand at SDK commit bfd7dc9, no test of this repository holds it, and nothing runs it again when `pack` changes: the CAR file `pack` wrote was given to a test gateway on one computer, `ipfs://<CID>` was opened in a development build of Orivon (not the commit this SDK is synced to), the install question was answered, and each page was found, and so were the bundle hash `build` printed and the CID `pack` printed in what Orivon recorded. The rest of the way is not held: no test and no measurement has opened that file from a pinning service or a node of your own, or by a name, so those are described from what each part does. What would settle it: pin the file, open `ipfs://<CID>` in Orivon on another computer, then point a name at it and open the name.

## Publish with one command

```
npx orivon-sdk release ipns
```

One file to upload, under an IPNS name that stays yours: [site-release.md](site-release.md). The rest of this page is for a pinning service or a node of your own.

## Make a CAR file instead

For a pinning service or a node of your own:

```
npx orivon-sdk build     # a project with a framework: your build, then the site folder
npx orivon-sdk check
npx orivon-sdk pack
```

A site with no build step runs `orivon-sdk hash` in place of `build`. `pack` refuses a folder `hash` has not declared as it stands, and a project `check` finds a problem in ([cli.md](cli-release.md#pack)). It writes `.orivon/<id>-<version>.car`, named from the manifest's `id` and `version`, and prints:

```
car out/com.acme.shop-1.2.0.car · 14 files · 17 blocks · 243113 bytes
CID <CID>
pkg-hash sha256:<64 hex>
Keep this bundle pinned where it stays reachable: the Store hides a listing whose files it cannot fetch.
```

- **The CAR file** is a container for the blocks IPFS tools import. IPFS is a network where content is named by what it holds: the **CID** is a hash of your site folder, so whoever serves that CID serves exactly those files. The file's only root is that CID, which is the one Kubo computes for the folder (`ipfs add --only-hash -r -H --cid-version=1`): `pack --kubo` asks Kubo and stops on a difference.
- **`pkg-hash`** is the bundle hash: one SHA-256 over the paths and bytes of the files of the bundle, the value `build` and `hash` print last, after `Bundle` ([how it is made](https://github.com/OrivonBrowser/orivon-mvp/blob/565b3edd3862f1b6845e779b9d8fee4ddb9c6bf1/docs/architecture/bundle-hash.md)).
- **`.orivon/pack.json`** holds `cid`, `car`, `bundleHash`, `files`, `bytes` and `sdk`.
- **Packing is repeatable:** the same folder gives the same file and the same CID, and a changed byte gives another bundle hash and another CID. A rebuild of the same source is the same folder only where the framework's build repeats ([site-repeatable-builds.md](site-repeatable-builds.md)).
- **The last line** is the SDK's one reminder, written for the Store. A site has no listing; the other half of it, keeping the bundle where it stays reachable, is the next section. For a site `listing` says it plainly: a Web3site is published as the folder orivon-sdk pack writes, at the ipfs:// address of the CID it prints.

## Few files

Orivon and a gateway fetch a site a file at a time, each a round trip and a hash to check, so `build` ships as few files as it can:

- **Vite**, as `build` runs it: one style sheet for a site of one page; a file under 16 KiB, but a script, put into what loads it as a `data:` address; and the shim's modules a page loads only after a dynamic import in one chunk, where Vite would cut one for each set of later modules that shares them. Where your `vite.config` sets `build.cssCodeSplit`, `build.assetsInlineLimit` or a chunk option of the output, yours is kept and `build` prints a line that names it. A Vite before 8 builds with Rollup and gets the first two.
- **Next.js** 16.5 and later: `withOrivon` sets `experimental.turbopackChunking` where your configuration does not. Seen with next 16.5.1: the template's page loads its scripts from five files where Next alone writes seven.
- **A folder of pages**: a script the SDK bundles ships as its bundle alone, without the files it was made from, unless a page names one or a script that ships imports it.
- **Every site** but an Electron app's: no `.gz` or `.br` file beside its plain file, an archive (`.tar.gz`) aside. A gateway hands a file back as it is, never inflated, so a page would read compressed bytes. A copy beside its plain file is left out with one warning that counts them; one with none is a file of the site, and stays with a warning that names it.

To ship fewer still, split off a chunk only when it is large and rarely needed, and keep a small image or font under 16 KiB.

## Small scripts

`build` minifies the scripts it bundles itself: an Electron app's main process, preload and processes, and a page script that loads a Node module or `electron`. The names of functions and classes are kept, so a stack trace names them, and a position in it is a column of one long line. `start` writes the same scripts readable, with a comment above each module that names its file. A script your framework's own build writes is as that build wrote it.

`build` leaves the source maps out of the site, since the maps of a build are often half its bytes. A file named `.map` that holds a source map is not shipped, a script that names one keeps its last line as it was written, and `build` says how many maps it left out. `"keepSourceMaps": true` in `orivon.json` ships them, and has `build` write a map beside each script it bundles itself, named in the script's last line.

## Keep it reachable

The SDK sends the file nowhere, and nothing in Orivon keeps a copy for you. To pin a CID is to ask a node to keep a copy and serve it for as long as you want the site to open. Two ways, with what each costs in [publishing.md](publishing.md#staying-reachable):

- **A pinning service** that takes CAR uploads: you send it the file.
- **A node of your own** that imports the file, pins the CID and stays on.

Provisional: that a node imports the file and serves the CID as a site Orivon opens.

## Give it a name

A CID names one build: a new build has a new CID. A name that you can move gives people one address that outlasts builds. Two kinds of name can point at a CID:

- **An ENS name** (`mysite.eth`), whose `contenthash` record, the record ENS keeps for a site's content, you set to `ipfs://<CID>`.
- **An IPNS key**, a name that you point at a CID and can point at another later (`ipns://<key>`).

The SDK sets neither. Provisional, as this whole section: that Orivon opens a site given by one of them, and what it shows, was not run with a site `pack` wrote.

## The address of the visitor page

A visitor whose browser is not Orivon meets the visitor page, with a button that opens the site in Orivon ([visitor-page.md](visitor-page.md)). When the visitor is on a gateway or an `.eth` gateway, the page reads the address from where the visitor is. On an ordinary domain it cannot, so you name it, as `gate.address` in `orivon.json`, and set it to the name from the section above: a `.eth` name, `ipfs://<name>` or `ipns://<name>`, with nothing after the name. An `https://` address, or a path after the name, makes the project file refused, because the page hands Orivon a name or a content address and never a web address. A site with no `build` writes the address as `data-address` on the second tag of each page ([the page's contract](../packages/site/gate/README.md)).

```json
{ "build": { "command": "vite build", "output": "dist" }, "gate": { "address": "mysite.eth" } }
```

**Name it with a name, not a CID**, because the address is written into every page, so it is part of the bundle: change it and `build` makes another bundle, and `check`, `hash` and `pack` ask for a new build. The CID of a build cannot be written into the build it names, and a name you own is known before you build. Provisional: what Orivon does with `ipns://<name>` once the link is followed (the link itself is checked against Orivon's own parser).

## Deep links in another browser

A history router's address such as `/inbox/42` names no file. Orivon answers it with the entry ([site-routing.md](site-routing.md)); a gateway answers it for itself. Seen with Kubo 0.43.2, offline, in a headless Chromium, with a Vite and React Router project: at `/about` and `/inbox/42` the gateway answered its own 404 page, so a link a visitor shares to a route of the site opens nothing. A `_redirects` file in the site folder (`public/_redirects` in that project) with the rule `/* /index.html 200` changed that where the gateway serves the site at a subdomain: it answered the entry at the typed address. Under a path (`/ipfs/<cid>/`) it never did. The specification of the file (specs.ipfs.tech/http-gateways/web-redirects-file/) says a subdomain gateway or a DNSLink gateway reads it, and that a file the site holds is never rewritten. What a gateway at a name such as `mysite.eth` does with the file is not known: no documentation read says, and none was run.

Two costs seen with the rule: the file joins the bundle, so the bundle hash and the CID change; and an address of a script or a style sheet that names no file is answered with the entry's bytes under the type of the name asked, so a mistyped one fails as a script error and not as a 404. A hash router (`/#/inbox/42`) needs no rule, since what follows the `#` is never sent to a server. `check` hints at a `_redirects` file, and `build` writes none ([site-checking.md](site-checking.md#the-other-findings)).

## An update

1. Change the site and raise `version` in the manifest: the file's name carries it.
2. Run `build` (or `hash`), `check` and `pack`: a new bundle hash, a new CID, a new file.
3. Pin the new file, then move the name: set the ENS record again (a transaction you sign), or publish the IPNS key to the new CID.

A `gate.address` that is a name stays the same in every build, so an update changes no address you gave out. A CID opens the build it names, and no other, for as long as someone pins it. What a person who installed the old build is shown when the name moves is not described here: no test and no measurement of this SDK shows it.

## A service worker

A page that registers a worker written in a file beside it (`navigator.serviceWorker.register('sw.js')`) works as in any browser, for the folder its file is in: the registration resolves, the worker becomes active and takes the page, a `fetch` of an address in that folder that no file holds is answered by the worker, and a reloaded page is controlled by it from the start. It was opened in a development build of Orivon on Chrome 152, through `preview` and as an installed site, and in headless Chromium, Firefox and WebKit with and without the policy. The `worker-src 'self' blob:` of the policy admits a worker from a file of the site. [site-policy.md](site-policy.md#the-policy) lists the policy, and [what was not measured](site-policy.md#what-was-not-measured) there says that no release of Orivon was run.

Not measured:

- A worker asked for a wider scope than its folder (Orivon sends no `Service-Worker-Allowed` header), and what a worker's cache answers after the site is updated to a new version.
- A request to another host: a worker's own `fetch` is not routed through the site's grants, and none was made.

---

[All docs](../README.md#documentation)
