// Node's globals, for a page that has none: the shim's modules read `process` as they load. A file of its own that every
// file of the display's library imports first (build/bundle.js).

import { installGlobals, NODE_IDENTITY, VIRTUAL_ROOT, VIRTUAL_TMPDIR, type GlobalsTarget } from '../host/globals.js'

installGlobals({ root: VIRTUAL_ROOT, tmpdir: VIRTUAL_TMPDIR, node: NODE_IDENTITY }, globalThis as unknown as GlobalsTarget)
