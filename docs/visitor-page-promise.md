# What the visitor page promises

For a developer or a reviewer who needs to know what a visitor in a browser that is not Orivon is promised once `build` places the visitor page on a site, and what is not promised: [the visitor page](visitor-page.md) says how to set it.

In another browser, in mode `page`:

- **No script of the site runs before the visitor continues.** None of an inline, an external, a `defer`, an `async` or a module script, and the title, the `og:` tags and the icons stay as the site wrote them, where the two tags are classic scripts the parser read. `packages/site/tests/browser/hold.test.ts` holds it in Chromium, Firefox and WebKit.
- **After Continue the site starts as it would have**, every kind of script included.
- **A fault of the visitor page leaves the site running**, as if it were absent (a refused shadow root or script, a page that cannot be written to). So does a visitor page nobody can see (a style hides it, or it was taken out of the document): the site starts as after Continue. It does so by one reload, where the choice can be kept and the load is known not to be a reload; else, and for a hiding the browser does not report (a clip, a scale of zero, an element on top), the page stays blank.
- **Where it cannot hold the site it shows the card, and the site runs**: for a tag loaded late (`defer`), an `async` tag, one a script inserted. A module tag does nothing; a file loaded twice draws once.
- **It asks no host but the site's own,** stores only the choice (in `sessionStorage`, or in `history.state` where that is refused, for that history entry and not the tab) under the site's gateway path, which keeps two sites of one gateway origin apart as a convenience, not a boundary: another page of that origin can write it. It sets no cookie.

Not promised:

- **That no file of the site is fetched.** The browser may fetch the site's own files ahead of the visitor page, as the preload scanner did in all three engines, and never runs them.
- **That the download page learns nothing of the site.** Its address holds the name and the path of the site and never the query or the fragment; Open in Orivon carries the whole address, to the visitor's own computer.
- **The look.** It is provisional.

The attributes and the files are in the [contract](../packages/site/gate/README.md); what is not measured, with what would settle it, is in [the tests' page](../packages/site/tests/README.md#not-measured).

---

[All docs](../README.md#documentation) · Previous: [<- The visitor page](visitor-page.md)
