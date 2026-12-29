import { takeSteps } from '../../run/lib/tab-steps.mjs'
import { session, sleep } from './drive.mjs'

await session({ program: process.argv[2], out: process.argv[3] }, async (t) => {
  await takeSteps({ page: t.page, run: {}, steps: [{ type: 'pad', action: 'connect' }], result: {} })
  await sleep(8000)
  console.log('OUT', t.said.output)
})
