// Wraps the package it stands for.
const real = require('greeter')
module.exports = () => `wrapped ${real()}`
