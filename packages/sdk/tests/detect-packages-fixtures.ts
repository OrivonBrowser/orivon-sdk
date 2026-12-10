// Projects whose code imports packages, as a folder of files each: what detection reads in a package and what it leaves,
// by the way the package says which of its files a browser build takes. Each is a site of plain pages whose one script is
// `src/main.js` (or `src/main.ts`), with its packages written into `node_modules` beside it.

/** The files every project here starts from. */
function site (main: string, mainFile = 'src/main.js'): Record<string, string> {
  return {
    'orivon.json': '{ "framework": "html" }\n',
    'package.json': '{ "name": "acme-site", "version": "1.0.0" }\n',
    'index.html': `<!doctype html>\n<html><body><script type="module" src="/${mainFile}"></script></body></html>\n`,
    [mainFile]: main
  }
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

/**
 * A package whose `browser` field swaps files and built-ins (`mapped`), and one whose `browser` field names its entry
 * (`swapped`). A browser build takes `browser.js`, the net stand-in and `web.js`; never `index.js`, `lib/server.js`, `node.js`.
 */
export const BROWSER_FIELD: Readonly<Record<string, string>> = {
  ...site("import mapped from 'mapped'\nimport swapped from 'swapped'\nmapped()\nswapped()\n"),
  'node_modules/mapped/package.json': json({
    name: 'mapped',
    version: '1.0.0',
    main: 'index.js',
    browser: { './index.js': './browser.js', './lib/server.js': false, fs: false, net: './lib/net-shim.js' }
  }),
  'node_modules/mapped/index.js': "const net = require('net')\nmodule.exports = () => net.connect(6667, 'irc.node.example')\n",
  'node_modules/mapped/browser.js': [
    "const fs = require('fs')",
    "const net = require('net')",
    "require('./lib/server.js')",
    "module.exports = () => { fs.readFileSync('x'); net.connect(1, 'x'); return fetch('https://api.browser.example/v1') }",
    ''
  ].join('\n'),
  'node_modules/mapped/lib/server.js': "require('http').createServer().listen(8080)\n",
  'node_modules/mapped/lib/net-shim.js': "module.exports = { connect: () => fetch('https://relay.browser.example/') }\n",
  'node_modules/swapped/package.json': json({ name: 'swapped', version: '1.0.0', main: 'node.js', browser: 'web.js' }),
  'node_modules/swapped/node.js': "require('fs').writeFileSync('a', 'b')\n",
  'node_modules/swapped/web.js': 'export default () => navigator.mediaDevices.getUserMedia({ video: true })\n'
}

/**
 * A package whose `exports` map has conditions, a subpath and a closed folder. A browser build takes `browser.mjs` and
 * `helper-browser.mjs`; Node would take `node.mjs` and `helper.mjs`; `main` is never read where `exports` is.
 */
export const EXPORTS_CONDITIONS: Readonly<Record<string, string>> = {
  ...site("import { send } from 'conditional'\nimport { helper } from 'conditional/helper'\nimport 'conditional/internal/secret.js'\nsend('hi')\nhelper()\n"),
  'node_modules/conditional/package.json': json({
    name: 'conditional',
    version: '1.0.0',
    main: './main-ignored.js',
    exports: {
      '.': { types: './index.d.ts', node: './node.mjs', browser: { import: './browser.mjs', require: './browser.cjs' }, default: './default.mjs' },
      './helper': { browser: './helper-browser.mjs', default: './helper.mjs' },
      './internal/*': null,
      './package.json': './package.json'
    }
  }),
  'node_modules/conditional/index.d.ts': 'export declare function send (body: string): Promise<Response>\n',
  'node_modules/conditional/node.mjs': "import net from 'node:net'\nexport const send = () => net.connect(25, 'mail.node.example')\n",
  'node_modules/conditional/browser.mjs': "export const send = (body) => fetch('https://api.conditional.example/send', { method: 'POST', body })\n",
  'node_modules/conditional/browser.cjs': "exports.send = (body) => fetch('https://api.conditional.example/send', { method: 'POST', body })\n",
  'node_modules/conditional/default.mjs': "import fs from 'node:fs'\nexport const send = (body) => fs.writeFileSync('out', body)\n",
  'node_modules/conditional/helper-browser.mjs': "import dgram from 'node:dgram'\nexport const helper = () => dgram.createSocket('udp4').bind(6881)\n",
  'node_modules/conditional/helper.mjs': "import fs from 'node:fs'\nexport const helper = () => fs.readFileSync('in')\n",
  'node_modules/conditional/internal/secret.js': "import fs from 'node:fs'\nfs.readFileSync('key')\n",
  'node_modules/conditional/main-ignored.js': "require('fs').readFileSync('main')\n"
}

/**
 * A CommonJS package: a `main` with no extension, a `require` of a sibling without one, of JSON, and of a name the code
 * does not write. It loads `tls`, `os` and `cluster`, which the shim has no module for; `lib/unused.js` is never reached.
 */
export const COMMONJS: Readonly<Record<string, string>> = {
  ...site("import connect from 'cjs-client'\nconnect()\n"),
  'node_modules/cjs-client/package.json': json({ name: 'cjs-client', version: '1.0.0', main: 'lib/index' }),
  'node_modules/cjs-client/lib/index.js': [
    "'use strict'",
    "const tls = require('tls')",
    "const util = require('./util')",
    "const { PORT } = require('./constants.json')",
    'module.exports = function connect () { return tls.connect(6697, \'irc.libera.chat\') }',
    'module.exports.lazy = () => require(util.name + PORT)',
    ''
  ].join('\n'),
  'node_modules/cjs-client/lib/util.js': "const os = require('os')\nconst cluster = require('cluster')\nexports.name = os.platform() + cluster.isPrimary\n",
  'node_modules/cjs-client/lib/constants.json': '{ "PORT": 6697 }\n',
  'node_modules/cjs-client/lib/unused.js': "require('fs').readFileSync('never')\n"
}

/**
 * Two calls of a package that build their host from parts, and one that takes it from its caller: one warning for the
 * package and the permission, not one per call. A second permission of the same package is a warning of its own, and so is
 * a second package.
 */
export const BUILT_ADDRESS: Readonly<Record<string, string>> = {
  ...site("import { get, post, raw, chat } from 'api-client'\nimport ping from 'pinger'\nget('a')\npost('b')\nraw(location.href)\nchat()\nping()\n"),
  'node_modules/api-client/package.json': json({ name: 'api-client', version: '1.0.0', type: 'module', main: 'index.js' }),
  'node_modules/api-client/index.js': [
    "import https from 'node:https'",
    "import net from 'node:net'",
    "const host = ['api', 'client', 'example'].join('.')",
    'export const get = (path) => https.request({ host, path })',
    "export const post = (path) => https.request({ host, path, method: 'POST' })",
    'export const raw = (url) => https.get(url)',
    'export const chat = () => net.connect(6667, host)',
    ''
  ].join('\n'),
  'node_modules/pinger/package.json': json({ name: 'pinger', version: '1.0.0', main: 'ping.js' }),
  'node_modules/pinger/ping.js': "const https = require('https')\nmodule.exports = () => https.get(`https://${process.env.PING_HOST}/ping`)\n"
}

/**
 * A TypeScript project whose `paths` send `@app/*` to its own folder and `net-helper` to its own file, though a package of
 * that name is installed too, and whose own code imports a package that prefers `module` to `main`.
 */
export const PATHS_AND_PACKAGES: Readonly<Record<string, string>> = {
  ...site("import { start } from '@app/server'\nimport helper from 'net-helper'\nstart()\nhelper()\n", 'src/main.ts'),
  'tsconfig.json': json({ compilerOptions: { paths: { '@app/*': ['./src/app/*'], 'net-helper': ['./src/vendor/net-helper.ts'] } } }),
  'src/app/server.ts': "import { listen } from 'listener'\nexport const start = (): void => listen(9090)\n",
  'src/vendor/net-helper.ts': "import net from 'node:net'\nexport default (): unknown => net.connect(6667, 'irc.libera.chat')\n",
  'node_modules/net-helper/package.json': json({ name: 'net-helper', version: '1.0.0', main: 'index.js' }),
  'node_modules/net-helper/index.js': "require('fs').readFileSync('never')\n",
  'node_modules/listener/package.json': json({ name: 'listener', version: '1.0.0', module: 'esm/index.js', main: 'cjs/index.js' }),
  'node_modules/listener/esm/index.js': "import http from 'node:http'\nexport const listen = (port) => http.createServer().listen(port)\n",
  'node_modules/listener/cjs/index.js': "const fs = require('fs')\nexports.listen = () => fs.readFileSync('never')\n"
}
