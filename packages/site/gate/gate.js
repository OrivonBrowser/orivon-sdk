// The Orivon gate, second of its two scripts: the page a visitor outside Orivon sees. core.js decides everything (what shows, the
// link, the download address, the states, the words, what a tab remembers); this file reads the page, builds what core.js says and
// wires it to the browser. Loaded by a synchronous <script src> tag after core.js and before any script of the site.
//
// Outside Orivon, in the top frame, with no remembered Continue, it keeps the site from starting and draws the page; after Continue
// the site starts as it would have and a card in a corner offers Orivon. The site is never harmed by the gate: everything that is
// built is built before anything is held or inserted, and a throw anywhere leaves the site loading as if the gate were absent.
//
// A site that carries the gate is never rebuilt, so this is a classic script: no import, no inline code or style, no markup written
// as text, nothing left on the window, no request to any host. The two addresses it can reach are core.js's.
(function () {
  'use strict'

  const TAKE = 'orivon-gate:core'
  const MARK = 'orivon-mark.png'
  const SHEET = 'gate.css'
  const PLAINTEXT = '<plaintext>'
  /** The name of the Trusted Types policy that hands the parser that one constant. */
  const POLICY = 'orivon-gate'
  /** How long a held page waits for its stylesheet before it shows unstyled; a card waits for ever, since the site is running meanwhile. */
  const SHEET_WAIT_MS = 3000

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

  /** The one thing the gate asks the browser about itself: a phone cannot run Orivon, so it is sent to the download page. */
  function isPhone () {
    const data = navigator.userAgentData
    return (typeof data === 'object' && data !== null && data.mobile === true) || /Mobi/.test(String(navigator.userAgent))
  }

  /** A link. The download one leaves without telling its host which site sent the visitor. */
  function anchorTo (href, download) {
    const node = el('a')
    node.setAttribute('href', href)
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
    } catch (error) {
      return PLAINTEXT
    }
  }

  /**
   * Keeps the site from starting, and says whether it did. A `<plaintext>` start tag makes the parser read the rest of the document
   * as one run of text, so no script after this one is reached, whether inline, external, deferred, async or a module, and the
   * document still ends and fires its load events; the text is removed at DOMContentLoaded. Where the page refuses the write the
   * site is left to start: `window.stop()` would keep it away in Firefox and WebKit, but Chromium draws nothing in a document that
   * was stopped inside a script of its head. Only a parser still reading may be written to: later, a write would replace the whole
   * document, so a gate loaded late holds nothing.
   */
  function hold () {
    if (document.readyState !== 'loading') return false
    try {
      document.write(markup())
    } catch (error) {
      return false
    }
    quiet(() => document.addEventListener('DOMContentLoaded', quiet(() => { document.querySelector('plaintext')?.remove() }), { once: true }))()
    return true
  }

  /** A held page needs a viewport to be laid out at the width of the screen; a site that has one keeps it. */
  function fitScreen () {
    if (document.querySelector('meta[name="viewport"]') !== null) return
    const meta = el('meta')
    meta.setAttribute('name', 'viewport')
    meta.setAttribute('content', 'width=device-width, initial-scale=1')
    ;(document.head ?? document.documentElement).append(meta)
  }

  function start (tag) {
    const detail = {}
    document.dispatchEvent(new CustomEvent(TAKE, { detail }))
    const core = detail.core
    if (core === undefined) return
    const { WORDS } = core
    const config = core.configOf(tag.dataset)
    const memory = core.createMemory({ storage: () => window.sessionStorage, history: window.history, mount: core.mountOf(window.location, config) })
    const mode = core.decide({ framed: core.isFramed(window), inOrivon: core.inOrivon(window), mode: config.mode, state: memory.read() })
    if (mode === 'none') return

    const target = core.targetOf(window.location, config)
    const link = target === undefined ? undefined : core.linkFor(target)
    const facts = { link, name: core.nameOf(target), phone: isPhone(), copied: false }
    const asset = (file) => new URL(file, String(tag.src)).href
    const isPage = mode === 'page'
    /** Whether the card can be closed for the tab's session; a card after Continue stays. */
    const closable = config.mode === 'card'
    let note = ''
    let queued = false
    let held = false

    const host = el('orivon-gate')
    host.setAttribute('data-mode', mode)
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

    // ---- What the visitor does ----

    /** Leaves for the download address through a link the gate makes, which a navigation of its own could not do without a referrer. */
    function leave (href) {
      const node = anchorTo(href, true)
      root.append(node)
      try { node.click() } finally { node.remove() }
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
        if (effect === 'download') leave(core.downloadFor(link))
        else if (effect === 'continue') goOn()
      }
    })

    function press (id, node, event) {
      if (node.getAttribute('aria-disabled') === 'true') event.preventDefault()
      else if (id === 'open') machine.send('pressed')
      else if (id === 'again') machine.send('again')
      else if (id === 'continue') machine.send('continue')
      else if (id === 'copy') copy()
    }

    // ---- What shows ----

    /** One control of the view: Open and Try again are real links to the orivon: address, Download Orivon a link to the download. */
    function control (action, index) {
      const { id } = action
      let node
      if (id === 'download') node = anchorTo(core.downloadFor(link), true)
      else if (id === 'open' || id === 'again') node = anchorTo(link, false)
      else {
        node = el('button')
        node.setAttribute('type', 'button')
      }
      node.setAttribute('class', index === 0 ? 'primary' : id === 'continue' ? 'text' : 'secondary')
      node.setAttribute('data-id', id)
      node.textContent = action.label
      if (action.disabled) node.setAttribute('aria-disabled', 'true')
      node.addEventListener('click', quiet((event) => { press(id, node, event) }))
      return node
    }

    function render () {
      const view = core.viewOf(machine.state, facts)
      ui.box.setAttribute('data-state', machine.state)
      line.textContent = !isPage && machine.state === 'idle' ? WORDS.card : view.line
      hint.textContent = note !== '' ? note : view.hint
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

    function buildPage () {
      const box = el('main', 'page')
      box.setAttribute('aria-labelledby', 'title')
      const brand = el('div', 'brand')
      brand.append(mark(36), el('span', 'word', 'Orivon'))
      const heading = el('h1', 'title', WORDS.title)
      heading.setAttribute('id', 'title')
      heading.setAttribute('tabindex', '-1')
      const stack = el('div', 'stack')
      stack.append(brand, heading, status, list, slot)
      box.append(stack)
      return { box, focus: heading }
    }

    /** The card: a line, the controls, a fold to a round chip that never goes away, and a close only where the site asked for one. */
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
      if (closable) tools.append(tool('close', WORDS.close, () => { memory.write('closed'); host.remove() }))
      const top = el('div', 'top')
      top.append(mark(28), el('span', 'word', 'Orivon'), tools)
      panel.append(top, status, list, slot)
      chip.setAttribute('hidden', '')
      fold.setAttribute('aria-expanded', 'true')
      chip.setAttribute('aria-expanded', 'true')
      box.setAttribute('data-fold', 'open')
      box.append(chip, panel)
      return { box, focus: undefined }
    }

    const ui = isPage ? buildPage() : buildCard()
    render()

    // ---- Nothing above touched the document or the window. From here the site is held, and every step must end in the site starting. ----

    held = isPage
    if (held && !hold()) return
    /** Where the page cannot be shown, the site starts: Continue's choice is recorded and the document is loaded again. */
    const release = () => { if (held && memory.write('continue')) window.location.reload() }
    try {
      if (held) quiet(fitScreen)()
      let placed = false
      let waiting
      const show = quiet(() => {
        if (placed) return
        placed = true
        clearTimeout(waiting)
        try {
          root.append(ui.box)
          if (ui.focus !== undefined) ui.focus.focus()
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
      document.documentElement.append(host)
    } catch (error) { release() }
  }

  const tag = document.currentScript
  if (tag !== null && tag !== undefined) quiet(start)(tag)
})()
