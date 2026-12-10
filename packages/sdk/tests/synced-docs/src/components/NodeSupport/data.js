// How well each Node and Electron function works in a Web3site. One source for every layout of
// the "Supported functions" page.
//
// Node: measured against Node 24.11.1. To refresh: ~/Documents/orivon-node-support/node-support.md
// says how the lists are made.
// Electron: read from the `electron` table of Orivon's compatibility matrix (orivon-mvp,
// docs/planning/compatibility/table-2b-electron.md), which follows Electron 44's typings.
// A row is [status, 'names, comma separated', 'note'].

export const NODE_VERSION = '24.11.1';
export const ELECTRON_VERSION = '44';

// Order matters: it is the order of the legend, the bars and the lists.
export const STATUSES = [
  {key: 'full', label: 'Full', means: 'Works as it does in Node or Electron.'},
  {key: 'partial', label: 'Partial', means: 'Works, with a limit you will hit. The note says which.'},
  {key: 'different', label: 'Different', means: 'Runs without an error, but not the way Node or Electron does it.'},
  {key: 'security', label: 'Security', means: 'Works, but something other than your code, Node or Electron does the sensitive part. Read the note before you rely on it.'},
  {key: 'none', label: 'Unsupported', means: 'Throws a clear error, reads undefined, or does nothing.'},
];

const SYNC_PAGE = 'Works on the page, where a single read or write over 2 MiB is refused. In a Worker it needs `crossOriginIsolated`.';
const SYNC_WORKER = 'Works only in a Worker of a site whose manifest sets `crossOriginIsolated`.';
const STAT = 'Only `size`, `mtime`, `isFile` and `isDirectory` are real. Every other field is a fixed value.';
const JS_CRYPTO = 'Runs as JavaScript in the page, not as OpenSSL. Do not assume constant-time behaviour with a secret key.';

