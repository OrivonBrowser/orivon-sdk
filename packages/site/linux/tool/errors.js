// @ts-check
/** A failure with words for the person: what happened and what to do. Nothing of the tool ends the process. */
export class LinuxError extends Error {
  /** @param {string} message @param {ErrorOptions} [options] */
  constructor (message, options) {
    super(message, options)
    this.name = 'LinuxError'
  }
}
