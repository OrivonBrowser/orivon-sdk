// What the rows of `web3sites.mdx` about the host of a network pattern share: the problems `build` and `start` print for the hosts an
// `orivon.json` declares, what `check` says of the images, videos and fonts of a page, and the page policy the browser serves a site with.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { REPO_ROOT } from '../../../scripts/lib.ts'
import { loadCompat } from '../src/compat.ts'
import { reachRules } from '../src/rules/reach.ts'
import { CONFIG, REAL, TABLE, memorySite } from './support.ts'
import { plainSite, runCli, writeFolder } from './docs-pages-support.ts'

/** The directives of `img-src`, `media-src` and `font-src` that the policy builder of the Orivon this SDK is synced to fills with the sources of the `net.https.connect` grant, as the sync recorded it. */
export function directivesOfReach (): string[] {
  const text = readFileSync(join(REPO_ROOT, 'scripts/sync/compat-inputs', (loadCompat().at(-1)?.commit ?? '').slice(0, 9), 'csp.ts'), 'utf8')
  return text.includes('const reach = reachSourcesFor(securePatterns).sources') ? ['img-src', 'media-src', 'font-src'].filter((name) => new RegExp(`directive\\('${name}', \\[[^\\]]*\\.\\.\\.reach\\]`).test(text)) : []
}

/** For `build` and then `start` over an `orivon.json` that declares `patterns` under `net.https.connect`, one to a line from line 6: `line index` of each problem that names a pattern. */
export async function problemsOfHosts (patterns: readonly string[]): Promise<string[][]> {
  const items = patterns.map((pattern) => `      ${JSON.stringify(pattern)}`).join(',\n')
  const orivon = `{\n  "framework": "html",\n  "capabilities": {\n    "net": { "https": { "connect": [\n${items}\n    ] } }\n  }\n}\n`
  const dir = writeFolder(plainSite('', 'main.js', { 'orivon.json': orivon }))
  const lists: string[][] = []
  for (const command of ['build', 'start']) lists.push((await runCli(dir, [command])).lines.flatMap((line) => /^problem orivon\.json:(\d+): capabilities\.net\.https\.connect\[(\d+)\] is /.exec(line)?.slice(1).join(' ') ?? []))
  return lists
}

/** The servers `check` warns of for a page that shows an image and a video from `img.example.com` and `rr3.example.com`, and loads a font from `fonts.example.net`, when the manifest declares `patterns`. */
export function mediaLeftOut (...patterns: string[]): string[] {
  const page = '<!doctype html>\n<html>\n<head>\n<title>t</title>\n<link rel="stylesheet" href="a.css">\n</head>\n<body>\n<img src="https://img.example.com/a.png">\n<video src="https://rr3.example.com/v.mp4"></video>\n</body>\n</html>\n'
  const files = { 'index.html': page, 'a.css': '@font-face { font-family: f; src: url(https://fonts.example.net/f.woff2) }\n' }
  const manifest = { orivonApiVersion: 0, id: 'com.example.site', name: 'Site', version: '1.0.0', entry: 'index.html', capabilities: { net: { https: { connect: patterns } } } }
  const found = reachRules({ manifest, site: memorySite(files), config: CONFIG, target: REAL, entries: TABLE, definedHere: new Set<string>() })
  return found.flatMap((one) => /loads from the server (\S+),/.exec(one.what)?.[1] ?? [])
}

/** The servers `check` warns of for a page that shows an image from this computer, a private address and a loopback address, when the manifest declares `patterns`. */
export function insideLeftOut (...patterns: string[]): string[] {
  const page = '<!doctype html>\n<html>\n<head>\n<title>t</title>\n</head>\n<body>\n<img src="https://localhost/a.png">\n<img src="https://192.168.1.5/b.png">\n<img src="https://127.0.0.1/c.png">\n</body>\n</html>\n'
  const manifest = { orivonApiVersion: 0, id: 'com.example.site', name: 'Site', version: '1.0.0', entry: 'index.html', capabilities: { net: { https: { connect: patterns } } } }
  const found = reachRules({ manifest, site: memorySite({ 'index.html': page }), config: CONFIG, target: REAL, entries: TABLE, definedHere: new Set<string>() })
  return found.flatMap((one) => /loads from the server (\S+),/.exec(one.what)?.[1] ?? [])
}
