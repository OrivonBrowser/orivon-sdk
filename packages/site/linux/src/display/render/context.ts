// The canvas's WebGL context, lost by a reset of the graphics process and, usually, given back. A browser that saw it
// lost several times in a short while gives the site none for two minutes, or until the browser is started again, and nothing is drawn:
// the person is told so on the page, since the console is not where they look.

/** How long a lost context is waited for before that is said. */
export const LONGEST_MS = 10_000

const RESTART = 'close the browser and start it again'
export const NOT_BACK = `the browser gave no WebGL context back, so the windows stay black. Load the page again, and if no window comes then, ${RESTART}`
export const NO_WEBGL = `this browser gives this page no WebGL2, so no window can be drawn. A browser takes it away after its graphics process was lost several times: wait two minutes and load the page again. If no window comes then, ${RESTART}. If none comes then either, turn on its graphics acceleration`

export function watchContext (canvas: EventTarget, restored: () => void, warn: (text: string) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const lost = (event: Event): void => {
    // Without this it would never come back.
    event.preventDefault()
    clearTimeout(timer)
    timer = setTimeout(() => { warn(NOT_BACK) }, LONGEST_MS)
  }
  const back = (): void => {
    clearTimeout(timer)
    restored()
  }
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', back)
  return () => {
    clearTimeout(timer)
    canvas.removeEventListener('webglcontextlost', lost)
    canvas.removeEventListener('webglcontextrestored', back)
  }
}
