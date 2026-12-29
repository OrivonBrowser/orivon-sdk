// The licence texts of the sources in a set, taken from the archive each recipe pins by its SHA-256.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const TEXT = /(^|\/)(COPYING|LICEN[CS]E|COPYRIGHT|NOTICE)[^/]*$|(^|\/)LICEN[CS]ES\/[^/]+$|(^|\/)docs\/(FTL|GPLv2)\.TXT$/i

/** The URL and sum a recipe pins, its ${V} and ${NAME} filled in. */
export function pinned (recipe) {
  const text = readFileSync(recipe, 'utf8')
  const value = (key) => text.match(new RegExp(`(?:^|[\\s;])${key}=("[^"]*"|'[^']*'|[^\\s;]+)`, 'm'))?.[1]?.replace(/^["']|["']$/g, '')
  const fill = (said) => said?.replaceAll(/\$\{?(V|NAME)\}?/g, (_, key) => value(key))
  const url = fill(value('URL'))
  const sum = value('SUM')
  if (url !== undefined && sum !== undefined) return { url, sum, file: fill(value('FILE')) ?? url.split('/').pop() }
  // Qt's recipes name a module and its sum, at the version their common file holds.
  const qt = text.match(/qt_fetch (\S+) ([0-9a-f]{64})/)
  if (qt) {
    const version = readFileSync(join(recipe, '../qt-common.sh'), 'utf8').match(/^QT_V=(\S+)/m)[1]
    return { url: `https://codeload.github.com/qt/${qt[1]}/tar.gz/refs/tags/v${version}-lts-lgpl`, sum: qt[2], file: `${qt[1]}-everywhere-${version}.tar.gz` }
  }
  throw new Error(`${recipe} pins no URL and SUM`)
}

/** pulse.sh pins four sources, each as <NAME>_URL and <NAME>_SUM. */
function several (recipe) {
  const text = readFileSync(recipe, 'utf8')
  const value = (key) => text.match(new RegExp(`(?:^|\\s)${key}=(\\S+)`, 'm'))?.[1]
  const ubuntu = 'http://archive.ubuntu.com/ubuntu/pool/main'
  return [...text.matchAll(/(?:^|\s)([A-Z]+)_URL=(\S+)\s+\1_SUM=([0-9a-f]{64})/gm)].map(([, name, url, sum]) => {
    const at = url.replace('$UBUNTU', ubuntu).replaceAll(/\$\{?([A-Z]+)\}?/g, (_, key) => value(key))
    return { name: name.toLowerCase(), url: at, sum, file: at.split('/').pop() }
  })
}

/** Every source a recipe pins, under the name its licence files take. */
export function sourcesOf (at, recipe) {
  const many = several(at)
  return many.length > 0 ? many.map((one) => ({ ...one, recipe: `${recipe}-${one.name}` })) : [{ ...pinned(at), recipe }]
}

export async function licenceTexts (components, libs, sources, to) {
  mkdirSync(to, { recursive: true })
  const all = components.flatMap(({ recipe }) => sourcesOf(join(libs, `${recipe}.sh`), recipe))
  const notices = new Map(components.map(({ recipe, notice }) => [recipe, notice]))
  for (const { recipe, url, sum, file } of all) {
    let at = sources ? join(sources, file) : undefined
    const work = mkdtempSync(join(tmpdir(), 'licence-'))
    if (at === undefined || !existsSync(at)) {
      const answer = await fetch(url)
      if (!answer.ok) throw new Error(`${url}: ${answer.status}`)
      at = join(work, 'source')
      writeFileSync(at, Buffer.from(await answer.arrayBuffer()))
    }
    if (createHash('sha256').update(readFileSync(at)).digest('hex') !== sum) throw new Error(`${at} is not the pinned source of ${recipe}`)
    // Names only of the top two folders: a source's test data holds licence files of its own.
    const inside = execFileSync('tar', ['-tf', at], { maxBuffer: 1 << 28 }).toString().split('\n')
    let names = inside.filter((name) => TEXT.test(name) && !name.endsWith('/') && name.split('/').length <= 3 && !/\/(tests?|subprojects)\//.test(name))
    // A source with no licence file says it at the head of its sources: the component names the file that does.
    const notice = notices.get(recipe)
    if (names.length === 0 && notice !== undefined) names = inside.filter((name) => name.endsWith(`/${notice}`))
    if (names.length === 0) throw new Error(`${recipe}: the source holds no licence text`)
    for (const name of names) {
      const text = execFileSync('tar', ['-xOf', at, name], { maxBuffer: 1 << 24 })
      writeFileSync(join(to, `${recipe}--${name.split('/').slice(1).join('--')}`), text)
    }
    rmSync(work, { recursive: true, force: true })
  }
}
