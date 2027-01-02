// The committed schema against this repository's own manifests: every template's, and two that the browser refuses.
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './lib.ts'
import { MANIFEST_SCHEMA_FILE } from './sync/gen-manifest-schema.ts'
import { schemaProblems } from './sync/schema-validate.ts'
import type { Schema } from './sync/ts-schema.ts'

const TEMPLATES = join(REPO_ROOT, 'templates')
const MANIFEST = 'site/.well-known/orivon.json'

async function schema (): Promise<Schema> {
  return JSON.parse(await readFile(join(REPO_ROOT, MANIFEST_SCHEMA_FILE), 'utf8')) as Schema
}

/** The manifest of a template with each `{{key}}` written as the default `init` offers for it. */
async function manifestOf (template: string): Promise<Record<string, unknown>> {
  const { prompts } = JSON.parse(await readFile(join(TEMPLATES, template, 'template.json'), 'utf8')) as { prompts: { key: string, default: string }[] }
  const text = (await readFile(join(TEMPLATES, template, MANIFEST), 'utf8')).replace(/\{\{(\w+)\}\}/g, (_all, key: string) => {
    const prompt = prompts.find((candidate) => candidate.key === key)
    if (prompt === undefined) throw new Error(`${template} writes {{${key}}}, which no prompt answers`)
    return prompt.default
  })
  return JSON.parse(text) as Record<string, unknown>
}

describe('the manifest schema', () => {
  it('accepts the manifest of every template', async () => {
    const folders = (await readdir(TEMPLATES, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    // A framework template holds no manifest: `build` composes it from `orivon.json` and what the code uses.
    const kinds = await Promise.all(folders.map(async (name) => (JSON.parse(await readFile(join(TEMPLATES, name, 'template.json'), 'utf8')) as { kind?: unknown }).kind))
    // A desktop template and a plugin's hold no manifest either: their build composes one.
    const templates = folders.filter((_name, at) => kinds[at] !== 'web3site' && kinds[at] !== 'desktop' && kinds[at] !== 'plugin' && kinds[at] !== 'linux')
    expect(templates.length).toBe(folders.length - 17)
    const wanted = await schema()
    for (const template of templates) expect(schemaProblems(wanted, await manifestOf(template)), template).toEqual([])
  })

  it('refuses a manifest with an unknown key at the top of capabilities, and one with an unknown key at a nested level', async () => {
    const wanted = await schema()
    const base = await manifestOf('name-resolution')
    expect(schemaProblems(wanted, { ...base, capabilities: { printing: {} } })).toEqual(['$.capabilities.printing is not allowed'])
    expect(schemaProblems(wanted, { ...base, capabilities: { net: { https: { connectt: ['api.example:443'] } } } })).toEqual(['$.capabilities.net.https.connectt is not allowed'])
  })

  it('accepts the three capabilities the browser learned after the first schema, and refuses what each does not carry', async () => {
    const wanted = await schema()
    const base = await manifestOf('name-resolution')
    expect(schemaProblems(wanted, { ...base, capabilities: { fetch: {}, integrations: { list: true }, install: { id: true } } })).toEqual([])
    expect(schemaProblems(wanted, { ...base, capabilities: { fetch: { hosts: [] } } })).toEqual(['$.capabilities.fetch.hosts is not allowed'])
    expect(schemaProblems(wanted, { ...base, capabilities: { install: { id: false } } })).toEqual(['$.capabilities.install.id must be true'])
  })

  it('is open at the root, as the browser ignores a member it does not know', async () => {
    const base = await manifestOf('name-resolution')
    expect(schemaProblems(await schema(), { ...base, $schema: './manifest.schema.json', icons: [] })).toEqual([])
  })
})
