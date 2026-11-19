import { defineIntegration, refuse, progress } from './vendor/orivon-integration.js'
import { PAGES, SCHEME } from './pages.js'

const NAME = /^[a-z0-9](?:[a-z0-9.-]{0,61}[a-z0-9])?$/
const encoder = new TextEncoder()

/** A scheme this protocol does not serve is a fault of the caller, never an answer. */
function served (scheme) {
  if (scheme !== SCHEME) throw refuse('invalid', `not a scheme of this protocol: ${scheme}`)
}

// The mount id is the name: this table never changes between a mount and its reads. A protocol whose mount fixes something (a block,
// a version) keeps it in a Map keyed by the id it makes up, one for each mount.
defineIntegration({
  PROTOCOL_0_1: {
    async canonical (_context, scheme, name) {
      served(scheme)
      const lower = name.toLowerCase()
      if (!NAME.test(lower)) return { name: null, refusal: `A name of ${SCHEME}:// holds lower-case letters, digits, dots and hyphens.` }
      return { name: lower, refusal: null }
    },

    async mount (context, scheme, name) {
      served(scheme)
      progress(context, `Looking for ${name}`)
      if (!Object.hasOwn(PAGES, name)) return { mountId: null, identity: null, problem: 'not-found', detail: `There is no ${name} in ${SCHEME}://.` }
      return { mountId: name, identity: `${SCHEME}:${name}`, problem: null, detail: null }
    },

    async read (_context, mountId, path, _query, offset, length) {
      if (!Object.hasOwn(PAGES, mountId)) throw refuse('invalid', 'not a mount of this protocol')
      const page = Object.hasOwn(PAGES[mountId], path) ? PAGES[mountId][path] : undefined
      if (page === undefined) return { status: 404, headers: [{ name: 'content-type', value: 'text/plain; charset=utf-8' }], size: 0, bytes: new Uint8Array(0), end: true }
      const all = encoder.encode(page.body)
      const bytes = all.slice(offset, offset + length)
      return { status: 200, headers: [{ name: 'content-type', value: page.type }], size: all.length, bytes, end: offset + bytes.length >= all.length }
    }
  }
}, { id: 'pages' })
