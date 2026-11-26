# The visitor page

For a developer whose Web3site may be opened in a browser that is not Orivon: what `build` places on every page for that visitor, and the `gate` key that sets it.

A Web3site opened in a browser that is not Orivon cannot work, so `build` gives every page a visitor page, from `@orivon/site`: it says what the site is, offers to open it in Orivon or to download Orivon, and lets the visitor go on. It is on unless `gate` says otherwise.

```json
{ "sdk": 1, "build": { "command": "vite build", "output": "dist" }, "gate": { "mode": "page", "address": "mysite.eth" } }
```

- `gate` is a mode as a bare word, or an object of `mode`, `address` and `mount`, each optional. **`page`** (the default): outside Orivon the visitor page replaces the site until the visitor continues. **`card`**: the site runs, with a card in a corner. **`off`**: nothing is placed.
- `address` is where Orivon opens the site when the visitor is on an ordinary domain: a `.eth` name, `ipfs://<name>` or `ipns://<name>`, with nothing after the name. On a gateway or an `.eth` gateway the page knows it from where it is, so it is only for an ordinary domain; `check` hints when a project with a build names none. `mount` is the path the site is served under there, such as `/repo`. Each is refused when the visitor page itself would not take it.
- `build` copies the five files of `@orivon/site`'s `gate/` folder into `<out>/site/orivon-gate/`, writes two script tags ahead of the first script or stylesheet of every page and the text for a visitor with no JavaScript first in `<body>`, and changes no other byte of a page. A meta policy gets `'self'` in its `script-src` when it needs it; one that would refuse the visitor page's stylesheet or mark is left as written, with a warning.
- A folder `orivon-gate` in the build output with other content, and a page that already loads `orivon-gate/gate.js`, are refused with nothing written. `check` reads none of the visitor page's own files as yours.
- A site with no `build` carries the visitor page itself: the `site` template has it, and `init` in a plain HTML project copies the five files into `<site>/orivon-gate/` and prints the two tags to add, editing no page. `check` hints on each page that has none (not when `gate` is `off`) and warns of a file of the five that a page carrying them lacks; `doctor` names a file that differs from the package's.

What a visitor sees, the attributes and the files are in the [contract](../packages/site/gate/README.md).

---

[All docs](../README.md#documentation) · Previous: [<- The commands of a site](cli-site.md)
