# What Orivon runs in a page of a site

For a developer whose Web3site is built by a framework or written by hand, and who wants to know what a page of the installed site may run, what `orivon-sdk build` does about the rest, and what no tool says.

Everything here holds for the Orivon this SDK version is synced to ([versioning.md](versioning.md#the-orivon-it-is-synced-to)); no release of Orivon was run. It holds for what was measured: each row below was opened in headless Chromium, Firefox and WebKit on Linux, a page as written and then under the policy a registered site's pages are served with, a site with no grant, and the three answered alike unless a row says. The rows of what is refused and of what runs were also opened in a development build of Orivon. [What was not measured](#what-was-not-measured) lists the rest.

## The policy

Orivon serves each page of a registered site with a header that says where each kind of thing may come from. For a site with no grant:

| Directive | Allows |
|---|---|
| `script-src` | `'self' 'unsafe-eval' 'wasm-unsafe-eval'`: the site's own files, `eval` and WebAssembly, and no inline script, `blob:` or `data:` |
| `style-src` | `'self' 'unsafe-inline'` |
| `worker-src` | `'self' blob:` |
| `frame-src` | `'self' data: blob:` |
| `object-src` | `'none'` |

`default-src` is `'self'`. The grants a person gives add servers to `connect-src`, `img-src`, `font-src` and `media-src` and to no other directive. `check` reads the first row from the compatibility table; the others are as the header's source reads in the copy the sync records, which no command reads.

## What `build` moves

`build` fits every HTML page, and `dev` fits each page its proxy passes on, so that these two run:

| In the page | What is done |
|---|---|
| A `<script>` of HTML with its code in the page, classic or module | Moved into a file beside the page |
| An `on...=` attribute of an element, of the window, `<html>` or `<head>`, one inside a `<template>` too | Moved into one early file, which runs ahead of the page's own scripts and sets it as the event handler of its element (`window.onload` for `<body onload>`) as the page reads the element, before the page's next script and its `readystatechange` and `DOMContentLoaded` listeners |

A moved handler is its element's event handler: `this`, `event`, the result and `this.onload = null` work; the attribute's scope (`document`, the form, the element as bare names) does not, and the attribute is gone: `getAttribute` and a selector on it find none, `removeAttribute('onclick')` takes nothing off. A script of the page reads `element.onclick` as the handler, a listener it adds runs after the handler, `onclick = null` stays, and `window.onload = f` replaces `<body onload>` as the attribute did. A copy a script puts in the page (`cloneNode(true)`, then `append`, or a `<template>`'s content) has its handlers when that script ends, and each copy runs its own, an image's `load` and `error` included. An event a script fires at the element while the page is read (`document.getElementById('open').click()` at the end of a page of tabs) or at a copy runs the handler for that event and each later one. A copy put in an open shadow tree runs them for an event that leaves the tree, as a click does ([which do not](site-dev.md#what-no-tool-says)). `build` also hints at a moved script that reads `document.currentScript` (it still names the script element, which now has a `src` and no text) or `import.meta` (`import.meta.url` now names the file the script was moved to, not the page); [site-checking.md](site-checking.md#what-build-fixes-by-itself) says when.

The early file is told of each element a script adds or removes for as long as the page is open: 1,000 elements added and removed one by one took 2 to 5 times as long as on a page with no `on...=` attribute (the three engines, a loaded server). A page that redraws long lists can set its handlers with `addEventListener` and write no `on...=` attribute: it then has no early file.

A project with no `build` is fitted by nothing: `check` says each inline script and each `on...=` attribute as a problem ([site-checking.md](site-checking.md#a-script-that-will-not-run)).

### Scripts that run one after another

A browser waits for each `<script src>` in turn, so `build` puts the classic scripts of a page that run one after another into one file. A script goes in when it only runs expressions (no top-level `function`, `let`, `const`, `var` or `class`, no `"use strict"`), reads nothing of where it stands (`document.currentScript`, `document.write`, `document.scripts`, a search for a `script` element) and, unless it is the first, has no attribute but `async`, `defer`, `integrity`, `nonce` and a classic `type`. Between two of a run stand whitespace, comments and scripts with `async`, `defer` or `type="module"`; a script that loads before the next, a style sheet, an element, text or a block of data ends the run, and a module is a file of its own. Each script stands in a block of its own, and one that throws is reported with `reportError` and does not stop the next. The file is `inline.<12 hex digits of its text>.js`, so the pages of a folder that hold the same scripts share it.

## What `build` leaves, and says

Each of these stays as written and will not run. `build`, `dev` and `check` say it with its line, as a warning unless marked; the last column is what the warning says to do.

| In the page | Measured under the policy | The warning says |
|---|---|---|
| An import map written in the page (`check`: a problem) | Refused | write the addresses of the modules in full |
| A `javascript:` address in an `href`, an `action` or a `formaction` | Refused when followed | use an event listener |
| An `on...=` attribute whose code does not compile, such as `onclick="go("` | Never runs: no engine makes a handler of it, with the policy or without | fix its code, or remove the attribute |
| Speculation rules written in the page | Refused | only that the policy of a registered site refuses them |
| An `on...=` attribute inside a `<template>` that declares a shadow root (`shadowrootmode` `open` or `closed`, on the template or on one that holds it) | Refused: no script copies the template, the browser makes its content the shadow tree of the element that holds it; a handler set on it with `addEventListener` runs | set the handler from a script, with addEventListener |
| A `<script>` with its code inside a `<template>` | Refused in a copy; one that names a file of the site runs | write the script in a file of the site and name it in the script's src |
| The code of a `<script>` of an inline `<svg>` | Refused; one that names a file of the site in `href` runs | write the script in a file of the site and name it in the script's href |
| A `<script>` whose address is a `data:` address | Refused | write the script in a file of the site and name that file in the src |
| An `<iframe>` whose page is in its `srcdoc`, in a `data:` address of its `src` or in a frame inside it (up to 8 deep), and holds a script with its code, an `on...=` attribute, a script whose `src` is a `data:` address, an `<object>` or an `<embed>` | Refused ([`data:`](site-electron-source.md#a-data-frame)); under a `sandbox` without `allow-scripts` no script or handler runs as written and an `<object>` or an `<embed>` shows; a script that names a file of the site runs, and so does a frame whose `src` is a page of the site | write the frame's page in a file of the site and name it in the src, so that build fits it as any page, and show the file in an `<iframe>` or an `<img>` |
| An `<object data>` or an `<embed src>`, the site's own file included | Shows nothing; what is written inside the `<object>` is shown in its place; an `<iframe>` or an `<img>` of the same file shows it | show the file in an `<iframe>` or an `<img>` |
| An `on...=` attribute of a second `<body>` or `<html>` tag, or of a `<body>` tag behind content that had opened the body (said with no line) | Refused: the browser gave it to the element it had made already, so the page's text has no place to move it from | write it on the page's first `<body>` tag, or `<html>` tag, ahead of any content |
| An `on...=` attribute written more than once for one element (on one tag, or on a second `<body>` or `<html>` tag; with the line of the first) | Refused: a browser keeps the first and drops the rest, so the first is not moved | remove the others, and `build` then moves it |
| A `<script>` with its code in the page whose tag writes `async`, `defer`, `integrity` or `nonce` more than once (`async` and `defer` of a classic script only; with the line of the script) | Refused: a browser keeps the first copy and drops the rest, so the script is not moved, since the next copy would then be the one a browser reads. Opened with `defer` and with `integrity` written twice, not with `async` or `nonce`, and in no development build of Orivon | remove the other copies, and `build` then moves it |

A page's moved handlers are one file, so an attribute the build's Node compiles and a visitor's engine does not parse yet (`using`, measured in WebKit) stops every moved handler of the page in that engine, where the attribute as written would fail alone.

Three more are left as written, and said:

- A `<base href>` that points outside the site: no relative address of the page can reach a file of the site, so the page was left as written, with nothing moved. On that page `check` gives a problem, "will not run in Orivon", for each `on...=` attribute and each inline script, an attribute written more than once or on a later tag and a script whose tag repeats `async`, `defer`, `integrity` or `nonce` included; on a page `build` fits, `check` says those three as the warnings above.
- A `<script>` that is never closed, which no browser runs: the warning says "close it with `</script>`".
- A page that "is not valid UTF-8 text, so it was left as written".

A script of another host is a problem of `check` alone ("loaded from another host"), and a style sheet or a frame of another host a warning of `check` alone. None is loaded, since the policy lists no host for them: Orivon serves "scripts, style sheets and frames from its own files only, whatever capabilities.net declares" ([site-checking.md](site-checking.md#a-server-the-manifest-does-not-declare)).

## What no tool says

What a script makes while the page runs, which `build` and `check` cannot see, is in [what no tool says](site-dev.md#what-no-tool-says).

## What runs

Each of these ran under the policy: `eval`, `new Function` and a string given to `setTimeout`; WebAssembly; a worker from a file of the site, a module worker and a worker from a `blob:` address; a `<style>` in the page and a `style` attribute; an image from a `data:` address; a `fetch` of a `data:` and of a `blob:` address; a dynamic `import()` of a file of the site; a frame from a `data:` address, but not a script or handler written in its page. A script in a `data:` frame names a file of the site by its whole address. A service worker from a file of the site runs: [site-publishing.md](site-publishing.md#a-service-worker).

## What was not measured

- A release of Orivon: none was run. The development build that also opened those rows is not a release and not the commit this SDK is synced to; each read there as in the three engines.
- Windows and macOS: every run was on Linux, with one version of each browser.
- A PDF shown in a frame.
- A `javascript:` address in the `src` of a frame or an `<embed>` or in the `data` of an `<object>`: `build` says it as any, and none was opened.
- An `<object>` or an `<embed>` in a `sandbox` frame without `allow-same-origin`: none was opened.
- A page's own `<meta>` policy together with the header.
- An event other than a click in a closed shadow tree: the early file reads the path the event reports, which a closed tree hides, so none is expected to be heard.
- A `<template>` that declares a shadow root where its host cannot hold one, which a browser reads as a plain template: `build` takes it as declaring one wherever it stands.

---

[All docs](../README.md#documentation) · See also: [Checking a site](site-checking.md), [The commands of a site](cli-site.md)
