import { describe, expect, it } from 'vitest'
import { CHUNK_BYTES, fileCid } from '../src/car.ts'

// Each identifier was printed by Kubo, `ipfs add -n -Q [--cid-version 1] <file>`: a file's own identifier, with no folder around it.
const HELLO = Buffer.from('hello\n')
const BIG = Buffer.alloc(300_000, 'a')

describe('the identifier of one file, as `ipfs add` prints it', () => {
  it('is a raw-leaf CIDv1 for a file of one chunk, the form `--cid-version 1` writes', async () => {
    expect(await fileCid(HELLO)).toBe('bafkreicysg23kiwv34eg2d7qweipxwosdo2py4ldv42nbauguluen5v6am')
    expect(await fileCid(HELLO, 1)).toBe('bafkreicysg23kiwv34eg2d7qweipxwosdo2py4ldv42nbauguluen5v6am')
  })

  it('is a CIDv0 when asked for version 0, the form `ipfs add` writes with no flag', async () => {
    expect(await fileCid(HELLO, 0)).toBe('QmZULkCELmmk5XNfCgTnCyFgAVxBRBXyDHGGMVoLFLiXEN')
  })

  it('links the chunks of a file larger than one, in either version', async () => {
    expect(BIG.length).toBeGreaterThan(CHUNK_BYTES)
    expect(await fileCid(BIG)).toBe('bafybeicnrogxohr6rp6rlbv6s4q5gkpx5cmlm3oxqr3a7sfghbnz6sdyvq')
    expect(await fileCid(BIG, 0)).toBe('QmYCTciJdFNMNUPCHSNS6dKMmUAqkGQ9tQQeGgbELhQQcn')
  })

  it('differs for a file that differs by one byte', async () => {
    expect(await fileCid(Buffer.from('hello'))).not.toBe(await fileCid(HELLO))
  })
})
