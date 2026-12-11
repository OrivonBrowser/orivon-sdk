// The one watch of a folder and everything below it, kept by `start`, `dev` and the adapters while they run. On Linux it is one
// watch of each folder, and the system names on a folder's watch each entry of it that is made, written, moved or removed: a file
// saved by rename (a new file moved over it, as `sed -i` and editors that save safely do) is named, and so is every write after it.
// Node's recursive watch on Linux watches each file by itself on some versions (22.18 and 24.11 among them) and names nothing more
// of a file once it was replaced that way. A folder made or moved in is watched with what it holds, one replaced by another is
// watched again, and one removed or moved out is let go. A symbolic link is named when what it points to changes, as Node's watch
// names it, and that is watched again at each change, since it may have been replaced. On macOS and Windows, which watch a tree
// themselves, and on any other system, it is Node's recursive watch.
import { lstatSync, readdirSync, watch } from 'node:fs'
import type { Dirent, FSWatcher, Stats } from 'node:fs'
import { join, relative, sep } from 'node:path'

/** A watch of a folder and everything below it. */
export interface TreeWatch {
  /** Ends the watch: nothing is named after it. */
  close: () => void
}

/** A name the system gave, joined with `/` whatever separator it used. */
const slashed = (name: string): string => name.split(sep).join('/')

/** Whether `error` says that an entry was gone before it could be watched or read. */
const isGone = (error: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')

/**
 * Watches `dir` and everything below it until closed, as `platform` watches (this system by default), and calls `changed` with the
 * path of each entry an event names, relative to `dir` and joined with `/`, or null when the system does not say which. Each event
 * is passed on once; the path it names may be one that is gone by then, such as the file a save by rename wrote first. Throws as
 * `fs.watch` does when `dir`, or a folder below it, cannot be watched; a folder that appears later and cannot be is said to `failed`.
 */
export function watchTree (dir: string, changed: (name: string | null) => void, failed: (error: Error) => void = () => undefined, platform: NodeJS.Platform = process.platform): TreeWatch {
  if (platform !== 'linux') {
    const watcher = watch(dir, { recursive: true }, (_event, name) => { changed(name === null ? null : slashed(name)) })
    watcher.on('error', failed)
    return { close: () => { watcher.close() } }
  }
  return watchFolders(dir, changed, failed)
}

/** One watch of each folder below `root`, each kept with the inode it watches, and one of what each symbolic link points to. */
function watchFolders (root: string, changed: (name: string | null) => void, failed: (error: Error) => void): TreeWatch {
  const folders = new Map<string, { watcher: FSWatcher, ino: number }>()
  const links = new Map<string, FSWatcher>()
  let closed = false
  const say = (path: string): void => { changed(slashed(relative(root, path))) }

  /** Lets go of the watches of `path` and of everything below it. */
  const forget = (path: string): void => {
    const below = `${path}${sep}`
    for (const [held, folder] of folders) {
      if (held !== path && !held.startsWith(below)) continue
      folder.watcher.close()
      folders.delete(held)
    }
    for (const [held, watcher] of links) {
      if (held !== path && !held.startsWith(below)) continue
      watcher.close()
      links.delete(held)
    }
  }

  /** Watches what the symbolic link at `path` points to, and again at each change of it; a link that points nowhere is named by its folder alone. */
  const follow = (path: string): void => {
    links.get(path)?.close()
    links.delete(path)
    try {
      const watcher = watch(path, () => {
        if (closed || links.get(path) !== watcher) return
        say(path)
        follow(path)
      })
      watcher.on('error', () => undefined)
      links.set(path, watcher)
    } catch {
      // Nothing is there to watch: the link itself is still named by the watch of its folder.
    }
  }

  /** Watches the folder at `path`, each folder below it and each link there; with `fresh`, names every entry found, which is new to the tree. */
  const arm = (path: string, fresh: boolean): void => {
    let entries: Dirent[]
    try {
      // The inode is read first: a folder replaced before its watch starts is then seen as replaced at the next event that names it.
      const { ino } = lstatSync(path)
      const watcher = watch(path, (_event, name) => { heard(path, watcher, name) })
      watcher.on('error', failed)
      folders.set(path, { watcher, ino })
      entries = readdirSync(path, { withFileTypes: true })
    } catch (error) {
      if (path === root || !isGone(error)) throw error
      forget(path)
      return
    }
    for (const entry of entries) {
      const child = join(path, entry.name)
      if (fresh) say(child)
      if (entry.isDirectory()) arm(child, fresh)
      else if (entry.isSymbolicLink()) follow(child)
    }
  }

  /** What the watch of `folder` said of its entry `name`: passed on, and the watches below it made or let go to match the entry now. */
  const heard = (folder: string, watcher: FSWatcher, name: string | null): void => {
    if (closed || folders.get(folder)?.watcher !== watcher) return
    if (name === null) {
      changed(null)
      return
    }
    const path = join(folder, name)
    let now: Stats | undefined
    try {
      now = lstatSync(path, { throwIfNoEntry: false })
    } catch {
      now = undefined
    }
    const known = folders.get(path)
    // A folder that is still the one watched names its own entries: what its parent says of it adds nothing.
    if (known !== undefined && now?.isDirectory() === true && now.ino === known.ino) return
    if (known !== undefined || links.has(path)) forget(path)
    say(path)
    if (now?.isDirectory() === true) {
      try {
        arm(path, true)
      } catch (error) {
        failed(error as Error)
      }
    } else if (now?.isSymbolicLink() === true) {
      follow(path)
    }
  }

  const close = (): void => {
    closed = true
    for (const { watcher } of folders.values()) watcher.close()
    for (const watcher of links.values()) watcher.close()
    folders.clear()
    links.clear()
  }
  try {
    arm(root, false)
  } catch (error) {
    close()
    throw error
  }
  return { close }
}
