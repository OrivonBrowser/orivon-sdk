// The Store listing draft `listing` writes, and what the Store's reader says of it.
import { counted, shown } from './shared.ts'

/** What each reason the Store's reader gives means for a draft, by the reason it names. */
export const LISTING_REASONS: Readonly<Record<string, string>> = {
  'too-large': 'The listing is longer than the Store reads: shorten the description, the changelog or the reproduce text.',
  'not-text': 'The listing is not UTF-8 text.',
  'not-json': 'The listing is not JSON.',
  'not-an-object': 'The listing is not an object of fields.',
  'wrong-schema': 'The schema must be orv.store.integration/1.',
  'unknown-key': 'The listing has a field the Store does not know.',
  'missing-key': 'A field the Store requires is missing: set it in the listing part of orivon-sdk.json.',
  'bad-type': 'A field is not the kind of value the Store expects.',
  'bad-length': 'A text is empty or longer than the Store shows.',
  'bad-text': 'A text holds a control, direction or zero-width character, or a space at the end of a line.',
  'bad-address': 'An address is not an ipfs://, bzz:// or ethfs: address the Store can read.',
  'no-verifiable-source': 'The Store checks pictures and downloads against their address, so each needs an ipfs://, bzz:// or ethfs: one: an https address alone is never read.',
  'mutable-download': 'The download must be an address of fixed content (ipfs:// or bzz://), never an ipns:// name.',
  'bad-hash': 'The bundle hash is not sha256: and 64 hexadecimal digits: run orivon-sdk hash and orivon-sdk pack again.',
  'bad-id': 'The interactions id is a whole number from 1.',
  'bad-package': 'The manifest id is not a package name a package may take (lower-case labels joined by dots, not starting with orivon.).',
  'bad-version': 'The manifest version is not a semantic version.',
  'bad-types': 'The manifest holds an integration of a type the Store does not know, or none.',
  'bad-grants': 'The manifest asks for a capability or standard the Store cannot list.',
  'bad-members': 'The members of the pack are not well formed.',
  'few-members': 'A pack names at least two integrations.',
  'too-many': 'There are more screenshots, members or grants than a listing holds.',
  'bad-license': 'The license is not an SPDX expression.'
}

export const LISTING_DRAFT_FILE = 'listing.draft.json'
export const PACK_FILE = 'pack.json'
const bytesText = (bytes: number): string => bytes.toLocaleString('en-US')

export const listingNoPack = 'is missing: run orivon-sdk pack first, which writes it'
export const listingPackUnreadable = (reason: string): string => `cannot be read: ${reason}`
export const listingPackShape = 'is not what orivon-sdk pack writes: run orivon-sdk pack again'
export const listingPackStale = (packed: string, now: string): string => `was written for another state of the site folder (pack: ${packed}, now: ${now}): run orivon-sdk hash and orivon-sdk pack again`
export const listingInteractionsId = (got: string): string => `--interactions-id must be a whole number from 1, got ${shown(got)}`
export const listingInteractionsDefault = 'interactionsId is 1 for now: the Store fills in the one its contract gives the listing when you publish'
export const listingPictureFile = (field: string, path: string): string => `${field} names ${shown(path)}, which is not a file in the site folder`
export const listingPictureUnreadable = (field: string, value: string): string => `${field} is neither an address (ipfs://, bzz://, ethfs: or https://) nor a file of the site folder: ${shown(value)}`
export const listingFileName = (path: string): string => `${shown(path)} is a file name the Store's publish page refuses in a bundle: rename the file`
export const listingFileNameMore = (count: number): string => `${counted(count, 'more file name')} ${count === 1 ? 'is' : 'are'} refused the same way`
const SHELL_SAFE = /^[A-Za-z0-9_@%+=:,./-]+$/
/** `text` as one word of a shell line: itself when nothing in it is special, else in single quotes. */
const shellWord = (text: string): string => (SHELL_SAFE.test(text) ? text : `'${text.replace(/'/g, "'\\''")}'`)
/** The line that rebuilds the bundle: the tag cloned into a folder named for the package, then `hash` and `pack` inside it. */
export const listingReproduce = (git: string, version: string, folder: string, sdk: string, cid: string, bundleHash: string): string =>
  `git clone --branch ${shellWord(`v${version}`)} ${shellWord(git)} ${shellWord(folder)} && cd ${shellWord(folder)} && npx @orivon/sdk@${sdk} hash && npx @orivon/sdk@${sdk} pack  # CID ${cid}, pkg-hash ${bundleHash}`
export const gitPlaceholder = (git: string): string => `listing.git is ${shown(git)}, an address that is a placeholder: set it to the repository that holds the source, which a provider reads and the reproduce line clones`
export const gitSsh = (git: string): string => `listing.git is ${shown(git)}, an ssh address that only someone the host knows can clone: write the https:// address of the repository, which a provider reads and the reproduce line clones with no account`
export const listingWrote = (path: string, bytes: number, max: number): string => `wrote ${path} · ${bytesText(bytes)} of ${bytesText(max)} bytes`
export const listingAccepted = 'the Store\'s reader accepts it'
export const listingRefused = (reason: string, field: string): string => `the Store's reader refuses it: ${reason} (${field}): ${LISTING_REASONS[reason] ?? `The Store would not show it (${reason}).`}`
export const listingPublish = (site: string, cid: string): string => `In the Store's publish page, pick the folder ${site}/ (the page must show CID ${cid}) and paste the draft's fields.`
export const listingNoIntegrations = 'the Store lists integrations and this manifest declares none: a Web3site is published as the folder orivon-sdk pack writes, at the ipfs:// address of the CID it prints'
