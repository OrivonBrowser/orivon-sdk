// The display's side of the harness: serves the ring the program names and keeps the frames it hands over.
import { Connection } from '../../src/display/gl/connection.ts'
import { OP } from '../../src/display/gl/gen/ops.ts'
import type { Table } from '../../src/display/gl/wire.ts'

const frames = new Map<number, ImageBitmap>()
onmessage = (event: MessageEvent<{ memory: WebAssembly.Memory, address: number, bytes: number }>): void => {
  const { memory, address, bytes } = event.data
  const connection = new Connection(1, { memory, address, offset: 0, length: bytes }, {
    set: (token, bitmap) => {
      frames.get(token)?.close(); frames.set(token, bitmap)
      const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
      c?.drawImage(bitmap, 0, 0)
      const d = c?.getImageData(0, 0, bitmap.width, bitmap.height).data
      postMessage({ frame: token % 2 ** 32, width: bitmap.width, height: bitmap.height, top: d === undefined ? [] : Array.from(d.subarray(0, 4)), bottom: d === undefined ? [] : Array.from(d.subarray(d.length - 4)) })
    },
  }, what => { postMessage({ said: what }) })
  // How many questions cross, for a test of the ones the library is to answer itself.
  const table = (connection as unknown as { table: Table }).table, get = table[OP.Get]
  let gets = 0
  if (get !== undefined) table[OP.Get] = { words: get.words, run: (c, a) => { postMessage({ said: `gets ${++gets}` }); return get.run(c, a) } }
  void connection.run()
}
