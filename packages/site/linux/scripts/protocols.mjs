#!/usr/bin/env node
// Writes src/display/wire/gen/*.ts from the protocol XML. The XML comes from the release archives of
// wayland and wayland-protocols (MIT), pinned by SHA-256, and from protocols/ here.
// PROTOCOLS_CACHE names where the archives are kept (default build/protocols).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const cache = resolve(process.env.PROTOCOLS_CACHE ?? join(root, 'build/protocols'))
const pool = 'http://archive.ubuntu.com/ubuntu/pool/main/w'
const archives = [
  { dir: 'wayland-1.24.0', file: 'wayland_1.24.0.orig.tar.gz', url: `${pool}/wayland/wayland_1.24.0.orig.tar.gz`, sha256: 'c6d416e207d4d80d2577c316ce1554062b37f6e8776f81f25fb4f5a3515590f7' },
  { dir: 'wayland-protocols-1.45', file: 'wayland-protocols_1.45.orig.tar.xz', url: `${pool}/wayland-protocols/wayland-protocols_1.45.orig.tar.xz`, sha256: '4d2b2a9e3e099d017dc8107bf1c334d27bb87d9e4aff19a0c8d856d17cd41ef0' },
]
const wp = 'wayland-protocols-1.45'
const groups = {
  core: ['wayland-1.24.0/protocol/wayland.xml'],
  shell: [`${wp}/stable/xdg-shell/xdg-shell.xml`, `${wp}/unstable/xdg-decoration/xdg-decoration-unstable-v1.xml`, `${wp}/unstable/xdg-output/xdg-output-unstable-v1.xml`,
    `${wp}/unstable/xdg-foreign/xdg-foreign-unstable-v2.xml`, `${wp}/staging/xdg-activation/xdg-activation-v1.xml`, `${wp}/staging/xwayland-shell/xwayland-shell-v1.xml`, 'protocols/kde-server-decoration.xml'],
  surface: [`${wp}/stable/viewporter/viewporter.xml`, `${wp}/stable/presentation-time/presentation-time.xml`, `${wp}/staging/fractional-scale/fractional-scale-v1.xml`,
    `${wp}/staging/single-pixel-buffer/single-pixel-buffer-v1.xml`, `${wp}/unstable/idle-inhibit/idle-inhibit-unstable-v1.xml`, 'protocols/orivon-frames-v1.xml'],
  input: [`${wp}/stable/tablet/tablet-v2.xml`, `${wp}/staging/cursor-shape/cursor-shape-v1.xml`, `${wp}/unstable/primary-selection/primary-selection-unstable-v1.xml`,
    `${wp}/unstable/text-input/text-input-unstable-v3.xml`, `${wp}/unstable/pointer-constraints/pointer-constraints-unstable-v1.xml`,
    `${wp}/unstable/relative-pointer/relative-pointer-unstable-v1.xml`, `${wp}/unstable/pointer-gestures/pointer-gestures-unstable-v1.xml`],
}

function fetchArchives () {
  mkdirSync(cache, { recursive: true })
  for (const a of archives) {
    const file = join(cache, a.file)
    if (!existsSync(file)) execFileSync('curl', ['-sfL', '-o', file, a.url], { timeout: 120000 })
    const sum = createHash('sha256').update(readFileSync(file)).digest('hex')
    if (sum !== a.sha256) throw new Error(`${a.file}: SHA-256 is ${sum}`)
    if (!existsSync(join(cache, a.dir))) execFileSync('tar', ['-xf', file, '-C', cache])
  }
}

const attributes = text => Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]))

/** What stands outside the comments; XML has none inside another. */
const uncommented = xml => xml.split('<!--').map((part, i) => i === 0 ? part : part.slice(part.indexOf('-->') + 3)).join('')

function parse (xml) {
  const interfaces = []
  let current, message, en
  for (const m of uncommented(xml).replace(/<(description|copyright)[^>]*?(\/>|>[\s\S]*?<\/\1>)/g, '').matchAll(/<(\/?)(interface|request|event|arg|enum|entry)\b([^>]*?)(\/?)>/g)) {
    const [, closing, tag, text] = m
    if (closing) continue
    const a = attributes(text)
    if (tag === 'interface') interfaces.push(current = { name: a.name, version: Number(a.version), requests: [], events: [], enums: [] })
    else if (tag === 'request' || tag === 'event') current[tag + 's'].push(message = { name: a.name, since: Number(a.since ?? 1), destructor: a.type === 'destructor', args: [] })
    else if (tag === 'arg') message.args.push(a)
    else if (tag === 'enum') current.enums.push(en = { name: a.name, entries: [] })
    else en.entries.push(a)
  }
  return interfaces
}

