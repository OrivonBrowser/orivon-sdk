import { createServer } from 'node:net'

export default function handler() {
  createServer().listen(9090)
}
