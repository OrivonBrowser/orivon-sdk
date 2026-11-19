import { afterEach, describe, expect, it } from 'vitest'
import { checkNoSecrets } from './check-no-secrets.ts'
import { makeTree, removeTrees } from './fixture.ts'

afterEach(removeTrees)

const PIN_FILE = 'packages/standards/src/official/index.ts'

// Each fake is assembled from parts so this file never matches the guard itself.
const WORDS = Array.from({ length: 12 }, () => 'abandon').join(' ')
const LEAKS: readonly (readonly [string, string])[] = [
  ['GitHub token', `const t = 'ghp_${'a1'.repeat(18)}'`],
  ['GitHub token', `github_pat_${'A'.repeat(30)}`],
  ['npm token', `//registry:_authToken=npm_${'b2'.repeat(18)}`],
  ['AWS access key id', `key AKIA${'Q'.repeat(16)}`],
  ['Slack token', `xox${'b'}-1234567890-abcdef`],
  ['Google API key', `AIza${'x'.repeat(35)}`],
  ['model provider key', `sk-ant-${'z9'.repeat(20)}`],
  ['private key block', `-----BEGIN ${'OPENSSH '}PRIVATE KEY-----`],
  ['wallet private key', `PRIVATE_KEY=0x${'ab'.repeat(32)}`],
  ['seed phrase', `mnemonic: "${WORDS}"`],
  ['assigned credential', `{ "apiToken": "${'Q7'.repeat(10)}" }`]
]

describe('checkNoSecrets', () => {
  it('accepts ordinary prose and code, and names that only look similar', async () => {
    const root = await makeTree({
      'a.md': 'The token is read from the environment.\nSet password = process.env.PASSWORD\nA mnemonic device helps.\n',
      'b.ts': "const secret = ''\nconst hash = '0x" + 'ab'.repeat(32) + "'\n",
      'c.bin': new Uint8Array([0, 1, 2])
    })
    expect(await checkNoSecrets(root)).toEqual([])
  })

  it.each(LEAKS)('refuses a %s, with its file and line', async (what, text) => {
    const root = await makeTree({ 'notes/leak.txt': `fine\n${text}\nfine\n` })
    expect(await checkNoSecrets(root)).toEqual([
      { file: 'notes/leak.txt', line: 2, what: expect.stringContaining(`looks like a ${what}`) }
    ])
  })

  it('accepts the line that pins an official module to its digest, in the file that holds the table', async () => {
    const digest = 'ab'.repeat(32)
    const root = await makeTree({ [PIN_FILE]: `export const PINS = {\n  PASSWORD_0_1: '${digest}',\n  ETH_NET_0_2: '${digest}'\n}\n` })
    expect(await checkNoSecrets(root)).toEqual([])
    for (const leak of [`  PASSWORD_0_1: '${'ab'.repeat(31)}',`, `  PASSWORD_0_1: '${digest}' + x`, `  PASSWORD: '${digest}',`, `  password: '${digest}',`, `  PASSWORD_0_1: '${'AB'.repeat(32)}',`]) {
      expect((await checkNoSecrets(await makeTree({ [PIN_FILE]: `${leak}\n` }))).length, leak).toBe(1)
    }
  })

  it('exempts the pin shape nowhere else: not in another file, and not for a wallet key even in the table', async () => {
    const digest = 'ab'.repeat(32)
    const elsewhere = ['official.ts', 'packages/standards/src/official/other.ts', 'packages/contracts/src/official/index.ts']
    for (const file of elsewhere) {
      expect((await checkNoSecrets(await makeTree({ [file]: `  PASSWORD_0_1: '${digest}',\n` }))).length, file).toBe(1)
      expect((await checkNoSecrets(await makeTree({ [file]: `  PRIVATE_KEY_0_1: '${digest}',\n` }))).length, file).toBe(1)
    }
    const key = await checkNoSecrets(await makeTree({ [PIN_FILE]: `  PRIVATE_KEY_0_1: '${digest}',\n` }))
    expect(key).toEqual([{ file: PIN_FILE, line: 1, what: expect.stringContaining('looks like a wallet private key') }])
  })

  it('reads files git would ignore, but not dependencies', async () => {
    const leak = `PRIVATE_KEY=0x${'cd'.repeat(32)}`
    const root = await makeTree({ '.env': leak, 'node_modules/p/x.txt': leak })
    expect((await checkNoSecrets(root)).map((p) => p.file)).toEqual(['.env'])
  })
})
