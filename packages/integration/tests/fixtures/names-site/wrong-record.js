import { defineIntegration, refuse } from '../../../src/index.js'

// Refuses what the offline vector sends, and answers every other name with a record type the standard does not list.
defineIntegration({
  NAMES_0_3: {
    async resolve (_context, name) {
      if (name.includes('!')) throw refuse('invalid', `${name} is not a name`)
      return { ownerDefault: null, records: [{ type: 'carrier-pigeon', value: 'coo' }], provenance: { by: 'Acme names', proven: false } }
    }
  }
})
