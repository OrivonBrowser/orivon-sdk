import { expect, test } from 'vitest'
import { PassScope, resumed } from '../../src/display/vk/scope.ts'

const buffer = (): GPUBuffer => ({}) as GPUBuffer

test('a pass is ended where a draw writes what was read in it, or reads what was written', () => {
  const [a, b] = [buffer(), buffer()]
  const scope = new PassScope()
  scope.add({ read: [a], written: [b] })
  expect(scope.conflicts({ read: [a], written: [b] })).toBe(false)
  expect(scope.conflicts({ read: [], written: [a] })).toBe(true)
  expect(scope.conflicts({ read: [b], written: [] })).toBe(true)
  scope.clear()
  expect(scope.conflicts({ read: [b], written: [a] })).toBe(false)
})

test('a pass gone on with loads what it cleared', () => {
  const view = {} as GPUTextureView
  const again = resumed({ colorAttachments: [null, { view, loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view, depthLoadOp: 'clear', depthStoreOp: 'store' } })
  expect([...again.colorAttachments].map(a => a?.loadOp)).toEqual([undefined, 'load'])
  expect(again.depthStencilAttachment?.depthLoadOp).toBe('load')
  expect(again.depthStencilAttachment?.stencilLoadOp).toBeUndefined()
})

test('a pass is ended where a draw stores into a level and layer another of its draws sampled, and not beside it', () => {
  const image = {}
  const scope = new PassScope()
  scope.add({ read: [], written: [], sampled: [{ image, mip: 0, layer: 3 }] })
  expect(scope.conflicts({ read: [], written: [], stored: [{ image, mip: 0, layer: 0, layers: 6 }] })).toBe(true)
  expect(scope.conflicts({ read: [], written: [], stored: [{ image, mip: 1, layer: 0, layers: 6 }] })).toBe(false)
  scope.clear()
  scope.add({ read: [], written: [], stored: [{ image, mip: 0, layer: 0 }] })
  expect(scope.conflicts({ read: [], written: [], sampled: [{ image, mip: 0, layer: 0 }] })).toBe(true)
})
