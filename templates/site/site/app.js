// What the page does. `start` takes the document, so a test can run it with no browser; the last line starts it in one.
import { explain, getOrivon, grants, siteState } from './vendor/orivon-site.js'

const NOTE_FILE = 'note.txt'
const NAMES = { fs: 'private storage' }
const SAYS = {
  absent: 'This is a Web3site: open it in Orivon to use it.',
  unregistered: 'Orivon is open, but it does not know this page as a site, so the page holds no permission.',
  refused: 'Orivon will not speak for this page.'
}

const holdsStorage = () => grants.get().grants.some((grant) => grant.capability === 'fs')

/** Shows what the page is to Orivon and, for a site Orivon knows, the note; resolves with the function that stops it. */
export async function start (doc) {
  const [status, notes, held, note, save, result] = ['status', 'notes', 'held', 'note', 'save', 'result'].map((id) => doc.getElementById(id))
  const nothing = () => {}
  let state
  try {
    state = await siteState()
  } catch (error) {
    status.textContent = explain(error).words
    return nothing
  }
  if (state !== 'registered') {
    status.textContent = SAYS[state]
    return nothing
  }
  status.textContent = 'Orivon knows this site.'
  notes.hidden = false

  const showGrants = () => {
    const names = grants.get().grants.map((grant) => NAMES[grant.capability] ?? grant.capability)
    held.textContent = names.length === 0 ? 'This site holds no permission yet.' : `This site may use: ${names.join(', ')}.`
  }
  const stopFollowing = grants.subscribe(showGrants)
  await grants.refresh().catch(() => undefined)
  showGrants()

  // The one button: ask for private storage when the site does not hold it, then write the note into it.
  const onSave = async () => {
    save.disabled = true
    try {
      if (!holdsStorage() && !(await grants.request({ capability: 'fs' }))) {
        result.textContent = 'Private storage was not allowed, so the note was not saved.'
        return
      }
      await getOrivon().fs.writeFile(NOTE_FILE, new TextEncoder().encode(note.value))
      result.textContent = 'Saved. Reload the page and the note is still here.'
    } catch (error) {
      result.textContent = explain(error).words
    } finally {
      save.disabled = false
    }
  }
  save.addEventListener('click', onSave)

  if (holdsStorage()) {
    try {
      note.value = new TextDecoder().decode(await getOrivon().fs.readFile(NOTE_FILE))
    } catch (error) {
      const { code, words } = explain(error)
      if (code !== 'notFound') result.textContent = words
    }
  }
  return () => {
    stopFollowing()
    save.removeEventListener('click', onSave)
  }
}

if (typeof document !== 'undefined') start(document)
