// The Orivon gate, first of its two scripts. A visitor whose browser is not Orivon is shown a page in place of a Web3site, and in
// Orivon a site that needs its permissions to run waits for them. This file holds everything that page decides and nothing that
// touches the page: what shows, the link that hands the address to Orivon, the download address, the states, the words and what a
// tab remembers. The second script builds the page from these.
//
// A site that carries the gate is never rebuilt, so this is a classic script: no import, no inline code, nothing left on the
// window, no request to any host. It holds fixed forms only, none of which moves with a release: the link `orivon:open?u=<target>`, the
// address `https://latest.orivonstack.com/#open=<the name and the path of that target>`, and the names of the newest installers that
// hold no version, under `https://latest.orivonstack.eth.limo/`.
// Which names a link may carry is the browser's own parser (orivon-link.ts in the Orivon repository). `canonical` restates its
// rules, and tests/gate-parity.test.ts runs that parser over everything this file emits.
//
// Hand-off: this script waits for one event on the document, `orivon-gate:core`, whose `detail` is an object. The second script
// dispatches it and finds the functions at `detail.core`. The first such event is the last: the listener then removes itself.
(function () {
  'use strict'

  const LINK = 'orivon:open?u='
  const DOWNLOAD = 'https://latest.orivonstack.com/'
  /** The folder that keeps the newest release's installers a second time, under names that hold `latest` in place of the version. */
  const INSTALLERS = 'https://latest.orivonstack.eth.limo/'
  /** The installer of each system, and a Mac's for an Intel processor second: a Mac is Apple silicon unless its browser says `x86`. */
  const INSTALLER = Object.freeze([['windows', 'Orivon-Setup-latest-x64.exe'], ['mac', 'Orivon-latest-arm64.dmg', 'Orivon-latest-x64.dmg'], ['linux', 'orivon_latest_amd64.deb']])
  /** The longest link the browser reads. */
  const MAX_LINK = 2048
  /** How long Orivon has to show a sign of opening (the page losing the focus) before the page asks. Provisional: measurements per browser settle it. */
  const WAIT_MS = 2500
  /** The rows, a browser and a system as the page names them, where no sign of opening was measured to mean Orivon is not installed. None is measured yet, so no page starts a download by itself. */
  const MEASURED = Object.freeze([])
  const STATES = ['idle', 'opening', 'opened', 'not-installed', 'unsure', 'downloading']
  const TAKE = 'orivon-gate:core'
  const MEMORY = 'orivon-gate:state:'
  const REMEMBERED = ['continue', 'closed']

  const text = (value) => (typeof value === 'string' ? value : '')

  // ---- What the browser's parser accepts as the target of a link ----

  /** Whitespace, controls, bidirectional and invisible formatting, surrogates, unassigned and private-use code points, backslash, quote and angle brackets. Null where the engine has no Unicode property escapes: nothing is linked then. */
  let FORBIDDEN = null
  try { FORBIDDEN = new RegExp('[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Co}\\p{Cn}\\p{Z}\\\\"<>]', 'u') } catch (error) { FORBIDDEN = null }
  const SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):/
  const NAME = /^[A-Za-z0-9._~-]{1,253}$/
  const ETH_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
  const DOT_SEGMENT = /^(?:\.|\.\.|%2e|\.%2e|%2e\.|%2e%2e)$/i
  const ESCAPED_SEPARATOR = /%(?:2f|5c)/i
  /** A target as its name (with its scheme), path, query and fragment. */
  const SPLIT = /^((?:[A-Za-z]+:\/\/)?[^/?#]+)([^?#]*)(\?[^#]*)?(#[^]*)?$/

  /** Whether what follows a name (path, query, fragment) hides a separator in an escape or has a path segment that climbs or stays. */
  function pathIsSafe (rest) {
    if (ESCAPED_SEPARATOR.test(rest)) return false
    return !rest.split(/[?#]/)[0].split('/').some((segment) => DOT_SEGMENT.test(segment))
  }

  /** The target in the one spelling the browser reads it in, or undefined where the browser refuses it. Only .eth, ipfs and ipns: a scheme an integration claims is not one a gate may name. */
  function canonical (target) {
    if (FORBIDDEN === null || typeof target !== 'string' || target === '' || FORBIDDEN.test(target)) return undefined
    const scheme = SCHEME.exec(target)
    if (scheme !== null) {
      const kind = scheme[1].toLowerCase()
      const match = /^[^:]+:\/\/([^/?#]+)([/?#][^]*)?$/.exec(target)
      if ((kind !== 'ipfs' && kind !== 'ipns') || match === null || !NAME.test(match[1]) || !pathIsSafe(match[2] ?? '')) return undefined
      return `${kind}://${match[1]}${match[2] ?? ''}`
    }
    const match = /^([^/?#]+)([/?#][^]*)?$/.exec(target)
    if (match === null) return undefined
    const host = match[1].toLowerCase()
    const labels = host.split('.')
    if (!host.endsWith('.eth') || !pathIsSafe(match[2] ?? '') || labels.length < 2 || !labels.every((label) => ETH_LABEL.test(label))) return undefined
    return host + (match[2] ?? '')
  }

  /** The link for one form of a target, or undefined where the browser refuses it or it is too long. */
  function linkOf (form) {
    const target = canonical(form)
    if (target === undefined) return undefined
    try {
      const link = LINK + encodeURIComponent(target)
      return link.length <= MAX_LINK ? link : undefined
    } catch (error) {
      return undefined
    }
  }

  /** The link that hands `target` to Orivon: the whole address, else without its fragment, else without its query, else its name alone, else none. */
  function linkFor (target) {
    const parts = typeof target === 'string' ? SPLIT.exec(target) : null
    if (parts === null) return undefined
    const [, name, path = '', query = '', hash = ''] = parts
    for (const form of [name + path + query + hash, name + path + query, name + path, name]) {
      const link = linkOf(form)
      if (link !== undefined) return link
    }
    return undefined
  }

  /**
   * The download address, which carries the name and the path of the link's target and nothing after them: the query and the
   * fragment hold keys and tokens on purpose, and the download page is another party's page. The address alone where there is no link.
   */
  function downloadFor (link) {
    const value = typeof link === 'string' && link.startsWith(LINK) ? link.slice(LINK.length) : ''
    if (!/^(?:[A-Za-z0-9\-_.!~*'()]|%[0-9A-Fa-f]{2})+$/.test(value)) return DOWNLOAD
    let parts = null
    try { parts = SPLIT.exec(decodeURIComponent(value)) } catch (error) { return DOWNLOAD }
    const kept = parts === null ? undefined : linkOf(parts[1] + parts[2])
    return kept === undefined ? DOWNLOAD : `${DOWNLOAD}#open=${kept.slice(LINK.length)}`
  }

  /**
   * The system the browser says it runs on, which picks what Download Orivon gets: `phone` (a phone or a tablet, which cannot run Orivon),
   * `windows`, `mac`, `linux`, or `unknown`. `device` is what the browser says: `mobile` (`userAgentData.mobile`), `agent`, `platform` and
   * `touch` (`maxTouchPoints`). An Android browser says `Android` whatever its form, and an iPad of this system names itself a Mac, which has
   * no touch points. A computer with a touch screen stays a computer, and an Android browser that asks for the desktop site, which says
   * Android only in its platform, is a system the gate cannot tell: it has no installer.
   */
  function systemOf (device) {
    const agent = text(device?.agent)
    const both = `${text(device?.platform)} ${agent}`
    if (device?.mobile === true || /Mobi|Android|iPad/.test(agent) || (/Macintosh/.test(agent) && Number(device?.touch) > 1)) return 'phone'
    if (/Android/.test(both)) return 'unknown'
    if (/Win/.test(both)) return 'windows'
    if (/Mac/.test(both)) return 'mac'
    return /Linux|X11|CrOS/.test(both) ? 'linux' : 'unknown'
  }

  /**
   * The newest installer of `system`, which the browser downloads while the page stays where it is: Windows x64, a Mac's own (`arch` is
   * what the browser says of its processor, `x86` for Intel) and the Debian package for Linux. Undefined for a phone or a system the
   * gate cannot tell, which go to the download address instead.
   */
  function installerFor (system, arch) {
    const found = INSTALLER.find(([name]) => name === system)
    if (found === undefined) return undefined
    return INSTALLERS + (arch === 'x86' && found.length > 2 ? found[2] : found[1])
  }

  /** The name a person is told Orivon opens: the target up to its path, as the address bar spells it. */
  function nameOf (target) {
    const match = /^((?:[A-Za-z]+:\/\/)?[^/?#]+)/.exec(text(target))
    return match === null ? '' : match[1]
  }

  // ---- Where the visitor is, as an address Orivon opens ----

  /** A CID or a key: letters and digits only, and never short. */
  const HASH = /^[A-Za-z0-9]{32,253}$/

  /** A domain as DNSLink holds one: at least two labels. */
  function isDomain (name) {
    const labels = name.split('.')
    return labels.length > 1 && labels.every((label) => label !== '') && NAME.test(name)
  }

  /**
   * The target of `name` (a .eth name, or the name of an ipfs or ipns address) followed by the rest of the page's address, and the
   * mount the site is served under there. Undefined where the name is one the browser would refuse, or not what a gateway holds.
   */
  function built (kind, name, path, tail, mount) {
    // Orivon reads a .eth name by its own verified path, so an IPNS name that is one maps to the name, not to an ipns address.
    const as = kind === 'ipns' && /\.eth$/i.test(name) ? 'eth' : kind
    if (as !== 'eth' && !HASH.test(name) && !(as === 'ipns' && isDomain(name))) return undefined
    const base = canonical(as === 'eth' ? name : `${as}://${name}`)
    if (base === undefined) return undefined
    const rest = path + tail
    return { target: base + (rest === '/' ? '' : rest), mount }
  }

  /**
   * `name` with each escape of a letter, a digit or one of `-._~` read as that character, as a gateway that keeps an address as it was
   * sent is asked for one. No other escape is read, so no separator, no dot segment and no second escape can appear in it.
   */
  function plainName (name) {
    return name.replace(/%([0-9A-Fa-f]{2})/g, (found, hex) => {
      const char = String.fromCharCode(parseInt(hex, 16))
      return /^[A-Za-z0-9._~-]$/.test(char) ? char : found
    })
  }

  /** What a gateway page is: a name served by eth.limo or eth.link, a subdomain gateway, or a path gateway; undefined for any other address. */
  function where (place) {
    const host = text(place.hostname).toLowerCase().replace(/\.$/, '')
    const path = text(place.pathname)
    const tail = text(place.search) + text(place.hash)
    const eth = /^(.+)\.eth\.(?:limo|link)$/.exec(host)
    if (eth !== null) return built('eth', `${eth[1]}.eth`, path, tail, '')
    if (host.endsWith('.eth')) return built('eth', host, path, tail, '')
    const labels = host.split('.')
    if (labels.length > 2 && (labels[1] === 'ipfs' || labels[1] === 'ipns')) {
      // A domain in an ipns label has each hyphen doubled and each dot made a hyphen.
      const name = labels[1] === 'ipns' && labels[0].includes('-') ? labels[0].replace(/--|-/g, (hyphens) => (hyphens === '--' ? '-' : '.')) : labels[0]
      const found = built(labels[1], name, path, tail, '')
      // A host whose first label is no hash can still be a path gateway: gateway.ipfs.io/ipfs/<cid>.
      if (found !== undefined) return found
    }
    const gateway = /^\/(ipfs|ipns)\/([^/?#]+)(\/[^]*)?$/.exec(path)
    if (gateway === null) return undefined
    const name = plainName(gateway[2])
    return built(gateway[1], name, gateway[3] ?? '', tail, `/${gateway[1]}/${name}`)
  }

  /** The declared address as a bare name, or undefined: a .eth name, `ipfs://name` or `ipns://name`, nothing after the name. */
  function declared (address) {
    const match = /^(?:(ipfs|ipns):\/\/)?([^/?#]+)\/?$/i.exec(text(address).trim())
    return match === null ? undefined : canonical(match[1] === undefined ? match[2] : `${match[1]}://${match[2]}`)
  }

  /** The path a site is served under on an ordinary host, as its script tag declares it: a path with no trailing slash, or nothing. */
  function mountIn (config) {
    const mount = text(config?.mount).replace(/\/+$/, '')
    return mount.startsWith('/') && !/[?#]/.test(mount) ? mount : ''
  }

  /**
   * The address Orivon opens for the page at `place` (a `window.location`): the address the visitor is on when it maps, because an
   * address that names a CID is that exact build, else the address the site declares with the visitor's path, query and fragment.
   */
  function targetOf (place, config) {
    const mapped = where(place ?? {})
    if (mapped !== undefined) return mapped.target
    const base = declared(config?.address)
    if (base === undefined) return undefined
    const mount = mountIn(config)
    const path = text(place?.pathname)
    const rest = (mount !== '' && (path === mount || path.startsWith(`${mount}/`)) ? path.slice(mount.length) : path) + text(place?.search) + text(place?.hash)
    return base + (rest === '/' ? '' : rest)
  }

  /** What tells two sites of one origin apart: the gateway path of a site on a path gateway, else the declared mount. */
  function mountOf (place, config) {
    return where(place ?? {})?.mount ?? mountIn(config)
  }

  /**
   * Whether the page at `place` is served from this computer, where Orivon asks again at the next load of a site the person declined:
   * over http or https, a loopback host (`localhost` and each name under it, `127.0.0.0/8`, `::1`, `127.x` written as IPv6), or a
   * `.eth` name over plain http, which Orivon answers from this computer, in its developer mode only. A decline of any other site is
   * kept until the person asks for the question back in Orivon's settings.
   */
  function isLocal (place) {
    const protocol = text(place?.protocol)
    const host = text(place?.hostname).toLowerCase().replace(/\.$/, '')
    if (protocol !== 'http:' && protocol !== 'https:') return false
    if (host === 'localhost' || host.endsWith('.localhost') || /^127(?:\.\d{1,3}){3}$/.test(host)) return true
    if (host === '[::1]' || /^\[::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}\]$/.test(host)) return true
    return protocol === 'http:' && /^(?:[a-z0-9][a-z0-9-]*\.)+eth$/.test(host)
  }

  // ---- What shows ----

  /** Whether `win` is an Orivon tab's window: an object `orivon` with a numeric `version`, which is what every Orivon tab has. */
  function inOrivon (win) {
    try {
      const api = win.orivon
      return typeof api === 'object' && api !== null && typeof api.version === 'number'
    } catch (error) {
      return false
    }
  }

  /** Whether `win` is a frame of another page, or cannot say. */
  function isFramed (win) {
    try { return win.top !== win.self } catch (error) { return true }
  }

  /** A picture the tag names: a file beside the script, by its name alone, so that the page asks no other folder and no other host for it. */
  const PICTURE = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}\.(?:png|jpe?g|webp|avif|gif|svg)$/i

  /**
   * What a script tag's data attributes say: the mode (`page`, `card` or `off`), the declared address and the mount, `wait` where the site
   * waits for its permissions in Orivon (`data-wait="grant"`), and what the page shows of the site: its `title` and `description`, each as
   * one line, and the file names of its `icon` and `background`. Each of the last four is there only when the tag gives one the page takes.
   */
  function configOf (data) {
    const found = typeof data === 'object' && data !== null ? data : {}
    const config = { mode: found.mode === 'card' || found.mode === 'off' ? found.mode : 'page', address: text(found.address), mount: text(found.mount) }
    if (found.wait === 'grant') config.wait = true
    for (const key of ['title', 'description']) {
      const line = text(found[key]).replace(/\s+/g, ' ').trim()
      if (line !== '') config[key] = line
    }
    for (const key of ['icon', 'background']) if (PICTURE.test(text(found[key]))) config[key] = found[key]
    return config
  }

  /**
   * What shows: nothing, the page, the card, or in Orivon the page that waits. `state` is what this tab's session remembers: `continue`
   * once the visitor went on to the site, `closed` once a card was closed. Only Continue takes the page away; closing a card never does.
   * In Orivon a site's tab has Node's `process` once the person has granted the site its permissions, and the grant reloads the tab: a
   * site that waits for them (`wait`) waits while the page is known to have none (`node` is false).
   */
  function decide (facts) {
    if (facts.framed || facts.mode === 'off') return 'none'
    if (facts.inOrivon) return facts.wait === true && facts.node === false ? 'wait' : 'none'
    if (facts.mode === 'card') return facts.state === 'closed' ? 'none' : 'card'
    return facts.state === 'continue' ? 'card' : 'page'
  }

  // ---- The states ----

  /**
   * The next state and what to do about it: `open` (hand the link to the browser), `download` (start the download) or `continue`
   * (remember and go on to the site). The events are `pressed` (Open in Orivon), `blurred` and `hidden` (a sign that Orivon took over),
   * `elapsed` (the wait ended; with `focused` and the page's `row`), `again`, `download` (Download Orivon pressed where it starts an
   * installer, so the page stays) and `continue`. Every state can continue, and every state but a press in progress can open again.
   */
  function reduce (state, event) {
    const type = typeof event === 'object' && event !== null ? event.type : undefined
    const here = STATES.includes(state) ? state : 'idle'
    if (type === 'continue') return { state: here, effect: 'continue' }
    if (here !== state) return { state: here }
    if (type === 'download') return here === 'opening' ? { state: here } : { state: 'downloading' }
    if (here === 'idle' || here === 'downloading') return type === 'pressed' ? { state: 'opening', effect: 'open' } : { state: here }
    if (here !== 'opening') return type === 'again' ? { state: 'opening', effect: 'open' } : { state: here }
    if (type === 'blurred' || type === 'hidden') return { state: 'opened' }
    if (type !== 'elapsed') return { state: here }
    if (event.focused !== true) return { state: 'opened' }
    return MEASURED.includes(event.row) ? { state: 'not-installed', effect: 'download' } : { state: 'unsure' }
  }

  /**
   * The states joined to a timer. `env` is `set(fn, ms)` and `clear(timer)` (the page's timers), `focused()`, `row`, `changed(state)`
   * and `perform(effect)`. A function of the page that throws never stops the states.
   */
  function createMachine (env) {
    let state = 'idle'
    let timer
    const call = (fn, ...args) => { try { return fn(...args) } catch (error) { return undefined } }
    const stop = () => {
      if (timer === undefined) return
      const waiting = timer
      timer = undefined
      call(env.clear, waiting)
    }
    function send (type) {
      const before = state
      const next = reduce(state, { type, focused: call(env.focused) === true, row: env.row })
      state = next.state
      if (state !== 'opening') stop()
      if (next.effect === 'open') {
        stop()
        const { set } = env
        timer = set(() => { timer = undefined; send('elapsed') }, WAIT_MS)
      }
      if (state !== before) call(env.changed, state)
      if (next.effect !== undefined) call(env.perform, next.effect)
    }
    return { send, get state () { return state } }
  }

  // ---- The words ----

  const WORDS = Object.freeze({
    title: 'You are accessing a Web3site',
    line: 'To open it you need a browser that supports its advanced capabilities.',
    open: 'Open in Orivon',
    continue: 'Continue in this browser',
    note: 'It may not work here.',
    invited: "You've been invited to open",
    kind: 'Web3site',
    continueShort: 'Continue',
    again: 'Try again',
    download: 'Download Orivon',
    copy: 'Copy this address',
    copied: 'Copied. Open it in Orivon.',
    selected: 'Copy the address below, then open it in Orivon.',
    address: 'The address of this page',
    stuck: 'This browser will not remember the choice, so the site cannot start here.',
    card: 'This Web3site works best in Orivon.',
    worksBest: (title) => `${title} works best in Orivon.`,
    hide: 'Hide this message',
    show: 'Show the Orivon message',
    close: 'Close',
    nothing: 'Nothing happened?',
    // The ellipsis is written as an escape so that the file stays ASCII.
    opening: 'Opening Orivon\u2026',
    opened: (name) => `Orivon is opening ${name === '' ? 'this Web3site' : name}. You can close this tab.`,
    notInstalled: 'Orivon is not installed. Starting the download\u2026',
    unsure: 'Did Orivon open?',
    downloading: 'Your download has started. Once Orivon is installed, press Open in Orivon.',
    downloadingAddress: "Your download has started. Once Orivon is installed, open this page's address in it.",
    waiting: 'This Web3site is waiting for its permissions',
    // Settings, Site settings, Web3sites you refused and Ask again are the browser's own words for the place and its button.
    needs: "It needs them to run. If you declined them, open Site settings in Orivon's Settings, press Ask again beside this site under Web3sites you refused, then reload this page.",
    needsLocal: 'It needs them to run. If you declined them, reload this page to be asked again.'
  })

  /**
   * What the page shows in `state`: a heading, a line, a hint that goes before the download, the actions, each `open`, `again`,
   * `download`, `copy` or `continue` with its label and whether it is held down, and the note under them, which is said while Continue in
   * this browser is offered. `facts` is the `link` (undefined where there is none), the `name` of what is opening, `phone` (true on a phone
   * or a tablet, which offers the download in place of Open in Orivon), `copied` (true once the address was copied, where there is no link),
   * `wait` (true for the page that waits for the grant in Orivon, which says so in any state and offers nothing to press) and `local` (true
   * where that page is served from this computer, `isLocal`).
   */
  function viewOf (state, facts) {
    const link = facts?.link
    const act = (id, label, disabled) => ({ id, label, disabled: disabled === true })
    const view = (hint, line, actions, note = '') => ({ heading: WORDS.title, line, hint, actions, note })
    const way = [act('download', WORDS.download), ...(link === undefined ? [] : [act('again', WORDS.again)]), act('continue', WORDS.continueShort)]
    if (facts?.wait === true) return { heading: WORDS.waiting, line: facts.local === true ? WORDS.needsLocal : WORDS.needs, hint: '', actions: [], note: '' }
    switch (state) {
      case 'opening': return view('', WORDS.opening, [...(link === undefined ? [] : [act('open', WORDS.open, true)]), act('continue', WORDS.continueShort)])
      case 'opened': return view(WORDS.nothing, WORDS.opened(text(facts?.name)), way)
      case 'not-installed': return view('', WORDS.notInstalled, way)
      case 'unsure': return view('', WORDS.unsure, way)
      case 'downloading': {
        if (link !== undefined) return view('', WORDS.downloading, [act('open', WORDS.open), act('continue', WORDS.continueShort)])
        return view(facts?.copied === true ? WORDS.copied : '', WORDS.downloadingAddress, [act('copy', WORDS.copy), act('continue', WORDS.continueShort)])
      }
      default: {
        const first = link === undefined || facts?.phone === true ? act('download', WORDS.download) : act('open', WORDS.open)
        const copy = link === undefined ? [act('copy', WORDS.copy)] : []
        return view(link === undefined && facts?.copied === true ? WORDS.copied : '', WORDS.line, [first, ...copy, act('continue', WORDS.continue)], WORDS.note)
      }
    }
  }

  // ---- What a tab remembers ----

  /**
   * What this tab remembers, `continue` or `closed`, under a key that holds the site's `mount` (two sites on one path gateway
   * share an origin). `env` is `storage()`, the page's session storage (a function, because asking for it can throw), the
   * `history` and the `mount`. Where the storage does not take a choice (it is blocked, full, or answers something else) the choice is
   * kept as a marker in the history state, which a reload keeps and which outranks the storage, so that after a write a read answers
   * the choice that was written, from whichever place took it. `write` says whether it does.
   */
  function createMemory (env) {
    const key = MEMORY + text(env?.mount)
    const known = (value) => (REMEMBERED.includes(value) ? value : undefined)
    const plain = (state) => Object.prototype.toString.call(state) === '[object Object]'
    /** What the history state holds for this key; undefined where it holds nothing or cannot be read. */
    function marked () {
      try {
        const state = env.history.state
        return plain(state) ? known(state[key]) : undefined
      } catch (error) {
        return undefined
      }
    }
    function stored () {
      try { return known(env.storage().getItem(key)) } catch (error) { return undefined }
    }
    function read () {
      return marked() ?? stored()
    }
    /** Adds the marker to the history state, which keeps what the site put there; a state that is not a plain object is left as it is. */
    function mark (value) {
      try {
        const state = env.history.state
        if (state !== null && state !== undefined && !plain(state)) return
        env.history.replaceState({ ...state, [key]: value }, '')
      } catch (error) { /* the history refuses too: nothing keeps it */ }
    }
    /**
     * Whether the choice will still be there after a reload: whether a read now answers it. The marker is written only where the storage does
     * not answer the value written: one at every choice would put a state object on the history entry of every visitor who continues, and a
     * router that takes a `history.state` that is not null for its own (Vue Router then skips the set-up of its first entry) loses its place.
     */
    function write (value) {
      try { env.storage().setItem(key, value) } catch (error) { /* refused: the marker is next */ }
      if (read() !== value) mark(value)
      return read() === value
    }
    return { read, write }
  }

  const core = Object.freeze({
    LINK, DOWNLOAD, INSTALLERS, WAIT_MS, WORDS, inOrivon, isFramed, configOf, decide, targetOf, mountOf, isLocal, nameOf, linkFor, downloadFor, systemOf, installerFor, reduce, createMachine, viewOf, createMemory
  })

  // ---- Hand-off ----

  if (typeof document === 'object' && document !== null) {
    const hand = (event) => {
      const into = typeof event === 'object' && event !== null ? event.detail : null
      if (typeof into !== 'object' || into === null || into.core !== undefined) return
      try { into.core = core } catch (error) { return }
      document.removeEventListener(TAKE, hand)
    }
    document.addEventListener(TAKE, hand)
  }
})()
