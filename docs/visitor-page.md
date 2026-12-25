# The visitor page

For a developer whose Web3site may be opened in a browser that is not Orivon: what that visitor sees and can do, what `build` places on every page for it, and the `gate` key that sets it.

A Web3site cannot work in a browser that is not Orivon, so `build` gives every page a visitor page from `orivon-site`, unless `gate` says otherwise: it says what the site is, offers to open it in Orivon or to download Orivon, and lets the visitor go on. A site keeps the visitor page of the SDK version that built it. This page holds for the `orivon-site` of this SDK version and, for what Orivon does, for the Orivon it is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)). What no test holds is marked *provisional*.

```json
{ "build": { "command": "vite build", "output": "dist" }, "gate": { "mode": "page", "address": "mysite.eth" } }
```

## What a visitor sees

In a frame of another page the visitor page does nothing, and inside Orivon it only [waits](#in-orivon-before-the-grant). In another browser, in mode `page`, it replaces the site until the visitor continues: over the site's background picture, a card with its icon, "You've been invited to open", its title, its description and the name Orivon would open ([the site it names](visitor-page-site.md)), headed "You are accessing a Web3site" where the site has no title:

<!-- visitor-states:begin -->
| The visitor | The page says | And offers |
|---|---|---|
| Opens the site | To open it you need a browser that supports its advanced capabilities. | Open in Orivon; Continue in this browser, with "It may not work here." under them |
| Presses Open in Orivon | Opening Orivon... | Open in Orivon (held down); Continue |
| Then the page loses the focus or is hidden | Orivon is opening mysite.eth. You can close this tab. Nothing happened? | Download Orivon; Try again; Continue |
| Then the page keeps the focus for 2.5 s | Did Orivon open? | Download Orivon; Try again; Continue |
| Presses Download Orivon on a computer | Your download has started. Once Orivon is installed, press Open in Orivon. | Open in Orivon; Continue |
| Is on a phone | To open it you need a browser that supports its advanced capabilities. | Download Orivon; Continue in this browser, with "It may not work here." under them |
| Is on an ordinary domain, and the project names no `address` | To open it you need a browser that supports its advanced capabilities. | Download Orivon; Copy this address; Continue in this browser, with "It may not work here." under them |
| Presses Download Orivon on a computer | Your download has started. Once Orivon is installed, open this page's address in it. | Copy this address; Continue |
<!-- visitor-states:end -->

- **Open in Orivon** is a link to `orivon:open?u=<address>`, made from the address the visitor is on when it is pressed, query and fragment included. The browser hands it to Orivon on the visitor's own computer where the system has Orivon registered for `orivon:`. The page cannot tell whether Orivon opened, and goes by the signs in the table above.
- **Download Orivon** on a computer starts the newest installer of its system ([which](../packages/site/gate/README.md#what-it-stores-and-the-addresses)) and the page stays; a phone or a tablet (an Android browser, an iPad) and a system the page cannot tell go to `https://latest.orivonstack.com/#open=<the name and the path of the site>`. Either way it goes, in the same tab and with no referrer, by a link.
- **Continue** remembers the choice for the tab and loads the page again, so the site starts as it would have. The visitor page then stays as a small card in a corner, which folds to a chip and never closes: it stands after `<body>` once the document is read, and puts itself back, three times at most, where a page that renders the whole document takes it out. Where the browser keeps no choice at all, the page says "This browser will not remember the choice, so the site cannot start here." and reloads nothing.
- **Copy this address** says "Copied. Open it in Orivon."; where the browser refuses the clipboard, the address is shown selected under "Copy the address below, then open it in Orivon.".
- A visitor with JavaScript off reads `noscript.html`: what the site needs, and one link to the download.
- The page asks dark-mode extensions such as Dark Reader to leave it as drawn (`<meta name="darkreader-lock">`); the card does not, since the site runs under it.

## The three modes

| Mode | A visitor outside Orivon gets | Pick it when |
|---|---|---|
| **`page`** | The visitor page in place of the site, until Continue; a crawler that runs scripts reads it, not the site. The default | The site cannot do its work without Orivon, so nobody should see it half working |
| **`card`** | The site, running at once, and a card in a corner with the site's icon that says "<title> works best in Orivon." ("This Web3site works best in Orivon." with no title) and can be closed for the tab; a crawler that runs scripts reads the site | The site is worth reading or using as a website, and Orivon is a bonus |
| **`off`** | Nothing: no tag, no file, and no wait in Orivon | You show that visitor a message of your own, or the site is only ever opened in Orivon |

`gate` is a mode as a bare word (`"gate": "card"`), or an object of `mode`, `address`, `mount` and the four that say [what it names the site by](visitor-page-site.md), each optional.

## `address` and `mount`

The visitor page hands Orivon the address the visitor is on when it maps to one Orivon opens: a name on an `.eth` gateway, and an IPFS or IPNS gateway, by subdomain or by path. On any other host it cannot know where the site lives. `address` says, and `mount` says the path the site is served under there.

| The site is | The visitor is on | `gate` | Orivon is asked to open |
|---|---|---|---|
| On a gateway | `https://ipfs.io/ipfs/<cid>/docs/` | nothing | `ipfs://<cid>/docs/` |
| On a name | `https://mysite.eth.limo/about` | nothing | `mysite.eth/about` |
| On an ordinary domain | `https://shop.example.com/about` | `"address": "mysite.eth"` | `mysite.eth/about` |
| On an ordinary domain, under a path | `https://user.github.io/repo/about` | `"address": "mysite.eth", "mount": "/repo"` | `mysite.eth/about` |

```json
{ "build": { "command": "vite build", "output": "dist" }, "gate": { "address": "mysite.eth", "mount": "/repo" } }
```

- **`address`** is a `.eth` name, `ipfs://<name>` or `ipns://<name>`, with nothing after the name. Name it with a name, not a CID, since it is part of the bundle ([site-publishing.md](site-publishing.md#the-address-of-the-visitor-page)). With none, `check` hints when a project with a build names none.
- **`mount`** starts with `/` and holds no `?` or `#`. It is left out of the address Orivon opens.
- Each is refused when the visitor page itself would not take it.
- **A gateway path** whose name holds an escaped letter, digit or one of `-._~` (`/ipfs/bafy%62...`) is read as the plain character, and no other escape is.

## What `build` writes

- It copies the seven files of `orivon-site`'s `gate/` folder, `core.js`, `gate.js`, `gate.css`, `orivon-mark.png`, `noscript.html`, `default-icon.svg` and `default-background.svg`, into `<out>/orivon-gate/`, and the project's pictures beside them as `site-icon.<ext>` and `site-background.<ext>`. It writes two script tags ahead of the first script or stylesheet of every page, with the link to the manifest before them, and the text of `noscript.html` first in `<body>`, without the newline the file ends with, so that no text node of its own stands before the page's first element (a Next.js page, which React reads node by node, would be drawn again), changes no other byte of a page, and says "Visitor page on 1 page (mode page): a browser that is not Orivon is told what this site needs". For a page at the root:

```html
<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js" data-address="mysite.eth"></script>
```

  The second tag carries `data-title`, `data-description`, `data-icon` and `data-background` for what `gate` names ([which](visitor-page-site.md#what-build-writes)).

  A page in a folder takes one `../` before `orivon-gate` for each folder a page stands in. `build` writes the tags, the link to the manifest and the files its inline scripts move into as the scripts it runs do: from the root (`/orivon-gate/core.js`, `/orivon-gate/gate.js`, `/.well-known/orivon.json`) where all are and relative where any is not, and as its style sheets do where it has no script. A `<base href="/">` counts for what stands after it, and a page with no file of its own gets the relative form ([what each finds](site-routing.md#addresses-of-scripts-and-style-sheets)). The tags are classic scripts, never `async`, `defer` or `type="module"`.
- A folder `orivon-gate` in the build output with other content, and a page that already loads `orivon-gate/gate.js`, are refused with nothing written. `check` reads none of the visitor page's own files as yours.
- `build.json` records `gate` and the digests of the seven files and of the pictures, so `check`, `hash` and `pack` say to run `build` again when one changes ([cli-site.md](cli-site.md#a-site-that-was-not-built-from-this-project)).
- A site with no `build` carries the visitor page itself: the `site` template has it, and `init` copies it, with the two pictures, into a plain HTML project and prints the two tags to add ([site-getting-started.md](site-getting-started.md)). `check` hints on each page that has none or whose tag lacks what `gate` names, and warns of a file that a page carrying them lacks; `doctor` names a file that differs from the package's.

## In Orivon, before the grant

Before the person grants a Web3site its permissions, its tab has no Node `process`, and a Node module the site imports throws. Where the manifest declares a capability or the site imports Node or `electron`, `build` adds `data-wait="grant"` to the second tag, and `start` places the two tags so marked in each page it serves; in Orivon the visitor page holds such a site until the grant reloads the tab, under "This Web3site is waiting for its permissions" and "It needs them to run. If you declined them, open Site settings in Orivon's Settings, press Ask again beside this site under Web3sites you refused, then reload this page." Orivon keeps a published site's decline until the person asks again there. A page served from this computer (a loopback address, as `start` serves it) is asked again at its next load, so there the line is "It needs them to run. If you declined them, reload this page to be asked again." Elsewhere the mark does nothing. With `off` nothing waits: your scripts throw before the grant. *Provisional*: not run in Orivon.

## What a page's own policy has to allow

The visitor page loads two scripts, a stylesheet and three pictures from the site's own folder. `build` reads the `<meta http-equiv="Content-Security-Policy">` of each page:

- A `script-src` with no `'self'` gets `'self'` in its `script-src`, and a hint says so.
- A `style-src`, `img-src` or `default-src` that would refuse the stylesheet or the pictures is left as written, with one warning that names the directive and says what the visitor page then shows: unstyled, or without its pictures. Add `'self'` to it.
- A `script-src` with `strict-dynamic` ignores `'self'`: the warning says to remove the policy from the page.
- A page that requires Trusted Types, with a `trusted-types` list that omits `orivon-gate`, lets the site run as if there were no visitor page. `build` says nothing of it: add `orivon-gate` to the list.
- A policy your host sends as a header is never read by `build`. One that allows scripts by nonce only refuses the two tags, which carry none, and the site then opens as if there were no visitor page: `packages/site/tests/browser/hold-true.test.ts` holds it in the three engines. *Provisional* for hashes only: no test sends one.

The [contract](../packages/site/gate/README.md) holds what a visitor sees, the attributes and the files; [what the visitor page promises](visitor-page-promise.md), and what it does not.

---

[All docs](../README.md#documentation) · Previous: [<- The commands of a site](cli-site.md)
