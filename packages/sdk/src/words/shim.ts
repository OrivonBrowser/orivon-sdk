// What the SDK says when it cannot find the shim that serves a site's Node and Electron modules.
import { shown } from './shared.ts'

export const shimRootNotShim = (variable: string, folder: string): string => `${variable} names ${shown(folder)}, which has no package.json named "@orivon/shim": name the folder of that package`
export const shimNotInstalled = (variable: string): string => `@orivon/shim is not installed: run npm install in the project that holds the SDK, or set ${variable} to a folder of that package`
