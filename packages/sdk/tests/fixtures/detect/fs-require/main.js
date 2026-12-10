const fs = require('fs')

module.exports = () => fs.readFileSync('note.txt', 'utf8')
