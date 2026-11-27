# The visitor page

For a developer whose Web3site may be opened in a browser that is not Orivon: what that visitor sees and can do, what `build` places on every page for it, and the `gate` key that sets it.

A Web3site opened in a browser that is not Orivon cannot work there, so `build` gives every page a visitor page, from `@orivon/site`: it says what the site is, offers to open it in Orivon or to download Orivon, and lets the visitor go on. It is on unless `gate` says otherwise. It is part of your bundle, so a site keeps the visitor page of the SDK version that built it. This page holds for the `@orivon/site` of this SDK version and, for what the link does in Orivon, for the Orivon it is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)). What no test holds is marked *provisional*.

```json
{ "sdk": 1, "build": { "command": "vite build", "output": "dist" }, "gate": { "mode": "page", "address": "mysite.eth" } }
```

## What a visitor sees

Inside Orivon, and in a frame of another page, the visitor page does nothing. In another browser, in mode `page`, it replaces the site under the heading "You are accessing a Web3site" until the visitor continues:

<!-- visitor-states:begin -->
| The visitor | The page says | And offers |
|---|---|---|
| Opens the site | To open it you need a browser that supports its advanced capabilities. | Open in Orivon; Continue in this browser. It may not work here. |
| Presses Open in Orivon | Opening Orivon... | Open in Orivon (held down); Continue |
| Then the page loses the focus or is hidden | Orivon is opening mysite.eth. You can close this tab. Nothing happened? | Download Orivon; Try again; Continue |
| Then the page keeps the focus for 2.5 s | Did Orivon open? | Download Orivon; Try again; Continue |
| Is on a phone | To open it you need a browser that supports its advanced capabilities. | Download Orivon; Continue in this browser. It may not work here. |
| Is on an ordinary domain, and the project names no `address` | To open it you need a browser that supports its advanced capabilities. | Download Orivon; Copy this address; Continue in this browser. It may not work here. |
<!-- visitor-states:end -->

- **Open in Orivon** is a link to `orivon:open?u=<address>`, made from the address the visitor is on when it is pressed, query and fragment included. The browser hands it to Orivon on the visitor's own computer where the system has Orivon registered for `orivon:`. The page cannot tell whether it has: a page that loses the focus or is hidden after the press is its sign that Orivon opened, and it asks when there is none.
- **Download Orivon** goes, in the same tab and with no referrer, to `https://latest.orivonstack.com/#open=<the name and the path of the site>`. A phone or a tablet (an Android browser, an iPad) is offered it in place of Open in Orivon.
- **Continue** remembers the choice for the tab and loads the page again, so the site starts as it would have. The visitor page then stays as a small card in a corner, which folds to a chip and never closes: it stands after `<body>` once the document is read, and puts itself back, three times at most, where a page that renders the whole document takes it out. Where the browser keeps no choice at all, the page says "This browser will not remember the choice, so the site cannot start here." and reloads nothing.
- **Copy this address** says "Copied. Open it in Orivon."; where the browser refuses the clipboard, the address is shown selected under "Copy the address below, then open it in Orivon.".
- A visitor with JavaScript off reads `noscript.html`: what the site needs, and one link to the download.

## The three modes

| Mode | A visitor outside Orivon gets | Pick it when |
|---|---|---|
| **`page`** | The visitor page in place of the site, until Continue; a crawler that runs scripts reads it, not the site. The default | The site cannot do its work without Orivon, so nobody should see it half working |
| **`card`** | The site, running at once, and a card in a corner that says "This Web3site works best in Orivon." and can be closed for the tab; a crawler that runs scripts reads the site | The site is worth reading or using as a website, and Orivon is a bonus |
| **`off`** | Nothing: no tag, no file | You show that visitor a message of your own, or the site is only ever opened in Orivon |

`gate` is a mode as a bare word (`"gate": "card"`), or an object of `mode`, `address` and `mount`, each optional.

## `address` and `mount`

The visitor page hands Orivon the address the visitor is on when it maps to one Orivon opens: a name on an `.eth` gateway, and an IPFS or IPNS gateway, by subdomain or by path. On any other host it cannot know where the site lives. `address` says, and `mount` says the path the site is served under there.

| The site is | The visitor is on | `gate` | Orivon is asked to open |
|---|---|---|---|
| On a gateway | `https://ipfs.io/ipfs/<cid>/docs/` | nothing | `ipfs://<cid>/docs/` |
| On a name | `https://mysite.eth.limo/about` | nothing | `mysite.eth/about` |
| On an ordinary domain | `https://shop.example.com/about` | `"address": "mysite.eth"` | `mysite.eth/about` |
| On an ordinary domain, under a path | `https://user.github.io/repo/about` | `"address": "mysite.eth", "mount": "/repo"` | `mysite.eth/about` |

```json
{ "sdk": 1, "build": { "command": "vite build", "output": "dist" }, "gate": { "address": "mysite.eth", "mount": "/repo" } }
```