export const MODULES = [
  {
    name: 'fs',
    about: 'Files in the site’s private folder',
    rows: [
      ['full', 'access, appendFile, close, copyFile, cp, fsync, ftruncate, mkdir, mkdtemp, open, readFile, realpath, rename, rm, rmdir, unlink, write, writeFile', ''],
      ['partial', 'accessSync, appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, unlinkSync, writeFileSync', SYNC_PAGE],
      ['partial', 'openSync, closeSync, readSync, writeSync, fstatSync, fchmodSync, copyFileSync, mkdtempSync', SYNC_WORKER],
      ['partial', 'read', 'Only the five-argument form works.'],
      ['different', 'stat, lstat, fstat', STAT],
      ['different', 'readdir', 'Ignores `recursive`, and `withFileTypes` can report the wrong kind under heavy use.'],
      ['different', 'watch', 'Sees only the writes your own site made.'],
      ['different', 'chmod, fchmod', 'Check their arguments, then do nothing.'],
      ['different', 'readlink', 'Always answers as a disk with no links would.'],
      ['different', 'createReadStream, createWriteStream', 'Ignore `highWaterMark` and `autoClose`.'],
      ['none', 'chown, fchown, lchown, chownSync, fchownSync, lchownSync', 'Ownership.'],
      ['none', 'link, symlink, linkSync, symlinkSync', 'Links.'],
      ['none', 'utimes, futimes, lutimes, utimesSync, futimesSync, lutimesSync', 'File times.'],
      ['none', 'truncate, truncateSync, ftruncateSync, fsyncSync, fdatasync, fdatasyncSync, cpSync, exists, glob, globSync, opendir, opendirSync, readv, readvSync, writev, writevSync, statfs, statfsSync, watchFile, unwatchFile, openAsBlob, mkdtempDisposableSync', ''],
      ['none', 'Dir, Dirent, Stats, ReadStream, WriteStream, FileReadStream, FileWriteStream, Utf8Stream', 'Classes.'],
    ],
  },
  {
    name: 'fs/promises',
    about: 'The promise forms of fs',
    rows: [
      ['full', 'access, appendFile, copyFile, cp, mkdir, mkdtemp, readFile, realpath, rename, rm, rmdir, unlink, writeFile', ''],
      ['partial', 'open', 'The `FileHandle` lacks `readLines` and 6 more methods.'],
      ['different', 'stat, lstat', STAT],
      ['different', 'readdir', 'Ignores `recursive`, and `withFileTypes` can report the wrong kind under heavy use.'],
      ['different', 'watch', 'Sees only the writes your own site made.'],
      ['different', 'chmod, lchmod', 'Check their arguments, then do nothing.'],
      ['different', 'readlink', 'Always answers as a disk with no links would.'],
      ['none', 'chown, lchown, link, symlink, utimes, lutimes, truncate, glob, opendir, statfs, mkdtempDisposable', 'A named import of one of these fails the build.'],
    ],
  },
  {
    name: 'path',
    about: 'Also path/posix',
    rows: [
      ['full', 'basename, dirname, extname, isAbsolute, join, normalize, parse, relative, resolve, toNamespacedPath', ''],
      ['different', 'format', 'Drops the dot when `ext` has none.'],
      ['none', 'matchesGlob', 'So is every `path.win32` function.'],
    ],
  },
  {
    name: 'net',
    about: 'TCP sockets and servers',
    rows: [
      ['full', 'isIPv4, isIPv6', ''],
      ['partial', 'connect, createConnection, Socket, Stream', 'IPv4 only. The source-address, `family` and `lookup` options are ignored, there are no Unix sockets, and 29 newer stream members are `undefined`.'],
      ['partial', 'createServer, Server', 'The port must be 1024 or higher and declared in the manifest. Binds only loopback or every interface.'],
      ['different', 'isIP', 'Differs from Node on a few unusual inputs.'],
      ['none', 'BlockList, SocketAddress, getDefaultAutoSelectFamily, setDefaultAutoSelectFamily, getDefaultAutoSelectFamilyAttemptTimeout, setDefaultAutoSelectFamilyAttemptTimeout', ''],
    ],
  },
  {
    name: 'http',
    about: 'An HTTP client and a server',
    rows: [
      ['full', 'IncomingMessage, OutgoingMessage, ServerResponse, validateHeaderName, validateHeaderValue', ''],
      ['security', 'request, get, Agent, ClientRequest', 'Proxy agents have no effect: a request you meant to send through a proxy goes straight out. Also one connection per request, no pooling, and trailers come back empty.'],
      ['different', 'createServer, Server', 'Pipelined requests wait. After `close()` the port keeps accepting connections and then drops them.'],
      ['none', 'WebSocket, CloseEvent, MessageEvent, setMaxIdleHTTPParsers', ''],
    ],
  },
  {
    name: 'https',
    about: 'The HTTP client over TLS',
    rows: [
      ['security', 'request, get, Agent', 'The browser makes the TLS connection, not your code: see `tls.connect`. The `http` client’s limits apply too.'],
      ['none', 'createServer, Server', 'There is no TLS server.'],
    ],
  },
  {
    name: 'tls',
    about: 'TLS connections',
    rows: [
      ['full', 'checkServerIdentity', ''],
      ['security', 'connect, TLSSocket', 'The browser runs the handshake and checks the certificate, not your code. `minVersion` and `ciphers` are dropped silently, so a pin such as `minVersion: \'TLSv1.3\'` is not enforced. STARTTLS does not work, and `getCipher`, `exportKeyingMaterial` and 14 more members are `undefined`.'],
      ['none', 'createServer, Server, createSecureContext, SecureContext, convertALPNProtocols, getCACertificates, setDefaultCACertificates, getCiphers', ''],
    ],
  },
  {
    name: 'http2',
    about: '',
    rows: [
      ['none', 'connect, createServer, createSecureServer, Http2ServerRequest, Http2ServerResponse, getDefaultSettings, getPackedSettings, getUnpackedSettings, performServerHandshake', 'The module itself loads, so a library that only reads its constants still works.'],
    ],
  },
  {
    name: 'dgram',
    about: 'UDP sockets',
    rows: [
      ['different', 'createSocket, Socket', '`udp6` gives an IPv4 socket, and a send your permissions refuse is dropped silently. No multicast or broadcast, and `connect` and `setTTL` are missing.'],
    ],
  },
  {
    name: 'dns',
    about: 'Also dns/promises',
    rows: [
      ['different', 'lookup', 'The host must be in a permission you hold. Private and loopback answers are filtered out.'],
      ['none', 'Resolver, resolve, reverse, lookupService, resolve4, resolve6, resolveAny, resolveCaa, resolveCname, resolveMx, resolveNaptr, resolveNs, resolvePtr, resolveSoa, resolveSrv, resolveTlsa, resolveTxt, getServers, setServers, getDefaultResultOrder, setDefaultResultOrder', ''],
    ],
  },
  {
    name: 'crypto',
    about: 'Hashes, ciphers, keys and random values',
    rows: [
      ['full', 'randomBytes, randomFill, randomFillSync, randomInt, randomUUID, getRandomValues', 'The platform’s own random source.'],
      ['full', 'pbkdf2, getHashes, getCiphers', ''],
      ['partial', 'Hash, Hmac, createHash, createHmac', 'JavaScript, 10 to 55 times slower than Node. Works for md5, sha1, sha224, sha256, sha384, sha512 and ripemd160; the digests match Node’s.'],
      ['partial', 'pbkdf2Sync', 'JavaScript, about 40 times slower than Node. The callback form, `pbkdf2`, runs natively.'],
      ['security', 'Cipheriv, Decipheriv, createCipheriv, createDecipheriv', JS_CRYPTO + ' Only the common ciphers work (AES in CBC, CTR, CFB, OFB and GCM, and triple DES), and single DES is accepted although Node refuses it.'],
      ['security', 'Sign, Verify, createSign, createVerify', JS_CRYPTO + ' ECDSA signatures are deterministic, so their bytes differ from Node’s. RSA-PSS and the `ieee-p1363` encoding are not supported.'],
      ['security', 'DiffieHellman, DiffieHellmanGroup, createDiffieHellman, createDiffieHellmanGroup, getDiffieHellman, createECDH', JS_CRYPTO + ' `createECDH` has 6 curves, secp256k1 and P-256 among them.'],
      ['security', 'publicEncrypt, publicDecrypt, privateEncrypt, privateDecrypt', JS_CRYPTO],
      ['none', 'timingSafeEqual', 'Bring your own constant-time comparison.'],
      ['none', 'KeyObject, createPrivateKey, createPublicKey, createSecretKey, generateKey, generateKeySync, generateKeyPair, generateKeyPairSync', 'Keys.'],
      ['none', 'scrypt, scryptSync, hkdf, hkdfSync, argon2, argon2Sync', 'Key derivation.'],
      ['none', 'generatePrime, generatePrimeSync, checkPrime, checkPrimeSync', 'Primes.'],
      ['none', 'hash, sign, verify, diffieHellman', 'One-shot calls.'],
      ['none', 'ECDH, X509Certificate, Certificate, encapsulate, decapsulate, getCipherInfo, getCurves, getFips, setFips, setEngine, secureHeapUsed', ''],
    ],
  },
  {
    name: 'zlib',
    about: 'gzip and deflate',
    rows: [
      ['full', 'Deflate, DeflateRaw, Gunzip, Gzip, Inflate, InflateRaw, Unzip', ''],
      ['full', 'createDeflate, createDeflateRaw, createGunzip, createGzip, createInflate, createInflateRaw, createUnzip', ''],
      ['full', 'deflate, deflateRaw, gunzip, gzip, inflate, inflateRaw, unzip, deflateSync, deflateRawSync, gunzipSync, gzipSync, inflateSync, inflateRawSync, unzipSync', ''],
      ['none', 'crc32', ''],
      ['none', 'BrotliCompress, BrotliDecompress, createBrotliCompress, createBrotliDecompress, brotliCompress, brotliDecompress, brotliCompressSync, brotliDecompressSync', 'Brotli.'],
      ['none', 'ZstdCompress, ZstdDecompress, createZstdCompress, createZstdDecompress, zstdCompress, zstdDecompress, zstdCompressSync, zstdDecompressSync', 'Zstd.'],
    ],
  },
  {
    name: 'buffer',
    about: '',
    rows: [
      ['full', 'Blob, File, SlowBuffer, atob, btoa, isAscii, isUtf8', ''],
      ['partial', 'Buffer', 'Lacks a few methods and the `base64url` encoding.'],
      ['none', 'transcode, resolveObjectURL', ''],
    ],
  },
  {
    name: 'stream',
    about: '',
    rows: [
      ['full', 'finished, pipeline', ''],
      ['partial', 'Readable, Writable, Duplex, Transform, PassThrough, Stream', 'From an older stream package: no `map`, `toArray` or `closed`, and the default buffer is 16 KiB where Node’s is 64 KiB.'],
      ['none', 'compose, addAbortSignal, destroy, duplexPair, isReadable, isWritable, isErrored, isDestroyed, isDisturbed, getDefaultHighWaterMark, setDefaultHighWaterMark', 'These read `undefined`.'],
    ],
  },
  {
    name: 'stream/promises',
    about: '',
    rows: [['partial', 'pipeline, finished', 'Reject generator stages and `{ signal }`.']],
  },
  {
    name: 'events',
    about: '',
    rows: [
      ['full', 'EventEmitter, once, listenerCount, init', ''],
      ['none', 'on, getEventListeners, getMaxListeners, setMaxListeners, addAbortListener, EventEmitterAsyncResource', 'These read `undefined`.'],
    ],
  },
  {
    name: 'child_process',
    about: 'Children run as Web Workers and WebAssembly',
    rows: [
      ['full', 'fork, ChildProcess', ''],
      ['partial', 'spawn, execFile, exec', 'Run only WASI programs and JavaScript. A system binary fails with `ENOENT`, and `exec` has no shell, pipes or redirects.'],
      ['partial', 'spawnSync, execSync, execFileSync', SYNC_WORKER],
    ],
  },
  {
    name: 'worker_threads',
    about: '',
    rows: [
      ['full', 'MessageChannel, MessagePort, BroadcastChannel, getEnvironmentData, setEnvironmentData, markAsUntransferable, isMarkedAsUntransferable', ''],
      ['partial', 'Worker', 'No `eval: true` and no nested threads.'],
      ['none', 'receiveMessageOnPort, moveMessagePortToContext, markAsUncloneable, postMessageToThread', ''],
    ],
  },
  {
    name: 'process',
    about: '',
    rows: [
      ['full', 'cwd, nextTick, emit, emitWarning, hrtime, uptime', '`cwd` returns the site’s private folder, `/orivon/app`.'],
      ['partial', 'send, disconnect', 'Only in a forked child.'],
      ['different', 'exit', 'Ends a forked child. On a page it emits `\'exit\'` and then throws.'],
      ['different', 'memoryUsage', 'Reports the page heap only.'],
      ['different', 'umask', 'Stores the value, and nothing uses it.'],
      ['different', 'dlopen', 'Loads an addon’s WebAssembly build.'],
      ['none', 'abort, chdir, kill, execve, reallyExit', 'Ending or moving the process.'],
      ['none', 'cpuUsage, threadCpuUsage, resourceUsage, availableMemory, constrainedMemory', 'Usage and memory.'],
      ['none', 'getuid, geteuid, getgid, getegid, getgroups, setuid, seteuid, setgid, setegid, setgroups, initgroups', 'Users and groups.'],
      ['none', 'binding, getBuiltinModule, loadEnvFile, openStdin, ref, unref, getActiveResourcesInfo, setUncaughtExceptionCaptureCallback, hasUncaughtExceptionCaptureCallback, setSourceMapsEnabled', ''],
    ],
  },
  {
    name: 'os',
    about: '',
    rows: [
      ['full', 'availableParallelism, endianness, homedir, tmpdir', '`homedir` and `tmpdir` answer folders inside the site’s private folder.'],
      ['different', 'platform, type, arch, release, hostname, cpus, uptime, freemem, totalmem, loadavg, networkInterfaces', 'Answer fixed placeholders: platform `\'linux\'`, arch `\'x64\'`, memory `Number.MAX_VALUE`, `loadavg` `[]`, `networkInterfaces` `{}`. Only the count of `cpus` is real.'],
      ['none', 'userInfo, version, machine, getPriority, setPriority', ''],
    ],
  },
  {
    name: 'timers',
    about: '',
    rows: [
      ['full', 'clearTimeout, clearInterval, clearImmediate', ''],
      ['different', 'setTimeout, setInterval, setImmediate', 'Return numbers as handles, so `.unref()` throws.'],
    ],
  },
  {
    name: 'timers/promises',
    about: '',
    rows: [
      ['full', 'setTimeout, setImmediate', ''],
      ['none', 'setInterval', ''],
    ],
  },
  {
    name: 'url',
    about: '',
    rows: [
      ['full', 'URL, URLSearchParams, Url, fileURLToPath, pathToFileURL, parse, format, resolve', ''],
      ['none', 'URLPattern, domainToASCII, domainToUnicode, urlToHttpOptions, resolveObject, fileURLToPathBuffer', ''],
    ],
  },
  {
    name: 'querystring',
    about: '',
    rows: [
      ['full', 'decode, encode, escape, parse, stringify, unescape', ''],
      ['none', 'unescapeBuffer', ''],
    ],
  },
  {
    name: 'string_decoder',
    about: '',
    rows: [['full', 'StringDecoder', '']],
  },
  {
    name: 'util',
    about: '',
    rows: [
      ['full', 'TextDecoder, TextEncoder, callbackify, debuglog, deprecate, format, inherits, isArray, isDeepStrictEqual, promisify', ''],
      ['different', 'inspect', 'Misprints `Map`, `Set` and class names.'],
      ['none', 'parseArgs, parseEnv, styleText, stripVTControlCharacters, formatWithOptions, getSystemErrorName, getSystemErrorMessage, getSystemErrorMap, getCallSites, debug, diff, aborted, toUSVString, MIMEType, MIMEParams, transferableAbortController, transferableAbortSignal, setTraceSigInt', ''],
    ],
  },
  {
    name: 'util/types',
    about: '',
    rows: [
      ['full', 'isAnyArrayBuffer, isArgumentsObject, isArrayBuffer, isArrayBufferView, isAsyncFunction, isBigInt64Array, isBigIntObject, isBigUint64Array, isBooleanObject, isBoxedPrimitive, isCryptoKey, isDataView, isDate, isExternal, isFloat16Array, isFloat32Array, isFloat64Array, isGeneratorFunction, isGeneratorObject, isInt8Array, isInt16Array, isInt32Array, isKeyObject, isMap, isMapIterator, isModuleNamespaceObject, isNativeError, isNumberObject, isPromise, isProxy, isRegExp, isSet, isSetIterator, isSharedArrayBuffer, isStringObject, isSymbolObject, isTypedArray, isUint8Array, isUint8ClampedArray, isUint16Array, isUint32Array, isWeakMap, isWeakSet', ''],
    ],
  },
  {
    name: 'assert',
    about: '',
    rows: [
      ['full', 'AssertionError, ok, equal, notEqual, strictEqual, notStrictEqual, deepEqual, notDeepEqual, deepStrictEqual, notDeepStrictEqual, throws, doesNotThrow, rejects, doesNotReject, match, fail, strict', ''],
      ['none', 'ifError, doesNotMatch, partialDeepStrictEqual, CallTracker, Assert', ''],
    ],
  },
  {
    name: 'console',
    about: '',
    rows: [
      ['full', 'log, info, debug, warn, error, trace, dir, dirxml, table, assert, clear, count, countReset, group, groupCollapsed, groupEnd, time, timeEnd, timeLog', ''],
      ['partial', 'Console', 'Exists only as a named import.'],
      ['none', 'profile, profileEnd, timeStamp, context, createTask', ''],
    ],
  },
  {
    name: 'vm',
    about: '',
    rows: [
      ['security', 'runInThisContext, Script', 'Run only if your site allows `\'unsafe-eval\'`, which weakens its own content security policy. `Script` supports only `runInThisContext`.'],
      ['partial', 'compileFunction', 'Takes no contexts.'],
      ['different', 'isContext', 'Always returns false.'],
      ['none', 'createContext, runInContext, runInNewContext, createScript, measureMemory', 'There is no separate context to run code in.'],
    ],
  },
  {
    name: 'module',
    about: '',
    rows: [
      ['full', 'isBuiltin', ''],
      ['partial', 'createRequire', 'Loads the site’s own CommonJS files, Node’s modules and `.node` addons, as their WebAssembly builds. A bare package name throws `MODULE_NOT_FOUND`.'],
      ['none', 'Module, runMain, register, registerHooks, findPackageJSON, findSourceMap, SourceMap, getSourceMapsSupport, setSourceMapsSupport, enableCompileCache, flushCompileCache, getCompileCacheDir, stripTypeScriptTypes, syncBuiltinESMExports', ''],
    ],
  },
  {
    name: 'node:sqlite',
    about: 'SQLite’s WebAssembly build',
    rows: [
      ['partial', 'DatabaseSync, StatementSync', 'Open a database file only in a forked child or an isolated Worker, without WAL. `aggregate` throws.'],
      ['none', 'backup, Session', ''],
    ],
  },
  {
    name: 'wasi',
    about: '',
    rows: [['different', 'WASI', 'Runs preview1 programs, and its `start()` returns a promise.']],
  },
  {
    name: 'async_hooks',
    about: '',
    rows: [
      ['full', 'AsyncResource', ''],
      ['different', 'AsyncLocalStorage, executionAsyncId, executionAsyncResource, triggerAsyncId', 'The stored value is lost, silently, after an `await` or in a timer that was not bound.'],
      ['none', 'createHook', 'Returns a hook that never fires.'],
    ],
  },
  {
    name: 'diagnostics_channel',
    about: '',
    rows: [['full', 'Channel, channel, hasSubscribers, subscribe, unsubscribe, tracingChannel', '']],
  },
  {
    name: 'perf_hooks',
    about: '',
    rows: [
      ['full', 'PerformanceEntry, PerformanceMark, PerformanceMeasure, PerformanceObserver', ''],
      ['none', 'monitorEventLoopDelay, createHistogram, Performance, PerformanceObserverEntryList, PerformanceResourceTiming', ''],
    ],
  },
  {
    name: 'tty',
    about: '',
    rows: [
      ['different', 'isatty', 'Always returns false.'],
      ['none', 'ReadStream, WriteStream', ''],
    ],
  },
  {
    name: 'readline',
    about: '',
    rows: [
      ['none', 'createInterface, Interface, clearLine, clearScreenDown, cursorTo, moveCursor, emitKeypressEvents', 'The module itself loads.'],
    ],
  },
];

