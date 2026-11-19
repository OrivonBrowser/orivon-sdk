// A classic script runs in the global scope of its page, so its names stay inside a function.
(() => {
  const NAME = /^[a-z0-9-]+\.acme$/
  const TABLE = { 'shop.acme': '93.184.216.34' }

  window.orivonIntegration.provide('NAMES_0_3', {
    async resolve (context, name) {
      if (!NAME.test(name)) throw Object.assign(new Error(`${name} is not a .acme name`), { code: 'invalid' })
      const address = TABLE[name]
      const records = address === undefined ? [] : [{ type: 'ipv4', value: address }]
      return { ownerDefault: null, records, provenance: { by: 'Acme names', proven: false } }
    }
  })
})()
