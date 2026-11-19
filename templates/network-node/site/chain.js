// FIXED ANSWERS. This node answers from the table below and reads no chain: replace what node.js imports from here with a client of a
// real node (README.md, "From a table to a node"). The addresses, hashes and amounts are made up.
export const CHAIN_ID = 1

export const HEAD = {
  number: 20_000_000,
  hash: `0x${'11'.repeat(32)}`,
  parentHash: `0x${'10'.repeat(32)}`,
  timestamp: 1_719_000_000,
  gasLimit: 30_000_000,
  gasUsed: 12_000_000,
  baseFeePerGas: '0x2540be400',
  miner: `0x${'22'.repeat(20)}`,
  transactions: []
}

export const GAS_PRICE = '0x3b9aca00'
export const PRIORITY_FEE = '0x3b9aca00'

/** The state of each account at HEAD, by lower-case address; an address not here is empty. */
export const ACCOUNTS = {
  [`0x${'aa'.repeat(20)}`]: { balance: '0xde0b6b3a7640000', nonce: 7 }
}
export const EMPTY_ACCOUNT = { balance: '0x0', nonce: 0 }
