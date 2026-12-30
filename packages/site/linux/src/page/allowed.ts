// A site whose person refused it a place for files cannot run a program that has them: every file call of the program,
// /tmp too, fails with "Permission denied" and most programs then die without saying why. So it is not started.

import { readdir } from 'node:fs/promises'

export const FILES_REFUSED = 'The program was not started: this site was not allowed to store files on this device. Allow that for the site, then reload the page.'

/** True where the browser refuses the site's files; any other answer of the folder is for the program to see. */
export async function filesRefused (folder: string, look: (path: string) => Promise<unknown> = readdir): Promise<boolean> {
  try {
    await look(folder)
    return false
  } catch (error) {
    const code = (error as { code?: string }).code
    return code === 'denied' || code === 'EACCES' || code === 'EPERM'
  }
}
