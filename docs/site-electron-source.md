# What the source of an Electron app may hold

For a developer whose Electron app imports or keeps what a bundler or a server would answer, who wants to know what `build` makes of it.

What else `build` does with the app: [an Electron app as a Web3site](site-electron.md).

## What is taken

- **A `.wasm` file a part imports**, from the app or a package (wasm-bindgen's bundler build, say), is placed in `orivon-electron/` as `wasm-<name>.<hash>.wasm`, as Vite's WebAssembly plugins and webpack's `asyncWebAssembly` place it. The part fetches, compiles and instantiates it before the code that imports it runs, so the part is an ES module, and a page whose own `<meta>` policy forbids that is widened, with a hint. `import url from './x.wasm?url'` and `new URL('./x.wasm', import.meta.url)` are not imports of the file and are left as they are. A `require()` of a module that holds one stops the build, as does an `import()` of one from a process. A file that is no WebAssembly is a warning, and what imports it throws when it runs.
- **A picture, a font or a sound a part imports** (`import icon from './icon.png'`) is a `data:` address in the bundle, as a packager that inlines such files gives it. `nativeImage.createFromDataURL` takes it; a path it is not.
- **`import.meta.glob`** in a file of your own is replaced by the files that match, by the project's own Vite, so the forms it takes are taken: several patterns, `!` patterns, `eager`, `import`, and `query: '?raw'`. No other query is: the build stops at the line, as it does at a call Vite refuses and in a project where no Vite is installed. A `?raw` import written by hand is answered too.
- **A file kept compressed** (`.br`, `.gz`) with no plain file beside it, in an app whose main process inflates in a scheme handler (`protocol.handle`): in a tab the page fetches the file itself, so the site holds it inflated under its own name. One hint says how many.

## A native addon

A bundle holds none, so `bindings` and `node-gyp-build` are replaced. A package with another way for a missing addon (`bufferutil`, `utf-8-validate`, `bigint-buffer`) asks inside a `try`, and gets the throw it catches. A package such as `usb` asks as it loads with nothing to catch it, which would stop the app at its start though nothing uses the addon yet. It gets a stub: every member is a function with a `prototype`, the same one each time, so code that reads, extends or `instanceof`-tests it loads. A call or a `new` throws, names the package, and is said once in the console. `INIT_ERROR`, `then` and `toJSON` are `undefined`.

**The stub is given only where the source shows the app cannot start without it:** the loader is called outside every function and `try`, a chain of `require` or `import` outside both leads there from `main`, the preload or a process, and no file on any way to it loads the next inside a `try` or with a `.catch`. Anything else keeps the throw. A `typeof` test of a member says `function` whatever the addon would hold there, and `Object.keys` of a stub is empty.

## A data: frame

This holds for every site, not an Electron app alone. The policy of a registered site refuses the scripts of a page written in a `data:` address of an `<iframe>`'s `src`, and that page cannot name a file of the site by a relative address. So `build` writes the same page in the frame's `srcdoc`, and moves each classic script that has its text in it into a file of the site, `frame.<hash>.js`.

**It stays a frame of no origin.** A `srcdoc` page would have the site's origin, and its grants, so the frame always gets a `sandbox` without `allow-same-origin`: the one it had less that token, or else every token but it (of the two that move the whole tab, the one that needs a press). It cannot read the page that holds it, its `window.orivon`, or the site's storage and cookies. `postMessage`, `event.origin` `'null'` and `load` are as they were. A `csp` attribute or a `<meta>` policy of the frame's is given `'self'` for scripts, so the frame may then load any script of the site; what else the policy refuses, it still refuses. The frame gets `referrerpolicy="no-referrer"`.

**What is not as it was:** the element has `srcdoc` and no `src`, so code that reads or writes `src` meets that; `location.href` is `about:srcdoc`; the page is read in standards mode, its relative addresses lead into the site, and it is a secure context where the page that holds it is one; `window.onerror` in the frame is told only "Script error." for a moved script.

**What stays as written, and is warned of:** a module, a script with `crossorigin`, an `on...=` attribute, a frame in the page of the frame, a frame in a `<template>` or one a script makes (`build` says nothing of that one), and a frame whose page has a `<base href>` or a policy with `'strict-dynamic'`. Write such a page in a file of the site and name it in the `src`.

*Provisional:* measured in headless Chromium, and with FreeTube's own frame in Orivon on Linux, served by `preview`; not in Firefox or WebKit, and not in a published site.
