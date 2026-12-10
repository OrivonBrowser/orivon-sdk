window.order = window.toy.marks()
window.mark = (label) => window.order.push(label)
window.mark('classic:' + document.readyState)

document.addEventListener('readystatechange', () => window.mark('readystatechange:' + document.readyState))
document.addEventListener('DOMContentLoaded', () => window.mark('DOMContentLoaded:preload=' + document.documentElement.dataset.preload))
window.addEventListener('load', () => window.mark('load'))
window.addEventListener('pageshow', (event) => window.mark('pageshow:persisted=' + event.persisted))
