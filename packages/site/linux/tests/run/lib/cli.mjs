// The command line that open.mjs and linux.mjs share.
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'

export function readCli (usage, extra = {}) {
  const all = process.argv.slice(2)
  const cut = all.indexOf('--')
  const { values, positionals } = parseArgs({
    args: cut < 0 ? all : all.slice(0, cut),
    allowPositionals: true,
    options: {
      files: { type: 'string' },
      script: { type: 'string' },
      size: { type: 'string', default: '800x600' },
      out: { type: 'string' },
      env: { type: 'string', multiple: true, default: [] },
      timeout: { type: 'string', default: '120' },
      coverage: { type: 'string' },
      ...extra
    }
  })
  const [program, ...more] = positionals
  const size = /^(\d{1,4})x(\d{1,4})$/.exec(values.size)
  if (program === undefined || size === null) { process.stderr.write(`usage: ${usage}\n`); process.exit(64) }
  return {
    ...values,
    program: resolve(program),
    args: [...more, ...(cut < 0 ? [] : all.slice(cut + 1))],
    width: Number(size[1]),
    height: Number(size[2]),
    limit: Number(values.timeout) || 120,
    out: resolve(values.out ?? 'build/run'),
    env: Object.fromEntries(values.env.map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]))
  }
}
