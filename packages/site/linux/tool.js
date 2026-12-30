// @ts-check
// Building a Linux program for a page: what `orivon-sdk` calls. Nothing here ends the process: a failure is a LinuxError
// whose message is for the person, and progress goes to `say`.
export { LinuxError } from './tool/errors.js'
export { systemOf, setsOf, olderOf, kindFor } from './tool/detect.js'
export { SETS } from './tool/sets.js'
export { buildProgram, forThisComputer } from './tool/build.js'
export { ensureKit } from './tool/kit.js'
export { ensureRuntime } from './tool/runtime.js'
export { addLibs, listLibs, environment, pkgConfig, copyData } from './tool/libs.js'
export { record } from './tool/record.js'
