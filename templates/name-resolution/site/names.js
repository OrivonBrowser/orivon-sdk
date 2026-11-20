// The names this resolver answers: the label before {{namespace}}, then the records it points to (README: "What a name can answer").
// `shop` points at the address of ../sample-site/ as it ships; `docs` at a server by its address.
export const NAMESPACE = '{{namespace}}'
export const OPERATOR = '{{name}}'

export const NAMES = {
  shop: [{ type: 'ipfs', value: 'ipfs://bafybeidal57h7gmar3r4rlfycklidjymsyb5dqgr3sr7tqlzqk6rptt3tm' }],
  docs: [{ type: 'ipv4', value: '93.184.216.34' }]
}
