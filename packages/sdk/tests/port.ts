// A port for a command that must be told where to listen.
import { createServer } from 'node:net'

const given = new Set<number>()

function ask (): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => { resolve(port) })
    })
  })
}

/** A port the system picks, free until something takes it. The system may pick a closed one again at once, so one that was handed out is not handed out twice. */
export async function freePort (): Promise<number> {
  for (;;) {
    const port = await ask()
    if (!given.has(port)) {
      given.add(port)
      return port
    }
  }
}
