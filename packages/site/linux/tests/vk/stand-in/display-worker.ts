// The stand-in's display Worker: it gives each ring the stand-in names to the real Vulkan decoder.
import { loadTranslator, VkConnection } from '../../../src/display/vk/index.ts'
import type { Translator } from '../../../src/display/vk/naga.ts'

/**
 * A computer with two cards made of the one there is: the default and the high-performance one lose their device
 * at the first frame, the low-power one draws. With `both` they all draw.
 */
function twoCards (gpu: GPU, both = false): GPU {
  return {
    requestAdapter: async (options?: GPURequestAdapterOptions) => {
      const real = await gpu.requestAdapter()
      if (real === null) return null
      const low = options?.powerPreference === 'low-power'
      const works = both || low
      return {
        info: { vendor: low || (both && options === undefined) ? 'first' : 'second', architecture: '', device: '', description: '' },
        features: real.features,
        limits: real.limits,
        requestDevice: async (descriptor?: GPUDeviceDescriptor) => {
          const device = await real.requestDevice(descriptor)
          if (!works) {
            const submit = device.queue.submit.bind(device.queue)
            device.queue.submit = buffers => { submit(buffers); device.destroy() }
          }
          return device
        },
      }
    },
  } as unknown as GPU
}

let translator: Promise<Translator> | undefined
let connections = 0
addEventListener('message', (event) => {
  const port = (event as MessageEvent<{ port: MessagePort }>).data.port
  port.onmessage = ({ data }: MessageEvent<{ memory: WebAssembly.Memory, address: number }>) => {
    const query = new URL(location.href).searchParams
    new VkConnection({
      memory: data.memory,
      address: data.address,
      conn: ++connections,
      gpu: query.has('nogpu') ? undefined : query.has('twocards') ? twoCards(navigator.gpu) : query.has('bothcards') ? twoCards(navigator.gpu, true) : navigator.gpu,
      translator: () => (translator ??= loadTranslator(new URL('/naga.wasm', location.href).href)),
      // The stand-in for the Wayland server: it reads each frame back and sends the pixels on.
      frames: {
        set: (token, bitmap) => {
          const frame = token % 0x100000000
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
          const context = canvas.getContext('2d', { willReadFrequently: true })
          context?.drawImage(bitmap, 0, 0)
          bitmap.close()
          const pixels = context?.getImageData(0, 0, canvas.width, canvas.height)
          if (pixels) postMessage({ frame, width: pixels.width, height: pixels.height, data: pixels.data }, { transfer: [pixels.data.buffer] })
        },
      },
      log: text => { postMessage({ log: text }) },
    })
  }
})
