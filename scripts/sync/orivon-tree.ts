// What the sync asks of the tree of an Orivon commit rather than of one file's text: whether a folder is there, and which version its package.json pins a package to.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { SyncError } from './sync-error.ts'

const execGit = promisify(execFile)

/** Whether `directory` holds anything at `commit` of the checkout, read from the commit and never from a working tree. */
export async function hasDirectory (checkout: string, commit: string, directory: string): Promise<boolean> {
  try {
    const listed = await execGit('git', ['-C', checkout, 'ls-tree', '--name-only', commit, '--', directory], { encoding: 'utf8' })
    return listed.stdout.trim() !== ''
  } catch (error) {
    const failed = error as { stderr?: string, message: string }
    throw new SyncError(`git ls-tree ${commit} ${directory} failed in ${checkout}: ${(failed.stderr ?? failed.message).trim()}`)
  }
}

const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

/**
 * The version `package.json` at `commit` pins `name` to, in its `dependencies` or, since the browser bundles its libraries and
 * lists them as development dependencies, in its `devDependencies`. Only an exact version counts: a range names no
 * single version, and this repository asks the package the browser asks, at the browser's version.
 */
export async function pinnedVersion (checkout: string, commit: string, name: string): Promise<string> {
  let text: string
  try {
    text = (await execGit('git', ['-C', checkout, 'show', `${commit}:package.json`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })).stdout
  } catch (error) {
    const failed = error as { stderr?: string, message: string }
    throw new SyncError(`git show ${commit}:package.json failed in ${checkout}: ${(failed.stderr ?? failed.message).trim()}`)
  }
  let manifest: { dependencies?: Record<string, unknown>, devDependencies?: Record<string, unknown> }
  try {
    manifest = JSON.parse(text) as typeof manifest
  } catch {
    throw new SyncError(`package.json at ${commit} of ${checkout} is not valid JSON`)
  }
  const version = manifest.dependencies?.[name] ?? manifest.devDependencies?.[name]
  if (typeof version !== 'string' || !EXACT_VERSION.test(version)) {
    throw new SyncError(`package.json at ${commit} of ${checkout} does not pin "${name}" to one exact version in its dependencies or devDependencies (it says ${JSON.stringify(version)}): the compatibility table records the version the browser asks it at`)
  }
  return version
}
