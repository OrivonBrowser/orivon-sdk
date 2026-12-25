# The site the visitor page names

For a developer who wants a visitor whose browser is not Orivon to meet the site by its own title, description, icon and picture: the four keys of `gate` that say them, what `init` writes for them, and what `build` does with them.

[The visitor page](visitor-page.md) shows the site's background picture behind a card with its icon, "You've been invited to open", its title, its description and the name Orivon would open. In mode `card` the icon stands beside "<title> works best in Orivon.", and in Orivon the page that waits shows the icon and the title above its own heading. This page holds for the `orivon-site` of this SDK version.

```json
{ "gate": { "title": "Acme shop", "description": "Buy and sell with no middleman.", "icon": ".orivon/visitor-page/icon.png", "background": ".orivon/visitor-page/background.svg" } }
```

## The four keys

- **`title`** and **`description`** are one line each, of at most 80 and 300 characters. With no `title` the page takes the page's own `<title>`, and with neither it is headed "You are accessing a Web3site". With no `description` it says its own line, "To open it you need a browser that supports its advanced capabilities.", once.
- **`icon`** and **`background`** are paths of pictures in the project, from the folder of `orivon.json`, ending in `.png`, `.jpg`, `.jpeg`, `.webp`, `.avif`, `.gif` or `.svg`. One that is no file of the project, or that a link takes out of it, is refused; one over 1 MiB is a warning of `check` and `build`, since every visitor downloads it. With none, the page shows its own, `default-icon.svg` and `default-background.svg`.
- A picture that does not load leaves the page working: no icon, or the colour behind the picture.

## What `init` writes

Each way of `init` that writes `orivon.json` (a new project, a project of a framework it knows, a folder of pages, an Electron app, `--desktop`) adds the four keys and the two pictures in `.orivon/visitor-page/`, unless `gate` is `off`. A template of an integration, which shows no visitor page, gets none.

- **`title`**: the entry page's `<title>` (a Next.js layout's `metadata`), unless it is one a framework writes into every new project (`Vite + React + TS`, `Create Next App`, `React App` and the like), else `package.json`'s `productName`, its `name` without a scope, or the folder's name.
- **`description`**: the entry page's `<meta name="description">`, else `package.json`'s `description`, else the page's own line.
- **`icon`**: a copy of the project's own icon, else of the visitor page's. It looks at the icons the entry page links (and Next.js's `app/icon.*` and `app/apple-icon.*`), the largest icon of a web manifest, `icon.*`, `logo*.*`, `favicon.svg` and `favicon.png` of `public/` or `static/`, and an Electron app's builder icon, and takes the first SVG, else the first PNG of 128 px or more, else the first other picture. An `.ico` is never taken.
- **`background`**: a copy of the visitor page's picture.
- It writes over no key and no file, and `"gate": "card"` becomes `{ "mode": "card", ... }` with the four. The line it prints names the folder.
- Git keeps the pictures: `init` ignores `.orivon/`, where the SDK keeps its own files, with two lines, `.orivon/*` and `!.orivon/visitor-page/`, and makes a line that ignores `.orivon/` whole those two, since git cannot keep a file under a folder it ignores whole. Every template's `.gitignore` has them.

## What `build` writes

- It copies the two pictures beside the visitor page's files as `site-icon.<ext>` and `site-background.<ext>`, and writes the four on the second tag, the text escaped and the pictures by those names:

```html
<script src="orivon-gate/core.js"></script><script src="orivon-gate/gate.js" data-title="Acme shop" data-description="Buy and sell with no middleman." data-icon="site-icon.png" data-background="site-background.svg"></script>
```

- `build.json` records the four and a digest of the pictures, so `check`, `hash` and `pack` say to run `build` again when one changes.
- A site with no `build` carries the tag itself: the `site` template's names the four, and `init` copies the pictures beside the visitor page's files of a folder of pages and prints the tags with them. `check` hints at a page whose tag lacks one that `gate` names, and warns where a tag names a picture `orivon-gate/` lacks.

## The markup

`gate.js` draws the page in its own shadow root, by these class names, which `gate.css` styles in the look Midnight, one dark scheme, and a stylesheet of another look is written against:

```
div.page              --background: url(<the picture, from beside gate.js>), set through the style object
  div.backdrop        aria-hidden: the picture layer
  header.brand        img.mark, span.word "Orivon"
  main.card           aria-labelledby="title", data-state: the state of the page, or wait
    div.banner        aria-hidden, empty: a look may show the picture in it
    img.icon          alt="": hidden where it does not load
    p.eyebrow         "You've been invited to open"; the title on the page that waits; empty with no title
    h1.title#title    tabindex=-1: the title, or the heading of the page that waits
    p.description     the description; hidden on the page that waits
    p.meta            span.name (the name Orivon would open, where there is one), span.kind "Web3site"; hidden on the page that waits
    div.status        role=status: p.line and p.hint, the state's line and hint
    div.actions       the controls: the first .primary, the others .secondary
    p.note            "It may not work here." while Continue in this browser is offered
    div.slot          the address field, where the clipboard is refused
```

The card in a corner is `aside.card`, with `button.chip` and `div.panel`: `div.top` (`img.mark`, `span.word`, `div.tools`), `div.lead` (`img.icon` beside `div.status`), `div.actions` and `div.slot`. An empty `p` or `span` holds nothing to show.

---

[All docs](../README.md#documentation) · Previous: [<- The visitor page](visitor-page.md)
