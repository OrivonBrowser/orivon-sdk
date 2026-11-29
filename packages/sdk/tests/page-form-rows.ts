// The pages the form of the addresses `build` writes is held to, shared by the specs of `fitPage` (`bundle-page-table.test.ts`) and of `check`'s hints
// on the entry page (`rules-reach-form.test.ts`): every row of the table in `bundle/page-head.ts`, and the cases a review found beside it. Each row says the
// form `build` writes, the hint `check` gives the entry page of a project with a `build`, and the files the page names that no browser fetches, which no
// hint may give as its reason.
export type Hint = 'relative' | 'nothing' | 'none'

export interface Row {
  name: string
  head: string
  body?: string
  /** The form `build` writes: from the root, or relative. */
  form: 'root' | 'relative'
  /** `relative`: the entry page names a file of its own written relative, `nothing`: it loads none of its own, `none`: no hint. */
  hint: Hint
  /** The page's path from the site's root; it is also the manifest's `entry`. */
  path?: string
  /** Addresses the page writes that no browser fetches. */
  neverFetched?: readonly string[]
}

/** The table of `page-head.ts`, row by row. */
export const TABLE_ROWS: readonly Row[] = [
  { name: 'own scripts from the root only (a relative style sheet decides nothing)', head: '<link rel="stylesheet" href="./a.css"><script type="module" src="/assets/a.js"></script><script>go()</script>', form: 'root', hint: 'relative' },
  { name: 'own scripts relative only (a style sheet from the root decides nothing)', head: '<link rel="stylesheet" href="/style.css"><script src="./app.js"></script><script>go()</script>', form: 'relative', hint: 'relative' },
  { name: 'own scripts of both forms: nothing tells', head: '<script src="/a.js"></script><script src="./b.js"></script><script>go()</script>', form: 'relative', hint: 'relative' },
  { name: 'no own script and a style sheet from the root', head: '<link rel="stylesheet" href="/style.css"><script>go()</script>', form: 'root', hint: 'none' },
  { name: 'no own script and a relative style sheet only', head: '<link rel="stylesheet" href="./a.css"><script>go()</script>', form: 'relative', hint: 'relative' },
  { name: 'no own file at all: all code inline', head: '<style>body{margin:0}</style><script>go()</script>', form: 'relative', hint: 'nothing' },
  { name: 'a root <base> before every address of the page, with relative scripts', head: '<base href="/"><script src="./app.js"></script><script>go()</script>', form: 'root', hint: 'none' },
  { name: 'a root <base> first in the head of a page with no own file', head: '<base href="/"><style>body{margin:0}</style><script>go()</script>', form: 'root', hint: 'none' },
  { name: 'a root <base> after the first own script, which is relative', head: '<script src="./first.js"></script><base href="/"><script src="later.js"></script><script>go()</script>', form: 'relative', hint: 'relative' },
  { name: 'a root <base> after the first own script, which is from the root too', head: '<script src="/first.js"></script><base href="/"><script src="later.js"></script><script>go()</script>', form: 'root', hint: 'none' },
  { name: 'a root <base> after the first code of a page with no own file', head: '<style>body{margin:0}</style><base href="/"><script>go()</script>', form: 'relative', hint: 'nothing' },
  { name: 'a <base> that is a folder of its own, with relative scripts', head: '<base href="./"><script src="./a.js"></script><script>go()</script>', form: 'relative', hint: 'relative' },
  { name: 'a <base> that is not the root, with scripts from the root', head: '<base href="./sub/"><script src="/a.js"></script><script>go()</script>', form: 'root', hint: 'none' },
  { name: 'scripts of another host only', head: '<script src="https://cdn.example/a.js"></script><script src="//cdn.example/b.js"></script><script>go()</script>', form: 'relative', hint: 'nothing' },
  { name: 'scripts of another host only and a style sheet from the root', head: '<script src="https://cdn.example/a.js"></script><link rel="stylesheet" href="/style.css"><script>go()</script>', form: 'root', hint: 'none' },
  { name: 'a module preload from the root, a preload of a style sheet relative', head: '<link rel="modulepreload" href="/chunk.js"><link rel="preload" as="style" href="./a.css"><script>go()</script>', form: 'root', hint: 'relative' }
]

