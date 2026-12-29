// The person's appearance, as the page's media queries tell it. Told only when it changes.

import type { Settings } from '../host.js'

const QUERIES = ['(prefers-color-scheme: dark)', '(prefers-color-scheme: light)', '(prefers-contrast: more)', '(prefers-reduced-motion: reduce)'] as const

export interface Appearance { read: () => Settings, listen: (listener: (settings: Settings) => void) => void }

/** The system's accent colour as 0..1 parts, where the browser tells it. */
function accent (window: Window & typeof globalThis): [number, number, number] | undefined {
  const probe = window.document.createElement('span')
  probe.style.color = 'AccentColor'
  if (probe.style.color === '') return undefined
  window.document.documentElement.append(probe)
  const found = /^rgba?\((\d+), (\d+), (\d+)/.exec(window.getComputedStyle(probe).color)
  probe.remove()
  return found === null ? undefined : [Number(found[1]) / 255, Number(found[2]) / 255, Number(found[3]) / 255]
}

export function appearance (window: Window & typeof globalThis, fonts = { font: 'DejaVu Sans 11', monospaceFont: 'DejaVu Sans Mono 11' }): Appearance {
  const [dark, light, contrast, motion] = QUERIES.map((query) => window.matchMedia(query)) as [MediaQueryList, MediaQueryList, MediaQueryList, MediaQueryList]
  const read = (): Settings => {
    const colour = accent(window)
    return {
      colorScheme: dark.matches ? 1 : light.matches ? 2 : 0,
      ...(colour === undefined ? {} : { accent: colour }),
      highContrast: contrast.matches,
      reducedMotion: motion.matches,
      textScale: 1,
      ...fonts
    }
  }
  return {
    read,
    listen: (listener) => {
      for (const query of [dark, light, contrast, motion]) query.addEventListener('change', () => { listener(read()) })
    }
  }
}
