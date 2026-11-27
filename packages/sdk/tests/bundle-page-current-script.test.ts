// What a script that reads `document.currentScript` is told when `build` moves it into a file: only a read of what the move changes (the
// element's `src` and its text) is, and a script that asks for its place in the page is not.
import { describe, expect, it } from 'vitest'
import { fitPage } from '../src/bundle/page.ts'
import { readsCurrentScript } from '../src/bundle/page-script.ts'
import { hint } from '../src/findings.ts'
import * as words from '../src/words.ts'

/** The inline script SvelteKit's static adapter writes into each page, with the values of one build cut short. */
const SVELTEKIT = `{
  __sveltekit_ariiex = { base: new URL(".", location).pathname.slice(0, -1), version: "1795770492988" };

  const element = document.currentScript.parentElement;

  import("./_app/immutable/entry/start.BLBovQF8.js").then(async (kit) => {
    kit.init(__sveltekit_ariiex);
    const app = await import("./_app/immutable/entry/app.DPPwvqVC.js");
    kit.start(app, element, { node_ids: [0, 2], data: [null,null], form: null, error: null });
  });
}`

describe('a script that reads document.currentScript', () => {
  it.each([
    ['SvelteKit\'s bootstrap', SVELTEKIT],
    ['its parent', 'document.currentScript.parentElement.append(x)'],
    ['its parent node', 'document.currentScript.parentNode.insertBefore(x, null)'],
    ['an optional chain on its parent', 'document.currentScript?.parentElement'],
    ['spaces and line breaks around the dots', 'document\n  .currentScript\n  .parentElement'],
    ['its data', 'const id = document.currentScript.dataset.id'],
    ['the closest element', 'document.currentScript.closest("main")'],
    ['removing itself', 'document.currentScript.remove()'],
    ['its siblings', 'a(document.currentScript.nextSibling, document.currentScript.previousElementSibling, document.currentScript.nextElementSibling, document.currentScript.previousSibling)'],
    ['its document', 'document.currentScript.ownerDocument.title'],
    ['its id and nonce', 's.nonce = document.currentScript.nonce; s.id = document.currentScript.id'],
    ['a data attribute', 'document.currentScript.getAttribute("data-endpoint")'],
    ['a data attribute in single quotes', "document.currentScript.getAttribute( 'data-x' )"]
  ])('is not told of %s, which the move leaves as it was', (_name, text) => {
    expect(readsCurrentScript(text)).toBe(false)
    expect(fitPage(`<head></head><script>${text}</script>`, 'index.html').findings).toEqual([])
  })

  it.each([
    ['its src', 'const src = document.currentScript.src'],
    ['its text', 'document.currentScript.text'],
    ['its textContent', 'document.currentScript.textContent'],
    ['its innerHTML', 'JSON.parse(document.currentScript.innerHTML)'],
    ['an attribute that is not a data one', 'document.currentScript.getAttribute("src")'],
    ['an attribute named by a variable', 'document.currentScript.getAttribute(name)'],
    ['a data attribute and another', 'document.currentScript.getAttribute("data-x" + "src")'],
    ['an attribute of its own by a name', 'document.currentScript.attributes'],
    ['the element kept in a variable', 'var s = document.currentScript'],
    ['the element kept in a variable, with a chain after it', 'const s = document.currentScript; s.src'],
    ['the element passed on', 'load(document.currentScript)'],
    ['the element removed from its parent', 'document.currentScript.parentNode.removeChild(document.currentScript)'],
    ['the element as a statement', 'document.currentScript;'],
    ['a member by name', 'document.currentScript["src"]'],
    ['a condition on it', 'if (document.currentScript) run()'],
    ['a member that only looks like a safe one', 'document.currentScript.parentElementCount; document.currentScript.dataset2']
  ])('is told of %s', (_name, text) => {
    expect(readsCurrentScript(text)).toBe(true)
    expect(fitPage(`<head></head><script>${text}</script>`, 'index.html').findings).toEqual([hint('index.html', words.pageCurrentScript(1))])
  })

  it('is told when one use of the element reads what the move changes, though another does not', () => {
    expect(readsCurrentScript('document.currentScript.remove(); document.currentScript.src')).toBe(true)
    expect(readsCurrentScript('document.currentScript.src; document.currentScript.remove()')).toBe(true)
    expect(readsCurrentScript('document.currentScript.remove(); document.currentScript.parentElement')).toBe(false)
  })

  it('is told at the line of the script it is in, for each page that holds one', () => {
    const page = `<head></head>\n<script>${SVELTEKIT}</script>\n<script>\nrun(document.currentScript.src)\n</script>`
    expect(fitPage(page, 'index.html').findings).toEqual([hint('index.html', words.pageCurrentScript(SVELTEKIT.split('\n').length + 2))])
  })
})
