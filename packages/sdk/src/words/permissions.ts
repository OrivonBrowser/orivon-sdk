// The Permissions block that `start` and `build` print: a row for each permission the manifest holds, and the warnings beside
// it. A warning starts with the reason the Web3sites page gives for what detection cannot see, then says what to write in
// orivon.json instead. A key is named as the block and Orivon's refusal name it (`net.tcp.listen.network`), and said to go
// under capabilities in orivon.json.

/** The title of the block. */
export const PERMISSIONS_TITLE = 'Permissions'

/** What a permission lets the site do, as its row reads beside it. */
export const READS_HTTPS_CONNECT = 'connect securely to this server'
export const READS_TCP_CONNECT = 'connect to this server'
export const READS_TCP_LISTEN_LOCAL = 'accept connections on this device'
export const READS_TCP_LISTEN_NETWORK = 'accept connections from the local network'
export const READS_UDP_BIND_LOCAL = 'receive UDP messages on this device'
export const READS_UDP_BIND_NETWORK = 'receive UDP messages from the local network'
export const READS_UDP_SEND = 'send UDP messages to this server'
export const READS_UDP_DISCOVERY = 'find devices on the local network'
export const READS_OPEN_FILES = 'hold this many files open at once'
export const READS_PROGRAMS = 'run this many programs at once'
export const READS_THREADS = 'run this many threads at once'
export const READS_SHARED_MEMORY = 'use this many bytes of shared memory'
export const READS_FS = 'keep files in a private folder'
export const READS_FS_QUOTA = 'keep files in a private folder, up to this many bytes'
export const READS_SECRETS = 'encrypt its data with a key the system keeps'
export const READS_FETCH = 'load any address the browser can open'
export const READS_WEB_EMBED = 'show this site inside the page'
export const READS_CAMERA = 'use the camera'
export const READS_MICROPHONE = 'use the microphone'
export const READS_SCREEN = 'capture the screen'
export const READS_INTEGRATIONS_LIST = 'list the standards the browser supports'
export const READS_DEVICES_HID = 'use the USB devices this filter matches'
export const READS_PROTOCOLS = 'be offered links of this scheme'

/** `reads`, what the permission `value` is of lets the site do, where the value names every host: `*:*`, or `*` with a port. */
export const readsOfHosts = (reads: string, value: string): string => (value.startsWith('*:') ? reads.replace(/this server$/, 'any public address') : reads)

/** A connection whose host the code does not write; `example` is a pattern with the port when the code writes it. */
export const warnHost = (path: string, example: string): string =>
  `the host is not in the code, so detection declares nothing for this connection: add it to ${path} under capabilities in orivon.json, such as "${example}"`

/** A server, a socket or a connection whose port the code does not write. */
export const warnPort = (path: string, example: string): string =>
  `the port is not in the code, so detection declares nothing for it: add it to ${path} under capabilities in orivon.json, such as "${example}"`

/** An address made from parts: in a package, or in the project's own code from a template, a `+` or a `join`. */
export const warnBuiltAddress = (path: string): string =>
  `there is no whole address to read, since it is built from parts, so detection declares nothing for it: add what it reaches to ${path} under capabilities in orivon.json`

/** A server or a socket on a host the code does not write, which detection declares for this device. */
export const warnNetworkReach = (path: string, port: string): string =>
  `detection picks the narrower reach, this device only, when the host is not in the code: if the local network should reach it, add "${port}" to ${path}.network under capabilities in orivon.json`

/** A server or a socket on one host that is neither this device nor every interface. */
export const warnOneHost = (host: string, path: string, port: string): string =>
  `Orivon opens a port on this device or on every interface, never on ${host} alone, so detection declares nothing for it: pass "127.0.0.1" for this device only, or "0.0.0.0" for every interface and add "${port}" to ${path}.network under capabilities in orivon.json`

/** A `<webview>` whose address the code does not write. */
export const WARN_WEBVIEW = 'the site is not in the code, so detection declares nothing for this <webview>: add its origin to web.embed.origins under capabilities in orivon.json, such as "https://example.com"'

/** A file the code writes, or sizes, with a size it sets. */
export const QUOTA_UNSET = 'the site may write files and names no size (fs.quotaBytes under capabilities in orivon.json): without one, a program in a loop fills the person\'s disk. 1073741824 is 1 GiB; for a site that people use already, name more than they keep, since a person past the size can save nothing new'
export const WARN_QUOTA = 'a size is your decision, so detection asks for no set amount of disk space: to have one, add quotaBytes to fs under capabilities in orivon.json, such as 1073741824 for 1 GiB'

/** A module that main, the preload or a process loads by a name the code computes as it runs. */
export const WARN_COMPUTED_MODULE = 'the module\'s name is not in the code, so detection cannot see what it uses: add the permissions it needs to capabilities in orivon.json'

/** A `child_process.fork` whose script is not read: its path is not written out in the code (`null`), or the file is not among the project's (`path`, from the project's folder). */
export const warnForkScript = (path: string | null): string =>
  `the script cannot be read, so detection cannot see what it uses: ${path === null ? 'its path is not in the code' : `${path} is not a file of the project`}. Add the permissions it needs to capabilities in orivon.json`

/** What a permission's row reads when the script that asks for it is one `child_process.fork` starts, at `file` and `line`. */
export const readsForked = (reads: string, file: string, line: number): string => `${reads}, in a script that ${file}:${String(line)} forks`

/** A React Router project whose routes file holds a route that is not a file name written out, which detection would have to run the file to know. */
export const detectionRoutesUnread = (file: string): string =>
  `detection does not run ${file}, and this route is not a file name written out in it, so it found no permission: the manifest's capabilities are the ones orivon.json declares`

/** A Parcel project whose entry is a pattern, which detection does not expand. */
export const detectionEntryUnread = (entry: string): string =>
  `detection does not expand the pattern '${entry}', so it found no permission: the manifest's capabilities are the ones orivon.json declares`
