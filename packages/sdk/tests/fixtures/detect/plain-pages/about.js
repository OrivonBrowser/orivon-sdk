import http from 'node:http'

http.createServer((request, response) => response.end('about')).listen(`8081`)
