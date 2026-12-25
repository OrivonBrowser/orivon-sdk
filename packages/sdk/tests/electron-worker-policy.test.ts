// A page's own `<meta>` policy, widened by what a plugin's WebAssembly program needs and by nothing else.
import { describe, expect, it } from 'vitest'
import { readPage } from '../src/bundle/page-read.ts'
import { letWorkerStart, widened } from '../src/electron/worker-policy.ts'
import { hint } from '../src/findings.ts'
import * as words from '../src/words.ts'

const page = (policy: string, quote = '"'): string =>
  `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content=${quote}${policy}${quote}>\n<script src="a.js"></script>\n</head>\n<body></body>\n</html>\n`
const policyOf = (text: string): string | undefined => readPage(text).elements.find((one) => one.attrs.has('http-equiv'))?.attrs.get('content')

describe('a policy a program cannot start under', () => {
  it('gets a worker-src with the addresses its scripts may come from and blob:, and WebAssembly in its script-src', () => {
    expect(widened("default-src 'self'; script-src 'self' https://cdn.example; object-src 'none'")).toEqual({
      policy: "default-src 'self'; script-src 'self' https://cdn.example 'wasm-unsafe-eval'; object-src 'none'; worker-src 'self' https://cdn.example blob:",
      added: ['worker-src blob:', "script-src 'wasm-unsafe-eval'"]
    })
  })

  it('keeps what its default-src allows where that decides, and carries no nonce, hash or keyword into worker-src', () => {
    expect(widened("default-src 'self' 'unsafe-inline' 'nonce-x'").policy)
      .toBe("default-src 'self' 'unsafe-inline' 'nonce-x'; worker-src 'self' blob:; script-src 'self' 'unsafe-inline' 'nonce-x' 'wasm-unsafe-eval'")
  })

  it("adds to its own worker-src, in place of 'none'", () => {
    expect(widened("script-src 'self' 'unsafe-eval'; worker-src 'none'")).toEqual({ policy: "script-src 'self' 'unsafe-eval'; worker-src blob:", added: ['worker-src blob:'] })
  })
})

describe('a policy a program starts under', () => {
  it.each([
    "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:",
    "default-src 'self' 'unsafe-eval' blob:",
    "img-src 'self'",
    ''
  ])('is left as it is written: %s', (policy) => {
    expect(widened(policy)).toEqual({ policy, added: [] })
    expect(letWorkerStart(page(policy), 'index.html')).toEqual({ text: page(policy), findings: [] })
  })
})

describe('a page', () => {
  it.each(['"', "'"])('has the policy rewritten where it stands, and one hint that names the line and what was added (%s)', (quote) => {
    const given = quote === '"' ? "script-src 'self'" : 'script-src https://a.example'
    const { text, findings } = letWorkerStart(page(given, quote), 'index.html')
    expect(policyOf(text)).toBe(widened(given).policy)
    expect(text.split('\n').filter((line) => !line.includes('Content-Security-Policy'))).toEqual(page(given, quote).split('\n').filter((line) => !line.includes('Content-Security-Policy')))
    expect(findings).toEqual([hint('index.html', words.programPagePolicy(5, ['worker-src blob:', "script-src 'wasm-unsafe-eval'"]))])
    // A second pass finds nothing to add.
    expect(letWorkerStart(text, 'index.html')).toEqual({ text, findings: [] })
  })

  it('without a policy of its own is returned as it is', () => {
    const plain = '<!doctype html><title>x</title><script src="a.js"></script>'
    expect(letWorkerStart(plain, 'index.html')).toEqual({ text: plain, findings: [] })
  })
})
