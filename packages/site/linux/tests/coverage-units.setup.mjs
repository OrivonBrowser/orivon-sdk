import { appendFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = process.env.ORIVON_LINUX_COVERAGE_DIR ?? join(tmpdir(), 'orivon-linux-cov')
mkdirSync(dir, { recursive: true })
const file = join(dir, `units-${process.pid}-${Date.now()}.txt`)
const seen = new Set()
globalThis.__cov = (id) => { if (!seen.has(id)) { seen.add(id); appendFileSync(file, `${id}\n`) } }
