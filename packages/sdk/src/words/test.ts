// What `test` prints.
import { counted, list, shown } from './shared.ts'
import { LOAD_FOLDER, NO_UNPACKED } from './folder.ts'

export const testNoIntegrations = 'this project has no integration to test: its manifest declares none'
export const testNoUsableIntegrations = 'the manifest declares integrations and none of them has an id to test: run orivon-sdk check'
export const testUnknownEntry = (id: string, ids: readonly string[]): string => `${shown(id)} is no integration of the manifest, which declares ${list(ids.map((one) => shown(one)), 'none')}`
export const testUnknownCode = (code: string, codes: readonly string[]): string => `no integration to test provides ${shown(code)}; they provide ${list(codes, 'no code')}`
export const testCodeLine = (id: string, code: string, passed: number, skipped: number): string => `${id} · ${code}: ${counted(passed, 'vector')} passed, ${String(skipped)} skipped`
export const testNoStandard = (id: string, code: string): string => `${id} · ${code}: no standard of that code is held here to test it against, skipped`
export const testNoCodes = (id: string): string => `${id}: its page loads, and it provides no code to test`
export const testComponent = (id: string, developerMode: boolean): string =>
  `${id}: component, ${developerMode ? `${LOAD_FOLDER}, to test it` : `which only the browser runs, and ${NO_UNPACKED}`}`
export const testNothingToRun = (id: string, hosting: string): string => `${id}: ${hosting}, nothing to run`
export const testNoPage = (id: string): string => `${id}: it is hosted as a page and names no entry to load`
export const testTypeUnknown = (id: string, type: unknown, target: string): string => `${id}: type ${shown(type)} is not one ${target} knows, so there is nothing to run`
export const testLoadFailed = (id: string, page: string, reason: string, place: string | undefined): string => `${id}: ${page} failed to load: ${reason}${place === undefined ? '' : ` (${place})`}`
export const testRunFailed = (id: string, code: string, reason: string): string => `${id} · ${code}: the vectors could not be run: ${reason}`
export const testLog = (level: string, text: string): string => `  ${level}: ${text}`
export const testStandardRefused = (id: string, refusal: string): string => `${id}: ${refusal}`
export const testSummary = (integrations: number, codes: number, passed: number, skipped: number, failures: number): string =>
  `${counted(integrations, 'integration')} · ${counted(codes, 'code')} tested · ${counted(passed, 'vector')} passed, ${String(skipped)} skipped · ${counted(failures, 'failure')}`
export const TEST_SKIPPED_NOTE = 'Skipped vectors are the ones that need the real network, which the browser leaves out when it installs an integration (--live runs them), and the ones the browser answers itself.'
