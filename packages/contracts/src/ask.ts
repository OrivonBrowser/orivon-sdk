// Transcribed from docs/architecture/capability-api.md's "orivon.askCrypto, orivon.askAddress and orivon.askAddresses" section.
//
// ask.ts - Asking the person which cryptocurrencies this browser has an integration for, and for the addresses they share with a site
// (ADR-TBD-five-orivon-members-answer-through-the-grants-a-site-already-asks-for)
//
// Held in its own file so capability-api.ts stays under the source-size
// limit; `Orivon.askCrypto`, `Orivon.askAddress` and `Orivon.askAddresses`
// there are the only members that point here.

/**
 * One address the person shared with the site.
 */
export interface SharedAddress {
  /** The crypto standard the address is of, as the page wrote it in its call: `'ETH_0_1'`, `'BTC_0_1'`. */
  standard: string
  /**
   * The address, in the form its standard's own function answers it: an
   * account address for `ETH_0_1`, a receiving address for `BTC_0_1`, and for
   * a standard whose identity is a public key, the key as that standard
   * writes it for people. It is the address the site's own grant gives it:
   * the same on every later visit, until the person changes what the site is
   * given.
   */
  address: string
}

/**
 * `orivon.askCrypto`: the codes of the cryptocurrencies this browser has an
 * integration for (`'BTC_0_1'`, `'ETH_0_1'`): each Crypto integration whose row
 * is on, once, at most 64. The list is the browser's, never an account's: it
 * is the same whichever account the person has connected, and when none is.
 * A private window lists the cryptocurrencies whose rows run in that window,
 * and looks at no account there either. The array is the page's own copy.
 *
 * The first call from a site asks the person, because the answer can tell
 * them apart from other people: the question is the one `orivon.use` draws
 * for `CRYPTO_ACCESS_0_1`'s `read` group, and the answer is one grant for
 * both. When the person declines, in this call or earlier in this visit, it
 * resolves `[]`: a page cannot tell a decline from a wallet with no
 * cryptocurrency. It needs no capability in the manifest.
 *
 * It is a call of the page's own: in a Worker and in a child process the page
 * forked it rejects `'unavailable'`.
 *
 * Rejects, with the closed codes of `errors.ts`:
 * - `'closed'`: the question ended with no answer (Escape, the tab closing,
 *   the page leaving).
 * - `'unavailable'`: the browser cannot ask now, and every call made in a
 *   Worker or a forked child.
 * - `'limit'`: another question of this frame is still unanswered, or the
 *   control channel refused for rate.
 */
export type OrivonAskCrypto = () => Promise<string[]>

/**
 * `orivon.askAddress`: one address the site may use. `standards` is the crypto
 * standards the page can work with, in the order it prefers, at most 8. The
 * person chooses the account, and the call resolves the address of the first
 * of those standards the account has one for, or `null` when the person
 * declines or has no account for any of them: a page cannot tell the two
 * apart.
 *
 * The question is the wallet's own connection question, the one
 * `orivon.use` draws for the address group of each crypto standard asked
 * (`addresses` of `ETH_0_1` and `BTC_0_1`) and the one a site of the
 * ordinary web draws when it connects a wallet. The answer is that same
 * grant, so a site that is already connected is answered without a question,
 * and with the address it was given before. A code in `standards` that is no
 * crypto standard of this browser is passed over. It needs no capability in
 * the manifest.
 *
 * It is a call of the page's own: in a Worker and in a child process the page
 * forked it rejects `'unavailable'`.
 *
 * Rejects, with the closed codes of `errors.ts`:
 * - `'invalid'`: `standards` is not a list of 1 to 8 standard codes.
 * - `'closed'`: the question ended with no answer (Escape, the tab closing,
 *   the page leaving).
 * - `'unavailable'`: the browser cannot ask now, and every call made in a
 *   Worker or a forked child.
 * - `'limit'`: another question of this frame is still unanswered, or the
 *   control channel refused for rate.
 */
export type OrivonAskAddress = (standards: string[]) => Promise<SharedAddress | null>

/**
 * `orivon.askAddresses`: the same question as `orivon.askAddress`, answered
 * with every address the person shares with the site for the standards asked,
 * in the order of `standards` and, within one standard, in the order its own
 * function answers them. It resolves `[]` when the person shares none. Its
 * rejections are `orivon.askAddress`'s.
 */
export type OrivonAskAddresses = (standards: string[]) => Promise<SharedAddress[]>
