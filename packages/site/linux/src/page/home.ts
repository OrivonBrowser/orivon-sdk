// The folders every desktop of Linux makes in a home before a program runs. A program that makes only its own below them
// (`mkdir ~/.config/name`, with no parents) would else keep no setting from visit to visit.

import { mkdir } from 'node:fs/promises'

const FOLDERS = ['.config', '.local/share', '.cache']

/** Makes them where the home is kept. One that cannot be made is for the program to see, as a full disk is. */
export async function furnish (home: string, make: (path: string, options: { recursive: true }) => Promise<unknown> = mkdir): Promise<void> {
  for (const folder of FOLDERS) await make(`${home}/${folder}`, { recursive: true }).catch(() => {})
}
