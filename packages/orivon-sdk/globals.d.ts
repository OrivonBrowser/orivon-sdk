// `window.orivon`, `window.orivonIntegration` and the global `orivon`, as the contracts declare them: each possibly `undefined`, since in any other
// browser it is. Types only: nothing here runs. The contracts' own entry brings the declarations with it, so naming it is all this file does.
// A page that must call `orivon` without a check imports it: `import { orivon } from 'orivon-sdk'`.
import type {} from '@orivon/contracts'
