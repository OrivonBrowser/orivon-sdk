// What a person does in Orivon to load a folder, in the words of the browser's own screens.

/** The words of the browser's own screens that the steps name: one edit here when a screen is renamed. */
export const ORIVON_SETTING_PATH = 'Settings > Developer'
export const ORIVON_SETTING = 'Unpacked integrations'
export const ORIVON_UNPACKED_VIEW = 'Integrations > Unpacked'
export const ORIVON_ADD_FOLDER = 'Add folder...'
export const ORIVON_RELOAD = 'Reload'
export const ORIVON_CARD_HASH_LABEL = 'Bundle'

/** What a person does in an Orivon that loads a folder, as one clause. */
export const LOAD_FOLDER = `turn on "${ORIVON_SETTING}" (${ORIVON_SETTING_PATH}), then ${ORIVON_UNPACKED_VIEW} > ${ORIVON_ADD_FOLDER}`
/** What is true of an Orivon that does not, as one clause. */
export const NO_UNPACKED = 'the targeted Orivon has no Unpacked integrations: orivon-sdk dev --recipe prints the from-source steps'
