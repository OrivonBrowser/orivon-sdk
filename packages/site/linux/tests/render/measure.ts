// node tests/render/measure.ts : prints the numbers of docs/measures.md.
import { open } from './serve.ts'

const harness = await open(new URL('./measure.worker.ts', import.meta.url).pathname)
const answer = await harness.page.evaluate('window.ask({})') as { results: Record<string, number | string> }
console.log(JSON.stringify(answer.results, null, 1))
await harness.close()
