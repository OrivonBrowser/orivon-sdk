// Nothing that authenticates anything or spends anything may be in this
// repository: no provider tokens, private keys or wallet seed phrases.
//
// The patterns are the shapes that actually leak. Every text file is read, the
// ones git ignores included, so a stray .env is caught before it is added.
import { isInvokedDirectly, readText, report, rootFromArgv, walk } from './lib.ts'
import type { Problem } from './lib.ts'

export const PATTERNS: readonly (readonly [string, RegExp])[] = [
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})/],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}/],
  ['model provider key', /\bsk-(?:ant-)?[A-Za-z0-9_-]{32,}/],
  ['private key block', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/],
  ['wallet private key', /private[_-]?key\w*["']?\s*[:=]\s*["'`]?(?:0x)?[0-9a-f]{64}\b/i],
  ['seed phrase', /(?:mnemonic|seed[ _-]?phrase|recovery[ _-]?phrase)\w*["']?\s*[:=]\s*["'`]?[a-z]{3,8}(?: [a-z]{3,8}){11,23}\b/i],
  ['assigned credential', /(?:api[_-]?key|secret|passwd|password|token)\w*["']?\s*[:=]\s*["'][^"'\s{}$]{16,}["']/i]
]

// The table that pins each official standard module to its SHA-256 is the one place a line like
// `PASSWORD_0_1: '<64 hex>',` is no credential: the code names a module and the digest is public. The exemption
// covers that line shape, in that file, for the assigned-credential pattern alone.
const PIN_FILE = 'packages/standards/src/official/index.ts'
const MODULE_PIN = /^\s*[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_\d+_\d+: '[0-9a-f]{64}',?\s*$/

function isModulePin (file: string, what: string, line: string): boolean {
  return file === PIN_FILE && what === 'assigned credential' && MODULE_PIN.test(line)
}

export async function checkNoSecrets (root: string): Promise<Problem[]> {
  const problems: Problem[] = []
  for (const file of await walk(root)) {
    const text = await readText(root, file)
    if (text === undefined) continue
    text.split('\n').forEach((line, index) => {
      for (const [what, pattern] of PATTERNS) {
        if (pattern.test(line) && !isModulePin(file, what, line)) problems.push({ file, line: index + 1, what: `looks like a ${what}: remove it and rotate the credential` })
      }
    })
  }
  return problems
}

if (isInvokedDirectly(import.meta.url)) report('check:no-secrets', await checkNoSecrets(rootFromArgv()))
