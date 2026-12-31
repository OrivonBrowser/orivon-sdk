import { expect, it } from 'vitest'
import { Programs } from '../src/display/render/programs.js'

const card = (log: string | null): WebGL2RenderingContext => new Proxy({}, {
  get: (_, name) => ({ getProgramParameter: () => false, isContextLost: () => false, getProgramInfoLog: () => log, createShader: () => ({}), createProgram: () => ({}) })[String(name)] ?? (() => null)
}) as WebGL2RenderingContext

it('a card that is lost while the display starts does not end the display', () => {
  expect(() => new Programs(card('')).colour()).not.toThrow()
  expect(() => new Programs(card(null)).colour()).not.toThrow()
  expect(() => new Programs(card('ERROR: 0:1')).colour()).toThrow('did not link: ERROR: 0:1')
})
