import { defineIntegration, refuse, log, progress } from './vendor/orivon-integration.js'
import { NAMES, NAMESPACE, OPERATOR } from './names.js'

const NAME = new RegExp(`^([a-z0-9-]{1,63})\\${NAMESPACE}$`)

defineIntegration({
  {{codes}}: {
    async resolve (context, name) {
      const match = NAME.exec(name)
      if (match === null) throw refuse('invalid', `not a ${NAMESPACE} name`)
      const label = match[1]
      progress(context, `Looking up ${name}`)
      if (!Object.hasOwn(NAMES, label)) return { ownerDefault: null, records: [], provenance: { by: OPERATOR, proven: false } }
      const records = NAMES[label]
      if (!Array.isArray(records)) {
        log.warn(`names.js holds no list of records for ${label}`)
        throw refuse('unavailable', 'the table has no answer for this name')
      }
      return { ownerDefault: null, records, provenance: { by: OPERATOR, proven: false } }
    }
  }
}, { id: 'names' })
