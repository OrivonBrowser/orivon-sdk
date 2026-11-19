// The names this resolver answers: the label before {{namespace}}, then the records it points to.
export const NAMESPACE = '{{namespace}}'
export const OPERATOR = '{{name}}'

export const NAMES = {
  shop: [{ type: 'ipv4', value: '93.184.216.34' }],
  docs: [{ type: 'ipv4', value: '93.184.216.34' }, { type: 'ipv6', value: '2606:2800:220:1::248' }]
}
