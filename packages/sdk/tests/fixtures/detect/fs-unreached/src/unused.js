import { writeFileSync } from 'node:fs'
import http from 'node:http'

writeFileSync('note.txt', 'never written')
http.createServer().listen(8080)
