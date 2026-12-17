const http = require('node:http')

module.exports = function setup(app) {
  http.get('http://localhost:3001')
}
