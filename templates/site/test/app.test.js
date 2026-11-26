import { afterEach, describe, expect, it } from 'vitest'
import { createFakeOrivon } from '@orivon/site/testing'
import { start } from '../site/app.js'
import { explain, grants } from '../site/vendor/orivon-site.js'

const IDS = ['status', 'notes', 'held', 'note', 'save', 'result']

/** The few things of a page that `start` touches, as plain objects. */
function fakeDocument () {
  const elements = Object.fromEntries(IDS.map((id) => [id, {
    textContent: '',
    hidden: id === 'notes',
    disabled: false,
    value: '',
    handlers: {},
    addEventListener (type, handler) { this.handlers[type] = handler },
    removeEventListener (type) { delete this.handlers[type] },
    click () { return this.handlers.click?.() }
  }]))
  return { elements, getElementById: (id) => elements[id] }
}

/** The files of the site's private storage, kept in memory: the fake `window.orivon` does not model `orivon.fs`. */
function memoryFs (files = new Map(), writeFails = undefined) {
  return {
    files,
    async readFile (path) {
      if (!files.has(path)) throw Object.assign(new Error('no such file'), { code: 'notFound' })
      return files.get(path)
    },
    async writeFile (path, data) {
      if (writeFails !== undefined) throw writeFails
      files.set(path, data)
    }
  }
}

const restores = []
const stops = []

/** The page started against a fake Orivon in `state`, with its storage and the grants it holds. */
async function opened (options = {}, storage = memoryFs()) {
  const fake = createFakeOrivon(options)
  restores.push(fake.install())
  if (fake.orivon !== undefined) Object.assign(fake.orivon, { fs: storage })
  const page = fakeDocument()
  stops.push(await start(page))
  return { fake, page: page.elements, storage }
}

afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  for (const restore of restores.splice(0).reverse()) restore()
})

describe('the page', () => {
  it('says to open the site in Orivon when there is no Orivon, and shows nothing else', async () => {
    const { page } = await opened({ state: 'absent' })
    expect(page.status.textContent).toBe('This is a Web3site: open it in Orivon to use it.')
    expect(page.notes.hidden).toBe(true)
  })

  it('says Orivon does not know the page when Orivon has no manifest for it, and asks for nothing', async () => {
    const { fake, page } = await opened({ state: 'unregistered' })
    expect(page.status.textContent).toBe('Orivon is open, but it does not know this page as a site, so the page holds no permission.')
    expect(page.notes.hidden).toBe(true)
    expect(fake.appCalls).not.toContain('app.requestGrant')
  })

  it('says Orivon will not speak for the page when it refuses', async () => {
    const { page } = await opened({ state: 'refused' })
    expect(page.status.textContent).toBe('Orivon will not speak for this page.')
    expect(page.notes.hidden).toBe(true)
  })

  it('shows the note and that no permission is held yet, for a site Orivon knows that holds no grant', async () => {
    const { page } = await opened()
    expect(page.status.textContent).toBe('Orivon knows this site.')
    expect(page.notes.hidden).toBe(false)
    expect(page.held.textContent).toBe('This site holds no permission yet.')
    expect(page.note.value).toBe('')
  })

  it('asks for private storage when the button is pressed, saves the note once it is granted, and finds it again after a reload', async () => {
    const storage = memoryFs()
    const { fake, page } = await opened({}, storage)
    page.note.value = 'remember the milk'
    await page.save.click()
    expect(fake.appCalls.filter((call) => call === 'app.requestGrant')).toHaveLength(1)
    expect(fake.grants.map((grant) => grant.capability)).toEqual(['fs'])
    expect(new TextDecoder().decode(storage.files.get('note.txt'))).toBe('remember the milk')
    expect(page.result.textContent).toBe('Saved. Reload the page and the note is still here.')
    expect(page.held.textContent).toBe('This site may use: private storage.')
    expect(page.save.disabled).toBe(false)
    stops.pop()()
    const reloaded = await opened({ grants: [{ capability: 'fs' }] }, storage)
    expect(reloaded.page.note.value).toBe('remember the milk')
  })

  it('saves without asking when the site already holds private storage', async () => {
    const { fake, page, storage } = await opened({ grants: [{ capability: 'fs' }] })
    page.note.value = 'again'
    await page.save.click()
    expect(fake.appCalls).not.toContain('app.requestGrant')
    expect(new TextDecoder().decode(storage.files.get('note.txt'))).toBe('again')
  })

  it('says the note was not saved when the person refuses private storage', async () => {
    const { page, storage } = await opened({ answerRequests: 'decline' })
    page.note.value = 'secret'
    await page.save.click()
    expect(page.result.textContent).toBe('Private storage was not allowed, so the note was not saved.')
    expect(storage.files.size).toBe(0)
    expect(page.held.textContent).toBe('This site holds no permission yet.')
  })

  it('shows a failure in the words of explain, a limit as one that says to try in a moment', async () => {
    const limit = Object.assign(new Error('too fast'), { code: 'limit' })
    const { page } = await opened({ grants: [{ capability: 'fs' }] }, memoryFs(new Map(), limit))
    await page.save.click()
    expect(page.result.textContent).toBe(explain(limit).words)
    expect(page.result.textContent).toContain('try again in a moment')
    expect(page.save.disabled).toBe(false)
  })

  it('keeps what the site may use current when a grant changes in Settings', async () => {
    const { fake, page } = await opened({ grants: [{ capability: 'fs' }] })
    expect(page.held.textContent).toBe('This site may use: private storage.')
    fake.setGrants([])
    await grants.refresh()
    expect(page.held.textContent).toBe('This site holds no permission yet.')
  })
})