const camel = s => s.replace(/_(\w)/g, (_, c) => c.toUpperCase())
const pascal = s => { const c = camel(s); return c[0].toUpperCase() + c.slice(1) }
const letters = { int: 'i', uint: 'u', fixed: 'f', string: 's', object: 'o', new_id: 'n', array: 'a', fd: 'h' }
const tsType = { i: 'number', u: 'number', f: 'number', s: 'string', o: 'Resource', n: 'Resource', a: 'Uint8Array', h: 'PassedFile' }
const reserved = new Set(['class', 'interface', 'default', 'delete', 'new', 'this', 'version', 'function'])
const argName = n => reserved.has(camel(n)) ? camel(n) + '_' : camel(n)

// An untyped new_id (wl_registry.bind) travels as interface name, version and id.
const wire = args => args.flatMap(a => a.type === 'new_id' && !a.interface
  ? [{ name: a.name + '_interface', type: 'string' }, { name: a.name + '_version', type: 'uint' }, { name: a.name, type: 'uint' }]
  : [a])
const signature = args => args.map(a => (a['allow-null'] === 'true' ? '?' : '') + letters[a.type]).join('')
const parameter = (a, event) => `${argName(a.name)}: ${event && a.type === 'fd' ? 'SentFile' : tsType[letters[a.type]]}${a['allow-null'] === 'true' ? ' | null' : ''}`
const table = list => list.map(m => {
  const args = wire(m.args)
  const types = args.filter(a => a.type === 'new_id' || a.type === 'object').map(a => a.interface ?? '')
  return `    ['${m.name}', '${signature(args)}', [${types.map(t => `'${t}'`).join(', ')}], ${m.since}, ${m.destructor}]`
}).join(',\n')

function emit (interfaces) {
  let out = ''
  for (const i of interfaces) {
    const name = camel(i.name), type = pascal(i.name)
    out += `\nexport const ${name}: Interface = {\n  name: '${i.name}', version: ${i.version},\n  requests: [\n${table(i.requests)}\n  ],\n  events: [\n${table(i.events)}\n  ],\n}\n`
    out += `export interface ${type}Requests {\n${i.requests.map(m => `  ${camel(m.name)}: (${wire(m.args).map(a => parameter(a)).join(', ')}) => void\n`).join('')}}\n`
    if (i.events.length) {
      out += `export const ${name}Send = {\n${i.events.map((m, n) => {
        const params = m.args.map(a => parameter(a, true))
        return `  ${camel(m.name)}: (${['to: Resource', ...params].join(', ')}): void => { to.send(${[n, ...m.args.map(a => argName(a.name))].join(', ')}) },\n`
      }).join('')}}\n`
    }
    for (const e of i.enums) {
      out += `export const ${name}${pascal(e.name)} = { ${e.entries.map(x => `${/^\d/.test(x.name) ? `'${x.name}'` : camel(x.name)}: ${x.value}`).join(', ')} } as const\n`
    }
  }
  return out
}

fetchArchives()
const out = join(root, 'src/display/wire/gen')
mkdirSync(out, { recursive: true })
for (const [group, files] of Object.entries(groups)) {
  const interfaces = files.flatMap(f => parse(readFileSync(f.startsWith('protocols/') ? join(root, f) : join(cache, f), 'utf8')))
  const body = emit(interfaces)
  const imports = ['Interface', ...(body.includes('Resource') ? ['Resource'] : [])]
  const taken = ['PassedFile', 'SentFile'].filter(t => body.includes(t))
  const passed = taken.length ? `import type { ${taken.join(', ')} } from '../../../seams.js'\n` : ''
  writeFileSync(join(out, `${group}.ts`), `// Written by scripts/protocols.mjs from the protocol XML of wayland and wayland-protocols (MIT). Do not edit.\nimport type { ${imports.join(', ')} } from '../object.js'\n${passed}${body}`)
  console.log(`${group}: ${interfaces.length} interfaces`)
}
