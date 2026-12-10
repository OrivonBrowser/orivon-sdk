// The Permissions block that `start` and `build` print: a row for each permission the detection found, and the warnings beside it.

/** The title of the block. */
export const PERMISSIONS_TITLE = 'Permissions'

/** What a permission lets the site do, as its row reads beside it. */
export const READS_FS = 'keep files in a private folder'
export const READS_TCP_LISTEN_LOCAL = 'accept connections on this device'

/** A server's `listen` whose port the code does not write: detection declares nothing for it. */
export const LISTEN_PORT_UNKNOWN = 'this server listens on a port that is not written in the code, so it is not declared: add the port to capabilities.net.tcp.listen in orivon.json'
