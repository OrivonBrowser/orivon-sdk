// The page a project without one of its own gets: the display over the whole page, and the site's program on it.

import { openDisplay } from './index.js'
import { statusOf } from './status.js'

async function main (): Promise<void> {
  const display = await openDisplay()
  await display.start()
}

main().catch((error: unknown) => {
  console.error(error)
  statusOf(document.body, () => {}).say(error instanceof Error ? error.message : String(error))
})