/** What the review found beside the table (probe `e3`): each decides by the one reading of the page's own files that decide. */
export const REVIEW_ROWS: readonly Row[] = [
  { name: 'k: an @import from the root in an inline <style>, inline code', head: '<style>@import url(/s.css);</style><script type="module">go()</script>', form: 'root', hint: 'none' },
  { name: 'k2: a relative @import in an inline <style>, inline code', head: '<style>@import "./s.css";</style><script type="module">go()</script>', form: 'relative', hint: 'relative' },
  { name: 'k3: a url() in an inline <style> is a file the page shows, not a style sheet', head: '<style>body{background:url(/bg.png)}</style><script type="module">go()</script>', form: 'relative', hint: 'nothing' },
  { name: 'l: a preload as=worker from the root, inline code', head: '<link rel="preload" as="worker" href="/w.js"><script type="module">go()</script>', form: 'relative', hint: 'nothing', neverFetched: ['/w.js'] },
  { name: 'l2: a preload as=worker, relative, a module from the root', head: '<link rel="preload" as="worker" href="./w.js"><script type="module" src="/app.js"></script>', form: 'root', hint: 'none', neverFetched: ['./w.js'] },
  { name: 'd: a data script with a relative src, a module from the root', head: '<script type="application/json" src="./d.json"></script><script type="module" src="/app.js"></script>', form: 'root', hint: 'none', neverFetched: ['./d.json'] },
  { name: 'e: an import map with a relative src, a module from the root', head: '<script type="importmap" src="./map.json"></script><script type="module" src="/app.js"></script>', form: 'root', hint: 'none', neverFetched: ['./map.json'] },
  { name: 'e2: a nomodule script, relative, a module from the root', head: '<script type="module" src="/app.js"></script><script nomodule src="./legacy.js"></script>', form: 'root', hint: 'none', neverFetched: ['./legacy.js'] },
  { name: 'e3: a nomodule script from the root is never fetched, so the page names none', head: '<script nomodule src="/legacy.js"></script><script>go()</script>', form: 'relative', hint: 'nothing', neverFetched: ['/legacy.js'] },
  { name: 'e4: nomodule on a module script changes nothing: it runs', head: '<script type="module" nomodule src="./m.js"></script><script type="module" src="/app.js"></script>', form: 'relative', hint: 'relative' },
  { name: 'i: a disabled relative style sheet, a style sheet from the root', head: '<link rel="stylesheet" href="/s.css"><link rel="stylesheet" href="./alt.css" disabled>', form: 'root', hint: 'none', neverFetched: ['./alt.css'] },
  { name: 'i2: a print-only relative style sheet is fetched, so it decides', head: '<link rel="stylesheet" href="/s.css"><link rel="stylesheet" href="./p.css" media="print">', form: 'relative', hint: 'relative' },
  { name: 'i3: a disabled style sheet alone', head: '<link rel="stylesheet" href="./alt.css" disabled><script>go()</script>', form: 'relative', hint: 'nothing', neverFetched: ['./alt.css'] },
  { name: 'j: a font preload from the root, inline code', head: '<link rel="preload" as="font" href="/f.woff2" crossorigin><script type="module">go()</script>', form: 'relative', hint: 'nothing' },
  { name: 'K1: inline script, then <base href="/">, then inline', head: '<script>before()</script><base href="/"><script>after()</script>', form: 'relative', hint: 'nothing' },
  { name: 'K2: an inline <style>, then <base href="/">, then a module', head: '<style>body{}</style><base href="/"><script type="module">go()</script>', form: 'relative', hint: 'nothing' },
  { name: 'K3: <base href="/"> first, inline only', head: '<base href="/"><script type="module">go()</script>', form: 'root', hint: 'none' },
  { name: 'c: <base href="/"> in <body>, inline code in <head>', head: '<script>go()</script>', body: '<base href="/"><p>x</p>', form: 'relative', hint: 'nothing' },
  { name: 'c2: <base href="/"> in <body>, a root script in <head>', head: '<script src="/app.js"></script>', body: '<base href="/">', form: 'root', hint: 'none' },
  { name: 'a: two <base href>, "/" then "./x/"', head: '<base href="/"><base href="./x/"><script src="app.js"></script>', form: 'root', hint: 'none' },
  { name: 'a2: two <base href>, "./x/" then "/"', head: '<base href="./x/"><base href="/"><script src="/app.js"></script>', form: 'root', hint: 'none' },
  { name: 'b: a <base target> only, then <base href="/">', head: '<base target="_top"><base href="/"><script type="module">go()</script>', form: 'root', hint: 'none' },
  { name: 'f: a relative script in <template>, a root script', head: '<script src="/app.js"></script>', body: '<template><script src="./t.js"></script></template>', form: 'root', hint: 'none' },
  { name: 'g: a relative sheet in <noscript>, a root sheet', head: '<link rel="stylesheet" href="/s.css"><noscript><link rel="stylesheet" href="./ns.css"></noscript>', form: 'root', hint: 'none' },
  { name: 'h: a relative script in <svg>, a root script', head: '<script src="/app.js"></script>', body: '<svg><script href="./s.js"></script></svg>', form: 'root', hint: 'none' },
  { name: 'm: a root <script> in <template> only, inline code', head: '<script type="module">go()</script>', body: '<template><script src="/t.js"></script></template>', form: 'relative', hint: 'nothing' },
  { name: 'p: a leading backslash is the root to a browser', head: '<script src="\\app.js"></script>', form: 'root', hint: 'none' },
  { name: 'p2: a leading backslash and a slash name another host', head: '<script src="/\\cdn.example/a.js"></script><script src="\\/cdn.example/b.js"></script><script src="\\\\cdn.example/c.js"></script>', form: 'relative', hint: 'nothing' },
  { name: 'n: a page in a folder, a root script', head: '<script src="/app.js"></script>', path: 'blog/post.html', form: 'root', hint: 'none' },
  { name: 'n2: a page in a folder, inline only', head: '<script>go()</script>', body: '<button onclick="x()">b</button>', path: 'blog/post.html', form: 'relative', hint: 'nothing' },
  { name: 'o: a page whose name is not ASCII, inline code and a handler', head: '<script>go()</script>', body: '<button onclick="x()">b</button>', path: 'caf\u00e9/na\u00efve page.html', form: 'relative', hint: 'nothing' },
  { name: 'q: a root <base> after the first code, the page loading a relative script after it', head: '<script>before()</script><base href="/"><script src="./y.js"></script>', form: 'root', hint: 'none' },
  { name: 'q2: a <base> that starts at a folder under the root, a relative script after it', head: '<script>before()</script><base href="/foo/"><script src="./y.js"></script>', form: 'root', hint: 'none' },
  { name: 'r: a <base> whose href begins with a vertical tab, which the URL parser drops, then /docs/', head: '<script>before()</script><base href="\u000b/docs/"><script src="./y.js"></script>', form: 'root', hint: 'none' },
  { name: 'r2: a <base> whose href begins with a control character, then /', head: '<base href="\u0001/"><script src="./app.js"></script>', form: 'root', hint: 'none' }
]

export const ALL_ROWS: readonly Row[] = [...TABLE_ROWS, ...REVIEW_ROWS]

/** The page of a row, as the specs write it: the manifest names `path` as its entry. */
export const pageOf = (row: Row): string => `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>t</title>\n${row.head}\n</head>\n<body><div id="app"></div>${row.body ?? ''}</body>\n</html>\n`
