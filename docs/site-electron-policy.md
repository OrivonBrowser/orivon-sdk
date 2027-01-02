# An Electron app's page with a policy of its own

For a developer whose Electron app is a Web3site and whose page has a `<meta http-equiv="Content-Security-Policy">` written for Electron; and for any site whose code makes an audio worklet from text.

Orivon serves each page with a policy of its own ([what a page runs](site-policy.md)), and a page's `<meta>` policy is asked as well: what either refuses does not load. What holds here was measured in Orivon 0.2.2 on Linux, a toy app whose handler answers each kind, under Orivon's policy and four policies of the page.

## The app's own schemes

An app serves a scheme (`protocol.handle('app-file', ...)`), its page names it (`<img src="app-file://x">`) and its policy admits it (`img-src 'self' app-file:`). A tab's browser knows no such scheme: the shim asks your handler, and the element loads the answer from another address, which is the one the policy is asked about. As Electron apps write it, the policy refuses every picture, recording and frame of the scheme.

So `build` and `start` give a list that admits a scheme of the app the addresses the same content arrives at. The page in your source stays as it is, and one hint names the page and what was added:

```
hint index.html: line 5: what the policy of this meta element admits by a scheme of the app's own or by file: reaches a page in Orivon at other addresses, so the built page's allows "img-src blob:", "img-src orivon-file:" as well
```

| A list that admits the scheme | Is given |
|---|---|
| `img-src` | `blob:`, `data:`, `'self'`, `orivon-file:` |
| `media-src` | `blob:`, `'self'`, `orivon-file:` |
| `frame-src` | `blob:`, `data:` |
| `worker-src` | `blob:` |

- A list for pictures or media that admits `file:` is given `'self'` and `orivon-file:`: the app admitted its computer's files, and here those are its own, which `<img src="file:///...">` loads from the site. No other list that names `file:` is widened.
- `orivon-file:` is where Orivon sends the page for a picture or a recording of the app's own files, such as one the handler reads from `userData` with `net.fetch`. It holds that app's files and nothing else.
- Where `default-src` decides, or `script-src` for a worker, the kind gets a list of its own, and the list that decides stays as written.
- A list that admits no scheme of the app is left alone, and so is every policy of an app whose code gives no scheme a handler.
- `script-src`, `style-src`, `font-src` and `connect-src` are never widened.

A policy the app sets as a header (`session.webRequest.onHeadersReceived`, or the headers of a handler's answer) is not on the built page, so nothing of it is widened and it refuses no picture there.

## An audio worklet made from text

`audioWorklet.addModule(URL.createObjectURL(new Blob([code])))`, in your code or in a package's (Tone.js, standardized-audio-context), is refused by Orivon's policy, which runs no script of a `blob:` address. Where the source or a package it loads calls `addModule` and makes an address of a `Blob`, `build` and `start` put two files in the site, `orivon-worklet/page.js` and `orivon-worklet/run.js`, and the tag of the first in each page that runs a script. The worklet then loads the second, a file of the site, which evaluates the text there. `build` says where it found the call:

```
hint src/synth.ts:12: an audio worklet may be made from text here (addModule of a blob: address), which Orivon's policy refuses: 1 page starts with orivon-worklet/page.js, which has the worklet evaluate the text. A worklet whose code is a file of the site needs none of this
```

- Evaluating takes `'unsafe-eval'`. A page whose own policy lists `blob:` among its scripts is given it, with a hint; one that does not list `blob:` refuses the worklet in Electron too, and is left as it is.
- A text that imports another module is refused, by an `AbortError` that names the module.
- A call that no source shows (a script a page loads from an address it makes as it runs) is not seen, and the worklet stays refused.

## What stays refused

| What you write | What you lose, and what to do |
|---|---|
| `<script src="app-file://x.js">` whose text the handler makes | The script does not run: it arrives as a `blob:`, and Orivon's own policy runs no script from one. Ship the file in the page's folder and name it there |
| `import(URL.createObjectURL(...))` and a `<script>` given such an address | The code does not run, as above: an extension on the page could make such a script too. Name a file of the site, or run the text with `new Function` or in a `Worker` |
| `<link rel="stylesheet" href="app-file://x.css">` whose text the handler makes | The styles are missing, for the same reason. Ship the file, or put the text in a `<style>` element |
| `url(app-file://x)` in a style sheet, a font among them | It does not load: no handler is asked for what a style sheet names. Ship the file, or set the address from a script |
| `<img src="file:///...">` of a file that is none of the app's own, such as one in the person's home folder | The picture is missing: a tab reads no file by its path. Have the person pick it with Electron's `dialog`, and serve what your main process reads at that path over a scheme of the app |

---

[All docs](../README.md#documentation) · Previous: [<- An Electron app as a Web3site](site-electron.md) · See also: [What Orivon runs in a page of a site](site-policy.md)
