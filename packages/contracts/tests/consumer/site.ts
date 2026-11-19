// The site example of the package README, compiled as a consumer of the package root.
import type { Manifest } from '../../index.ts'

export async function describePage (): Promise<string> {
  const api = window.orivon
  if (api === undefined) return 'open this page in Orivon'
  const manifest: Manifest = await api.app.manifest()
  return `${manifest.name} runs on Orivon API ${String(manifest.orivonApiVersion)}`
}
