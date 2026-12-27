// The package of a release: one `orivon-console/1` full archive, as Orivon Console writes and reads it. It holds the
// site's CAR and the signed IPNS record that points at it, and no private key in any form.
import { createHash } from 'node:crypto'
import { zipStored } from './zip.ts'

export interface Release {
  /** The manifest's `name`. */
  siteName: string
  cid: string
  car: Buffer
  /** The bytes of the site's files. */
  bytes: number
  /** The IPNS name. */
  name: string
  sequence: number
  validUntil: string
  record: Buffer
  sdkVersion: string
  now: Date
}

/** The most an archive may hold. */
export const MOST_BYTES = 1024 * 1024 * 1024

const cleaned = (text: string): string => text.replace(/[\u0000-\u001f\u007f]/g, ' ')

/** `<label>-<yyyy-mm-dd>.orivon-console.zip`, the label cleaned to what a file name takes. */
export function packageName (siteName: string, now: Date): string {
  const base = cleaned(siteName).replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60) || 'console'
  return `${base}-${now.toISOString().slice(0, 10)}.orivon-console.zip`
}

export function packageOf (release: Release): Buffer {
  const { cid, car, name } = release
  const label = cleaned(release.siteName).slice(0, 200)
  const carPath = `blocks/ipfs-${cid}.car`
  const recordPath = `records/${name}.bin`
  const manifest = {
    format: 'orivon-console/1',
    exportedAt: release.now.toISOString(),
    consoleVersion: `orivon-sdk/${release.sdkVersion}`,
    form: 'full',
    blocks: [{ id: `ipfs:${cid}`, protocol: 'ipfs', root: cid, role: 'site', label, pointers: [name], names: [], bytes: release.bytes, car: { path: carPath, sha256: createHash('sha256').update(car).digest('hex') } }],
    ipnsKeys: [{ id: name, label, value: `/ipfs/${cid}`, sequence: release.sequence, validUntil: release.validUntil, record: { path: recordPath } }],
    feeds: [],
    names: [],
    addons: []
  }
  return zipStored([
    { name: 'orivon-console.json', bytes: Buffer.from(JSON.stringify(manifest, null, 2)) },
    { name: carPath, bytes: car },
    { name: recordPath, bytes: release.record }
  ])
}
