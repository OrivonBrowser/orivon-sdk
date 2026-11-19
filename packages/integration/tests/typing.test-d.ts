// Compiled by `npm run typecheck` and never run: what a developer's editor says about an integration written with the helper.
import { defineIntegration, refuse, useCode, withDeadline } from '../src/index.js'
import type { IntegrationCallContext } from '@orivon/contracts'

export function names (): void {
  defineIntegration({
    NAMES_0_3: {
      async resolve (context, name) {
        // @ts-expect-error name is a string, so it is not a number
        const notANumber: number = name
        // @ts-expect-error a call's context says nothing of the asking site
        void context.site
        void notANumber
        if (context.depth > 1) throw refuse('limit', 'too deep')
        return { ownerDefault: null, records: [{ type: 'ipv4', value: '93.184.216.34' }], provenance: { by: 'Acme', proven: false } }
      }
    }
  }, { id: 'acme', debug: true })
}

export function wrongShape (): void {
  defineIntegration({
    NAMES_0_3: {
      // @ts-expect-error a record type the standard does not list
      resolve: async () => ({ ownerDefault: null, records: [{ type: 'carrier-pigeon', value: 'x' }], provenance: { by: 'Acme', proven: false } })
    }
  })
  defineIntegration({
    NAMES_0_3: {
      // @ts-expect-error resolve takes one string after the context
      resolve: async (_context: IntegrationCallContext, name: number) => ({ ownerDefault: null, records: [], provenance: { by: String(name), proven: false } })
    }
  })
}

export function notAFunctionOfTheCode (): void {
  defineIntegration({
    NAMES_0_3: {
      resolve: async () => ({ ownerDefault: null, records: [], provenance: { by: 'Acme', proven: false } }),
      // @ts-expect-error not a function of NAMES_0_3
      lookup: async () => null
    }
  })
}

export function thirdParty (): void {
  defineIntegration({
    'TRADE_0_1@bisq.eth': {
      async quote (context, pair: string) { return { pair, depth: context.depth } }
    }
  })
}

export async function typedUse (context: IntegrationCallContext): Promise<void> {
  const names = await useCode(context, 'NAMES_0_3')
  const answer = await names?.resolve('vitalik.eth')
  const owner: string | undefined = answer?.records[0]?.value
  // @ts-expect-error resolve takes a name, not a number
  void names?.resolve(7)
  const other = await useCode(context, 'TRADE_0_1@bisq.eth')
  const loose: unknown = await other?.['quote']?.('BTC/XMR')
  void [owner, loose]
  // @ts-expect-error a refusal code outside the five
  void refuse('closed', 'no')
  void withDeadline(context, Promise.resolve(1))
}
