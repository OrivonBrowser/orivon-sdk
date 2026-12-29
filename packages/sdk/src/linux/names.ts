// The names of the SDK's own display for Linux programs, which the plugin code carries under a name no npm package can have.

/** The key the display is held under among a project's plugins: a `/` with no scope is no package name. */
export const LINUX_NAME = 'orivon-sdk/linux'
/** The folder of a site that holds the display's files. */
export const LINUX_FOLDER = 'orivon-linux'
/** What the display's page imports from, by the person's name for it. */
export const PLUGINS_FOLDER_OF = (name: string, plugins: string): string => (name === LINUX_NAME ? LINUX_FOLDER : `${plugins}/${name}`)
