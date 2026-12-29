// served.mjs <program.wasm> <gtk data folder> <out folder> [fonts folder]: what a site serves a GTK program, laid out for
// open.mjs and first.mjs: files/ (the program's folder), env.txt (one K=V a line) and app.wasm as a page is given it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { APP, CACHE_DIR, FONT_DIR, fonts } from '../../serve/files.js'
import { gtkData } from '../../serve/gtk.js'
import { strip } from '../../serve/small.js'

const [program, data, out, place] = process.argv.slice(2)
if (program === undefined || data === undefined || out === undefined) throw new Error('served.mjs <program.wasm> <gtk data> <out> [fonts]')
const put = (/** @type {string} */ path, /** @type {Uint8Array} */ content) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, content) }
const gtk = gtkData(undefined, data)
const set = fonts(place === undefined ? undefined : [place])
if (gtk === undefined || set === undefined) throw new Error('no GTK data or no fonts')
for (const [name, content] of gtk.files) put(join(out, 'files/gtk', name), content)
for (const [name, content] of set) {
  const at = name === 'fonts.conf' ? `fonts/${name}` : name.startsWith('cache/') ? `${CACHE_DIR.slice(1)}/${name.slice(6)}` : `${FONT_DIR.slice(1)}/${name}`
  put(join(out, 'files', at), content)
}
const env = { ...gtk.env, FONTCONFIG_FILE: `${APP}/fonts/fonts.conf`, HOME: '/tmp', LANG: 'C.UTF-8' }
put(join(out, 'env.txt'), Buffer.from(Object.entries(env).map(([key, value]) => `${key}=${value}`).join('\n') + '\n'))
put(join(out, 'app.wasm'), strip(readFileSync(program)))
