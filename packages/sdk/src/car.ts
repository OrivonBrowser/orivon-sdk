// A folder as the CAR file an IPFS node imports, and the content id of its root. The importer is the one Kubo's
// layout is checked against: files cut in 262,144-byte chunks that are raw blocks, a balanced tree over a file that
// takes more than one, UnixFS directories with their links in name order, CIDv1 with SHA-256.
import { createHash } from 'node:crypto'
import { closeSync, openSync, readSync } from 'node:fs'
import { CarWriter } from '@ipld/car'
import { code as DAG_PB, decode as decodeNode } from '@ipld/dag-pb'
import { MemoryBlockstore } from 'blockstore-core/memory'
import { importer } from 'ipfs-unixfs-importer'
import type { ImporterOptions } from 'ipfs-unixfs-importer'
import { fixedSize } from 'ipfs-unixfs-importer/chunker'
import { balanced } from 'ipfs-unixfs-importer/layout'
import type { CID } from 'multiformats/cid'
import { packChanged } from './words/bundle.ts'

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
  /** The CAR whose only root is that directory, given to `write` part by part. */
  writeCar: (write: (part: Uint8Array) => void) => Promise<{ blocks: number, bytes: number }>
}

interface Block {
  cid: CID
  bytes: Uint8Array
}

/** Where a chunk of a file stands: what the CAR is written from, so no chunk is held between the two reads. */
interface Place {
  file: PackedFile
  at: number
  length: number
}

/** A block's multihash, which is how a link finds it whatever codec the link carries. */
const keyOf = (cid: CID): string => Buffer.from(cid.multihash.bytes).toString('hex')

/** The key of a raw block of `bytes`: a SHA-256 multihash is 0x12, 0x20 and the digest. */
const rawKeyOf = (bytes: Uint8Array): string => `1220${createHash('sha256').update(bytes).digest('hex')}`

/** Up to `length` bytes of the file `open` at `at`; fewer when it ends before. */
function readAt (open: number, at: number, length: number): Buffer {
  const bytes = Buffer.alloc(length)
  let read = 0
  while (read < length) {
    const more = readSync(open, bytes, read, length - read, at + read)
    if (more === 0) break
    read += more
  }
  return bytes.subarray(0, read)
}

/** The file in the pieces the importer cuts it in, each noted in `places` under its block's key; an empty file is one empty piece. */
function * piecesOf (file: PackedFile, places: Map<string, Place>): Generator<Uint8Array> {
  const open = openSync(file.absolute, 'r')
  try {
    for (let at = 0; ; at += CHUNK_BYTES) {
      const piece = readAt(open, at, CHUNK_BYTES)
      if (piece.length === 0 && at > 0) return
      const key = rawKeyOf(piece)
      if (!places.has(key)) places.set(key, { file, at, length: piece.length })
      yield piece
      if (piece.length < CHUNK_BYTES) return
    }
  } finally {
    closeSync(open)
  }
}

/** The chunk that stood at `place` when the folder was imported. */
function chunkAt (place: Place, key: string): Uint8Array {
  const open = openSync(place.file.absolute, 'r')
  try {
    const bytes = readAt(open, place.at, place.length)
    if (rawKeyOf(bytes) !== key) throw new Error(packChanged(place.file.relative))
    return bytes
  } finally {
    closeSync(open)
  }
}

/** Keeps the nodes of the tree, and lets go of each chunk whose place in a file is known. */
class NodeStore extends MemoryBlockstore {
  readonly nodes = new Map<string, Uint8Array>()
  private readonly places: ReadonlyMap<string, Place>

  constructor (places: ReadonlyMap<string, Place>) {
    super()
    this.places = places
  }

  override put (...[cid, value]: Parameters<MemoryBlockstore['put']>): ReturnType<MemoryBlockstore['put']> {
    if (!(value instanceof Uint8Array)) throw new Error('the importer gave a block in pieces')
    const key = keyOf(cid)
    if (!this.places.has(key)) this.nodes.set(key, value)
    return cid
  }
}

/** The root first, then each node followed by what it links to, in link order, a block once: the order `ipfs dag export` writes. */
function * walkOrder (root: CID, nodes: ReadonlyMap<string, Uint8Array>, places: ReadonlyMap<string, Place>, seen = new Set<string>()): Generator<Block> {
  const key = keyOf(root)
  if (seen.has(key)) return
  seen.add(key)
  const place = places.get(key)
  const bytes = nodes.get(key) ?? (place === undefined ? undefined : chunkAt(place, key))
  if (bytes === undefined) throw new Error(`the importer left out block ${root.toString()}`)
  yield { cid: root, bytes }
  if (root.code === DAG_PB) for (const link of decodeNode(bytes).Links) yield * walkOrder(link.Hash, nodes, places, seen)
}

/** `files` (already held to what a bundle may be) as one UnixFS directory. They are read once for the tree and once more for its CAR, and never held whole. */
export async function packFolder (files: readonly PackedFile[]): Promise<Packed> {
  const places = new Map<string, Place>()
  const store = new NodeStore(places)
  const candidates = [...files].sort((left, right) => Buffer.compare(Buffer.from(left.relative), Buffer.from(right.relative)))
    .map((file) => ({ path: file.relative, content: piecesOf(file, places) }))
  let root: CID | undefined
  for await (const entry of importer(candidates, store, { ...importOptions(1), wrapWithDirectory: true })) root = entry.cid
  if (root === undefined) throw new Error('the importer produced no root')
  const made = root
  return { cid: made.toString(), writeCar: (write) => writeBlocks(made, walkOrder(made, store.nodes, places), write) }
}

/** `blocks` as a CAR with the one root `root`: how many there were, and its length. */
async function writeBlocks (root: CID, blocks: Iterable<Block>, write: (part: Uint8Array) => void): Promise<{ blocks: number, bytes: number }> {
  const { writer, out } = CarWriter.create([root])
  const written = { blocks: 0, bytes: 0 }
  const drain = async (): Promise<void> => {
    for await (const part of out) {
      written.bytes += part.length
      write(part)
    }
  }
  const fill = async (): Promise<void> => {
    for (const block of blocks) {
      await writer.put(block)
      written.blocks += 1
    }
    await writer.close()
  }
  await Promise.all([fill(), drain()])
  return written
}

/** The content id `ipfs add` prints for one file with `--cid-version` 1 (the default when it is left out is 0): the importer `packFolder` uses, with no folder around the file. */
export async function fileCid (bytes: Uint8Array, cidVersion: 0 | 1 = 1): Promise<string> {
  let root: CID | undefined
  for await (const entry of importer([{ content: bytes }], new MemoryBlockstore(), importOptions(cidVersion))) root = entry.cid
  if (root === undefined) throw new Error('the importer produced no root')
  return root.toString()
}
