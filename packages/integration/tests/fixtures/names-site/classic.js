const TABLE = { 'shop.acme': '93.184.216.34' }
const ORIGIN = new URL('https://shop.acme/').hostname

SEEN.push(typeof window, typeof orivonIntegration, typeof console.warn, typeof setTimeout, typeof URL)
window.orivonIntegration.provide('NAMES_0_3', {
  async resolve (context, name) {
    calls += 1
    console.warn(`${name} asked ${String(calls)} times, origin ${ORIGIN}, seen ${SEEN.join()}`)
    return { ownerDefault: null, records: [{ type: 'ipv4', value: TABLE[name] ?? '0.0.0.0' }], provenance: { by: 'Classic', proven: false } }
  }
})
