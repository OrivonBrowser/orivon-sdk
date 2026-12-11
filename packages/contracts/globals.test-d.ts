// Compiled by `npm run typecheck` and never run: a wrong declaration in
// globals.d.ts fails the build here.
import type { IntegrationImplementation, Orivon, OrivonIntegrationHost } from './index.ts'

export async function uses (): Promise<void> {
  const implementation: IntegrationImplementation = { answer: (context) => context.depth }
  window.orivonIntegration!.provide('EXAMPLE_0_1', implementation)

  const handle = await orivon!.use('EXAMPLE_0_1')
  void handle

  // Each declaration on its own: `window` also sees the `var`s, which would hide a missing member of `Window`.
  const pageWindow: Window = window
  const page: Orivon | undefined = pageWindow.orivon
  const host: OrivonIntegrationHost | undefined = pageWindow.orivonIntegration
  const inWorker: Orivon | undefined = (self as unknown as WorkerGlobalScope).orivon
  const bare: Orivon | undefined = globalThis.orivon
  const bareHost: OrivonIntegrationHost | undefined = globalThis.orivonIntegration
  // Absent in every other document, so each must be typed as possibly missing.
  const pageMayLack: undefined extends Window['orivon'] ? true : false = true
  const hostMayLack: undefined extends Window['orivonIntegration'] ? true : false = true
  const globalMayLack: undefined extends typeof orivon ? true : false = true
  void [page, host, inWorker, bare, bareHost, pageMayLack, hostMayLack, globalMayLack]

  // @ts-expect-error a page without a check cannot assume the host document's object is there
  window.orivonIntegration.provide('EXAMPLE_0_1', implementation)
}
