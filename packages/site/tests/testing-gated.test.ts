import { describe, expect, it } from 'vitest'
import { createFakeOrivon } from '../src/testing/index.ts'

// The members behind a grant: `fetch`, `integrations.installed` and `app.clientId`. The fake serves no data for them, so it
// answers as the browser does with the grant missing (`denied`) and as one that has nothing to give when it is held (`unavailable`).

describe('the members behind a grant', () => {
  it('reject denied while the site holds no grant for them', async () => {
    const { orivon } = createFakeOrivon()
    await expect(orivon?.fetch('example.com')).rejects.toMatchObject({ name: 'OrivonError', code: 'denied' })
    await expect(orivon?.integrations.installed()).rejects.toMatchObject({ name: 'OrivonError', code: 'denied' })
    await expect(orivon?.app.clientId()).rejects.toMatchObject({ name: 'OrivonError', code: 'denied' })
    await expect(orivon?.site.clientId()).rejects.toMatchObject({ code: 'denied' })
  })

  it('reject unavailable once the grant is held, since the fake has nothing to read', async () => {
    const { orivon } = createFakeOrivon({ grants: [{ capability: 'fetch' }, { capability: 'integrations.list' }, { capability: 'install.id' }] })
    await expect(orivon?.fetch('example.com')).rejects.toMatchObject({ code: 'unavailable' })
    await expect(orivon?.integrations.installed()).rejects.toMatchObject({ code: 'unavailable' })
    await expect(orivon?.app.clientId()).rejects.toMatchObject({ code: 'unavailable' })
  })

  it('follow a grant the person gives and takes back', async () => {
    const fake = createFakeOrivon()
    expect(await fake.orivon?.app.requestGrant({ capability: 'fetch' })).toBe(true)
    await expect(fake.orivon?.fetch('example.com')).rejects.toMatchObject({ code: 'unavailable' })
    fake.setGrants([])
    await expect(fake.orivon?.fetch('example.com')).rejects.toMatchObject({ code: 'denied' })
  })

  it('count no grant for a site the browser does not know', async () => {
    const { orivon } = createFakeOrivon({ state: 'unregistered', grants: [{ capability: 'fetch' }] })
    await expect(orivon?.fetch('example.com')).rejects.toMatchObject({ code: 'denied' })
  })

  it('give the fail-closed surface\'s plain-object denial when the browser refuses to speak for the page', async () => {
    const { orivon } = createFakeOrivon({ state: 'refused', grants: [{ capability: 'fetch' }] })
    const failure = await orivon?.fetch('example.com').catch((error: unknown) => error)
    expect(failure).not.toBeInstanceOf(Error)
    expect(failure).toMatchObject({ name: 'OrivonError', code: 'denied' })
    await expect(orivon?.integrations.installed()).rejects.toMatchObject({ code: 'denied' })
    await expect(orivon?.integrations.install({ address: 'ipfs://x', sha256: 'sha256:x' })).rejects.toMatchObject({ code: 'denied' })
  })
})

describe('orivon.integrations.install', () => {
  it('needs no grant and adds nothing: the answer is refused, as it is for any call the browser will not show a sheet for', async () => {
    const { orivon } = createFakeOrivon()
    expect(await orivon?.integrations.install({ address: 'ipfs://bafy', sha256: `sha256:${'0'.repeat(64)}` })).toBe('refused')
  })
})