- **`address`** is a `.eth` name, `ipfs://<name>` or `ipns://<name>`, with nothing after the name. An `https://` address, or a path after the name, is refused. Name it with a name, not a CID, since it is part of the bundle ([site-publishing.md](site-publishing.md#the-address-of-the-visitor-page)). With none on an ordinary domain the page offers the download and a copy of the address, and `check` hints when a project with a build names none.
- **`mount`** starts with `/` and holds no `?` or `#`. It is left out of the address Orivon opens.
- Each is refused when the visitor page itself would not take it.
- **A gateway path** whose name holds an escaped letter, digit or one of `-._~` (`/ipfs/bafy%62...`) is read as the plain character, and no other escape is.

## What `build` writes

- It copies the five files of `@orivon/site`'s `gate/` folder, `core.js`, `gate.js`, `gate.css`, `orivon-mark.png` and `noscript.html`, into `<out>/site/orivon-gate/`. It writes two script tags ahead of the first script or stylesheet of every page and the text of `noscript.html` first in `<body>`, changes no other byte of a page, and says "Visitor page on 1 page (mode page): a browser that is not Orivon is told what this site needs". For a page at the root:

```html
<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js" data-address="mysite.eth"></script>
```

  A page in a folder takes one `../` before `orivon-gate` for each folder a page stands in. `build` writes the tags, the link to the manifest and the files its inline scripts move into as the page's own scripts do: from the root (`/orivon-gate/core.js`, `/orivon-gate/gate.js`, `/.well-known/orivon.json`) where all are and relative where any is not, and as its style sheets do where it has no script. A `<base href="/">` counts for what stands after it, and a page with no file of its own gets the relative form ([what each finds](site-routing.md#addresses-of-scripts-and-style-sheets)). The tags are classic scripts, never `async`, `defer` or `type="module"`.
- A folder `orivon-gate` in the build output with other content, and a page that already loads `orivon-gate/gate.js`, are refused with nothing written. `check` reads none of the visitor page's own files as yours.
- `build.json` records the mode, the address, the mount and a digest of the five files, so `check`, `hash` and `pack` say to run `build` again when one changes, a newer SDK's files too ([cli-site.md](cli-site.md#a-site-that-was-not-built-from-this-project)).
- A site with no `build` carries the visitor page itself: the `site` template has it, and `init` in a plain HTML project copies the five files into `<site>/orivon-gate/` and prints the two tags to add, editing no page. `check` hints on each page that has none (not when `gate` is `off`) and warns of a file of the five that a page carrying them lacks; `doctor` names a file that differs from the package's.

## What a page's own policy has to allow

The visitor page loads two scripts, a stylesheet and a mark from the site's own folder. `build` reads the `<meta http-equiv="Content-Security-Policy">` of each page:

- A `script-src` with no `'self'` gets `'self'` in its `script-src`, and a hint says so.
- A `style-src`, `img-src` or `default-src` that would refuse the stylesheet or the mark is left as written, with one warning that names the directive and says what the visitor page then shows: unstyled, or without its mark. Add `'self'` to it.
- A `script-src` with `strict-dynamic` ignores `'self'`: the warning says to remove the policy from the page.
- A page that requires Trusted Types, with a `trusted-types` list that omits `orivon-gate`, refuses the write the visitor page holds the site with, and the site runs as if there were no visitor page. `build` says nothing of it: add `orivon-gate` to the list.
- A policy your host sends as a header is never read by `build`. One that allows scripts by nonce only refuses the two tags, which carry none, and the site then opens as if there were no visitor page: `packages/site/tests/browser/hold-true.test.ts` holds it in the three engines. *Provisional* for hashes only: no test sends one.

## What is promised, and what is not

In another browser, in mode `page`:

- **No script of the site runs before the visitor continues.** None of an inline, an external, a `defer`, an `async` or a module script, and the title, the `og:` tags and the icons stay as the site wrote them, where the two tags are classic scripts the parser read. `packages/site/tests/browser/hold.test.ts` holds it in Chromium, Firefox and WebKit.
- **After Continue the site starts as it would have**, every kind of script included.
- **A fault of the visitor page leaves the site running**, as if it were absent: a refused shadow root, a policy that refuses its script, a page that cannot be written to. So does a visitor page nobody can see (a style hides it, or it was taken out of the document): the site starts as after Continue. It does so by one reload, where the choice can be kept and the load is known not to be a reload; else, and for a hiding the browser does not report (a clip, a scale of zero, an element on top), the page stays blank.
- **Where it cannot hold the site it shows the card, and the site runs**: for a tag loaded late (`defer`), an `async` tag, one a script inserted. A module tag does nothing; a file loaded twice draws once.
- **It asks no host but the site's own,** stores only the choice (in `sessionStorage`, or in `history.state` where that is refused, for that history entry and not the tab) under the site's gateway path, which keeps two sites of one gateway origin apart as a convenience, not a boundary: another page of that origin can write it. It sets no cookie and does nothing inside Orivon or in a frame.

Not promised:

- **That no file of the site is fetched.** The browser may fetch the site's own files ahead of the visitor page and never runs them: the preload scanner did in all three engines, so a visitor's network panel shows them.
- **That the download page learns nothing of the site.** Its address holds the name and the path of the site and never the query or the fragment; Open in Orivon carries the whole address, to the visitor's own computer.
- **The look.** It is provisional, and a built site keeps the one it was built with.

What a visitor sees, the attributes and the files are in the [contract](../packages/site/gate/README.md); what `check` says of a page is in [site-checking.md](site-checking.md); what is not measured, with what would settle it, is in [the tests' page](../packages/site/tests/README.md#not-measured); to place the page in a project, start at [site-getting-started.md](site-getting-started.md).

---

[All docs](../README.md#documentation) · Previous: [<- The commands of a site](cli-site.md)
