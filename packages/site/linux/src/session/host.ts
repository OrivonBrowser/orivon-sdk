// What the session bus's services ask of the browser. The page gives it (page/host.ts); across a Worker boundary it
// travels over a port (remote.ts). Nothing here reaches the person's data but what they chose.

export interface FileFilter {
  name: string
  /** Lower case, without the dot. Empty: any file. */
  extensions: string[]
}

export interface OpenFilesRequest { title: string, multiple: boolean, directory: boolean, filters: FileFilter[] }
export interface SaveFileRequest { title: string, name: string, filters: FileFilter[] }
export interface SaveFilesRequest { title: string, names: string[] }

export interface Notice { id: string, title: string, body: string, actions: { id: string, label: string }[] }
export type NoticeEvent = { type: 'clicked' } | { type: 'closed' } | { type: 'refused' }

export interface Settings {
  /** 0 no preference, 1 dark, 2 light: the portal's numbers. */
  colorScheme: 0 | 1 | 2
  accent?: [number, number, number]
  highContrast: boolean
  reducedMotion: boolean
  font: string
  monospaceFont: string
  textScale: number
}

/** A path answered is one of the program's own: what the person chose, and nothing else. */
export interface SessionHost {
  /** `undefined`: the person cancelled. */
  openFiles: (request: OpenFilesRequest, signal: AbortSignal, program: number) => Promise<string[] | undefined>
  saveFile: (request: SaveFileRequest, signal: AbortSignal, program: number) => Promise<string | undefined>
  saveFiles: (request: SaveFilesRequest, signal: AbortSignal, program: number) => Promise<string[] | undefined>
  /** `false`: the address was not opened. `program` is who asks, 0 where unknown. */
  openUri: (uri: string, signal: AbortSignal, program: number) => Promise<boolean>
  notify: (notice: Notice, told: (event: NoticeEvent) => void) => void
  closeNotification: (id: string) => void
  /** Keeps the screen awake until the answered function is called. */
  keepAwake: () => () => void
  settings: () => Settings
  onSettings: (listener: (settings: Settings) => void) => void
  /** Whether this computer has a network at all, and word when that changes. Left out: it has one. */
  network?: { online: () => boolean, onChange: (listener: () => void) => void }
}
