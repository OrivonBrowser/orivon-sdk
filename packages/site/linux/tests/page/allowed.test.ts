import { expect, it } from 'vitest'
import { filesRefused } from '../../src/page/allowed.js'

const throws = (code: string) => async () => { throw Object.assign(new Error(code), { code }) }

it('says the files are refused for the browser and the system codes, and for nothing else', async () => {
  for (const code of ['denied', 'EACCES', 'EPERM']) expect(await filesRefused('/orivon/app', throws(code))).toBe(true)
  for (const code of ['ENOENT', 'notFound', 'EIO']) expect(await filesRefused('/orivon/app', throws(code))).toBe(false)
  expect(await filesRefused('/orivon/app', async () => [])).toBe(false)
})
