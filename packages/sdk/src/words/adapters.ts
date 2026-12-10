// What the adapters say while they start or build a framework's project.
import { shown } from './shared.ts'

/** The shim's own sentence for a Node built-in it has no module for, as its bundler plugin says it. */
export const adaptersUnmapped = (specifier: string): string => `'${specifier}' is a Node builtin the Orivon shim has no module for`
export const adaptersShimNotBuilt = (folder: string): string => `the shim at ${shown(folder)} has no compiled modules (no dist/aliases.json): install a version of @orivon/shim that ships them, or run its build`
export const adaptersShimNoFile = (specifier: string, folder: string): string => `the shim at ${shown(folder)} names ${shown(specifier)} and has no file for it: its package is incomplete`
export const adaptersNoVite = 'this project is built with Vite, and vite is not installed in it: run npm install here, or add "build" and "start" commands to orivon.json'
export const adaptersViteUnreadable = (reason: string): string => `the vite installed in this project could not be loaded: ${reason}`
export const adaptersBuilding = (tool: string, version: string): string => `> ${tool} ${version} build`
export const adaptersFailed = (tool: string, reason: string): string => `${tool} stopped: ${reason}`
export const adaptersNoAddress = (tool: string): string => `${tool} started and names no port it listens on`
export const adaptersNoCommand = (key: string): string => `orivon.json names no ${key} command for this project, and its framework has none the SDK runs`
export const adaptersNothingToMake = 'is a folder of files as it is: there is nothing to start or build'
