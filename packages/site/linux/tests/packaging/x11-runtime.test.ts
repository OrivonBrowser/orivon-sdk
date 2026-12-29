import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

const files: Record<string, { sha256: string, size: number }> = {}
vi.mock('../../tool/downloads.js', async (real) => ({ ...await real<object>(), downloads: () => ({ from: 'https://example.invalid/', files }) }))

const { ensureRuntime, ensureX11Runtime, RUNTIME, RUNTIME_X11 } = await import('../../tool/runtime.js')

describe('the X server of a runtime', () => {
  const cache = mkdtempSync(join(tmpdir(), 'x11-runtime-'))
  const env = { ORIVON_LINUX_CACHE: cache }
  const say = (): void => {}
  // Unpacked folders stand in place, so nothing is fetched.
  for (const sum of ['aaaaaaaaaaaa', 'bbbbbbbbbbbb']) mkdirSync(join(cache, 'runtime', sum), { recursive: true })
  afterAll(() => { rmSync(cache, { recursive: true, force: true }) })

  it('is the runtime\'s x11 folder where a release has the one archive', async () => {
    files[RUNTIME] = { sha256: 'a'.repeat(64), size: 1 }
    expect(await ensureX11Runtime({ say, env })).toBe(join(await ensureRuntime({ say, env }), 'x11'))
  })

  it('has its own archive where a release has one', async () => {
    files[RUNTIME_X11] = { sha256: 'b'.repeat(64), size: 1 }
    expect(await ensureX11Runtime({ say, env })).toBe(join(cache, 'runtime', 'bbbbbbbbbbbb', 'x11'))
  })
})
