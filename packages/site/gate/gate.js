// The Orivon gate, second of its two scripts: the page a visitor outside Orivon sees. core.js decides everything (what shows, the
// link, the download address, the states, the words, what a tab remembers); this file reads the page, builds what core.js says and
// wires it to the browser. Loaded by a synchronous <script src> tag after core.js and before any script of the site.
//
// Outside Orivon, in the top frame, with no remembered Continue, it keeps the site from starting and draws the page; after Continue
// the site starts as it would have and a card in a corner offers Orivon. A page that cannot be held (a tag the parser did not write)
// shows the card too. In Orivon, a site whose tag says it waits for its permissions (`data-wait="grant"`) is held the same way while the tab
// has no Node `process`, under a page that says so; the grant reloads the tab, and nothing on that page starts the site. The site is never
// harmed by the gate: everything that is built is built before anything is held or inserted, and a throw anywhere leaves the site loading
// as if the gate were absent.
//
// A site that carries the gate is never rebuilt, so this is a classic script: no import, no inline code or style, no markup written
// as text, nothing left on the window, no request to any host. The addresses it can reach are core.js's.
(function () {
  'use strict'

  const TAKE = 'orivon-gate:core'
  const MARK = 'orivon-mark.png'
  const SHEET = 'gate.css'
  /** The pictures the page shows where the tag names none of the site's own. */
  const ICON = 'default-icon.svg'
  const BACKGROUND = 'default-background.svg'
  const PLAINTEXT = '<plaintext>'
  /** The name of the Trusted Types policy that hands the parser that one constant. */
  const POLICY = 'orivon-gate'
  /** How long a held page waits for its stylesheet before it shows unstyled; a card waits for ever, since the site is running meanwhile. */
  const SHEET_WAIT_MS = 3000
  /** How many times a card that something took out of the document puts itself back. */
  const RESTORES = 3

  /** `fn` made safe to hand to the browser: what goes wrong inside the gate never reaches the site or the visitor. */
  const quiet = (fn) => (...args) => {
    try { return fn(...args) } catch (error) { return undefined }
  }

  function el (tag, className, text) {
    const node = document.createElement(tag)
    if (className !== undefined) node.setAttribute('class', className)
    if (text !== undefined) node.textContent = text
    return node
  }

  /** What the browser says of its system, which core.js reads as a phone, a computer it has an installer for, or neither. */
  function device () {
    const data = typeof navigator.userAgentData === 'object' && navigator.userAgentData !== null ? navigator.userAgentData : {}
    return { mobile: data.mobile === true, platform: String(data.platform ?? navigator.platform ?? ''), agent: String(navigator.userAgent), touch: Number(navigator.maxTouchPoints) }
  }

  /**
   * Whether this load of the page is itself a reload, as the page asks for one: a page that nobody can see never starts the site by a reload
   * twice in a row. The navigation entry tells; where the browser has none, the older `performance.navigation.type` does (1 is a reload).
   * Where neither is there, or reading throws, it is `undefined`: not known, and a load that may be a reload is not reloaded.
   */
  function reloaded () {
    try {
      const entry = performance.getEntriesByType('navigation')[0]
      if (typeof entry?.type === 'string') return entry.type === 'reload'
      const older = performance.navigation?.type
      return typeof older === 'number' ? older === 1 : undefined
    } catch (error) { return undefined }
  }

  /** A link. It opens where it is, whatever `<base target>` the site has; the download one leaves without telling its host which site sent the visitor. */
  function anchorTo (href, download) {
    const node = el('a')
    node.setAttribute('href', href)
    node.setAttribute('target', '_self')
    if (download) {
      node.setAttribute('rel', 'noreferrer')
      node.setAttribute('referrerpolicy', 'no-referrer')
    }
    return node
  }

  /**
   * What the parser is told to read: a start tag that makes the rest of the document one run of text. A page that requires Trusted
   * Types takes it from a policy, which the gate makes for this one constant; where no policy can be made (a list of allowed names
   * that leaves the gate out) or the browser has none, the plain text is written, and a page that refuses plain text refuses the hold.
   */
  function markup () {
    try {
      return window.trustedTypes.createPolicy(POLICY, { createHTML: () => PLAINTEXT }).createHTML('')
    } catch (error) { return PLAINTEXT }
  }

  /** Runs `fn` once the document has been read: at once where it has been, else when the parser reaches its end. */
  function afterParse (fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', quiet(fn), { once: true })
    else fn()
  }

  /** Whether a tag of the document earlier than `tag` loads the very file `tag` does. */
  function repeated (tag) {
    const scripts = document.scripts
    for (let at = 0; at < scripts.length; at += 1) {
      if (scripts[at] === tag) return false
      if (scripts[at].src === tag.src) return true
    }
    return false
  }

  /**
   * Keeps the site from starting, and says how it went: `held`, `free` (the site runs and the page cannot be held) or `refused` (the
   * page would not take the write: the site runs and nothing is drawn). A `<plaintext>` start tag makes the parser read the rest of the
   * document as one run of text, so no script after this one is reached, whether inline, external, deferred, async or a module, and the
   * document still ends and fires its load events; the text is hidden at once, so that no source shows before the page does, and
   * removed at DOMContentLoaded. Where the page refuses the write the site is left to start: `window.stop()` would keep it away in
   * Firefox and WebKit, but Chromium draws nothing in a document that was stopped inside a script of its head. Only a parser still
   * reading, and a script it wrote, can write: later, or from a script the parser did not write (an `async` tag, one that another script
   * inserted), a write replaces the document or returns having done nothing, so what shows that the site is held is the element it made.
   */
  function hold () {
    if (document.readyState !== 'loading') return 'free'
    try {
      document.write(markup())
    } catch (error) { return 'refused' }
    const text = quiet(() => document.querySelector('plaintext'))()
    if (text === null || text === undefined) return 'free'
    quiet(() => { text.setAttribute('hidden', '') })()
    quiet(afterParse)(() => { document.querySelector('plaintext')?.remove() })
    return 'held'
  }

  /** A held page asks to be laid out at the width of the screen and, by Dark Reader's lock, to be left as drawn; a site's own tag of either is kept. */
  function fitScreen () {
    for (const [name, content] of [['viewport', 'width=device-width, initial-scale=1'], ['darkreader-lock', '']]) {
      if (document.querySelector(`meta[name="${name}"]`) !== null) continue
      const meta = el('meta')
      meta.setAttribute('name', name)
      meta.setAttribute('content', content)
      ;(document.head ?? document.documentElement).append(meta)
    }
  }

  function start (tag) {
    const detail = {}
    document.dispatchEvent(new CustomEvent(TAKE, { detail }))
    const core = detail.core
    if (core === undefined) return
    const { WORDS } = core
    const config = core.configOf(tag.dataset)
    const memory = core.createMemory({ storage: () => window.sessionStorage, history: window.history, mount: core.mountOf(window.location, config) })
    const mode = core.decide({ framed: core.isFramed(window), inOrivon: core.inOrivon(window), mode: config.mode, state: memory.read(), wait: config.wait, node: typeof process !== 'undefined' })
    if (mode === 'none') return
    /** Whether the page waits for the site's permissions in Orivon: it is held and drawn as the page is, and nothing starts the site but the grant's reload. */
    const waits = mode === 'wait'

    const target = core.targetOf(window.location, config)
    const link = target === undefined ? undefined : core.linkFor(target)
    const system = core.systemOf(device())
    const facts = { link, name: core.nameOf(target), phone: system === 'phone', arch: '', copied: false, wait: waits, local: waits && core.isLocal(window.location) }
    // Chromium tells a Mac's processor only when asked; an Intel Mac then gets its own installer, and any other Mac the Apple silicon one.
    if (system === 'mac') quiet(() => navigator.userAgentData.getHighEntropyValues(['architecture']).then(quiet((values) => { facts.arch = String(values.architecture) }), () => {}))()
    /** Download Orivon: the newest installer, which downloads while the page stays; for a phone or a system it cannot tell, the download address. */
    const installer = () => core.installerFor(system, facts.arch)
    const downloadOf = () => installer() ?? core.downloadFor(facts.link)
    const asset = (file) => new URL(file, String(tag.src)).href
    /** The site's title: the tag's, else the document's own, as one line; empty where there is neither. */
    const title = config.title ?? quiet(() => String(document.title).replace(/\s+/g, ' ').trim())() ?? ''
    /** Whether the page is what shows: a page that cannot be held shows the card. */
    let isPage = mode === 'page' || waits
    /** Whether the card can be closed for the tab's session; a card after Continue stays. */
    const closable = config.mode === 'card'
    let note = ''
    let queued = false
    let held = false
    let released = false
    /** Whether the card was closed by its own button, which nothing is to undo. */
    let closed = false

    const host = el('orivon-gate')
    host.setAttribute('data-mode', isPage ? 'page' : 'card')
    host.setAttribute('dir', 'ltr')
    host.setAttribute('lang', 'en')
    const root = host.attachShadow({ mode: 'open' })
    const sheet = el('link')
    sheet.setAttribute('rel', 'stylesheet')
    sheet.setAttribute('href', asset(SHEET))

    const line = el('p', 'line')
    const hint = el('p', 'hint')
    const status = el('div', 'status')
    status.setAttribute('role', 'status')
    status.append(line, hint)
    const list = el('div', 'actions')
    const slot = el('div', 'slot')
    /** The note under the controls, and the name Orivon would open: the page's, which `render` keeps to the view. */
    const under = el('p', 'note')
    const named = el('span', 'name')

    // ---- What the visitor does ----

    /** Follows the download through a link the gate makes, which a navigation of its own could not do without a referrer. */
    function leave (href) {
      const node = anchorTo(href, true)
      root.append(node)
      try { node.click() } finally { node.remove() }
    }

    /**
     * Reads the address the visitor is on now: a site that routes by itself changes it without a load, so a link is made from what it
     * is when the link is pressed. An address that maps to no link leaves the link the page was drawn with.
     */
    function now () {
      const place = core.targetOf(window.location, config)
      const fresh = place === undefined ? undefined : core.linkFor(place)
      if (fresh === undefined) return
      facts.link = fresh
      facts.name = core.nameOf(place)
    }

    /** The site starts on a reload, because its markup was never parsed. Where the choice cannot be remembered, a reload would come back here. */
    function goOn () {
      if (memory.write('continue')) window.location.reload()
      else { note = WORDS.stuck; later() }
    }

    function reveal (address) {
      const field = el('input', 'field')
      field.setAttribute('type', 'text')
      field.setAttribute('readonly', '')
      field.setAttribute('aria-label', WORDS.address)
      field.value = address
      slot.replaceChildren(field)
      note = WORDS.selected
      render()
      field.focus()
      // The whole address is selected backwards, so that Firefox and WebKit keep the caret and the view at its start where select() would
      // scroll a long one to its end; Chromium still shows the end after that, so its view is put back at the start.
      field.setSelectionRange(0, address.length, 'backward')
      field.scrollLeft = 0
    }

    function copy () {
      const address = window.location.href
      let wrote
      try { wrote = navigator.clipboard.writeText(address) } catch (error) { wrote = Promise.reject(error) }
      Promise.resolve(wrote).then(quiet(() => {
        facts.copied = true
        note = ''
        slot.replaceChildren()
        later()
      }), quiet(() => { reveal(address) }))
    }

    const machine = core.createMachine({
      set: (fn, ms) => setTimeout(fn, ms),
      clear: (timer) => { clearTimeout(timer) },
      focused: () => document.hasFocus(),
      // The row names the browser and system where a sign of opening was measured; none is yet.
      row: '',
      changed: () => { later() },
      // Open and Try again are links: the click is the navigation, so there is nothing left to do for it here.
      perform: (effect) => {
        if (effect === 'download') { now(); leave(downloadOf()) }
        else if (effect === 'continue') goOn()
      }
    })

    function press (id, node, event) {
      if (node.getAttribute('aria-disabled') === 'true') { event.preventDefault(); return }
      if (id === 'open' || id === 'again' || id === 'download') {
        now()
        node.setAttribute('href', id === 'download' ? downloadOf() : facts.link)
      }
      if (id === 'open') machine.send('pressed')
      else if (id === 'again') machine.send('again')
      else if (id === 'download' && installer() !== undefined) machine.send('download')
      else if (id === 'continue') machine.send('continue')
      else if (id === 'copy') copy()
    }

    // ---- What shows ----

    /** One control of the view: Open and Try again are real links to the orivon: address, Download Orivon a link to the download. */
    function control (action, index) {
      const { id } = action
      let node
      if (id === 'download') node = anchorTo(downloadOf(), true)
      else if (id === 'open' || id === 'again') node = anchorTo(facts.link, false)
      else {
        node = el('button')
        node.setAttribute('type', 'button')
      }
      node.setAttribute('class', index === 0 ? 'primary' : 'secondary')
      node.setAttribute('data-id', id)
      node.textContent = action.label
      if (action.disabled) node.setAttribute('aria-disabled', 'true')
      node.addEventListener('click', quiet((event) => { press(id, node, event) }))
      return node
    }

    function render () {
      const view = core.viewOf(machine.state, facts)
      ui.state.setAttribute('data-state', waits ? 'wait' : machine.state)
      line.textContent = !isPage && machine.state === 'idle' ? (title === '' ? WORDS.card : WORDS.worksBest(title)) : view.line
      hint.textContent = note !== '' ? note : view.hint
      under.textContent = view.note
      named.textContent = facts.name
      const at = root.activeElement
      const had = at !== null && at !== undefined && list.contains(at) ? at.getAttribute('data-id') : undefined
      const controls = view.actions.filter((action) => isPage || action.id !== 'continue').map(control)
      list.replaceChildren(...controls)
      // A control that went away took the focus with it: it goes to the first one, so a keyboard visitor keeps their place.
      if (had !== undefined) (controls.find((node) => node.getAttribute('data-id') === had) ?? controls[0])?.focus()
    }

    /** A change the click that caused it must finish first: the link of Open is followed after its handlers return. */
    function later () {
      if (queued) return
      queued = true
      setTimeout(quiet(() => { queued = false; render() }), 0)
    }

    const mark = (size) => {
      const image = el('img', 'mark')
      image.setAttribute('src', asset(MARK))
      image.setAttribute('alt', '')
      image.setAttribute('width', String(size))
      image.setAttribute('height', String(size))
      return image
    }

    /** The site's icon, from beside this script as the mark is: one that does not load is hidden, and the page goes on without it. */
    function icon () {
      const image = el('img', 'icon')
      image.setAttribute('alt', '')
      for (const size of ['width', 'height']) image.setAttribute(size, '96')
      image.addEventListener('error', quiet(() => { image.setAttribute('hidden', '') }), { once: true })
      image.setAttribute('src', asset(config.icon ?? ICON))
      return image
    }

    /**
     * The page: the site's background picture behind a card that names the site, by the markup a look's stylesheet is written against. The
     * picture is a property of the style object, which a page's policy does not refuse as it can a style attribute. A description that is the
     * line of the status is left to the status; the page that waits names the site above its own heading and offers nothing.
     */
    function buildPage () {
      const box = el('div', 'page')
      box.style.setProperty('--background', `url("${asset(config.background ?? BACKGROUND)}")`)
      const backdrop = el('div', 'backdrop')
      backdrop.setAttribute('aria-hidden', 'true')
      const brand = el('header', 'brand')
      brand.append(mark(32), el('span', 'word', 'Orivon'))
      const card = el('main', 'card')
      card.setAttribute('aria-labelledby', 'title')
      const banner = el('div', 'banner')
      banner.setAttribute('aria-hidden', 'true')
      const heading = el('h1', 'title', waits ? WORDS.waiting : title === '' ? WORDS.title : title)
      heading.setAttribute('id', 'title')
      heading.setAttribute('tabindex', '-1')
      const about = el('p', 'description', waits || config.description === WORDS.line ? '' : config.description ?? '')
      const meta = el('p', 'meta')
      meta.append(named, el('span', 'kind', WORDS.kind))
      for (const node of waits ? [about, meta] : []) node.setAttribute('hidden', '')
      card.append(banner, icon(), el('p', 'eyebrow', waits ? title : title === '' ? '' : WORDS.invited), heading, about, meta, status, list, under, slot)
      box.append(backdrop, brand, card)
      return { box, state: card, focus: heading }
    }

    /** The card: the site's icon beside a line, the controls, a fold to a round chip that never goes away, and a close only where the site asked for one. */
    function buildCard () {
      const box = el('aside', 'card')
      box.setAttribute('aria-label', 'Orivon')
      const tool = (className, label, onClick) => {
        const node = el('button', `tool ${className}`)
        node.setAttribute('type', 'button')
        node.setAttribute('aria-label', label)
        node.addEventListener('click', quiet(onClick))
        return node
      }
      const panel = el('div', 'panel')
      const chip = el('button', 'chip')
      chip.setAttribute('type', 'button')
      chip.setAttribute('aria-label', WORDS.show)
      chip.append(mark(28))
      const fold = tool('fold', WORDS.hide, () => { unfold(false) })
      const unfold = (open) => {
        box.setAttribute('data-fold', open ? 'open' : 'folded')
        for (const [node, shown] of [[panel, open], [chip, !open]]) {
          if (shown) node.removeAttribute('hidden')
          else node.setAttribute('hidden', '')
        }
        fold.setAttribute('aria-expanded', String(open))
        chip.setAttribute('aria-expanded', String(open))
        ;(open ? fold : chip).focus()
      }
      chip.addEventListener('click', quiet(() => { unfold(true) }))
      const tools = el('div', 'tools')
      tools.append(fold)
      if (closable) tools.append(tool('close', WORDS.close, () => { memory.write('closed'); closed = true; host.remove() }))
      const top = el('div', 'top')
      top.append(mark(28), el('span', 'word', 'Orivon'), tools)
      const lead = el('div', 'lead')
      lead.append(icon(), status)
      panel.append(top, lead, list, slot)
      chip.setAttribute('hidden', '')
      fold.setAttribute('aria-expanded', 'true')
      chip.setAttribute('aria-expanded', 'true')
      box.setAttribute('data-fold', 'open')
      box.append(chip, panel)
      return { box, state: box, focus: undefined }
    }

    let ui = isPage ? buildPage() : buildCard()
    render()

    // ---- Nothing above touched the document or the window. From here the site is held, and every step must end in the site starting, ----
    // ---- but on the page that waits for the grant, which leaves that to the grant's reload. ----

    const how = isPage ? hold() : 'free'
    // A page that waits and cannot be held leaves the site to run, as if the gate were absent.
    if (how === 'refused' || (waits && how !== 'held')) return
    held = how === 'held'
    if (isPage && !held) {
      // The site runs and cannot be held: it gets the card a site in card mode gets, which stays unless the visitor folds it.
      isPage = false
      host.setAttribute('data-mode', 'card')
      ui = buildCard()
      render()
    }
    /**
     * Where the page cannot be shown, the site starts: Continue's choice is recorded and the document is loaded again, once, and only
     * where the choice was kept and this load is known not to be a reload that came back here. Otherwise (the choice is not kept, the load
     * is a reload, or the browser cannot say) a visitor who cannot be shown the page and cannot have the site started sees a blank page,
     * which does less harm than a reload that never ends. A page that waits for the grant releases nothing: before it the site's code throws.
     */
    const release = () => {
      if (!held || released || waits) return
      released = true
      if (memory.write('continue') && reloaded() === false) window.location.reload()
    }

    /**
     * Whether what the gate drew is shown: a style of the visitor's own or of the site's can hide the host, whatever the host says of itself.
     * The browser is asked with the option names of both generations, since one reads only the names it knows (the older `checkOpacity` and
     * `checkVisibilityCSS` in Chromium 105 to 120 and Firefox 106 to 124, the standard `opacityProperty` and `visibilityProperty` after them).
     */
    const visible = (box) => {
      if (!box.isConnected) return false
      if (typeof box.checkVisibility === 'function') return box.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true })
      return box.getClientRects().length > 0
    }

    /** The page, once drawn, is looked at when it is placed and whenever the browser says what it shows changed: a page nobody can see starts the site. */
    function watchPage () {
      const look = quiet(() => { if (!visible(ui.box)) release() })
      look()
      if (typeof IntersectionObserver === 'function') new IntersectionObserver(look).observe(ui.box)
    }

    /** The card goes into the document once it has been read, after <body>, where a page that renders the whole document no longer counts it. */
    function keepCard () {
      let restores = 0
      document.documentElement.append(host)
      if (typeof MutationObserver !== 'function') return
      const watching = new MutationObserver(quiet(() => {
        if (host.isConnected || closed || restores >= RESTORES) return
        restores += 1
        document.documentElement.append(host)
        watching.observe(document.documentElement, { childList: true })
      }))
      watching.observe(document, { childList: true })
      watching.observe(document.documentElement, { childList: true })
    }

    try {
      // Only a held page asks: the card stands over the running site, and a lock there would turn the visitor's dark mode off for all of it.
      if (held) quiet(fitScreen)()
      let placed = false
      let waiting
      const show = quiet(() => {
        if (placed) return
        placed = true
        clearTimeout(waiting)
        try {
          root.append(ui.box)
          if (ui.focus !== undefined) ui.focus.focus({ preventScroll: true })
          if (held) watchPage()
        } catch (error) { release() }
      })
      sheet.addEventListener('load', show, { once: true })
      if (isPage) {
        sheet.addEventListener('error', show, { once: true })
        waiting = setTimeout(show, SHEET_WAIT_MS)
      }
      root.append(sheet)
      window.addEventListener('blur', quiet(() => { machine.send('blurred') }))
      window.addEventListener('pagehide', quiet(() => { machine.send('hidden') }))
      document.addEventListener('visibilitychange', quiet(() => { if (document.visibilityState === 'hidden') machine.send('hidden') }))
      if (held) document.documentElement.append(host)
      else afterParse(keepCard)
    } catch (error) { release() }
  }

  const tag = document.currentScript
  if (tag !== null && tag !== undefined && quiet(repeated)(tag) !== true) quiet(start)(tag)
})()