// No part of these exists: importing one fails the build.
export const MISSING_MODULES = [
  'cluster', 'v8', 'inspector', 'inspector/promises', 'trace_events', 'repl', 'domain', 'punycode', 'sys',
  'assert/strict', 'path/win32', 'readline/promises', 'stream/consumers', 'stream/web',
  'node:sea', 'node:test', 'node:test/reporters',
];

// Electron's exports, one entry for each that works at least in part. A name is written as it
// reads off the module (`electron.app.getPath`), which also keeps it apart from Node's own
// `net` and `process`.
const UNDEFINED = 'Read `undefined`, so a call is a `TypeError`.';

export const ELECTRON_MODULES = [
  {
    name: 'electron.app',
    about: 'The site’s own details and the links it opens',
    rows: [
      ['full', 'whenReady', ''],
      ['different', 'on, once, off, addListener, removeListener, removeAllListeners', '`ready` fires once the page has started, and `open-url` when a link of a scheme the site handles is opened. A listener for any other event is kept and never fires: a tab has no dock, no second instance and no quit of its own.'],
      ['different', 'isReady', 'Answers `false` until `whenReady()` has resolved.'],
      ['different', 'getVersion', 'Answers the version in the manifest. Throws before `whenReady()` has resolved.'],
      ['different', 'getPath', 'Only `\'userData\'` answers, with the site’s private folder. Any other name throws, because it names a folder on the person’s computer.'],
      ['different', 'isPackaged, getAppPath, getName, getLocale, getSystemLocale', '`isPackaged` reads `true`. `getAppPath` answers a folder inside the site’s private folder, `getName` the name in the manifest, and `getLocale` and `getSystemLocale` the browser’s language.'],
      ['different', 'setAsDefaultProtocolClient, isDefaultProtocolClient, removeAsDefaultProtocolClient', 'The person chooses which site opens a link. `setAsDefaultProtocolClient` asks them, after a click and for a scheme the manifest lists under `protocols`, and answers `true` only when the site already is the default. `removeAsDefaultProtocolClient` answers `false`.'],
      ['different', 'setName, quit, exit, relaunch, focus, hide, show, requestSingleInstanceLock, releaseSingleInstanceLock, setLoginItemSettings, setBadgeCount, setAppUserModelId, addRecentDocument, clearRecentDocuments, disableHardwareAcceleration, setAboutPanelOptions, commandLine, dock', 'Do nothing: each sets up the desktop app, and a tab has none of it. `requestSingleInstanceLock` answers `true`.'],
      ['none', 'hasSingleInstanceLock, getPreferredSystemLanguages, getLoginItemSettings, getBadgeCount, getFileIcon, getAppMetrics, getGPUInfo, showAboutPanel, emit, listeners', 'These and every other member of `app` read `undefined`, so a call is a `TypeError`.'],
    ],
  },
  {
    name: 'electron.dialog',
    about: 'The file pickers',
    rows: [
      ['partial', 'showOpenDialog', 'Opens Orivon’s picker, and needs a click or a key press just before. The paths it answers are stand-ins (`/orivon/picked/…`) that `fs` reads and writes. `filters`, `defaultPath`, `title`, `buttonLabel` and `message` are not applied.'],
      ['partial', 'showSaveDialog', 'Opens the browser’s save dialog, with the last part of `defaultPath` as the name and `filters` as file types, and answers a stand-in path that `fs` writes. The file exists, empty, as soon as the person chooses it.'],
      ['none', 'showOpenDialogSync, showSaveDialogSync', 'A page cannot wait on a person. Use the promise forms.'],
      ['none', 'showMessageBox, showMessageBoxSync, showErrorBox, showCertificateTrustDialog', ''],
    ],
  },
  {
    name: 'electron.safeStorage',
    about: 'Encryption with a key the system keyring protects',
    rows: [
      ['security', 'isAsyncEncryptionAvailable, encryptStringAsync, decryptStringAsync', 'Need the `secrets` permission. The key is the browser’s, made for your site alone: what the desktop app encrypted cannot be decrypted here, nor the reverse.'],
      ['different', 'isEncryptionAvailable', 'Always answers `false`, though the `Async` forms work.'],
      ['none', 'encryptString, decryptString', 'A page cannot reach the keyring without waiting. Use the `Async` forms.'],
      ['none', 'getSelectedStorageBackend, setUsePlainTextEncryption', ''],
    ],
  },
  {
    name: 'electron.clipboard',
    about: '',
    rows: [
      ['partial', 'writeText', 'Works after a click, on a page that has the focus. A refused copy is a warning in the console, never an error.'],
      ['different', 'readText', 'Answers the text being pasted while a paste is in progress, and `\'\'` at any other time. A page cannot read the clipboard on its own.'],
      ['none', 'read, write, has, clear, readHTML, writeHTML, readImage, writeImage, readRTF, writeRTF, readBuffer, writeBuffer, availableFormats', ''],
    ],
  },
  {
    name: 'electron.shell',
    about: '',
    rows: [
      ['partial', 'openExternal', 'Opens a web address in a new tab, and asks the person before handing any other address (`mailto:`, `magnet:`) to another program. The promise resolves either way, and `options` is ignored.'],
      ['none', 'openPath, showItemInFolder, trashItem, beep', 'These act on the desktop, which a tab does not reach.'],
      ['none', 'readShortcutLink, writeShortcutLink', ''],
    ],
  },
  {
    name: 'electron.desktopCapturer',
    about: 'Sharing a screen, a window or a tab',
    rows: [
      ['different', 'getSources', 'Needs the `media` permission with `screen`. Opens Orivon’s picker and answers with the one source the person chose, never a list. Video only.'],
    ],
  },
  {
    name: 'electron.powerSaveBlocker',
    about: '',
    rows: [
      ['partial', 'start, stop, isStarted', 'Keeps the screen on while the page is visible. `prevent-app-suspension` does the same, so the screen stays on where Electron would let it turn off.'],
    ],
  },
  {
    name: 'electron.ipcMain',
    about: 'Shares the page with ipcRenderer',
    rows: [
      ['different', 'handle, handleOnce, removeHandler, on, once, addListener, off, removeListener, removeAllListeners', 'Runs in the same page as `ipcRenderer`. Arguments arrive as the same objects, not as copies. The event carries `sender`, `senderFrame`, `reply` and `returnValue`.'],
      ['none', 'emit, listenerCount, listeners, rawListeners, eventNames, prependListener, prependOnceListener, setMaxListeners, getMaxListeners', UNDEFINED],
    ],
  },
  {
    name: 'electron.ipcRenderer',
    about: 'Shares the page with ipcMain',
    rows: [
      ['different', 'invoke, send, on, once, addListener, off, removeListener, removeAllListeners', '`send` reaches the `ipcMain` listeners of its channel, never the `ipcRenderer` ones. `invoke` rejects on a channel with no handler.'],
      ['different', 'sendSync', 'Runs the channel’s `ipcMain` listeners on the spot and answers what one set as `returnValue`. Throws when none set it.'],
      ['none', 'postMessage, sendToHost', UNDEFINED],
    ],
  },
  {
    name: '<webview>',
    about: 'Another site shown inside the page',
    rows: [
      ['full', 'src, loadURL, getURL, getTitle, reload, stop, goBack, goForward, executeJavaScript, insertCSS, findInPage, print, setAudioMuted, setZoomFactor', 'Needs the `web.embed` permission, and loads only the sites it lists. The tag’s other navigation, find, print, editing, zoom and audio methods and its events work as Electron’s do.'],
      ['partial', 'send', 'Works, with the `ipc-message` event, through the one script Orivon runs for your site in a shown page. A preload of your own never runs there.'],
      ['different', 'preload, partition, nodeintegration, nodeintegrationinsubframes, disablewebsecurity, enableblinkfeatures, plugins, allowpopups, webpreferences', 'Accepted and ignored. Every page your site shows shares one session, kept apart from the person’s browsing. A window a shown page asks for never opens and a download is cancelled: your page hears of each as an event.'],
      ['different', 'openDevTools, closeDevTools, isDevToolsOpened, isDevToolsFocused, inspectElement', 'Do nothing unless the person turned developer mode on.'],
    ],
  },
  {
    name: 'electron.nativeTheme',
    about: '',
    rows: [
      ['different', 'shouldUseDarkColors, shouldUseHighContrastColors, shouldUseInvertedColorScheme, themeSource', 'Each reads as set, whatever theme the person uses. Ask `matchMedia(\'(prefers-color-scheme: dark)\')`.'],
      ['different', 'on', 'The `updated` event fires when the person’s colour scheme changes.'],
    ],
  },
  {
    name: 'electron.BrowserWindow',
    about: 'The tab',
    rows: [
      ['partial', 'constructor', 'The first window is the tab. Another one throws an error that names it, unless `orivon.json` lists its page under `page`: that page runs hidden beside the tab.'],
      ['different', 'loadURL, loadFile', 'Answer the page already open.'],
      ['different', 'webContents.getURL', 'Answers the address `loadURL` or `loadFile` was given.'],
      ['different', 'webContents.send', 'Reaches the page’s `ipcRenderer` listeners of its channel.'],
      ['different', 'webContents.ipc', 'Takes what the page sends, as `ipcMain` does.'],
      ['different', 'on, once, webContents.on, webContents.once', '`ready-to-show` fires, and so do the load events of `webContents`, `dom-ready` and `did-finish-load` among them. A listener for any other event is kept and never fires, `close` included.'],
      ['different', 'getAllWindows, getFocusedWindow, fromWebContents', 'Answer the window that is the tab.'],
      ['different', 'setSize, setBounds, setTitle, setIcon, maximize, minimize, restore, show, hide, focus, setMenu, setMenuBarVisibility, webContents.setWindowOpenHandler', 'Do nothing: the browser owns the tab.'],
    ],
  },
  {
    name: 'electron.contextBridge',
    about: 'The preload’s API',
    rows: [
      ['different', 'exposeInMainWorld', 'Puts the API on `window` before the page’s own code runs. The page receives the same objects, not copies.'],
      ['none', 'exposeInIsolatedWorld, executeInMainWorld', 'A Web3site has one world. Each throws an error that names it.'],
    ],
  },
  {
    name: 'electron.Menu',
    about: 'A tab has no menu bar',
    rows: [
      ['different', 'buildFromTemplate, setApplicationMenu, getApplicationMenu, popup', 'A menu is built and never shown.'],
    ],
  },
  {
    name: 'electron.Tray',
    about: 'A tab has no tray icon',
    rows: [
      ['different', 'constructor, setImage, setToolTip, setContextMenu, on, destroy', 'These and every other member of `Tray` do nothing.'],
    ],
  },
  {
    name: 'electron.utilityProcess',
    about: 'A process of the site’s own',
    rows: [
      ['different', 'fork', 'Runs a file that `orivon.json` lists under `processes` as a Web Worker, with `process.parentPort` inside it.'],
    ],
  },
  {
    name: 'electron.protocol',
    about: 'Schemes of the desktop app',
    rows: [
      ['different', 'registerSchemesAsPrivileged, handle, unhandle', 'Do nothing: Orivon serves the site’s own files. A scheme registered here is not served, so a request to it fails.'],
      ['none', 'isProtocolHandled, registerFileProtocol, registerBufferProtocol, registerStringProtocol, registerHttpProtocol, registerStreamProtocol', 'These and every other member of `protocol` throw an error that names the function.'],
    ],
  },
  {
    name: 'electron.session',
    about: 'The browser owns the session',
    rows: [
      ['different', 'webRequest.onBeforeRequest, webRequest.onBeforeSendHeaders, webRequest.onHeadersReceived', 'The listener is kept and never called: requests leave as the browser sends them, unchanged and unblocked.'],
      ['different', 'setPermissionRequestHandler, setPermissionCheckHandler, setUserAgent, on', 'Do nothing: permissions are the ones the person granted, and the user agent is the browser’s.'],
      ['different', 'getUserAgent', 'Answers the user agent the page reads, whatever `setUserAgent` was given.'],
      ['none', 'setProxy', 'Rejects with an error that names it: the route is Orivon’s own setting. It never does nothing, so that nobody believes a proxy is in use when it is not.'],
      ['none', 'fromPartition, cookies, clearCache, clearStorageData', 'Of these and every other member of `session`, one that returns a promise rejects with an error that names the function. The others do nothing.'],
    ],
  },
  {
    name: 'electron.screen',
    about: 'The display the tab is on',
    rows: [
      ['different', 'getAllDisplays', 'Answers one display, the one the tab is on.'],
      ['none', 'getPrimaryDisplay, getDisplayNearestPoint, getDisplayMatching, getCursorScreenPoint, dipToScreenPoint, screenToDipPoint', 'These and every other member of `screen` throw an error that names the function.'],
    ],
  },
  {
    name: 'electron.webFrame',
    about: 'The page’s zoom',
    rows: [
      ['different', 'setZoomFactor, getZoomFactor, setZoomLevel, getZoomLevel', 'Set and read a CSS zoom of the page, apart from the zoom the person set for the tab.'],
      ['none', 'insertCSS, removeInsertedCSS, executeJavaScript, setSpellCheckProvider, getResourceUsage, clearCache', 'These and every other member of `webFrame` throw an error that names the function.'],
    ],
  },
  {
    name: 'electron',
    about: 'Exports with no part that works',
    rows: [
      ['none', 'webContents, nativeImage, crashReporter, powerMonitor, systemPreferences, globalShortcut', 'Present, and every call throws an error that names the function.'],
      ['none', 'autoUpdater, BaseWindow, BrowserView, ClipboardItem, contentTracing, ImageView, inAppPurchase, IpcMainServiceWorker, MenuItem, MessageChannelMain, net, netLog, Notification, parentPort, pushNotifications, sharedTexture, ShareMenu, TouchBar, View, WebContentsView, webFrameMain, WebSocket, webUtils', 'Can be imported by name. Every call throws an error that names the function.'],
    ],
  },
];

