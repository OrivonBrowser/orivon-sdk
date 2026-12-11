// Transcribed from docs/architecture/capability-api.md's "orivon.resolve" section.
//
// resolve.ts - Reading the records of a name (ADR-TBD-five-orivon-members-answer-through-the-grants-a-site-already-asks-for)
//
// Held in its own file so capability-api.ts stays under the source-size
// limit; `Orivon.resolve` there is the only member that points here.

/**
 * One record of a name, as the person's own resolvers answered it.
 */
export interface ResolvedRecord {
  /**
   * What the record points to, and so how `value` is read: each type has its
   * line below. The set is closed for this version of the interface; a later
   * version may add a type, so a page ignores a type it does not know.
   */
  type:
    | 'ipv4' | 'ipv6' // a server; `value` is the address literal
    | 'ipfs' // content named by its hash; the CID
    | 'ipns' // content under a key its owner can point elsewhere; the key, or the domain a DNSLink names
    | 'bzz' // content named by its reference; the reference
    | 'arw' // content named by its transaction; the transaction id
    | 'ethfs' // a file kept on a chain; the pointer
    | 'magnet' // content shared between peers; the whole link
    | 'ddoc' // a bundle the site published the hash of; the bundle hash
    | 'web3' // a contract that serves the site; its address, then `:` and the chain when that is not the main network
    | 'https' | 'http' // another address of the web; the whole URL
  /**
   * The address, in the form its protocol writes it and with no scheme of the
   * browser's in front, as the lines of `type` say. At most 2,048 characters.
   */
  value: string
  /**
   * True only when the browser proved the answer on the person's machine, as
   * its light client does for a `.eth` name. False when it took a server's
   * word: ordinary DNS, a node that proves nothing, or an installed name
   * resolver. The records of one lookup are answered together, so each
   * carries what that lookup proved: true only when every record of the
   * answer was proven.
   */
  proven: boolean
}

/**
 * `orivon.resolve`: the records of a name, read through the resolvers this
 * person's browser uses and in the person's Name resolution priority, the way
 * a tab that loads the name reads them: a `.eth` name from the chain it is
 * registered on, a name of the ordinary web from DNS, either from an
 * installed name resolver where the person placed one. The answer is the
 * records and nothing of who answered.
 *
 * `domain` is a string: one domain name, at most 253 characters, with no
 * scheme, path or port. A name nobody has records for resolves `[]`: that is
 * an answer, not a failure. The record the name's owner set as the site's
 * default comes first.
 *
 * The first call from a site asks the person, through the question
 * `orivon.use('NAMES_0_3')` draws for that code's `resolve` group, and the
 * answer is one grant for both: a site the person answered through either is
 * not asked again by the other. It needs no capability in the manifest. A
 * record that is an address of this computer or of the person's local
 * network is left out, so a page cannot map a network by the names it asks.
 *
 * It is a call of the page's own: in a Worker and in a child process the page
 * forked it rejects `'unavailable'`.
 *
 * Rejects, with the closed codes of `errors.ts`:
 * - `'invalid'`: `domain` is not a string, is empty or longer than 253
 *   characters, or is not a domain name.
 * - `'denied'`: the person answered Not now, answered so earlier in this
 *   visit, or took the permission back.
 * - `'closed'`: the question ended with no answer (Escape, the tab closing,
 *   the page leaving).
 * - `'unavailable'`: nothing in this browser resolves names now (the person
 *   has the standard off, or the resolver could not answer), and every call
 *   made in a Worker or a forked child.
 * - `'timeout'`: the lookup took longer than the browser allows one.
 * - `'limit'`: another question of this frame is still unanswered, or the
 *   control channel refused for rate.
 */
export type OrivonResolve = (domain: string) => Promise<ResolvedRecord[]>
