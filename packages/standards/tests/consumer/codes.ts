import type { Codes } from '@orivon/standards/codes'

type Resolve = Codes['NAMES_0_3']['resolve']

/** What `resolve` of `NAMES_0_3` takes and answers, from the standard itself. */
export const resolve: (...args: Resolve['args']) => Promise<Resolve['result']> = async () => ({
  ownerDefault: null,
  records: [{ type: 'ipv4', value: '93.184.216.34' }],
  provenance: { by: 'example', proven: false }
})

// @ts-expect-error: smtp is not a record type NAMES_0_3 lists
export const refused: Resolve['result'] = { ownerDefault: null, records: [{ type: 'smtp', value: 'mail.example' }], provenance: { by: 'example', proven: false } }
