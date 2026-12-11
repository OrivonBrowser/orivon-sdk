window.mark('module:' + document.readyState)

window.done = new Promise((resolve) => {
  window.toy.onFromMain(async (text) => {
    window.mark('from-main:' + text)
    const note = await window.toy.keepNote('note kept by main')
    window.mark('keep-note:' + note)
    document.getElementById('note').textContent = 'note: ' + note
    window.mark('pong:' + await window.toy.ping(1))
    resolve(window.order.slice())
  })
})
