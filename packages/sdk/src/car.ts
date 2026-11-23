// A folder as the CAR file an IPFS node imports, and the content id of its root. The importer is the one Kubo's
// layout is checked against: files cut in 262,144-byte chunks that are raw blocks, a balanced tree over a file that
// takes more than one, UnixFS directories with their links in name order, CIDv1 with SHA-256.
import { readFileSync } from 'node:fs'
import { CarWriter } from '@ipld/car'
import { code as DAG_PB, decode as decodeNode } from '@ipld/dag-pb'
import { MemoryBlockstore } from 'blockstore-core/memory'
import { importer } from 'ipfs-unixfs-importer'
import type { ImporterOptions } from 'ipfs-unixfs-importer'
import { fixedSize } from 'ipfs-unixfs-importer/chunker'
import { balanced } from 'ipfs-unixfs-importer/layout'
import type { CID } from 'multiformats/cid'

export const CHUNK_BYTES = 262_144
/** Kubo's own limits: a node of a file holds 174 links, and a directory turns into a HAMT shard past 256 KiB of links. */
const MAX_CHILDREN = 174
const SHARD_THRESHOLD_BYTES = 262_144

/** What `ipfs add` does with a file and a folder: `--cid-version 1` also makes the leaves raw blocks, and version 0 leaves them nodes of the tree. */
const importOptions = (cidVersion: 0 | 1): ImporterOptions => ({
  cidVersion,
  rawLeaves: cidVersion === 1,
  chunker: fixedSize({ chunkSize: CHUNK_BYTES }),
  layout: balanced({ maxChildrenPerNode: MAX_CHILDREN }),
  shardSplitThresholdBytes: SHARD_THRESHOLD_BYTES,
  shardSplitStrategy: 'links-bytes'
})

export interface PackedFile {
  /** Relative to the folder, with `/` for every separator. */
  relative: string
  absolute: string
}

export interface Packed {
  /** The root, `bafy...`. */
  cid: string
  car: Buffer
  blocks: number
}

interface Block {
  cid: CID
  bytes: Uint8Array
}

/** The memory blockstore keeps a block by its multihash and hands back a raw-codec CID, so the codec a link carries is the one to trust. */
const keyOf = (cid: CID): string => Buffer.from(cid.multihash.bytes).toString('hex')

async function readBlock (chunks: Generator<Uint8Array> | AsyncGenerator<Uint8Array>): Promise<Uint8Array> {
  const parts: Uint8Array[] = []
  for await (const chunk of chunks) parts.push(chunk)
  return parts.length === 1 ? parts[0] as Uint8Array : Buffer.concat(parts)
}

/** The root first, then each node followed by what it links to, in link order, a block once: the order `ipfs dag export` writes. */
function walkOrder (root: CID, stored: ReadonlyMap<string, Uint8Array>): Block[] {
  const ordered: Block[] = []
  const seen = new Set<string>()
  const visit = (cid: CID): void => {
    const key = keyOf(cid)
    if (seen.has(key)) return
    seen.add(key)
    const bytes = stored.get(key)
    if (bytes === undefined) throw new Error(`the importer left out block ${cid.toString()}`)
    ordered.push({ cid, bytes })
    if (cid.code === DAG_PB) for (const link of decodeNode(bytes).Links) visit(link.Hash)
  }
  visit(root)
  return ordered
}

/** `files` (already held to what a bundle may be) as one UnixFS directory, written out as a CAR whose only root is that directory. */
export async function packFolder (files: readonly PackedFile[]): Promise<Packed> {
  const store = new MemoryBlockstore()
  const candidates = [...files].sort((left, right) => Buffer.compare(Buffer.from(left.relative), Buffer.from(right.relative)))
    .map((file) => ({ path: file.relative, content: readFileSync(file.absolute) }))
  let root: CID | undefined
  for await (const entry of importer(candidates, store, { ...importOptions(1), wrapWithDirectory: true })) root = entry.cid
  if (root === undefined) throw new Error('the importer produced no root')
  const stored = new Map<string, Uint8Array>()
  for await (const pair of store.getAll()) stored.set(keyOf(pair.cid), await readBlock(pair.bytes))
  const { writer, out } = CarWriter.create([root])
  const written = (async (): Promise<Buffer> => {
    const parts: Uint8Array[] = []
    for await (const part of out) parts.push(part)
    return Buffer.concat(parts)
  })()
  const ordered = walkOrder(root, stored)
  for (const block of ordered) await writer.put(block)
  await writer.close()
  return { cid: root.toString(), car: await written, blocks: ordered.length }
}

/** The content id `ipfs add` prints for one file with `--cid-version` 1 (the default when it is left out is 0): the importer `packFolder` uses, with no folder around the file. */
export async function fileCid (bytes: Uint8Array, cidVersion: 0 | 1 = 1): Promise<string> {
  let root: CID | undefined
  for await (const entry of importer([{ content: bytes }], new MemoryBlockstore(), importOptions(cidVersion))) root = entry.cid
  if (root === undefined) throw new Error('the importer produced no root')
  return root.toString()
}
