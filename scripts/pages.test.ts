// What the pages a developer starts from promise about the browser and the path to publish, held in one place: the words of
// the screen a person meets, the three things publishing asks, and the command that installs what a test imports. A template
// README is copied into a developer's own project, so each says all of it itself.
import { cp, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { linksOf } from './check-docs-links.ts'
import { REPO_ROOT, walk } from './lib.ts'
import { SDK_REPOSITORY } from './sync/orivon-links.ts'
import { devServeAddress, devServeCommand } from '../packages/sdk/src/words.ts'

const read = (path: string): Promise<string> => readFile(join(REPO_ROOT, path), 'utf8')

const TEMPLATES = (await readdir(join(REPO_ROOT, 'templates'), { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()

/** What each template.json says it is, so a promise that binds integration templates only is held to them, and one that binds sites only to the others. */
const KINDS = new Map(await Promise.all(TEMPLATES.map(async (name): Promise<[string, unknown]> => [name, (JSON.parse(await read(`templates/${name}/template.json`)) as { kind?: unknown }).kind])))
const INTEGRATION_TEMPLATES = TEMPLATES.filter((name) => KINDS.get(name) === 'integration')
const SITE_TEMPLATES = TEMPLATES.filter((name) => KINDS.get(name) === 'site')
/** The framework templates: `init` writes one in a folder that holds no project, and their README stays in this repository. */
const WEB3SITE_TEMPLATES = TEMPLATES.filter((name) => KINDS.get(name) === 'web3site')
/** A desktop app, built by `orivon-sdk build` from its dependencies. */
const DESKTOP_TEMPLATES = TEMPLATES.filter((name) => KINDS.get(name) === 'desktop')

/** A project whose site an installed plugin builds. */
const PLUGIN_TEMPLATES = TEMPLATES.filter((name) => KINDS.get(name) === 'plugin')

/** A Linux program with windows. */
const LINUX_TEMPLATES = TEMPLATES.filter((name) => KINDS.get(name) === 'linux')

/** The section of a page that starts at `## <title>`, up to the next `## `. */
function section (text: string, title: string): string {
  const start = text.indexOf(`\n## ${title}\n`)
  if (start === -1) return ''
  const end = text.indexOf('\n## ', start + 1)
  return text.slice(start, end === -1 ? undefined : end)
}

describe('the template READMEs', () => {
  it('are the eight integration templates, the one site template, the eight framework ones, the one desktop one, the three a plugin runs and the five Linux ones, and each says which it is', () => {
    expect(INTEGRATION_TEMPLATES).toEqual(['catalogue', 'component-rust', 'name-resolution', 'network-node', 'protocol', 'search', 'tunnel', 'web3-score'])
    expect(SITE_TEMPLATES).toEqual(['site'])
    expect(WEB3SITE_TEMPLATES).toEqual(['web3site-next', 'web3site-next-js', 'web3site-react', 'web3site-react-js', 'web3site-svelte', 'web3site-svelte-js', 'web3site-vue', 'web3site-vue-js'])
    expect(INTEGRATION_TEMPLATES.length + SITE_TEMPLATES.length + WEB3SITE_TEMPLATES.length + DESKTOP_TEMPLATES.length + PLUGIN_TEMPLATES.length + LINUX_TEMPLATES.length).toBe(TEMPLATES.length)
    expect(DESKTOP_TEMPLATES).toEqual(['pear-desktop'])
    expect(PLUGIN_TEMPLATES).toEqual(['java-console', 'java-server', 'node'])
    expect(LINUX_TEMPLATES).toEqual(['linux-gtk4', 'linux-opengl', 'linux-qt6', 'linux-sdl3', 'linux-wayland'])
  })

  describe.each(TEMPLATES)('%s, of any kind', (name) => {
    it('promises nothing as planned', async () => {
      expect(await read(`templates/${name}/README.md`)).not.toMatch(/\(planned\)/)
    })
  })

  describe.each(INTEGRATION_TEMPLATES)('%s, an integration', (name) => {
    const readme = (): Promise<string> => read(`templates/${name}/README.md`)

    it('lists onTheFly and the package block among what to edit', async () => {
      const text = await readme()
      expect(section(text, 'What to edit')).toContain('`onTheFly`')
      expect(text).toContain("The manifest's optional `package` block describes the package to a person")
      expect(text).toContain('`orivon-sdk check` says when the one you target does.')
    })

    it('loads the folder in the browser by its words, or by the recipe `dev` prints', async () => {
      const load = section(await readme(), 'Load it in Orivon').replace(/\s+(?!\d\. )/g, ' ')
      expect(load).toContain('If `orivon-sdk dev` prints a recipe, follow it: the Orivon it targets cannot load a folder.')
      expect(load).toContain('1. In Settings > Developer, turn on "Unpacked integrations" (once).')
      expect(load).toContain('2. Open the Unpacked view of Integrations.')
      expect(load).toContain('3. Press `Add folder...` and choose `site/`.')
    })

    it('names the three things the publish page asks, one line each, and names the publishing page by its path in a clone', async () => {
      const publish = section(await readme(), 'Publish it')
      expect(publish).toContain('`docs/publishing.md` in your clone of the SDK explains each')
      expect(publish).toMatch(/^- An Orivon ID name: .+$/m)
      expect(publish).toMatch(/^- A one-time fee: .+$/m)
      expect(publish).toMatch(/^- Staying reachable: .+$/m)
    })
  })
})

describe.each(SITE_TEMPLATES)('the README of %s, a site', (name) => {
  const readme = (): Promise<string> => read(`templates/${name}/README.md`)

  it('opens the site from this computer with the command and the address `dev` prints, and says the page runs no inline script', async () => {
    const open = section(await readme(), 'Open it in Orivon from this computer').replace(/\s+/g, ' ')
    expect(open).toContain(devServeCommand('site', 4780))
    expect(open).toContain(devServeAddress(4780))
    expect(open).toContain('`orivon-sdk dev` prints this command and this address')
    expect(section(await readme(), 'Why the page has no inline script')).toContain('runs no inline script, no inline style and no `on...=` attribute')
  })

  it('adds a capability by its manifest key and then by requestGrant, and says the Store lists integrations so there is no listing to draft', async () => {
    const text = await readme()
    const add = section(text, 'Add a capability').replace(/\s+/g, ' ')
    expect(add.indexOf('Declare it in the manifest\'s `capabilities`')).toBeGreaterThan(-1)
    expect(add.indexOf('`orivon.app.requestGrant`')).toBeGreaterThan(add.indexOf('Declare it'))
    expect(text.replace(/\s+/g, ' ')).toContain('The Store lists integrations, so `orivon-sdk listing` has nothing to draft for a site')
  })

  it('says where the settings of the visitor page are, and how to drop it', async () => {
    const text = section(await readme(), 'What a visitor without Orivon sees').replace(/\s+/g, ' ')
    for (const part of ['`data-address="yourname.eth"`', '`data-mode="card"`', '`data-mode="off"`', '`../` before `orivon-gate` for each folder', '`"gate": "off"` in `orivon.json`']) expect(text, part).toContain(part)
  })

  it('names none of the steps that load an integration\'s folder, which are false for a site', async () => {
    const text = await readme()
    for (const line of ['Unpacked integrations', 'Add folder...', 'onTheFly', 'Unpacked view']) expect(text, line).not.toContain(line)
  })

  it('says to install orivon-site from npm, and that vitest alone runs its test', async () => {
    const text = await readme()
    expect(text).toContain('`npm install --save-dev vitest`')
    expect(text).toContain('`"type": "module"`')
    expect(text).toContain('`npm install --save-dev orivon-site`')
    expect(text).toContain('`npx vitest run`')
  })
})

/** The Claude Code skills of this repository, with the pages each folder holds: a folder is copied whole into a project, so nothing else may be in it. */
const SKILLS: Readonly<Record<string, readonly string[]>> = {
  'orivon-integration': ['README.md', 'SKILL.md', 'new-integration.md', 'publishing.md', 'testing.md', 'traps.md'],
  'orivon-web3site': ['README.md', 'SKILL.md', 'first-run.md', 'publishing.md', 'traps-addresses.md', 'traps.md']
}
const SKILL_NAMES = Object.keys(SKILLS)

describe.each(SKILL_NAMES)('the %s skill', (skill) => {
  const pages = SKILLS[skill] as readonly string[]
  const skillPage = (name: string): Promise<string> => read(`skills/${skill}/${name}`)

  it('is a folder of exactly its pages, and the folders of skills/ are exactly these skills', async () => {
    expect((await readdir(join(REPO_ROOT, 'skills', skill))).sort()).toEqual([...pages].sort())
    expect((await readdir(join(REPO_ROOT, 'skills'))).sort()).toEqual([...SKILL_NAMES].sort())
  })

  it('opens SKILL.md with its name and a description that says when to use it, and keeps it under sixty lines', async () => {
    const text = await skillPage('SKILL.md')
    const lines = text.split('\n')
    expect(lines[0]).toBe('---')
    expect(lines[1]).toBe(`name: ${skill}`)
    expect(lines[2]).toMatch(/^description: Use when [^\n]{80,}$/)
    expect(lines[3]).toBe('---')
    expect(lines.length).toBeLessThanOrEqual(60)
  })

  it.each(pages.filter((name) => name !== 'SKILL.md'))('opens %s with a title and then one sentence that says who the page is for', async (name) => {
    const [title, blank, sentence, next] = (await skillPage(name)).split('\n')
    expect(title, name).toMatch(/^# \S/)
    expect(blank).toBe('')
    expect(sentence, name).toMatch(/^For (?:(?!\. ).)+\.$/)
    expect(next, name).toBe('')
  })

  it('names each of its other pages in SKILL.md, by a link that resolves inside the folder', async () => {
    const targets = linksOf(await skillPage('SKILL.md')).map((link) => link.target)
    for (const name of pages.filter((one) => one !== 'SKILL.md' && one !== 'README.md')) expect(targets, name).toContain(name)
  })

  it('is ASCII prose: no section sign, no typographic dash or quote', async () => {
    for (const name of pages) expect([...(await skillPage(name))].filter((char) => char.charCodeAt(0) > 127 && char !== '\u00b7'), name).toEqual([])
  })

  it('names a page of docs/ by its path in a clone of the SDK, and each path it names is a page there', async () => {
    const named: string[] = []
    const missing: string[] = []
    for (const name of pages) {
      for (const match of (await skillPage(name)).matchAll(/`(docs\/[a-z0-9-]+\.md)`/g)) {
        const path = match[1] as string
        named.push(path)
        if (!(await stat(join(REPO_ROOT, path)).then(() => true, () => false))) missing.push(`${name} names ${path}`)
      }
    }
    expect(named.length).toBeGreaterThan(0)
    expect([...new Set(missing)]).toEqual([])
  })
})

describe('the pages a developer reads', () => {
  it('never say Developer mode, which is on no screen of the browser', async () => {
    const pages = (await walk(REPO_ROOT)).filter((file) => /^(?:README\.md|docs\/.+\.md|skills\/.+\.md|packages\/[^/]+\/README\.md|templates\/[^/]+\/README\.md)$/.test(file))
    expect(pages.length).toBeGreaterThanOrEqual(30)
    for (const page of pages) expect(await read(page), page).not.toMatch(/developer mode/i)
  })

  it('quote the lines of the command line with their count in its own number and the hash line as the card writes it', async () => {
    const pages = (await walk(REPO_ROOT)).filter((file) => /^(?:README\.md|docs\/.+\.md|skills\/.+\.md|packages\/[^/]+\/README\.md|templates\/[^/]+\/README\.md)$/.test(file))
    for (const page of pages) {
      const text = await read(page)
      expect(text, page).not.toMatch(/(?<![\w.])1 (?:integrations|problems|warnings|failures|vectors|codes|files|bytes|blocks)\b/)
      expect(text, page).not.toContain('bundle sha256:')
    }
  })

  it('name no address of this repository in a template README or a page of the skill: they are copied out of it, and name a doc by its path in a clone', async () => {
    const pages = (await walk(REPO_ROOT)).filter((file) => /^(?:templates\/[^/]+\/README\.md|skills\/[^/]+\/[^/]+\.md)$/.test(file))
    expect(pages.length).toBeGreaterThanOrEqual(14)
    for (const page of pages) expect(await read(page), page).not.toContain(SDK_REPOSITORY)
  })

  it.each(SKILL_NAMES)('say, in the README of the %s skill, where the folder is after an install of the command line and that its pages work outside the repository', async (skill) => {
    const text = await read(`skills/${skill}/README.md`)
    expect(text).toContain(`\`node_modules/orivon-cli/skills/${skill}\``)
    expect(text).toContain('`npm install orivon-sdk` puts `orivon-sdk` in your project, and the same folder is inside the package it installs, `orivon-cli`')
    expect(text).toContain(`cp -r node_modules/orivon-cli/skills/${skill} .claude/skills/`)
    expect(text).not.toContain('npm root -g')
    expect(text).toContain(`cp -r path/to/orivon-sdk/skills/${skill} .claude/skills/`)
    expect(text).toContain('so a copy works outside it')
  })

  it.each(SKILL_NAMES)('leave the %s skill with no relative link that breaks once its folder is copied into a project', async (skill) => {
    const copy = await mkdtemp(join(tmpdir(), 'orivon-skill-copy-'))
    try {
      const folder = join(copy, '.claude', 'skills', skill)
      await cp(join(REPO_ROOT, 'skills', skill), folder, { recursive: true })
      let relative = 0
      for (const file of await walk(folder)) {
        for (const { target } of linksOf(await readFile(join(folder, file), 'utf8'))) {
          if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue
          relative += 1
          await expect(stat(join(dirname(join(folder, file)), decodeURIComponent(target.replace(/#.*$/, ''))))).resolves.toBeTruthy()
        }
      }
      expect(relative).toBeGreaterThan(3)
    } finally {
      await rm(copy, { recursive: true, force: true })
    }
  })

  /** The positions of each of `parts` in `text`, which must all be there and follow one another. */
  const inOrder = (text: string, parts: string[]): boolean => {
    const at = parts.map((part) => text.indexOf(part))
    return at.every((position, index) => position > -1 && (index === 0 || position > (at[index - 1] as number)))
  }

  it('tell the install of the test dependencies to install vitest first, then the packages from npm, then run vitest', async () => {
    const text = await read('docs/testing.md')
    expect(inOrder(text, ['`npm install --save-dev vitest`', '`npm install --save-dev orivon-integration orivon-standards`', '`npx vitest run`'])).toBe(true)
    expect(text).toContain('`"type": "module"`')
    expect(text).not.toContain('allowImportingTsExtensions')
    expect(text).not.toContain('npm install --save-dev vitest orivon-integration')
  })

  it.each([['name-resolution', ['orivon-integration']], ['protocol', ['orivon-integration']], ['tunnel', ['orivon-integration']], ['network-node', ['orivon-integration', 'orivon-standards']]])('say the same in the %s template README', async (name, packages) => {
    const text = await read(`templates/${name}/README.md`)
    expect(inOrder(text, ['`npm install --save-dev vitest`', `\`npm install --save-dev ${packages.join(' ')}\``, '`npx vitest run`']), name).toBe(true)
    expect(text, name).toContain('`"type": "module"`')
    expect(text, name).not.toContain('allowImportingTsExtensions')
  })

  it.each(['catalogue', 'web3-score', 'search', 'component-rust'])('tell the %s template README that vitest alone runs its test, and that its package.json holds the module type', async (name) => {
    const text = await read(`templates/${name}/README.md`)
    expect(text, name).toContain('`npm install --save-dev vitest`')
    expect(text, name).toContain('`"type": "module"`')
  })
})

describe('the pages of this repository', () => {
  it('say no package is missing from npm and link none from a clone, except the one page that runs the command line from a clone', async () => {
    const pages = (await walk(REPO_ROOT)).filter((file) => file.endsWith('.md') && file !== 'CHANGELOG.md')
    expect(pages.length).toBeGreaterThan(60)
    const found: string[] = []
    for (const page of pages) {
      for (const [index, line] of (await read(page)).split('\n').entries()) {
        const linked = /npm link/.test(line) && page !== 'packages/sdk/README.md'
        if (linked || /not on npm|not published|until the packages are|link(ed)? (it|them|the packages?) from a clone/i.test(line)) found.push(`${page}:${String(index + 1)}`)
      }
    }
    expect(found).toEqual([])
  })

  it('install the command line in the project as `orivon-sdk`, never as `orivon-cli` and never with `--global`', async () => {
    const pages = (await walk(REPO_ROOT)).filter((file) => file.endsWith('.md') && file !== 'CHANGELOG.md')
    const found: string[] = []
    for (const page of pages) {
      for (const [index, line] of (await read(page)).split('\n').entries()) {
        if (/npm (?:install|i|add)\b[^`\n]*(?:orivon-cli(?![\w@/-])|(?:--global|\s-g)\b)|npm root -g/.test(line)) found.push(`${page}:${String(index + 1)}`)
      }
    }
    expect(found).toEqual([])
    for (const page of ['README.md', 'docs/getting-started.md', 'docs/site-getting-started.md', 'PRE-RELEASE.md']) expect(await read(page), page).toContain('npm install orivon-sdk')
  })

  it('write a command a reader types in a code block as `npx orivon-sdk <command>`, except the lines `help` prints and the lines a command prints', async () => {
    const pages = (await walk(REPO_ROOT)).filter((file) => file.endsWith('.md') && !['CHANGELOG.md', 'docs/cli.md', 'docs/cli-site.md', 'docs/cli-release.md'].includes(file))
    const found: string[] = []
    for (const page of pages) {
      const lines = (await read(page)).split('\n')
      let block: Array<[number, string]> | undefined
      for (const [index, line] of lines.entries()) {
        if (/^\s*(?:```|~~~)/.test(line)) {
          if (block !== undefined && !block.some(([, text]) => /^Next\b/.test(text))) for (const [at, text] of block) if (/^\s*(?:\$ )?orivon-sdk\s+[a-z-]/.test(text)) found.push(`${page}:${String(at + 1)}`)
          block = block === undefined ? [] : undefined
        } else block?.push([index, line])
      }
    }
    expect(found).toEqual([])
  })
})
