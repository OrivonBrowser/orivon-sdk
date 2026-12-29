import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const script = fileURLToPath(new URL('../../programs/gimp/splash.sh', import.meta.url))
const folder = mkdtempSync(join(tmpdir(), 'splash-'))
afterAll(() => rmSync(folder, { recursive: true, force: true }))

/** The start of a PNG, which is all the script reads. */
function picture (width: number, height: number): string {
  const head = Buffer.from('89504e470d0a1a0a0000000d494844520000000000000000', 'hex')
  head.writeUInt32BE(width, 16)
  head.writeUInt32BE(height, 20)
  const file = join(folder, `${width}x${height}.png`)
  writeFileSync(file, head)
  return file
}

describe.skipIf(process.platform === 'win32')('the splash a GIMP site ships', () => {
  it('keeps the picture of the release', () => {
    const file = picture(1920, 1080)
    execFileSync('sh', [script, file])
    expect(existsSync(file)).toBe(true)
  })
  it('drops a stand-in', () => {
    const file = picture(192, 96)
    execFileSync('sh', [script, file], { stdio: 'pipe' })
    expect(existsSync(file)).toBe(false)
  })
})
