import http from 'node:http'

const PORT = 8080

http.createServer((request, response) => response.end('ok')).listen(PORT)
