import { defineIntegration, progress, refuse } from '../../../src/index.js'

const NAME = /^[a-z0-9-]+\.acme$/
const TABLE = { 'shop.acme': '93.184.216.34' }

defineIntegration({
  NAMES_0_3: {
    async resolve (context, name) {
      if (!NAME.test(name)) throw refuse('invalid', `${name} is not a .acme name`)
      progress(context, `Looking up ${name}`)
      const address = TABLE[name]
      const records = address === undefined ? [] : [{ type: 'ipv4', value: address }]
      return { ownerDefault: null, records, provenance: { by: 'Acme names', proven: false } }
    }
  }
}, { id: 'acme-names' })
