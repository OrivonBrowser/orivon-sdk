// Writes the parts of the OpenGL seam that follow from Khronos's gl.xml: the opcode numbers of both sides, the
// stubs of every call whose arguments are all plain numbers, their decoder, and the table eglGetProcAddress reads.
//   node gpu/gl/gen.mjs [folder that has gl.xml, fetched there if not]
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BY_HAND, DESKTOP_BY_HAND, EXTRA_OPS, TRACKED } from './gen-lists.mjs'

const COMMIT = '6af574a14089ccfee87efe230ebcdd8742859813'
const URL_XML = `https://raw.githubusercontent.com/KhronosGroup/OpenGL-Registry/${COMMIT}/xml/gl.xml`
const SHA256 = 'b9ca2cfa5c676e901c20d34af3407f1687cde0f1336a5ff7a8974d04c7494ad3'
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..')
const folder = process.argv[2] ?? join(root, 'build', 'registry')
if (!existsSync(join(folder, 'gl.xml'))) { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, 'gl.xml'), Buffer.from(await (await fetch(URL_XML)).arrayBuffer())) }
const xml = readFileSync(join(folder, 'gl.xml'), 'utf8')
const got = createHash('sha256').update(xml).digest('hex')
if (got !== SHA256) throw new Error(`gl.xml is not the pinned one: ${got}`)

const wanted = []
for (const [, number, body] of xml.matchAll(/<feature api="gles2" name="GL_ES_VERSION_\d_\d" number="(\d\.\d)"[^>]*>([\s\S]*?)<\/feature>/g))
  if (number === '2.0' || number === '3.0') wanted.push(...[...body.matchAll(/<command name="(\w+)"\/>/g)].map(m => m[1]))

const commands = new Map()
/** The words between the tags. */
const text = s => [...s.matchAll(/(?:^|>)([^<>]*)/g)].map(m => m[1]).join('').replace(/\s+/g, ' ').trim()
for (const [, body] of xml.slice(xml.indexOf('<commands')).matchAll(/<command>([\s\S]*?)<\/command>/g)) {
  const [, proto] = /<proto[^>]*>([\s\S]*?)<\/proto>/.exec(body)
  const name = /<name>(\w+)<\/name>/.exec(proto)[1]
  const params = [...body.matchAll(/<param([^>]*)>([\s\S]*?)<\/param>/g)].map(([, attributes, inner]) => {
    const pname = /<name>(\w+)<\/name>/.exec(inner)[1]
    return { name: pname, type: text(inner).slice(0, -pname.length).trim(), cls: /class="([^"]+)"/.exec(attributes)?.[1] }
  })
  commands.set(name, { name, ret: text(proto).slice(0, -name.length).trim(), params })
}

const scalar = new Set(['GLenum', 'GLint', 'GLuint', 'GLsizei', 'GLfloat', 'GLboolean', 'GLbitfield', 'GLintptr', 'GLsizeiptr', 'GLclampf'])
const all = wanted.map(n => commands.get(n))
const auto = all.filter(c => c.ret === 'void' && c.params.every(p => scalar.has(p.type)) && !BY_HAND.has(c.name))
const ops = [...all.map(c => c.name), ...EXTRA_OPS]
const op = name => `OP_${name}`

const banner = 'Written by gpu/gl/gen.mjs from gl.xml. Do not edit.'
writeFileSync(join(here, 'gen/ops.h'), `/* ${banner} */\nenum {\n${ops.map((n, i) => `  ${op(n)} = ${i + 1},`).join('\n')}\n};\n`)
writeFileSync(join(root, 'src/display/gl/gen/ops.ts'), `// ${banner}\nexport const OP = {\n${ops.map((n, i) => `  ${n}: ${i + 1},`).join('\n')}\n} as const\n`)

const cType = p => `${p.type} ${p.name}`
const word = (p, i) => p.type === 'GLfloat' || p.type === 'GLclampf' ? `memcpy (_w + ${i}, &${p.name}, 4);` : `_w[${i}] = (uint32_t) ${p.name};`
const stubs = auto.map(c => {
  const hook = TRACKED.has(c.name) ? `  orivon_gl_track_${c.name.slice(2)} (${c.params.map(p => p.name).join(', ')});\n` : ''
  return `GL_APICALL void GL_APIENTRY ${c.name} (${c.params.map(cType).join(', ') || 'void'}) {\n${hook}  uint32_t *_w = orivon_gl_record (${op(c.name)}, ${c.params.length * 4});\n  if (!_w) return;\n${c.params.map((p, i) => `  ${word(p, i)}\n`).join('')}  orivon_gl_end ();\n}`
})
writeFileSync(join(here, 'gen/calls.c'), `/* ${banner} */\n#include <string.h>\n#include "../internal.h"\n\n${stubs.join('\n')}\n`)

const CLASS = { buffer: 'buffer', texture: 'texture', framebuffer: 'framebuffer', renderbuffer: 'renderbuffer', shader: 'shader', program: 'program', sampler: 'sampler', query: 'query', 'vertex array': 'vertexArray', 'transform feedback': 'transformFeedback' }
const reader = (p, i, fn) => {
  if (fn === 'glUseProgram') return `c.programOrNull(a.u(${i}))`
  if (p.name === 'location' && fn.startsWith('glUniform')) return `c.location(a.i(${i}))`
  if (p.cls) { if (!CLASS[p.cls]) throw new Error(`no object for ${p.cls}`); return p.cls === 'sampler' || p.cls === 'query' ? `c.${CLASS[p.cls]}(a.u(${i})) as WebGL${p.cls === 'query' ? 'Query' : 'Sampler'}` : `c.${CLASS[p.cls]}(a.u(${i}))` }
  if (p.type === 'GLfloat' || p.type === 'GLclampf') return `a.f(${i})`
  if (p.type === 'GLboolean') return `a.u(${i}) !== 0`
  return p.type === 'GLint' || p.type === 'GLsizei' || p.type === 'GLintptr' || p.type === 'GLsizeiptr' ? `a.i(${i})` : `a.u(${i})`
}
const decode = auto.map(c => {
  if (c.name === 'glProgramParameteri') return `  t[OP.${c.name}] = { words: ${c.params.length}, run: () => {} } // a hint about binaries, which there are none of`
  const js = { glClearDepthf: 'clearDepth', glDepthRangef: 'depthRange' }[c.name] ?? c.name[2].toLowerCase() + c.name.slice(3)
  return `  t[OP.${c.name}] = { words: ${c.params.length}, run: (c, a) => c.gl.${js}(${c.params.map((p, i) => reader(p, i, c.name)).join(', ')}) }`
})
writeFileSync(join(root, 'src/display/gl/gen/calls.ts'), `// ${banner}\nimport type { Table } from '../wire.ts'\nimport { OP } from './ops.ts'\n\nexport function scalarCalls (t: Table): void {\n${decode.join('\n')}\n}\n`)

const procs = [...all.map(c => c.name), ...DESKTOP_BY_HAND].sort()
writeFileSync(join(here, 'gen/procs.h'), `/* ${banner} */\n${procs.map(n => `PROC (${n})`).join('\n')}\n`)
console.log(`${all.length} calls of ES 3.0, ${auto.length} written whole, ${all.length - auto.length} by hand`)
