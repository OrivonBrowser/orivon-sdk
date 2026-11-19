// The integration example of the package README, compiled as a consumer of the package root.
import type { IntegrationImplementation } from '../../index.ts'

const implementation: IntegrationImplementation = {
  answer: (context, subject) => {
    context.progress('Answering')
    return { subject, depth: context.depth }
  }
}

window.orivonIntegration?.provide('EXAMPLE_0_1', implementation)
