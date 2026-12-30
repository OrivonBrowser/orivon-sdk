#!/usr/bin/env node
// runtime-licences.mjs <tree of runtime.sh> <folder of downloads>: the licence texts of what the runtime archive holds,
// into <tree>/licenses/, with COMPONENTS.md saying what came from where.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { licenceTexts } from './licences.mjs'
import { SETS } from '../../tool/sets.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const [tree, downloads] = process.argv.slice(2)
const to = join(tree, 'licenses')
const rows = ['| Part | From | Licence |', '|---|---|---|']
const row = (part, from, licence) => rows.push(`| ${part} | ${from} | ${licence} |`)
const system = (name, folder) => {
  mkdirSync(join(to, folder), { recursive: true })
  cpSync(`/usr/share/doc/${name}/copyright`, join(to, folder, `${name}.copyright`), { dereference: true })
}
const bySet = (name, recipes) => recipes.map((recipe) => SETS[name].components.find((one) => one.recipe === recipe))

system('fonts-dejavu-core', 'fonts')
cpSync(join(tree, 'fonts/LICENSE.dejavu.txt'), join(to, 'fonts/LICENSE.dejavu.txt'))
row('fonts/', 'the DejaVu fonts, from the fonts-dejavu packages of Ubuntu', 'Bitstream Vera and DejaVu')
system('xkb-data', 'xkb')
row('xkb/', 'xkeyboard-config, from the xkb-data package of Ubuntu', 'MIT and X11')
system('libx11-data', 'locale')
row('locale/', 'the Compose tables of libX11, from the libx11-data package of Ubuntu', 'MIT and X11')

// The GTK data: what gtk-data.sh took from the built libraries, and the settings schemas of GTK itself.
const gtk = [...bySet('base', ['adwaita-icon-theme', 'hicolor-icon-theme', 'gsettings-desktop-schemas', 'shared-mime-info']), ...SETS.gtk3.components, ...SETS.gtk4.components].filter((one) => one.recipe !== 'librsvg')
await licenceTexts(gtk, join(root, 'libs'), downloads, join(to, 'gtk'))
for (const one of gtk) row('gtk/', `${one.recipe} (the pinned source of libs/${one.recipe}.sh)`, one.licence)

// Motif is only a library for developers: no part of the server or what starts it.
const server = SETS.x11.components.filter((one) => one.recipe !== 'motif')
await licenceTexts(server, join(root, 'libs'), downloads, join(to, 'x11'))
for (const one of server) row('x11/', `${one.recipe} (libs/${one.recipe}.sh)`, one.licence)

// The server's core fonts, with the notices xfonts.sh put beside them.
cpSync(join(tree, 'x11/share/fonts/X11/licenses'), join(to, 'x11/fonts'), { recursive: true })
row('x11/share/fonts/', 'the core fonts of xfonts-base and xfonts-75dpi (libs/xfonts.sh)', 'the notices in licenses/x11/fonts/')

// The crates compiled into naga.wasm.
const meta = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--filter-platform', 'wasm32-unknown-unknown', '--manifest-path', join(root, 'gpu/vk/naga/Cargo.toml')], { maxBuffer: 1 << 28 }).toString())
const used = new Set(meta.resolve.nodes.map((node) => node.id))
for (const crate of meta.packages.filter((each) => used.has(each.id) && each.source !== null).sort((a, b) => a.name.localeCompare(b.name))) {
  const folder = dirname(crate.manifest_path)
  const texts = readdirSync(folder).filter((name) => /^(licen[cs]e|copying|notice|unlicense)/i.test(name))
  const dest = join(to, 'naga', `${crate.name}-${crate.version}`)
  mkdirSync(dest, { recursive: true })
  for (const name of texts) cpSync(join(folder, name), join(dest, name), { recursive: true, dereference: true })
  if (texts.length === 0) writeFileSync(join(dest, 'LICENSE'), `${crate.license}\nThe crate holds no licence text; the licence is as its manifest says. ${crate.repository ?? ''}\n`)
  row('naga.wasm', `${crate.name} ${crate.version}, crates.io`, crate.license ?? 'see its folder')
}
if (!existsSync(join(to, 'naga'))) throw new Error('no crate was found for naga.wasm')
writeFileSync(join(to, 'COMPONENTS.md'), `${rows.join('\n')}\n`)
