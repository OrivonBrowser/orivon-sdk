/// <reference types="@webgpu/types" />
// Whether the programs of this page may use the graphics card. A browser that asks its person does so where the page's
// top frame calls `requestAdapter`, and never for a Worker: so the page asks, once, and the display Worker is told.

/**
 * Asks at the first call and answers every later one with the same, so that a person's no is never asked again; a
 * refusal and a machine with no adapter are both false. `there` is false where the display's Worker, which the browser
 * asks nobody about, got no adapter itself: a no given then was nobody's, and is asked again once there is one.
 */
export function gpuQuestion (gpu: () => GPU | undefined = () => (navigator as Navigator & { gpu?: GPU }).gpu): (there?: boolean) => Promise<boolean> {
  let answer: Promise<boolean> | undefined
  let blind = false
  const ask = async (): Promise<boolean> => {
    try {
      return await gpu()?.requestAdapter() != null
    } catch {
      return false
    }
  }
  return async (there = true) => {
    if (answer === undefined) { blind = !there; answer = ask() } else if (there && blind) {
      const before = answer
      blind = false
      answer = (async () => await before || await ask())()
    }
    return await answer
  }
}
