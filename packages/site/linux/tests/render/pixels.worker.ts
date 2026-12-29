import { behaviour } from './behaviour.ts'
import { runCases } from './cases.ts'
import { againstLinux } from './linux-scene.ts'
import { runRandom } from './random.ts'

const runs: Record<string, (options: never) => unknown> = { cases: runCases, random: runRandom, linux: againstLinux, ...behaviour }

onmessage = (event: MessageEvent<{ id: number, run: string, options: never }>) => {
  const { id, run, options } = event.data
  void (async () => {
    try { postMessage({ id, result: await runs[run]?.(options) }) } catch (error) { postMessage({ id, error: String(error instanceof Error ? error.stack : error) }) }
  })()
}
