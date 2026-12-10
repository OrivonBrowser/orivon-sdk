// A project that does not install Electron, and writes the calls the pages show.
/// <reference types="orivon-sdk/types/electron" />
import { app, clipboard, dialog, safeStorage, shell } from 'electron'

export async function open (): Promise<string | undefined> {
  const picked = await dialog.showOpenDialog({ properties: ['openFile'] })
  return picked.canceled ? undefined : picked.filePaths[0]
}
export const copy = (text: string): void => clipboard.writeText(text)
export const folder: string = app.getPath('userData')
export const away = (url: string): Promise<void> => shell.openExternal(url)
export const sealed: boolean = safeStorage.isEncryptionAvailable()
