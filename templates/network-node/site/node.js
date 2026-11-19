import { defineIntegration, refuse } from './vendor/orivon-integration.js'
import { ACCOUNTS, CHAIN_ID, EMPTY_ACCOUNT, GAS_PRICE, HEAD, PRIORITY_FEE } from './chain.js'

// The forms ETH_NET_0_1 asks of every node, whatever answers behind it: an argument that is not one is refused `invalid`.
const ADDRESS = /^0x[0-9a-fA-F]{40}$/
const HASH = /^0x[0-9a-fA-F]{64}$/
const SLOT = /^0x[0-9a-fA-F]{1,64}$/
const QUANTITY = /^0x(?:0|[1-9a-fA-F][0-9a-fA-F]{0,63})$/
const TAGS = ['latest', 'finalized', 'safe']
const MAX_LOG_BLOCKS = 1024

function form (value, pattern, what) {
  if (typeof value !== 'string' || !pattern.test(value)) throw refuse('invalid', `${String(value).slice(0, 40)} is not ${what}`)
  return value
}

function block (value = 'latest') {
  if (TAGS.includes(value) || HASH.test(value) || QUANTITY.test(value)) return value
  throw refuse('invalid', 'not a block')
}

const isHead = (tag) => TAGS.includes(tag) || tag === HEAD.hash || Number.parseInt(tag, 16) === HEAD.number

/** The table holds the chain at its head block alone: a question about another block is one it cannot answer. */
function atHead (value) {
  if (!isHead(block(value))) throw refuse('unavailable', 'the fixed table holds the head block only')
}

function account (address, value) {
  atHead(value)
  const key = form(address, ADDRESS, 'an address').toLowerCase()
  return Object.hasOwn(ACCOUNTS, key) ? ACCOUNTS[key] : EMPTY_ACCOUNT
}

/** A transaction object is checked as the standard checks it; the fixed table then has no contract to run. */
function cannotRun (transaction, value) {
  for (const key of ['from', 'to']) if (transaction[key] !== undefined) form(transaction[key], ADDRESS, `an address in ${key}`)
  for (const key of ['gasPrice', 'maxFeePerGas', 'maxPriorityFeePerGas', 'value']) if (transaction[key] !== undefined) form(transaction[key], QUANTITY, `a quantity in ${key}`)
  block(value)
  return refuse('unavailable', 'the fixed table runs no contract')
}

const lacks = (what) => refuse('unavailable', `the fixed table holds no ${what}`)

function blockNumber (value) {
  return TAGS.includes(value) ? HEAD.number : Number.parseInt(form(value, QUANTITY, 'a block number'), 16)
}

defineIntegration({
  ETH_NET_0_1_READONLY: {
    async chainId () { return CHAIN_ID },
    async blockNumber () { return HEAD.number },
    async getBalance (_context, address, at) { return account(address, at).balance },
    async getTransactionCount (_context, address, at) { return account(address, at).nonce },
    async getCode (_context, address, at) {
      account(address, at)
      return new Uint8Array(0)
    },
    async getStorageAt (_context, address, slot, at) {
      account(address, at)
      form(slot, SLOT, 'a storage slot')
      return new Uint8Array(32)
    },
    async call (_context, transaction, at) { throw cannotRun(transaction, at) },
    async estimateGas (_context, transaction, at) { throw cannotRun(transaction, at) },
    async gasPrice () { return GAS_PRICE },
    async maxPriorityFeePerGas () { return PRIORITY_FEE },
    async feeHistory () { throw lacks('fee history') },
    async getBlock (_context, at) { return isHead(block(at)) ? { ...HEAD, transactions: [...HEAD.transactions] } : null },
    async getTransaction (_context, hash) {
      form(hash, HASH, 'a hash')
      return null
    },
    async getTransactionReceipt (_context, hash) {
      form(hash, HASH, 'a hash')
      return null
    },
    async getLogs (_context, filter) {
      const blocks = blockNumber(filter.toBlock) - blockNumber(filter.fromBlock) + 1
      if (blocks > MAX_LOG_BLOCKS) throw refuse('limit', `a range of ${String(blocks)} blocks, past the ${String(MAX_LOG_BLOCKS)} allowed`)
      return []
    },
    async getProof () { throw lacks('proof') }
  }
}, { id: 'node' })
