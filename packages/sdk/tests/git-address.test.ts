import { describe, expect, it } from 'vitest'
import { parseProjectText } from '../src/project.ts'
import { parseGit } from '../src/git-address.ts'
import * as words from '../src/words.ts'

describe('parseGit', () => {
  it('takes an https address of a repository on a host, whatever the host', () => {
    expect(parseGit('https://github.com/acme/names.git')).toEqual({ kind: 'https', host: 'github.com' })
    expect(parseGit('HTTPS://Git.Example.ORG:8443/acme/names')).toEqual({ kind: 'https', host: 'git.example.org' })
    expect(parseGit('https://user@codeberg.org/acme/names.git')).toEqual({ kind: 'https', host: 'codeberg.org' })
  })

  it('knows an ssh address, the URL forms and `host:path`, as one only someone the host knows can clone', () => {
    expect(parseGit('git@github.com:acme/names.git')).toEqual({ kind: 'ssh', host: 'github.com' })
    expect(parseGit('github.com:acme/names.git')).toEqual({ kind: 'ssh', host: 'github.com' })
    expect(parseGit('ssh://git@github.com/acme/names.git')).toEqual({ kind: 'ssh', host: 'github.com' })
    expect(parseGit('ssh://git@git.example.org:2222/acme/names.git')).toEqual({ kind: 'ssh', host: 'git.example.org' })
    expect(parseGit('git+ssh://git@github.com/acme/names.git')).toEqual({ kind: 'ssh', host: 'github.com' })
  })

  it('refuses what is no address: words, a bare host, another scheme, a local path, a password, a space', () => {
    for (const git of [
      'not an address', 'acme/names', 'github.com', 'https://github.com', 'https://github.com/', 'https://', 'https:/github.com/acme',
      'http://github.com/acme/names.git', 'git://github.com/acme/names.git', 'file:///home/me/names', '/home/me/names', '../names', 'C:\\work\\names',
      'https://user:secret@github.com/acme/names.git', 'https://github.com/acme/my names.git', ' https://github.com/acme/names.git', 'https://github.com/acme/names.git\n',
      'ssh://git@github.com', 'localhost:names', ''
    ]) expect(parseGit(git), JSON.stringify(git)).toBeUndefined()
  })
})

describe('listing.git in the project file', () => {
  const only = (git: unknown): string[] => parseProjectText(JSON.stringify({ listing: { git } })).findings.map((finding) => finding.what)

  it('is accepted as an https address and as an ssh address, which only warns later', () => {
    expect(only('https://github.com/acme/names.git')).toEqual([])
    expect(only('git@github.com:acme/names.git')).toEqual([])
    expect(only('https://example.com/replace-with-your-repository.git')).toEqual([])
  })

  it('is refused when it is no address, naming the field and what was written', () => {
    expect(only('not an address')).toEqual([words.projectGit('not an address')])
    expect(only('http://github.com/acme/names.git')).toEqual([words.projectGit('http://github.com/acme/names.git')])
    expect(words.projectGit('not an address')).toBe('listing.git must be the https:// address of a repository, such as https://github.com/acme/names.git (an ssh address only warns), with no spaces and no password, got "not an address"')
  })

  it('is still refused as text first when it is no text', () => {
    expect(only(3)).toEqual([words.projectText('listing.git', 3)])
    expect(only('')).toEqual([words.projectText('listing.git', '')])
  })

  it('is read as it was written, so the reproduce line clones what the developer typed', () => {
    expect(parseProjectText('{ "listing": { "git": "git@github.com:acme/names.git" } }').settings?.listing?.git).toBe('git@github.com:acme/names.git')
  })
})
