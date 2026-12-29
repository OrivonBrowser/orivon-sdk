// The versions of what a program's graphics library and the display's decoder say to each other, made from the
// library's own sources, so that nobody has to raise a number. Writes gpu/protocol.h (the word a program says first),
// src/display/protocol.ts (what the decoder takes) and serve/protocol.js (what the site's build takes).
//   node gpu/protocol.mjs           rewrites them after a change
//   node gpu/protocol.mjs --check   fails where one is stale
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const COMMON = ['gpu/ring.h', 'gpu/ring_client.c', 'gpu/ring_client.h', 'gpu/ring_unix.c', 'protocols/orivon-frames-v1.xml']
const OWN = { gl: ['gpu/gl', 'gpu/gl/gen'], vk: ['gpu/vk'] }
export const APIS = /** @type {const} */ (['gl', 'vk'])
export const OUTPUTS = ['gpu/protocol.h', 'src/display/protocol.ts', 'serve/protocol.js']

const files = (api) => [...COMMON, ...OWN[api].flatMap((folder) => readdirSync(join(root, folder)).filter((name) => /\.[ch]$/.test(name)).sort().map((name) => `${folder}/${name}`))]

/** The text without its comments and layout: what a rewording leaves alone. */
export const bare = (text) => text.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|\/\/[^\n]*/g, (_, quoted) => quoted ?? ' ').replace(/\s+/g, ' ').trim()

export function sumOf (api) {
  const hash = createHash('sha256')
  for (const file of files(api)) hash.update(`${file}\n${bare(readFileSync(join(root, file), 'utf8'))}\n`)
  return hash.digest('hex').slice(0, 8)
}

/** Each version as it is written now: when its sum last changed, which tells the older of two, and the sum. */
function written () {
  const at = join(root, 'gpu/protocol.h')
  const text = existsSync(at) ? readFileSync(at, 'utf8') : ''
  return [...text.matchAll(/orivon-protocol-(gl|vk):(\d+)\.([0-9a-f]{8})/g)].map(([, api, made, sum]) => ({ api, made: Number(made), sum }))
}

export function versions (now = Math.floor(Date.now() / 1000)) {
  const before = written()
  return Object.fromEntries(APIS.map((api) => {
    const sum = sumOf(api)
    return [api, { made: before.find((one) => one.api === api && one.sum === sum)?.made ?? now, sum }]
  }))
}

export function outputs (made = versions()) {
  const banner = 'Written by gpu/protocol.mjs. Do not edit.'
  const word = (api) => `orivon-protocol-${api}:${made[api].made}.${made[api].sum}`
  const table = APIS.map((api) => `  ${api}: { made: ${made[api].made}, sum: '${made[api].sum}' }`).join(',\n')
  return {
    'gpu/protocol.h': `/* ${banner} The first word of each library on ORIVON_GPU. */\n${APIS.map((api) => `#define ORIVON_${api.toUpperCase()}_HELLO "${api} ${word(api)}"`).join('\n')}\n`,
    'src/display/protocol.ts': `// ${banner}\nexport const PROTOCOL = {\n${table}\n} as const\n`,
    'serve/protocol.js': `// ${banner}\nexport const PROTOCOL = {\n${table}\n}\n`
  }
}

export function stale () {
  return Object.entries(outputs()).filter(([path, text]) => !existsSync(join(root, path)) || readFileSync(join(root, path), 'utf8') !== text).map(([path]) => path)
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--check')) {
    const old = stale()
    if (old.length > 0) { console.error(`${old.join(', ')}: stale, the graphics libraries have changed. Run: node gpu/protocol.mjs`); process.exit(1) }
  } else for (const [path, text] of Object.entries(outputs())) writeFileSync(join(root, path), text)
}
