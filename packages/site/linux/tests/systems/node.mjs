// The sites of ordinary Node.js projects, which are no Linux programs: they open on every system beside them because the
// same program host runs both. Node.js itself comes with the plugin orivon-node-wasm.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const NAME = 'orivon-node-wasm'
/** The plugin: npm's newest of `range`, and while npm has none the file at `address`, held to its SHA-256. */
export const PLUGIN = {
  range: '^0.1.0',
  address: 'https://github.com/OrivonBrowser/orivon-node-wasm/releases/download/program-96c6b4e593bf/orivon-node-wasm-0.1.0.tgz',
  sha256: '1128a83c8a35c8aa67f2a3923662f65b846b06c52ead1777d4f03a6453691d04'
}

const npm = (args, cwd) => execFileSync('npm', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 })

/** The plugin's package in `folder`, fetched once. */
async function packed (folder) {
  const held = () => existsSync(folder) ? readdirSync(folder).find((name) => name.endsWith('.tgz')) : undefined
  if (held() === undefined) {
    mkdirSync(folder, { recursive: true })
    try {
      npm(['pack', `${NAME}@${PLUGIN.range}`], folder)
    } catch (error) {
      // Only "npm has no such package" leads to the address: any other failure is one.
      if (!/E404|ETARGET/.test(String(error.stderr))) throw error
      const answer = await fetch(PLUGIN.address)
      if (!answer.ok) throw new Error(`${PLUGIN.address} answered ${answer.status}`, { cause: error })
      const bytes = Buffer.from(await answer.arrayBuffer())
      const sum = createHash('sha256').update(bytes).digest('hex')
      if (sum !== PLUGIN.sha256) throw new Error(`${PLUGIN.address} has the SHA-256 ${sum}, not ${PLUGIN.sha256}`)
      writeFileSync(join(folder, `${NAME}.tgz`), bytes)
    }
  }
  return join(folder, held())
}

/** Puts the plugin into the project at `dir` as npm would, without the SDK it asks for: the checkout's builds the site. */
export async function addPlugin (dir, downloads) {
  const to = join(dir, 'node_modules', NAME)
  mkdirSync(to, { recursive: true })
  execFileSync('tar', ['-xzf', await packed(downloads), '-C', to, '--strip-components=1'])
}

const SERVER = `const { spawnSync } = require('node:child_process')
const app = require('express')()

app.get('/', (request, response) => {
  const sh = spawnSync('sh', ['-c', 'echo $((6*7))'], { encoding: 'utf8' })
  response.send(\`<p>Express from \${process.version} on \${process.platform}, sh says \${sh.stdout ?? sh.error}</p>\`)
})
app.listen(3000, () => console.log('listening on http://localhost:3000'))
`

/** A project that has nothing of Orivon in it but the plugin in its package.json. */
export async function express ({ dir, downloads }) {
  writeFileSync(join(dir, 'server.js'), SERVER)
  const about = { name: 'express-sh', version: '1.0.0', private: true, scripts: { start: 'node server.js' }, dependencies: { express: '5.2.1' } }
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify(about, null, 2)}\n`)
  npm(['install', '--ignore-scripts', '--no-audit', '--no-fund'], dir)
  const told = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ ...told, devDependencies: { [NAME]: PLUGIN.range } }, null, 2)}\n`)
  await addPlugin(dir, downloads)
}
