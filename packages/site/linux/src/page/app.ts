// The `app.json` a site of a Linux program holds: which program it was built with and what it is started with.

import type { ProgramFile, ProgramOptions, ProgramPack } from './display.js'

export interface AppFile {
  program: string
  /** A gzip copy of the program, for a server that does not compress it. */
  gzip?: string
  /** The site holds the gzip copy alone. */
  gzipOnly?: boolean
  sha256: string
  argv0: string
  args: string[]
  env: Record<string, string>
  cwd: string
  files: ProgramFile[]
  /** The bytes of the program, where `argv0` is the path it has among its files. */
  itself?: number
  packs?: ProgramPack[]
  ahead?: string[]
}

export const APP_FILE = '/orivon-linux/app.json'

/** A program of this site: a path from its root, never an address of another host (`//host/...`). */
const OF_THE_SITE = /^(?:\/[\w.-]+)+\.wasm$/

const HEAD_MS = 5000

/**
 * Whether the server sends the program as it lies. The host would then ask for the program, and drop it for the gzip copy
 * once the answer's headers say so, with part of it already on the way: asked here with no body, it asks for one of them.
 * The copy has to be there: a site may have been published without it. This saves traffic and no more, so a server that
 * does not answer is not waited for: the program would never start, with nothing said.
 */
async function onlyTheCopy (program: string, gzip: string): Promise<boolean> {
  const signal = AbortSignal.timeout(HEAD_MS)
  const head = async (path: string): Promise<Response | undefined> => await fetch(path, { method: 'HEAD', signal }).catch(() => undefined)
  const answer = await head(program)
  return answer?.ok === true && !answer.headers.has('content-encoding') && (await head(gzip))?.ok === true
}

/** What `spawn` is given to start the site's program. */
export async function appOf (): Promise<{ program: string, args: string[], options: ProgramOptions }> {
  const answer = await fetch(APP_FILE)
  if (!answer.ok) throw new Error(`${APP_FILE} is missing: add "linux": { "program": "program/app.wasm" } to orivon.json and run orivon-sdk build again`)
  const app = await answer.json() as AppFile
  const { program } = app
  if (!OF_THE_SITE.test(program)) throw new Error(`${APP_FILE} names no program of this site: run orivon-sdk build again`)
  // `orivon-sdk linux record` asks which files a start reads.
  const record = new URLSearchParams(location.search).has('orivon-files-log')
  const env = { ...app.env, ...(record ? { ORIVON_FILES_LOG: '1' } : {}) }
  const ahead = record || app.ahead === undefined ? {} : { ahead: app.ahead }
  const itself = app.itself === undefined ? [] : [{ path: app.argv0, url: program, sha256: app.sha256, size: app.itself, executable: true }]
  const gzipOnly = app.gzipOnly === true || (app.gzip !== undefined && await onlyTheCopy(program, app.gzip))
  const options: ProgramOptions = { sha256: app.sha256, ...(app.gzip === undefined ? {} : { gzip: app.gzip }), ...(gzipOnly ? { gzipOnly: true } : {}), argv0: app.argv0, env, cwd: app.cwd, files: [...app.files, ...itself], ...(app.packs === undefined ? {} : { packs: app.packs }), ...ahead }
  return { program, args: app.args, options }
}