// No part of these exists: importing one fails the build.
export const ELECTRON_MISSING = [
  'electron/main', 'electron/renderer', 'electron/common', 'electron/utility', 'original-fs',
];

// Each runtime with its own modules, in the order the page shows them.
export const RUNTIMES = [
  {key: 'node', label: 'Node', version: NODE_VERSION, modules: MODULES, missing: MISSING_MODULES},
  {key: 'electron', label: 'Electron', version: ELECTRON_VERSION, modules: ELECTRON_MODULES, missing: ELECTRON_MISSING},
];

export const ALL_MODULES = RUNTIMES.flatMap((runtime) => runtime.modules);
export const ALL_MISSING = RUNTIMES.flatMap((runtime) => runtime.missing);

const split = (names) => names.split(',').map((n) => n.trim()).filter(Boolean);

// Every function as one flat record, for search and for counting.
export const FUNCTIONS = ALL_MODULES.flatMap((mod) =>
  mod.rows.flatMap(([status, names, note]) =>
    split(names).map((fn) => ({module: mod.name, fn, status, note})),
  ),
);

export function namesOf(row) {
  return split(row[1]);
}

export function countByStatus(records) {
  const counts = Object.fromEntries(STATUSES.map((s) => [s.key, 0]));
  for (const r of records) counts[r.status]++;
  return counts;
}
