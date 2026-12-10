# {{name}}

A tunnel for Orivon: a hidden page that carries the browser's own TCP connections when the person routes traffic through it. The
package is `{{package}}`. Plain JavaScript, no build step.

As it comes, the tunnel relays each connection straight to its target through a socket of its own (`host.net.connect`), which changes
nothing about the route. A real tunnel connects to its own entry point and speaks that tunnel's protocol first (a SOCKS5 or HTTP CONNECT
handshake, a circuit), then returns the streams. That change is the one thing to make ([a SOCKS5 sample is below](#a-socks5-opener)). The
entry point is a public address: a tunnel's sockets reach public internet addresses only, so a relay at `127.0.0.1` or on a private
network, such as a local Tor or SOCKS entry, fails every connection with `ERR_TUNNEL_CONNECTION_FAILED`.

## What to edit

| File | What it holds |
|---|---|
| `site/relay.js` | the opener: what happens for each connection the browser routes through the tunnel |
| `site/.well-known/orivon.json` | the manifest: `id`, `name`, `version`, and the entry's `id`, `name`, `kinds` and, if you want it, `onTheFly` |
| `orivon.json` | the site folder and the Store listing's fields only you can write: `listing.git` first, then `description` and the rest |
| `test/relay.test.ts` | the assertions about the opener, with a scripted `net` |

Leave `assets[]` and `site/.well-known/orivon-ddoc.json` alone: `orivon-sdk hash` writes them. `site/vendor/orivon-integration.js` is the
page runtime, copied in by `init` and never edited. The manifest's optional `package` block describes the package to a person (a summary, a description, a picture, a page of its own and a homepage) and the template writes none: an Orivon older than the one this SDK is synced to ignores it, and `orivon-sdk check` says when the one you target does.

## The opener

`provideTunnel(async (target) => ...)` registers one function. The browser calls it for each connection it routes through the tunnel,
with `{ host, port, isolation }`, and it returns `{ readable, writable }`: the bytes of that one connection, as `Uint8Array` streams.
`isolation` is a token that stays the same for one identity the browser keeps apart (a site, a profile, a temporary session) and differs
between identities; it names no origin, and the browser does not check that the tunnel uses it. `kinds` is `["tcp"]`: the opener carries
TCP, and `check` refuses a tunnel that does not list it.

`host.net` is present only for an integration of a type that reaches the network and holds that reach. It has `connect`, `connectSecure`
and `lookup`, with the checks and errors of `orivon.net`, over the person's own route for the integration.

## A SOCKS5 opener

`site/relay.js` can speak SOCKS5 to a relay of your own, with no sign-in, in a few lines. Set `ENTRY` to the relay's public address, and
replace the `provideTunnel` call with this. `reading` keeps any bytes a read returns past the count asked for, so the replies can arrive in
as many chunks as the network cuts them into, and hands them on to the connection once the handshake ends.

```js
const ENTRY = { host: 'socks.example.net', port: 1080 }

function reading (reader) {
  let pending = new Uint8Array(0)
  return {
    async take (count) {
      while (pending.length < count) {
        const { value, done } = await reader.read()
        if (done) throw refuse('unavailable', 'the relay closed the connection during the handshake')
        const joined = new Uint8Array(pending.length + value.length)
        joined.set(pending)
        joined.set(value, pending.length)
        pending = joined
      }
      const bytes = pending.slice(0, count)
      pending = pending.slice(count)
      return bytes
    },
    rest: () => new ReadableStream({
      start (controller) { if (pending.length > 0) controller.enqueue(pending) },
      async pull (controller) {
        const { value, done } = await reader.read()
        if (done) controller.close()
        else controller.enqueue(value)
      },
      cancel: (reason) => reader.cancel(reason)
    })
  }
}

provideTunnel(async (target) => {
  if (host.net === undefined) throw refuse('unavailable', 'this tunnel holds no network')
  const socket = await host.net.connect(ENTRY)
  const writer = socket.writable.getWriter()
  const relay = reading(socket.readable.getReader())
  try {
    await writer.write(Uint8Array.of(5, 1, 0)) // SOCKS version 5, one method: no sign-in
    const method = await relay.take(2)
    if (method[0] !== 5 || method[1] !== 0) throw refuse('unavailable', 'the relay asks for a sign-in this tunnel does not give')
    const name = new TextEncoder().encode(target.host)
    await writer.write(Uint8Array.of(5, 1, 0, 3, name.length, ...name, target.port >> 8, target.port & 255)) // CONNECT, by name
    const reply = await relay.take(4) // version, status, reserved, type of the address that follows
    if (reply[1] !== 0) throw refuse('unavailable', `the relay refused the connection: SOCKS5 status ${reply[1]}`)
    await relay.take(reply[3] === 1 ? 6 : reply[3] === 4 ? 18 : (await relay.take(1))[0] + 2) // the address and port it bound
  } catch (error) {
    await writer.abort(error)
    throw error
  }
  writer.releaseLock()
  return { readable: relay.rest(), writable: socket.writable }
})
```

The shipped test expects the straight relay, so it fails once `relay.js` changes. Replace it with a stand-in relay that answers each write of the
opener with the next reply and records what was written:

```ts
function relay (replies: Uint8Array[]) {
  const written: number[][] = []
  let push!: (chunk: Uint8Array) => void
  const readable = new ReadableStream<Uint8Array>({ start (controller) { push = (chunk) => controller.enqueue(chunk) } })
  const writable = new WritableStream<Uint8Array>({ write (chunk) { written.push([...chunk]); const reply = replies.shift(); if (reply !== undefined) push(reply) } })
  return { socket: { readable, writable }, written }
}
```

Give `createTestHost` a `net` whose `connect` returns `socket`, call `t.opener?.(target)` and assert `written`: `[5, 1, 0]`, then
`[5, 1, 0, 3, 11, ...'example.com' as bytes, 0, 80]`, after the replies `[5, 0]` and `[5, 0, 0, 1, 0, 0, 0, 0, 0, 0]`. A second test with the
status `5` in the second reply expects `unavailable`.

## What a tunnel is trusted with

A tunnel sees where the person goes: the host and port of every connection routed through it, when each is made and how much it
carries. It carries each connection's bytes, so it reads whatever the connection leaves readable. It cannot
tell which site asked, and it is given no cookie, account or setting of the browser. The browser routes only what the person chose to
send through a tunnel, and a tunnel that is installed and not chosen carries nothing. Say in your own README who runs the entry
point, what it logs and what it keeps. The opener here writes no destination to the log, and yours should not either: the log reaches
reports other people read.

## When connections fail

A connection the opener would not open writes one line to the browser's debugging log (`docs/debugging.md` says where to read it):

`[integration-host] <principal> tunnel connection to <kind> failed (<code>): <words>`

`<code>` is the error's own code, or `unreachable` when it has none. `<kind>` says what the browser asked for and never names it: `this computer`, `a local network`, `a reserved address`, `a public address` or `a name`.
The words are the browser's own: "the tunnel's code tried to connect to <kind>, and a tunnel reaches public addresses only" (your entry point is
local or on a private network), "the tunnel's code did not answer in time", "the tunnel's code failed", or "the tunnel's code refused a
connection (<code>)", where `<code>` is the first argument of your `refuse`. Only for a folder loaded for testing does the line also give your own
text: the message of your `refuse` as `: "..."`, and an error your code threw that was no `refuse` as `; the code said: "..."` (so does a `refuse`
message cut for the page). An installed tunnel's line never has either, because a relay may quote the name the person looked up. The tunnel's
row, its Details page and Settings > Tunnels give the same reason cut at 120 characters: a `refuse` message quoted for any tunnel, and for a
folder loaded for testing a thrown error as `the tunnel's code failed; the code said: "<words>"`.

Three refusals or silences inside ten minutes with no connection carried between them make the tunnel Failing, with the latest words as the
reason. One connection carried clears them, and a Failing tunnel is still tried. At most
twenty lines a minute are written, then one says the rest are left out.

## The commands

```
orivon-sdk check      # the manifest as the browser reads it
orivon-sdk test       # a tunnel provides no code: it says the page loads and has nothing to test
orivon-sdk dev        # keeps the bundle hash fresh and says where to load the folder
orivon-sdk hash       # after an edit to anything under site/
orivon-sdk pack       # .orivon/{{package}}-<version>.car, the CID and the pkg-hash
orivon-sdk listing    # .orivon/listing.draft.json, judged by the Store's own reader
```

`test/relay.test.ts` runs with vitest and the SDK's test host, which hands the page a `net` you script. Set it up in this order:

1. `npm install --save-dev vitest`.
2. Link the SDK's package, which is not on npm yet: in a clone of the SDK run `npm install` and `npm link --workspace @orivon/integration`, then in your project run `npm link @orivon/integration`. Once it is on npm, `npm install --save-dev @orivon/integration` replaces this step.
3. `npx vitest run`.

The project's `package.json` holds `"type": "module"`: keep it, or Node warns on every script of `site/`. An editor or `tsc` reads the linked package's TypeScript sources, so a `tsconfig.json` of yours needs `"allowImportingTsExtensions": true` (with `"noEmit": true`); vitest needs no such setting.

## Load it in Orivon

If `orivon-sdk dev` prints a recipe, follow it: the Orivon it targets cannot load a folder. Otherwise:

1. In Settings > Developer, turn on "Unpacked integrations" (once).
2. Open the Unpacked view of Integrations.
3. Press `Add folder...` and choose `site/`.

The card shows the bundle hash, which must equal the one `orivon-sdk dev` prints. After an edit, run `orivon-sdk hash`
and press Reload there. A tunnel you load is idle: it carries nothing until the person picks it. To try it, press "Make default" on its row in
Integrations > Tunnel: Orivon asks "Use <name> as the default tunnel?", and on "Use <name>" the tunnel is switched on and set as the Default
tunnel of Settings > Tunnels, the one setting both pages write. The tunnel button of the address bar then offers it, and sends a tab or a
site through it when the person picks it there; "Send all of Orivon's traffic through the default tunnel" in Settings > Tunnels sends the rest.

## Publish it

Put the project in a public git host first: a provider reads the source from `listing.git`, and an integration with none is rated Level 1
at most. Tag the release `v<version>`, then `orivon-sdk hash`, `orivon-sdk pack` and `orivon-sdk listing`, and in the Store's publish
page pick the `site/` folder and paste the draft's fields.

Besides the draft, the Store's publish page asks three things of you, and `docs/publishing.md` in your clone of the SDK explains each:

- An Orivon ID name: a publisher is a name under `orivonid.eth`, and the Store calls you verified only when your address owns it.
- A one-time fee: you pay it once to become a publisher, and the publish page shows the amount before you approve it.
- Staying reachable: keeping the listing and its bundle served is your own job, and the Store hides a listing whose files it cannot fetch.

## Another project from this template

`orivon-sdk init <dir> --template tunnel` asks `package` and `name`. Each is also a flag (`--name "My name"`) that skips
its question, and `--yes` takes the default of every one you leave out and asks nothing.

## Licence

The files this template wrote are MIT-licensed (`LICENSE`). Your own additions are yours: change the licence, and `listing.license`, to
the one you choose.
