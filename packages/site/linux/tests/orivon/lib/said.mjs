// What a run's tab and its Workers say: the program's output is said on the console, and so is its end.
// Said by every new document of a tab before anything else it says.
const DOCUMENT = '__orivon_document'

/** Called once for a browser. */
export const markDocuments = (context) => context.addInitScript((mark) => { if (window === window.top) console.debug(mark) }, DOCUMENT)

const ENDED = / ended with exit code (\d+|unknown)$| was ended by (\w+)$/m

export function listen (on, origin, result, counts) {
  const said = {
    output: '',
    exit: null,
    error: null,
    clear () { this.output = ''; this.exit = null; this.error = null }
  }
  const mine = (page) => page === null || page === undefined || page.url().startsWith(origin)
  const console_ = (message) => {
    if (!mine(message.page())) return
    const text = message.text()
    if (counts.take(text)) return
    // A tab loaded again, as after a grant, starts the program again: only the last document's words count.
    if (text === DOCUMENT) {
      result.documents++
      said.clear()
      result.errors.length = 0
      if (result.console.length > 0) result.console.push('debug: the tab was loaded again')
      return
    }
    // The browser's own words about a page served from this computer, which no program said.
    if (text.includes('Electron Security Warning')) return
    if (result.console.length < 60000) result.console.push(`${message.type()}: ${text}`.slice(0, 2000))
    if (message.type() === 'error') result.errors.push(text.slice(0, 2000))
    if (!['log', 'warning'].includes(message.type())) return
    said.output += `${text}\n`
    const ended = ENDED.exec(text)
    if (ended !== null && said.exit === null) said.exit = { code: ended[1] === undefined || ended[1] === 'unknown' ? null : Number(ended[1]), signal: ended[2] ?? null }
    if (/ could not start: /.test(text)) said.error = text
  }
  const thrown = (error) => {
    if (!mine(error.page())) return
    const line = `pageerror: ${String(error.error().stack ?? error.error().message).split('\n').slice(0, 4).join(' | ')}`
    result.console.push(line)
    result.errors.push(line)
  }
  const context = on.app.context()
  context.on('console', console_)
  context.on('weberror', thrown)
  said.stop = () => { context.off('console', console_); context.off('weberror', thrown) }
  return said
}
