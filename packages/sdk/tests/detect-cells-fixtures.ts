// The first example of the Web3sites page, a component that runs a Node server, rewritten with the server held in the cell a
// framework gives a component for what it keeps between renders: Vue's `shallowRef` and `ref`, React's `useRef`. Each is the
// page's own text with the few lines that hold and use the server changed, and a change that finds no text to change throws,
// so a page that moves its example stops the rows that read it.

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

/** The 1-based line of the first line of `text` that holds `needle`. */
export function lineHolding (text: string, needle: string): number {
  const at = text.split('\n').findIndex((line) => line.includes(needle))
  if (at === -1) throw new Error(`no line holds ${needle}`)
  return at + 1
}
