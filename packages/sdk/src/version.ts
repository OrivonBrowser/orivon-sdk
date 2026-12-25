// The version of this package, written into `out/pack.json` so a CAR names the tool that made it, and whether it is a package
// npm installed, which the update check asks.
import own from '../package.json' with { type: 'json' }

export const SDK_VERSION: string = own.version
/** False in a clone, whose `package.json` is private and so never on npm; true in a package npm installed, staged without that field. */
export const SDK_PUBLISHED: boolean = own.private !== true
