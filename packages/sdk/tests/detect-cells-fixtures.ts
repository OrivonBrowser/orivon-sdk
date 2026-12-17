// The first example of the Web3sites page, a component that runs a Node server, rewritten with the server held in the cell a
// framework gives a component for what it keeps between renders: Vue's `shallowRef` and `ref`, React's `useRef`, Svelte's
// `$state` and `$state.raw`. Each is the page's own text with the few lines that hold and use the server changed, and a change
// that finds no text to change throws, so a page that moves its example stops the rows that read it.
import { scanSource } from '../src/detect/scan.ts'
import { componentCode, isComponent } from '../src/detect/sfc.ts'

/** What the code of `file` opens, as `<module> <member> <args> <line>`: each listen of a server and each connect of a socket. */
export function opened (text: string, file: string): string[] {
  const code = isComponent(file) ? componentCode(text, file) : { text, parseAs: file, template: undefined }
  return scanSource(code.text, code.parseAs, { template: code.template }).uses
    .filter((use) => use.member === 'Server.listen' || use.member === 'Socket.connect')
    .map((use) => `${use.module} ${use.member ?? ''} ${JSON.stringify(use.args)} ${String(use.line)}`)
}

/** `text` with each `from` replaced by its `to`, in order; throws naming the one the text does not hold. */
function swapped (text: string, changes: readonly (readonly [from: string, to: string])[]): string {
  return changes.reduce((made, [from, to]) => {
    if (!made.includes(from)) throw new Error(`the page's example does not hold: ${from}`)
    return made.replace(from, to)
  }, text)
}

/** The page's Vue example with its server made as before, given to a `holder` of Vue, and opened and closed through `.value`. */
export function vueHeldIn (example: string, holder: 'shallowRef' | 'ref'): string {
  return swapped(example, [
    ["import { onMounted, onUnmounted, ref } from 'vue'", `import { onMounted, onUnmounted, ref${holder === 'ref' ? '' : ', shallowRef'} } from 'vue'`],
    ['const server = http.createServer(', 'const plain = http.createServer('],
    ['\nonMounted(() => {\n  server.listen(', `\nconst server = ${holder}(plain)\n\nonMounted(() => {\n  server.value.listen(`],
    ['  server.close()', '  server.value.close()']
  ])
}

/** The page's React example with its server kept in a `useRef` that the effect fills, and closed through `.current`. */
export function reactHeldInUseRef (example: string): string {
  return swapped(example, [
    ["import { useEffect, useState } from 'react'", "import { useEffect, useRef, useState } from 'react'"],
    ["  const [url, setUrl] = useState('')\n", "  const [url, setUrl] = useState('')\n  const server = useRef(null)\n"],
    ['    const server = http.createServer(', '    server.current = http.createServer('],
    ['    server.listen(8080,', '    server.current.listen(8080,'],
    ['      server.close()', '      server.current.close()']
  ])
}

/** The page's Svelte example with its server kept in a `$state` or a `$state.raw` that the mount hook fills, and closed through that name. */
export function svelteHeldInState (example: string, lang: 'ts' | 'js', holder: '$state' | '$state.raw'): string {
  return swapped(example, [
    ["  let url = $state('')\n", `  let url = $state('')\n  let server = ${holder}${lang === 'ts' ? '<http.Server | null>' : ''}(null)\n`],
    ['    const server = http.createServer(', '    server = http.createServer('],
    ['    return () => server.close()', '    return () => server?.close()']
  ])
}

/** The 1-based line of the first line of `text` that holds `needle`. */
export function lineHolding (text: string, needle: string): number {
  const at = text.split('\n').findIndex((line) => line.includes(needle))
  if (at === -1) throw new Error(`no line holds ${needle}`)
  return at + 1
}
