// What the sync asks of the tree of an Orivon commit rather than of one file's text: whether a folder is there.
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
