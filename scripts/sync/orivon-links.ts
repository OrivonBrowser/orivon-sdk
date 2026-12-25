// The links a page makes into Orivon's repository name the commit the copies came from, not a branch: a branch moves, and
// a link to the file the page describes must keep showing that file. SOURCE.json is the one home of the commit; the sync
// rewrites it in every page (as it writes the compatibility line), and check:docs-links fails on a link that carries another.
import { REPOSITORY } from './source-file.ts'

/** Where this SDK is published: the address a page uses to link another page of it, for a page that is copied out of the repository. */
export const SDK_REPOSITORY = 'https://github.com/Sp3rick/orivon-sdk'

/** The pages a developer or an agent is sent to: the ones whose links the guard reads and the sync rewrites. */
export const LINK_PAGES = /^(?:README\.md|INTEGRATIONS\.md|PRE-RELEASE\.md|docs\/.+\.md|skills\/.+\.md|\.claude\/skills\/.+\.md|packages\/[^/]+\/[^/]+\.md|templates\/[^/]+\/[^/]+\.md)$/

const ADDRESS_END = '[^\\s)>"\'`\\]]'

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A link into Orivon's repository: its kind (`blob` or `tree`), the ref it names and the path after it. */
export const ORIVON_LINK = new RegExp(`${escaped(REPOSITORY)}/(blob|tree)/([^/\\s)>"'\`\\]]+)/(${ADDRESS_END}*)`, 'g')

/** A link into this SDK's own repository, `main` being the only ref a page may name: the kind and the path. */
export const SDK_LINK = new RegExp(`${escaped(SDK_REPOSITORY)}/(blob|tree)/main/(${ADDRESS_END}*)`, 'g')

/** `text` with every link into Orivon's repository pointed at `commit`; a text with none comes back as it was. */
export function pinOrivonLinks (text: string, commit: string): string {
  return text.replace(ORIVON_LINK, (_whole, kind: string, _ref: string, path: string) => `${REPOSITORY}/${kind}/${commit}/${path}`)
}
