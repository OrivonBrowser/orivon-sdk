# Your dev server

For a developer whose Web3site is made by a framework's own build, this page says what `orivon-sdk dev` runs for it, what it prints and what it does not protect.

For a project with a `build` and a `dev` section (`command` starts your dev server, `url` is the `http://` address on this computer where it answers, `port` is where `orivon-sdk dev` itself listens), `orivon-sdk dev [--no-run]` runs your own dev server, hot reload included, behind a proxy that makes its pages run as Orivon runs an installed site. (A project with no build: [cli.md](cli.md#dev).) It prints:

```
Starting your dev server: vite
  (the dev server's own lines)
Your dev server answers at http://localhost:5173
Open http://127.0.0.1:4780 in Orivon and answer its question once. Ctrl+C stops both.
```

- **In order:** the manifest source must read as a manifest; an answer already at `dev.url` is a problem (stop it, or `--no-run`); the proxy listens on `dev.port` at `127.0.0.1` (4780 when left out) and no other (Orivon keeps a grant per address), so a port in use is a problem; `dev.command` starts as `build`'s does, output passed through, input closed; then waits until `dev.url` accepts a connection (`localhost` on IPv4 and IPv6), and the proxy goes first to the address that answered. After ten seconds it says it is still waiting, for your command to listen at `dev.url` (set `dev.url` to where it serves, if elsewhere) or, with `--no-run`, for a server there; no deadline.
- **Open** `http://127.0.0.1:<port>`: the proxy listens on `127.0.0.1` only, so the same port under `localhost` works where `localhost` names `127.0.0.1`, and `[::1]` does not reach it. A request addressed to any other name gets a 403 with a sentence. Orivon asks its question once for that address in each launch.
- **Another site's page** gets a 403 for anything it asks that is not the opening of a page (a script, an image, a `fetch`), so it cannot read what you are working on through the proxy. A page it opens is still answered, whatever its method: by a link, a posted form, a frame, an `<object>` or an `<embed>`, so a sign-in that returns by a posted form works during `dev`. The proxy adds no reach by this: the same request can be sent to your dev server's own port. It can still learn whether an address answers: a frame or an `<object>` it opens says whether it loaded. Two limits: a browser that sends no fetch metadata (`Sec-Fetch-Site`) is answered whatever it asks, and a page on another port of this computer counts as your own site's neighbour (`same-site`): it is answered for everything, and what the proxy finds in the pages it asks for is printed apart from yours, for twenty pages at most.
- **The proxy** answers `/.well-known/orivon.json` from the manifest source, read again at every request, fits each HTML page as `build` does, and passes the rest through, the hot-reload socket included. A page opened at the dev server's own address is not fitted, so it works in Orivon only when it carries no inline script.
- **What the proxy prints** about a page is printed once for the page, named by its path as your browser asked for it (escaped, never decoded, cut at 100 characters, as is the file a moved `on...` attribute went into), for the first fifty pages your own browser opens: a request that says `Sec-Fetch-Site: same-origin` or `none`. A page that a page of another site opens prints nothing. A request that says `same-site`, or nothing, has twenty pages of its own, which cannot spend yours. No other line is unbounded: after ten different values of one kind (a host, an origin, a fetch mode, an answer the proxy cannot write) one line says that no more are printed, and the dev server's stops are said twenty times. A request that another site's page started and that fails on its way to the dev server prints nothing and changes nothing the proxy knows of the dev server.
- **What it does not protect:** `dev` fits every page your dev server answers, so an injection your own server reflects into a page runs there with the session's grant, which an installed site's policy would refuse. `dev` is for your own code.
- **`--no-run`** starts nothing: a dev server you started is expected at `dev.url`, and Ctrl+C closes the proxy only.
- **It ends** on Ctrl+C or a termination request: the proxy closes, the dev server and all it started are asked to end and, after five seconds, ended; exit 0 once both are gone. When the dev server ends by itself the proxy closes and the exit code is the server's own (1 for a signal); one that ends before it answers is a problem with its code.
- **No `dev` section** in a project with a build is a problem (exit 1) that names the two keys to add; `init` writes them for the framework it detects. `build` then `preview` need no dev server.

---

[All docs](../README.md#documentation) · Previous: [<- The commands of a site](cli-site.md)
