import { describe, expect, it } from 'vitest'
import { EXPECTED_MARK, formatRows, groupRows } from './docs-rows.ts'

const row = (page: string, name: string): { name: string, file: string } => ({ name, file: `/work/packages/sdk/tests/docs-pages-${page}.test.ts` })

describe('groupRows', () => {
  const list = [
    row('web3sites', 'the command lines > web3sites.mdx:33 `npx orivon-sdk init` is a command line'),
    row('web3sites', `the permissions > ${EXPECTED_MARK} web3sites.mdx:177 net.https.connect is detected`),
    row('port-an-app', `start > ${EXPECTED_MARK} port-an-app.mdx:72 prints the ready line`),
    row('web3sites', `the permissions > ${EXPECTED_MARK} web3sites.mdx:178 net.tcp.connect is detected`),
    { name: 'a > b', file: '/work/scripts/other.test.ts' }
  ]

  it('counts the rows of each page and names those that expect to fail, without their describe and mark, and leaves other files out', () => {
    expect(groupRows(list)).toEqual([
      { page: 'web3sites', rows: 3, expected: ['web3sites.mdx:177 net.https.connect is detected', 'web3sites.mdx:178 net.tcp.connect is detected'] },
      { page: 'port-an-app', rows: 1, expected: ['port-an-app.mdx:72 prints the ready line'] }
    ])
  })

  it('reads a row whose title holds the separator of describes, and one with no describe or with two', () => {
    expect(groupRows([row('x', `d > ${EXPECTED_MARK} x.mdx:1 a > b`), row('x', `${EXPECTED_MARK} x.mdx:2 c`), row('x', `d > e > ${EXPECTED_MARK} x.mdx:3 f`), row('x', 'd > x.mdx:4 g')])[0]).toEqual({ page: 'x', rows: 4, expected: ['x.mdx:1 a > b', 'x.mdx:2 c', 'x.mdx:3 f'] })
  })
})

describe('formatRows', () => {
  const pages = [{ page: 'web3sites', rows: 3, expected: ['web3sites.mdx:177 a'] }, { page: 'frameworks', rows: 2, expected: [] }]

  it('prints a count for each page and in all, then the rows that expect to fail under their page', () => {
    expect(formatRows(pages)).toEqual([
      'web3sites       3 rows      1 expect to fail      2 hold',
      'frameworks      2 rows      0 expect to fail      2 hold',
      'total           5 rows      1 expect to fail      4 hold',
      '',
      'web3sites: expect to fail',
      '  web3sites.mdx:177 a'
    ])
  })

  it('prints only the counts when asked', () => {
    expect(formatRows(pages, true)).toHaveLength(3)
  })
})
