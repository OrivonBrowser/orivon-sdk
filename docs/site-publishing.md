# Publishing a site

For a developer with a built site folder who wants an address another person can open: what `pack` writes, what you do with it outside the SDK, the address the visitor page hands to Orivon, and what an update is.

This page is for a Web3site, a site that carries a manifest (`.well-known/orivon.json`) and that Orivon runs from its folder. The Store lists integrations, not sites: [publishing.md](publishing.md) is the page for listing one, and `orivon-sdk listing` has nothing to draft for a site. Everything here holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)).

**Provisional.** `pack` and the address of the visitor page are held by tests, and each section says what is held. The way from the file to a visit is not: no test and no measurement has opened in Orivon the CAR file `pack` wrote, by its address or by a name, so that way is described from what each part does. What would settle it: pack a built site, pin it, open `ipfs://<CID>` in Orivon and answer the install question, then point a name at it and open the name.

## Make the file

```
orivon-sdk build     # a project with a framework: your build, then the site folder
orivon-sdk check
orivon-sdk pack
```

A site with no build step runs `orivon-sdk hash` in place of `build`. `pack` refuses a folder `hash` has not declared as it stands, and a project `check` finds a problem in ([cli.md](cli.md#pack)). It writes `<out>/<id>-<version>.car`, named from the manifest's `id` and `version`, and prints:

```
car out/com.acme.shop-1.2.0.car · 14 files · 17 blocks · 243113 bytes
CID <CID>
pkg-hash sha256:<64 hex>
Keep this bundle pinned where it stays reachable: the Store hides a listing whose files it cannot fetch.
```

- **The CAR file** is a container for the blocks IPFS tools import. IPFS is a network where content is named by what it holds: the **CID** is a hash of your site folder, so whoever serves that CID serves exactly those files. The file's only root is that CID, and it is the CID Kubo's `ipfs add` gives the folder: `pack --kubo` asks Kubo and stops on a difference.
- **`pkg-hash`** is the bundle hash: one SHA-256 over the paths and bytes of the files of the bundle, the value `build` and `hash` print last, after `Bundle` ([how it is made](https://github.com/OrivonBrowser/orivon-mvp/blob/e45fe72cedcd72a1b0931894be29e065b4084aae/docs/architecture/bundle-hash.md)).
- **`<out>/pack.json`** holds `cid`, `car`, `bundleHash`, `files`, `bytes` and `sdk`.
- **Packing is repeatable:** the same folder gives the same file and the same CID, and a changed byte gives another bundle hash and another CID.
- **The last line** is the SDK's one reminder, written for the Store. A site has no listing; the other half of it, keeping the bundle where it stays reachable, is the next section. For a site `listing` says it plainly: a Web3site is published as the folder orivon-sdk pack writes, at the ipfs:// address of the CID it prints.

## Keep it reachable

The SDK sends the file nowhere, and nothing in Orivon keeps a copy for you. To pin a CID is to ask a node to keep a copy and serve it for as long as you want the site to open. Two ways, with what each costs in [publishing.md](publishing.md#staying-reachable):

- **A pinning service** that takes CAR uploads: you send it the file.
- **A node of your own** that imports the file, pins the CID and stays on.

Held by a test: the file is a well-formed CAR with one root. Provisional: that a node imports it and serves the CID as a site Orivon opens.

## Give it a name

A CID names one build: a new build has a new CID. A name that you can move gives people one address that outlasts builds. Two kinds of name can point at a CID:

- **An ENS name** (`mysite.eth`), whose `contenthash` record, the record ENS keeps for a site's content, you set to `ipfs://<CID>`.
- **An IPNS key**, a name that you point at a CID and can point at another later (`ipns://<key>`).

The SDK sets neither. Provisional, as this whole section: that Orivon opens a site given by one of them, and what it shows, was not run with a site `pack` wrote.

## The address of the visitor page

A visitor whose browser is not Orivon meets the visitor page, with a button that opens the site in Orivon ([cli-site.md](cli-site.md#the-visitor-page)). Where the button sends Orivon is read from where the visitor is when that is a gateway or an `.eth` gateway. On an ordinary domain the page cannot know it, so you name it, as `gate.address` in `orivon-sdk.json`: a `.eth` name, `ipfs://<name>` or `ipns://<name>`, with nothing after the name. An `https://` address, or a path after the name, makes the project file refused, because the page hands Orivon a name or a content address and never a web address. A site with no `build` writes the address as `data-address` on the second tag of each page ([the page's contract](../packages/site/gate/README.md)).

```json
{ "sdk": 1, "build": { "command": "vite build", "output": "dist" }, "gate": { "address": "mysite.eth" } }
```

**Name it with a name, not a CID**, because the address is written into every page, so it is part of the bundle: change it and `build` makes another bundle, and `check`, `hash` and `pack` ask for a new build. The CID of a build cannot be written into the build it names, and a name you own is known before you build. Held by tests: the accepted and refused forms, and the bundle hash moving with the address. Provisional: what Orivon does with `ipns://<name>` once the link is followed (the link itself is checked against Orivon's own parser).

## An update

1. Change the site and raise `version` in the manifest: the file's name carries it.
2. Run `build` (or `hash`), `check` and `pack`: a new bundle hash, a new CID, a new file.
3. Pin the new file, then move the name: set the ENS record again (a transaction you sign), or publish the IPNS key to the new CID.

A `gate.address` that is a name needs no rebuild, and an address that is a CID still opens the old build for as long as someone pins it. What a person who installed the old build is shown when the name moves is not described here: no test and no measurement of this SDK shows it.

---

[All docs](../README.md#documentation)
