// `import ... from 'electron'` for a project that does not install Electron, which a Web3site need not: orivon-sdk makes the module for the page.
// Opt in with `/// <reference types="orivon-sdk/types/electron" />` or `"types": ["orivon-sdk/types/electron"]` in the tsconfig. A project that
// installs `electron` leaves this out: its own types are the whole module. Covered: the members the examples of the Web3site pages call, which
// are `app` (`getPath`, `getName`, `getVersion`, `whenReady`), `clipboard` (`readText`, `writeText`), `dialog` (`showOpenDialog`,
// `showSaveDialog`, `showMessageBox`), `shell` (`openExternal`, `openPath`, `showItemInFolder`) and `safeStorage`.
declare module 'electron' {
  export type PathName = 'home' | 'appData' | 'userData' | 'sessionData' | 'temp' | 'exe' | 'module' | 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos' | 'logs' | 'crashDumps'

  export interface FileFilter { name: string, extensions: string[] }

  export interface OpenDialogOptions {
    title?: string
    defaultPath?: string
    buttonLabel?: string
    filters?: FileFilter[]
    properties?: Array<'openFile' | 'openDirectory' | 'multiSelections' | 'showHiddenFiles' | 'createDirectory' | 'promptToCreate' | 'noResolveAliases' | 'treatPackageAsDirectory' | 'dontAddToRecent'>
    message?: string
  }

  export interface OpenDialogReturnValue { canceled: boolean, filePaths: string[] }

  export interface SaveDialogOptions {
    title?: string
    defaultPath?: string
    buttonLabel?: string
    filters?: FileFilter[]
    message?: string
    nameFieldLabel?: string
  }

  export interface SaveDialogReturnValue { canceled: boolean, filePath: string }

  export interface MessageBoxOptions {
    message: string
    type?: 'none' | 'info' | 'error' | 'question' | 'warning'
    buttons?: string[]
    defaultId?: number
    cancelId?: number
    title?: string
    detail?: string
    checkboxLabel?: string
    checkboxChecked?: boolean
  }

  export interface MessageBoxReturnValue { response: number, checkboxChecked: boolean }

  export const app: {
    getPath (name: PathName): string
    getName (): string
    getVersion (): string
    whenReady (): Promise<void>
  }

  export const clipboard: {
    readText (): string
    writeText (text: string): void
  }

  export const dialog: {
    showOpenDialog (options: OpenDialogOptions): Promise<OpenDialogReturnValue>
    showSaveDialog (options: SaveDialogOptions): Promise<SaveDialogReturnValue>
    showMessageBox (options: MessageBoxOptions): Promise<MessageBoxReturnValue>
  }

  export const shell: {
    openExternal (url: string): Promise<void>
    openPath (path: string): Promise<string>
    showItemInFolder (fullPath: string): void
  }

  export const safeStorage: {
    isEncryptionAvailable (): boolean
    encryptString (plainText: string): Uint8Array
    decryptString (encrypted: Uint8Array): string
  }
}
