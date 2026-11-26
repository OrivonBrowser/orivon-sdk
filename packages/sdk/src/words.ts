// Every sentence the command line prints is here, in one file for each family of them, and nothing else in src/ holds a
// sentence. The words are the browser's own where the browser has them (its manifest loader and its install plan), so a
// developer reads the same refusal in the terminal that the browser would give. A path argument such as `integrations[0]`
// says where. This file is the one the rest of src/ imports them from.
export { counted, orList, shown } from './words/shared.ts'
export * from './words/build.ts'
export * from './words/bundle.ts'
export * from './words/check.ts'
export * from './words/cli.ts'
export * from './words/config.ts'
export * from './words/dev.ts'
export * from './words/dev-proxy.ts'
export * from './words/doctor.ts'
export * from './words/folder.ts'
export * from './words/init.ts'
export * from './words/integration.ts'
export * from './words/listing.ts'
export * from './words/manifest.ts'
export * from './words/pages.ts'
export * from './words/preview.ts'
export * from './words/reach.ts'
export * from './words/test.ts'
