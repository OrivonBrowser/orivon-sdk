import net from 'node:net'
import { PORT, HOST, SECOND } from './config.js'

net.createServer().listen(PORT, HOST)
net.createServer().listen({ port: SECOND, host: HOST })
