// Node's globals for the page, as a site built with the shim is given them by its boot: the display's code asks
// child_process, which reads `process` as it loads.
import { installGlobals, NODE_IDENTITY, VIRTUAL_ROOT, VIRTUAL_TMPDIR, type GlobalsTarget } from '#shim-globals'

installGlobals({ root: VIRTUAL_ROOT, tmpdir: VIRTUAL_TMPDIR, node: NODE_IDENTITY }, globalThis as unknown as GlobalsTarget)
