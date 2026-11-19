// The version of this package, written into `out/pack.json` so a CAR names the tool that made it.
import own from '../package.json' with { type: 'json' }

export const SDK_VERSION: string = own.version
